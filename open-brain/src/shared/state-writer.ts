/**
 * The `.agents/state.json` writer (Loop 3). One entry point, `applyStateOps`,
 * takes a batch of typed operations and either applies ALL of them or NONE.
 *
 * Rules, each load-bearing:
 * - The file must already exist and validate. This module never creates it —
 *   creation is the migration's job (Loop 4) — and never repairs it.
 * - `expected_revision` must equal the file's `revision` (optimistic
 *   concurrency, read-modify-write). Mismatch refuses, naming both values.
 * - Every op validates its own arguments and refuses an unknown id. One
 *   failing op fails the batch; nothing is written.
 * - A refused op's message lists every issue of it, and of up to four later invalid ops, each with its expected
 *   shape from op-shape.ts (T-271). A semantic refusal (an unknown id) still names its one op.
 * - The result must pass `StateSchema` before it is written.
 * - Retention: done tasks older than DONE_RETENTION_SESSIONS are dropped on
 *   every write (git is the history). Verified / gaps / decisions are not
 *   pruned here.
 * - The write is atomic (temp file + rename) and canonical (serializeState).
 * - After the state is written the views are rendered (unless render:false).
 *   The only files this module ever touches are state.json, the three
 *   generated views, and the marked region of SUMMARY.md.
 */
import { existsSync, readFileSync, writeFileSync, renameSync, unlinkSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { z } from "zod";
import {
  StateSchema,
  TaskPriority,
  EvidenceSchema,
  SeatName,
  LoopStateSchema,
  OpenQuestionSchema,
  WatchOutSchema,
  parseState,
  serializeState,
  checkoutOf,
  compareFirstRev,
  nextSessionNumber,
  type Seat,
  type State,
  type Task,
} from "./state-schema.js";
import { readJson } from "./fs-utils.js";
import { handoffCapViolations } from "./handoff-caps.js";
import { describeShape } from "./op-shape.js";
import {
  renderInbox,
  renderTaskFile,
  renderNextSession,
  renderSummaryRegion,
  applySummaryRegion,
  isDroppedByRetention,
  DONE_RETENTION_SESSIONS,
} from "../pipelines/state-views/index.js";

// Defined in state-views (the INBOX view needs it to hide what this drops) and
// re-exported here so existing import sites are unchanged. T-144.
export { DONE_RETENTION_SESSIONS };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ActiveStatus = z.enum(["open", "in_progress", "blocked"]);
const NoteEdit = {
  append_note: z.string().min(1).optional(),
  replace_note: z.string().optional(),
  replace_other_sessions: z.literal(true).optional(),
};
/** What reopen_task and append_note put between the old note and the new text. */
const NOTE_JOIN = " — ";

export const OpSchema = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("open_task"), id: z.string().optional(), title: z.string().min(1), priority: TaskPriority, note: z.string().optional(), supersedes: z.string().nullable().optional(), assignee: z.string().min(1).optional(), predicted: z.string().min(1).optional() }),
  // T-171: adding to a note and replacing it are different fields, named at the
  // call. `note` is gone from both ops (refused by name below, not ignored).
  z.strictObject({ op: z.literal("update_task"), id: z.string(), title: z.string().min(1).optional(), priority: TaskPriority.optional(), status: ActiveStatus.optional(), assignee: z.string().min(1).nullable().optional(), predicted: z.string().min(1).optional(), observed: z.string().min(1).optional(), ...NoteEdit }),
  z.strictObject({ op: z.literal("close_task"), id: z.string(), observed: z.string().min(1).optional(), ...NoteEdit }),
  z.strictObject({ op: z.literal("reopen_task"), id: z.string(), note: z.string().min(1) }),
  z.strictObject({ op: z.literal("add_verified"), id: z.string().optional(), claim: z.string().min(1), evidence: z.array(EvidenceSchema).min(1) }),
  z.strictObject({ op: z.literal("reopen_verified"), id: z.string(), evidence: EvidenceSchema }),
  z.strictObject({ op: z.literal("add_gap"), id: z.string().optional(), what: z.string().min(1), evidence: z.string(), recommended_update: z.string() }),
  z.strictObject({ op: z.literal("update_gap"), id: z.string(), what: z.string().min(1).optional(), evidence: z.string().optional(), recommended_update: z.string().optional() }),
  z.strictObject({ op: z.literal("close_gap"), id: z.string() }),
  z.strictObject({ op: z.literal("reopen_gap"), id: z.string(), evidence: z.string().min(1) }),
  z.strictObject({
    op: z.literal("add_decision"),
    id: z.string().optional(),
    title: z.string().min(1),
    date: z.string().regex(ISO_DATE, "expected YYYY-MM-DD"),
    note: z.string(),
    standing: z.literal(true).optional(),
  }),
  z.strictObject({ op: z.literal("set_standing"), id: z.string(), standing: z.boolean() }),
  z.strictObject({ op: z.literal("set_objective"), text: z.string().min(1).nullable() }),
  // `seat` is REQUIRED and is an enum so an unknown seat refuses rather than
  // creating a fourth seat nobody reads. The WRITING SESSION is deliberately not
  // an argument: it comes from ApplyStateOptions.session_uuid, so a batch cannot
  // write under another session's uuid (T-163). The op is strict, so a batch
  // that tries is refused rather than having the key ignored.
  z.strictObject({ op: z.literal("set_handoff"), seat: SeatName, pick_up: z.string(), watch_out: z.array(WatchOutSchema), open_questions: z.array(OpenQuestionSchema), loop_state: LoopStateSchema.nullable().optional() }),
]);
export type StateOp = z.infer<typeof OpSchema>;

/**
 * Retired ops, refused by name before the schema sees them so the refusal says
 * WHY rather than "invalid discriminator".
 */
const RETIRED_OPS: Record<string, string> = {
  end_session:
    "retired in schema v3 (T-163) — every state write now records its session in sessions[], so there is no close-out slot to set; the last session is derived",
};

/**
 * Retired fields, refused by name for the same reason. T-171: `note` on these
 * two ops REPLACED the whole note and nothing said so, so a correction written
 * as an addition erased what it corrected.
 */
const RETIRED_FIELDS: Record<string, Record<string, string>> = {
  update_task: { note: "`note` is retired on update_task (T-171): it replaced the whole note silently. Use append_note to add to the note, or replace_note to replace it (reported, and refused on another session's text unless replace_other_sessions: true)" },
  close_task: { note: "`note` is retired on close_task (T-171): it replaced the whole note silently. Use append_note to add to the note, or replace_note to replace it (reported, and refused on another session's text unless replace_other_sessions: true)" },
};

/** The most zod issues one invalid op lists, and the most invalid ops one refusal describes (T-271). */
export const ISSUES_SHOWN_MAX = 8;
export const OPS_SHOWN_MAX = 5;

let opShapeCache: Map<string, string> | null = null;
/** Every op name and its expected shape, in OpSchema order, derived on first use (T-271). */
function opShapes(): Map<string, string> {
  if (opShapeCache === null) {
    const m = new Map<string, string>();
    for (const option of OpSchema.options) {
      const name = [...option.shape.op.values][0] as string;
      let line: string;
      try {
        line = describeShape(option);
      } catch (err) {
        line = `(shape unavailable: ${err instanceof Error ? err.message : String(err)})`;
      }
      m.set(name, line);
    }
    opShapeCache = m;
  }
  return opShapeCache;
}

/** T-271: an op's expected shape, derived from OpSchema; null for a name OpSchema does not have. */
export function opShape(name: string): string | null {
  return opShapes().get(name) ?? null;
}

/** T-271: the op names OpSchema accepts, in its order. */
export function opNames(): string[] {
  return [...opShapes().keys()];
}

const issuePath = (path: readonly PropertyKey[]): string => (path.length ? path.map(String).join(".") : "$");

function issuesLine(i: number, name: string, issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>): string {
  const shown = issues.slice(0, ISSUES_SHOWN_MAX).map((is) => `${issuePath(is.path)}: ${is.message}`);
  const more = issues.length - shown.length;
  return `  ops[${i}] ${name}: ${issues.length} ${issues.length === 1 ? "issue" : "issues"}: ${shown.join("; ")}${more > 0 ? `; and ${more} more` : ""}`;
}

function expectsLine(i: number, name: string): string {
  const shape = opShape(name);
  return shape === null ? `  ops[${i}] op must be one of: ${opNames().join(", ")}` : `  ops[${i}] ${name} expects: ${shape}`;
}

type OpCheck = { ok: true; data: StateOp } | { ok: false; head: string; lines: string[] };

/**
 * T-271: one op's pre-apply checks, in their existing order: a retired op, a retired field, then the schema.
 * `head` is the refusal's first line exactly as it was before T-271. `lines` add every issue and the op's shape.
 */
function checkOp(raw: unknown, i: number): OpCheck {
  const opName = (raw as { op?: unknown } | null)?.op;
  const name = typeof opName === "string" ? opName : "?";
  if (typeof opName === "string" && opName in RETIRED_OPS) {
    return { ok: false, head: `ops[${i}] (${opName}): ${RETIRED_OPS[opName]}`, lines: [] };
  }
  if (typeof opName === "string" && opName in RETIRED_FIELDS) {
    const present = Object.keys(RETIRED_FIELDS[opName]).filter((f) => f in (raw as object));
    if (present.length > 0) {
      const rest = Object.fromEntries(Object.entries(raw as object).filter(([k]) => !present.includes(k)));
      const r = OpSchema.safeParse(rest);
      return {
        ok: false,
        head: `ops[${i}] (${opName}): ${RETIRED_FIELDS[opName][present[0]]}`,
        lines: [...(r.success ? [] : [issuesLine(i, name, r.error.issues)]), expectsLine(i, name)],
      };
    }
  }
  const v = OpSchema.safeParse(raw);
  if (v.success) return { ok: true, data: v.data };
  const first = v.error.issues[0];
  return {
    ok: false,
    head: `ops[${i}] invalid at ${issuePath(first.path)}: ${first.message}`,
    lines: [...(v.error.issues.length > 1 ? [issuesLine(i, name, v.error.issues)] : []), expectsLine(i, name)],
  };
}

/**
 * Retention for the per-session arrays (handoffs, sessions): an entry is
 * dropped only when a NEWER entry of the same seat instance exists and more
 * than this many distinct sessions first wrote after it. The planner's ruling
 * on T-163 (record session 109), counted by write order since R179-1.
 */
export const RECORD_RETENTION_SESSIONS = 10;

export interface ApplyStateOptions {
  session: number;
  expected_revision: number;
  ops: unknown[];
  dry_run?: boolean;
  render?: boolean;
  /** Version stamped into the generated views; defaults to the root package.json. */
  version?: string;
  /**
   * The WRITING session's uuid — `ob_state` passes the server's registered
   * session. Every write that carries one records that session in `sessions[]`;
   * `set_handoff` refuses without one. Never taken from an op.
   */
  session_uuid?: string | null;
  /**
   * The seat instance's checkout: the basename of the project root unless given.
   * With `seat` it identifies the instance retention supersedes by.
   *
   * LIMIT, stated because it bounds the rule: two machines whose checkouts share
   * a basename are one instance to this writer.
   */
  checkout?: string;
  /** The writing checkout's seat, when the caller resolved one. A set_handoff in the batch overrides it. */
  seat?: Seat | null;
  /** YYYY-MM-DD stamped on the session record; defaults to today (local). */
  today?: string;
  /**
   * T-236 slice 2, OPT-IN per repo (greeting.json `handoff_caps`), default OFF: a set_handoff that breaks the caps is refused with a
   * named reason. Applies to the entry being written only; no existing handoff is rewritten or re-checked.
   */
  handoff_caps?: boolean;
}

export interface WriteResult {
  ok: boolean;
  revision_before: number;
  revision_after: number;
  applied: Array<{ op: string; id: string | null }>;
  dropped_task_ids: string[];
  /**
   * Done tasks retention WOULD have dropped and did not, because their id is
   * cited somewhere in the tracked tree (T-157 / G-024). Separate from
   * `dropped_task_ids` so a caller can say which is which.
   */
  kept_cited_task_ids: string[];
  /** Per-session entries retention superseded (T-163), as `handoff <uuid|seat@n>` / `session <uuid|n>`. */
  superseded: string[];
  removed_gap_ids: string[];
  /**
   * Every note this batch set, appended to or replaced, with sizes (T-171). The
   * same lines in a dry run as in the write, so the destructive half of an op
   * is visible before it happens.
   */
  note_changes: string[];
  rendered: string[];
  /**
   * Things the writer did differently from what was asked. An op that silently
   * normalises its input is an op whose result cannot be trusted to mean what it
   * says, so every normalisation lands here and the caller prints it.
   */
  notes: string[];
  dry_run: boolean;
  error?: string;
  /**
   * When the refusal came from parsing `state.json`, the zod path of the first
   * issue. Callers branch on THIS, never on the wording of `error`.
   */
  error_path?: string;
}

export const STATE_REL = ".agents/state.json";
const VIEW_REL = {
  inbox: ".agents/TASKS/INBOX.md",
  task: ".agents/TASKS/task.md",
  next: ".agents/SESSIONS/next-session.md",
  summary: ".agents/SYSTEM/SUMMARY.md",
} as const;

/**
 * Read and validate `.agents/state.json` without writing anything.
 *
 * G-006: `ob_state` was the only door to the record, so with the MCP server
 * down there was no way for a human or a script to read it except by opening
 * the JSON by hand — which is exactly the habit the single-writer rule exists
 * to prevent. Reading needs a door of its own; it does not need the writer.
 *
 * Same absent/invalid refusals as `applyStateOps`, so both doors describe a
 * broken file the same way.
 */
/** Task ids whose on-disk object has no `note_by` key. Load reads that as null; a write puts the key back only for a task an op touched. */
function tasksOmittingNoteBy(text: string): Set<string> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return new Set();
  }
  const tasks = (raw as { tasks?: unknown }).tasks;
  if (!Array.isArray(tasks)) return new Set();
  const ids = new Set<string>();
  for (const t of tasks) {
    if (t !== null && typeof t === "object" && !Object.prototype.hasOwnProperty.call(t, "note_by")) {
      const id = (t as { id?: unknown }).id;
      if (typeof id === "string") ids.add(id);
    }
  }
  return ids;
}

export function readState(projectRoot: string): { ok: true; data: State; path: string } | { ok: false; error: string } {
  const statePath = join(projectRoot, STATE_REL);
  if (!existsSync(statePath)) {
    return { ok: false, error: `${STATE_REL} is absent — run the migration first` };
  }
  const parsed = parseState(readFileSync(statePath, "utf-8"));
  if (!parsed.ok) return { ok: false, error: `${STATE_REL} invalid at ${parsed.error}` };
  return { ok: true, data: parsed.data, path: statePath };
}

export function applyStateOps(projectRoot: string, options: ApplyStateOptions): WriteResult {
  const dryRun = options.dry_run === true;
  const refuse = (before: number, error: string, errorPath?: string): WriteResult => ({
    ok: false, revision_before: before, revision_after: before, applied: [], dropped_task_ids: [], kept_cited_task_ids: [], superseded: [], removed_gap_ids: [], note_changes: [], rendered: [], notes: [], dry_run: dryRun, error, error_path: errorPath,
  });

  const statePath = join(projectRoot, STATE_REL);
  if (!existsSync(statePath)) {
    return refuse(-1, `${STATE_REL} is absent — this writer never creates it; run the migration first`);
  }
  const rawText = readFileSync(statePath, "utf-8");
  const omittedNoteBy = tasksOmittingNoteBy(rawText);
  const parsed = parseState(rawText);
  if (!parsed.ok) return refuse(-1, `${STATE_REL} invalid at ${parsed.error} — refusing to write over a file that does not validate`, parsed.path);

  const before = parsed.data.revision;
  if (options.expected_revision !== before) {
    return refuse(before, `revision mismatch: expected_revision ${options.expected_revision} but ${STATE_REL} is at revision ${before} — re-read and retry`);
  }

  // Deep copy so a refused batch leaves the parsed state untouched.
  const next: State = JSON.parse(JSON.stringify(parsed.data));

  // THE EFFECTIVE SESSION NUMBER, resolved BEFORE any op is applied.
  //
  // G-047: the number counts SESSIONS, not writes. A session already in
  // sessions[] keeps its number for every op in the batch, whatever the caller
  // passed — a batch stamped with one number while the record says another left
  // the record internally inconsistent once (a handoff "in session 72" when 72
  // did not exist), so the whole batch takes the recorded number.
  const uuid = options.session_uuid ?? null;
  const checkout = options.checkout ?? checkoutOf(projectRoot);
  const today = options.today ?? localIsoDate();
  const mine = uuid === null ? undefined : next.sessions.find((s) => s.uuid === uuid);
  // T-164 SC-2: the greeting number is provisional until this write. A different
  // uuid cannot register a session n another uuid already holds.
  if (uuid !== null && !mine) {
    const taken = next.sessions.find((s) => s.n === options.session && s.uuid !== uuid);
    if (taken) {
      const free = nextSessionNumber(next.sessions);
      return refuse(
        before,
        `session number ${options.session} is already recorded for uuid ${taken.uuid}; next free number is ${free}`,
      );
    }
  }
  // R2-D1: the proven uuid's recorded checkout, compared where the write
  // lands. Registration only checks that the id is this server's; it does
  // not compare checkouts. A null checkout (a legacy session record) is
  // not refused.
  if (mine && mine.checkout != null && mine.checkout !== checkout) {
    return refuse(
      before,
      `session ${uuid} is recorded under checkout ${mine.checkout}, and this write is checkout ${checkout}: a different checkout's recorded session is refused`,
    );
  }
  const effectiveSession = mine ? mine.n : options.session;
  const applied: WriteResult["applied"] = [];
  const removedGaps: string[] = [];
  const notes: string[] = [];
  if (mine && mine.n !== options.session) {
    notes.push(`session ${uuid} is already recorded as session ${mine.n}; kept ${mine.n} rather than taking ${options.session}, and EVERY op in this batch was stamped ${mine.n} (G-047 - the number counts sessions, not writes)`);
  }
  // R179-1 (as amended): what ORDERS sessions is the revision of each one's
  // first write, which the writer assigns and the caller cannot supply. A
  // session already recorded keeps its own; a new one — or a legacy entry
  // writing for the first time since migration — takes this write's revision.
  const firstRev = mine?.first_rev ?? before + 1;
  const noteChanges: string[] = [];
  // Loop 4 R3: an empty batch is a re-render, not a write.
  const renderOnly = options.ops.length === 0;
  const gapScan: GapCitationScan = renderOnly
    ? { ok: true, cited: new Map() }
    : citedGapIds(projectRoot);
  const ctx: OpContext = { session: effectiveSession, firstRev, rev: before + 1, uuid, checkout, removedGaps, notes, noteChanges, gapScan, handoffCaps: options.handoff_caps === true };

  for (let i = 0; i < options.ops.length; i++) {
    const c = checkOp(options.ops[i], i);
    if (!c.ok) {
      // T-271: every later op that fails the same checks is described too, up to OPS_SHOWN_MAX ops in all.
      const out = [c.head, ...c.lines];
      let described = 1;
      let notShown = 0;
      for (let j = i + 1; j < options.ops.length; j++) {
        const later = checkOp(options.ops[j], j);
        if (later.ok) continue;
        if (described < OPS_SHOWN_MAX) {
          out.push(`  ${later.head}`, ...later.lines);
          described++;
        } else {
          notShown++;
        }
      }
      if (notShown > 0) out.push(`  and ${notShown} more invalid op(s) not shown`);
      return refuse(before, out.join("\n"));
    }
    const r = applyOne(next, c.data, ctx);
    if (!r.ok) return refuse(before, `ops[${i}] (${c.data.op}): ${r.error}`);
    applied.push({ op: c.data.op, id: r.id });
  }

  // Loop 4 R3: an empty batch is a re-render, not a write. The revision does
  // not move, retention does not run and state.json is not touched — only
  // the views are regenerated (with the current package.json version). This
  // is what /sync uses to refresh stale view headers without inventing a
  // state change. `renderOnly` is decided above, before the ops run.

  // T-163: every write records the session that made it, so the record holds
  // every writing session's uuid rather than the last closer's. Upserted by
  // uuid: a session can only add or update its OWN entry.
  if (!renderOnly) {
    if (uuid === null) {
      notes.push("no registered session: this write is not attributed and sessions[] is unchanged (set_handoff would refuse)");
    } else {
      const handedOffAs = [...options.ops].reverse().find(
        (o): o is { op: "set_handoff"; seat: Seat } => (o as { op?: unknown }).op === "set_handoff",
      )?.seat;
      const seat = handedOffAs ?? mine?.seat ?? options.seat ?? null;
      // T-317 S3: the revision of this session's latest write that carried an op other than set_handoff; a handoff-only
      // write keeps the stamp it had. The /end gate (S2) calls this session's handoff stale when this is above its written_rev.
      const worked = options.ops.some((o) => (o as { op?: unknown }).op !== "set_handoff");
      const entry = { n: effectiveSession, date: today, uuid, seat, checkout, first_rev: firstRev, ...(worked ? { last_work_rev: before + 1 } : {}) };
      if (mine) Object.assign(mine, entry);
      else next.sessions.push(entry);
    }
  }
  const superseded = renderOnly ? [] : applyInstanceRetention(next);
  // T-157: a done task whose id is cited anywhere in the tracked tree is kept.
  // Retention has twice evicted a task that other tracked documents referred to
  // by id, reporting it as one line among several. Hand-preservation does not
  // scale: it depends on a seat noticing that line and then grepping the tree.
  const cited = renderOnly ? new Map<string, string[]>() : citedTaskIds(projectRoot);
  const retention = renderOnly
    ? { dropped: [] as string[], kept: [] as string[] }
    : applyRetention(next, cited);
  const dropped = retention.dropped;
  // T-232: the per-id detail is news only in the write where a task CROSSES the boundary: inside the
  // window by the record as read, past it now. A task already past it was kept, and said so, before;
  // repeating ~22 lines on every write buried the rest of the output. The caller prints one summary line.
  const revsBefore = parsed.data.sessions.map((x) => x.first_rev);
  const tasksBefore = new Map(parsed.data.tasks.map((t) => [t.id, t]));
  const crossed = retention.kept.filter((id) => {
    const t = tasksBefore.get(id);
    return t === undefined || !isDroppedByRetention(t, revsBefore);
  });
  for (const id of crossed) {
    const where = cited.get(id) ?? [];
    const shown = where.slice(0, 3).join(", ");
    const more = where.length > 3 ? ` +${where.length - 3} more` : "";
    notes.push(
      `retention KEPT done task ${id}: cited in ${where.length} tracked file(s) — ${shown}${more}. ` +
        `Dropping it would leave a dangling reference (T-157). Matches the id PATTERN, so a mention in a test fixture counts.`
    );
  }
  next.revision = renderOnly ? before : before + 1;

  const check = validateResultState(next);
  if (!check.ok) return refuse(before, check.error);
  const finalState = check.data;

  // Loop 8 R3: the state.project.version fallback is gone with the field. This
  // line already preferred package.json, which is what made the cached copy
  // redundant and is the argument ADR-027 rests on.
  const version = options.version ?? readJson<{ version: string }>(join(projectRoot, "package.json"))?.version ?? "0.0.0";
  const views: Array<{ rel: string; text: string }> = [];
  if (options.render !== false) {
    const viewOpts = { version, session: effectiveSession };
    views.push({ rel: VIEW_REL.inbox, text: renderInbox(finalState, viewOpts) });
    views.push({ rel: VIEW_REL.task, text: renderTaskFile(finalState, viewOpts) });
    views.push({ rel: VIEW_REL.next, text: renderNextSession(finalState, viewOpts) });
    const summaryPath = join(projectRoot, VIEW_REL.summary);
    const existing = existsSync(summaryPath) ? readFileSync(summaryPath, "utf-8") : "";
    views.push({ rel: VIEW_REL.summary, text: applySummaryRegion(existing, renderSummaryRegion(finalState, viewOpts)) });
  }

  if (!dryRun) {
    if (!renderOnly) {
      // A missing note_by loaded as null. Leave it off disk until an op touches
      // that task, so a write about something else does not stamp the key onto
      // every task T-179 migrated (T-171 r3b).
      const touched = new Set(applied.map((a) => a.id).filter((id): id is string => id !== null));
      for (const t of finalState.tasks) {
        if (omittedNoteBy.has(t.id) && !touched.has(t.id)) {
          delete (t as { note_by?: string[] | null }).note_by;
        }
      }
      atomicWrite(statePath, serializeState(finalState));
    }
    for (const v of views) atomicWrite(join(projectRoot, v.rel), v.text);
  }

  return {
    ok: true,
    revision_before: before,
    revision_after: finalState.revision,
    applied,
    dropped_task_ids: dropped,
    kept_cited_task_ids: retention.kept,
    superseded,
    removed_gap_ids: removedGaps,
    note_changes: noteChanges,
    rendered: views.map((v) => v.rel),
    notes,
    dry_run: dryRun,
  };
}

/**
 * The last gate before bytes hit disk. Every op validates its own arguments,
 * so a validated batch cannot normally produce an invalid state — this exists
 * for the day one can (a schema tightened after an op was written, say), and
 * it is unit-tested directly because it is unreachable through the ops.
 */
export function validateResultState(candidate: unknown): { ok: true; data: State } | { ok: false; error: string } {
  const check = StateSchema.safeParse(candidate);
  if (check.success) return { ok: true, data: check.data };
  const issue = check.error.issues[0];
  const path = issue.path.length ? issue.path.map(String).join(".") : "$";
  return { ok: false, error: `result would not validate at ${path}: ${issue.message} — nothing written` };
}

type OpResult = { ok: true; id: string | null } | { ok: false; error: string };

interface OpContext {
  session: number;
  /** The writing session's first-write revision: its recorded one, or this write's. */
  firstRev: number;
  /** The revision this write produces. */
  rev: number;
  uuid: string | null;
  checkout: string;
  removedGaps: string[];
  notes: string[];
  noteChanges: string[];
  /** Gap citations in the tracked tree. A failed scan refuses add_gap. */
  gapScan: GapCitationScan;
  /** T-236 slice 2: enforce the handoff caps on a set_handoff. Default false. */
  handoffCaps: boolean;
}

/** The authors of a note after `add` is appended by `uuid`: unknown stays unknown. */
function appendedBy(prev: string[] | null, prevNote: string, uuid: string | null): string[] | null {
  if (uuid === null) return null;
  if (prevNote === "") return [uuid];
  if (prev === null) return null;
  return prev.includes(uuid) ? prev : [...prev, uuid];
}

/** Append `add` to task `t`'s note, keying and reporting it. */
function appendNote(t: Task, add: string, ctx: OpContext): void {
  const before = t.note.length;
  t.note_by = appendedBy(t.note_by, t.note, ctx.uuid);
  t.note = t.note ? `${t.note}${NOTE_JOIN}${add}` : add;
  ctx.noteChanges.push(`${t.id} note APPENDED: +${t.note.length - before} chars (${before} -> ${t.note.length})`);
}

/**
 * Replace task `t`'s note with `text`. Refuses — returning the reason — when the
 * text it would remove was written by any session other than this write's, or
 * by an unrecorded one, unless the op set `replace_other_sessions` (T-171 item 4).
 */
function replaceNote(t: Task, text: string, overrideOthers: boolean, ctx: OpContext): string | null {
  const old = t.note;
  const removes = old !== "" && !text.includes(old);
  // The schema holds `note_by` to [] exactly when the note is empty, so a
  // non-empty note has named authors or null — and a write with no registered
  // session (uuid null) filters none of them out, so it never owns one.
  const others = old === "" ? [] : t.note_by === null ? null : t.note_by.filter((u) => u !== ctx.uuid);
  const foreign = others === null || others.length > 0;
  if (foreign && !overrideOthers) {
    const whose = others === null
      ? "an unrecorded session (no per-note author: written before schema v3, imported, or by an unregistered write)"
      : `session ${others.join(", ")}${ctx.uuid === null ? ", and this write has no registered session to prove any of it is its own" : ""}`;
    return `${t.id}'s note holds text written by ${whose}. Replacing it would remove that text (${old.length} chars). Use append_note to add to it, or name the replacement with replace_other_sessions: true`;
  }
  t.note = text;
  // A replace that removes nothing still holds the prior authors' text (T171-D1).
  // One that removes text leaves only this write, or unknown if it has no session.
  t.note_by = text === "" ? [] : removes ? (ctx.uuid === null ? null : [ctx.uuid]) : appendedBy(t.note_by, old, ctx.uuid);
  // Quote from the first differing character (T-171 round 3). SIA's notes are one
  // line, so a line-based quote named the kept start. 120 characters, as before.
  let diff = 0;
  const shared = Math.min(old.length, text.length);
  while (diff < shared && old[diff] === text[diff]) diff++;
  const quoted = old.slice(diff, diff + 120);
  let line = `${t.id} note REPLACED: ${old.length} chars -> ${text.length} chars; ` +
    (removes ? `removed text begins: "${quoted}"` : "no text removed");
  if (foreign && removes) line += `; text by other session(s) removed: ${others === null ? "unrecorded" : others.join(", ")}`;
  ctx.noteChanges.push(line);
  return null;
}

/** update_task / close_task's note edit: at most one of append_note and replace_note. */
function editNote(t: Task, op: { append_note?: string; replace_note?: string; replace_other_sessions?: true }, ctx: OpContext): string | null {
  if (op.append_note !== undefined && op.replace_note !== undefined) {
    return "give append_note or replace_note, not both";
  }
  if (op.replace_other_sessions && op.replace_note === undefined) {
    return "replace_other_sessions names a replacement, and this op has no replace_note";
  }
  if (op.append_note !== undefined) appendNote(t, op.append_note, ctx);
  if (op.replace_note !== undefined) return replaceNote(t, op.replace_note, op.replace_other_sessions === true, ctx);
  return null;
}

/** T-359 (T-358 review N1): the refusal for a predicted or observed that is empty once trimmed. */
const blankEffect = (id: string, field: "predicted" | "observed"): string => `${id} ${field} is blank; write the effect in words`;

/**
 * T-358: a task's predicted and observed effect, on update_task (`closing` false) and close_task (`closing` true).
 * Returns the refusal, or null after applying. Every rule is checked before anything is set, and each set is printed
 * with its size on the same lines as a note change, dry run included.
 */
function editEffect(t: Task, op: { predicted?: string; observed?: string }, ctx: OpContext, closing: boolean): string | null {
  // T-359 N1: `min(1)` lets "  " through, and a blank observed would meet the close rule.
  if (op.predicted !== undefined && op.predicted.trim() === "") return blankEffect(t.id, "predicted");
  if (op.observed !== undefined && op.observed.trim() === "") return blankEffect(t.id, "observed");
  if (op.predicted !== undefined && t.observed !== undefined) {
    return `${t.id} already has an observed effect; a prediction cannot change after the result is recorded`;
  }
  // T-359 N5: update_task cannot overwrite a recorded result. close_task still may, after reopen_task (T-358 E17).
  if (!closing && op.observed !== undefined && t.observed !== undefined) {
    return `${t.id} already has an observed effect; update_task cannot replace it (reopen_task, then close_task with the new observed)`;
  }
  if (op.observed !== undefined && t.predicted === undefined && op.predicted === undefined) {
    return `${t.id} has no predicted effect to compare with; set predicted first`;
  }
  if (closing && t.predicted !== undefined && t.observed === undefined && op.observed === undefined) {
    return `${t.id} has a predicted effect and no observed effect: close it with observed: "<what happened>" (it may say the prediction did not hold, or was not measured and why)`;
  }
  if (op.predicted !== undefined) {
    t.predicted = op.predicted;
    ctx.noteChanges.push(`${t.id} predicted SET: ${op.predicted.length} chars`);
  }
  if (op.observed !== undefined) {
    t.observed = op.observed;
    ctx.noteChanges.push(`${t.id} observed SET: ${op.observed.length} chars`);
  }
  return null;
}

function applyOne(s: State, op: StateOp, ctx: OpContext): OpResult {
  const { session } = ctx;
  switch (op.op) {
    case "open_task": {
      const id = op.id ?? nextId("T", s.tasks.map((t) => t.id));
      if (s.tasks.some((t) => t.id === id)) return { ok: false, error: `task ${id} already exists` };
      if (op.supersedes && !s.tasks.some((t) => t.id === op.supersedes)) return { ok: false, error: `supersedes unknown task ${op.supersedes}` };
      if (op.predicted !== undefined && op.predicted.trim() === "") return { ok: false, error: blankEffect(id, "predicted") };
      s.tasks.push({ id, title: op.title, priority: op.priority, status: "open", opened_session: session, closed_session: null, supersedes: op.supersedes ?? null, note: op.note ?? "", note_by: !op.note ? [] : ctx.uuid === null ? null : [ctx.uuid], closed_rev: null, ...(op.assignee !== undefined ? { assignee: op.assignee } : {}), ...(op.predicted !== undefined ? { predicted: op.predicted } : {}) });
      if (op.note) ctx.noteChanges.push(`${id} note SET: 0 -> ${op.note.length} chars`);
      if (op.predicted !== undefined) ctx.noteChanges.push(`${id} predicted SET: ${op.predicted.length} chars`);
      return { ok: true, id };
    }
    case "update_task": {
      const t = findTask(s, op.id);
      if (!t) return { ok: false, error: `unknown task ${op.id}` };
      if (t.status === "done") return { ok: false, error: `task ${op.id} is done; reopen by opening a new task that supersedes it` };
      if (op.title !== undefined) t.title = op.title;
      if (op.priority !== undefined) t.priority = op.priority;
      if (op.status !== undefined) t.status = op.status;
      // T-236 (c): null CLEARS, and clearing removes the key, so the record reads as if it was never assigned.
      if (op.assignee === null) delete t.assignee;
      else if (op.assignee !== undefined) t.assignee = op.assignee;
      const effect = editEffect(t, op, ctx, false);
      if (effect) return { ok: false, error: effect };
      const refused = editNote(t, op, ctx);
      if (refused) return { ok: false, error: refused };
      return { ok: true, id: t.id };
    }
    case "close_task": {
      const t = findTask(s, op.id);
      if (!t) return { ok: false, error: `unknown task ${op.id}` };
      if (t.status === "done") return { ok: false, error: `task ${op.id} is already done (closed session ${t.closed_session})` };
      // T-358: checked before the task is marked done, so the refusal is the first thing a close of such a task meets.
      const effect = editEffect(t, op, ctx, true);
      if (effect) return { ok: false, error: effect };
      t.status = "done";
      t.closed_session = session;
      t.closed_rev = ctx.rev;
      const refused = editNote(t, op, ctx);
      if (refused) return { ok: false, error: refused };
      return { ok: true, id: t.id };
    }
    case "reopen_task": {
      // Loop 4 R1: a regression reopens the same task rather than opening a
      // superseding one; the note says why, appended so the close-out survives.
      const t = findTask(s, op.id);
      if (!t) return { ok: false, error: `unknown task ${op.id}` };
      if (t.status !== "done") return { ok: false, error: `task ${op.id} is not done (status ${t.status}); nothing to reopen` };
      t.status = "open";
      t.closed_session = null;
      t.closed_rev = null;
      appendNote(t, op.note, ctx);
      return { ok: true, id: t.id };
    }
    case "add_verified": {
      const id = op.id ?? nextId("V", s.verified.map((v) => v.id));
      if (s.verified.some((v) => v.id === id)) return { ok: false, error: `verified ${id} already exists` };
      s.verified.push({ id, claim: op.claim, evidence: op.evidence, since_session: session, status: "verified" });
      return { ok: true, id };
    }
    case "reopen_verified": {
      const v = s.verified.find((x) => x.id === op.id);
      if (!v) return { ok: false, error: `unknown verified ${op.id}` };
      v.status = "reopened";
      v.evidence.push(op.evidence);
      return { ok: true, id: v.id };
    }
    case "add_gap": {
      if (!ctx.gapScan.ok) {
        return { ok: false, error: `citation scan could not run: ${ctx.gapScan.reason}` };
      }
      const recordIds = s.gaps.map((g) => g.id);
      let id = op.id;
      if (id === undefined) {
        const assigned = assignGapId(recordIds, ctx.gapScan.cited);
        id = assigned.id;
        for (const skip of assigned.skipped) ctx.notes.push(`add_gap skipped ${skip.id}: ${skip.why}`);
      } else {
        const files = ctx.gapScan.cited.get(id);
        if (files) {
          const shown = files.slice(0, 3).join(", ");
          const more = files.length > 3 ? ` +${files.length - 3} more` : "";
          return { ok: false, error: `gap ${id} is cited in ${files.length} tracked file(s) and cannot be reused — ${shown}${more}` };
        }
      }
      if (s.gaps.some((g) => g.id === id)) return { ok: false, error: `gap ${id} already exists` };
      s.gaps.push({ id, what: op.what, evidence: op.evidence, recommended_update: op.recommended_update, opened_session: session });
      return { ok: true, id };
    }
    case "update_gap": {
      // Gaps are amendable by design (ADR-021). A gap describes something we are
      // still learning about, so its own text is provisional — the record that
      // most needs correcting was the one that could not be corrected, and the
      // workaround was to close and re-add, which silently changed the id and
      // the opened_session stamp.
      const g = s.gaps.find((x) => x.id === op.id);
      if (!g) return { ok: false, error: `unknown gap ${op.id}` };
      if (op.what === undefined && op.evidence === undefined && op.recommended_update === undefined) {
        return { ok: false, error: `update_gap ${op.id}: nothing to change` };
      }
      if (op.what !== undefined) g.what = op.what;
      if (op.evidence !== undefined) g.evidence = op.evidence;
      if (op.recommended_update !== undefined) g.recommended_update = op.recommended_update;
      return { ok: true, id: g.id };
    }
    case "close_gap": {
      // T-158: splice handed the closed id back to the next add_gap. The entry
      // stays, with the close stamped on it, so the id is occupied.
      const g = s.gaps.find((x) => x.id === op.id);
      if (!g) return { ok: false, error: `unknown gap ${op.id}` };
      if (g.status === "closed") {
        return { ok: false, error: `gap ${op.id} is already closed (closed session ${g.closed_session}, rev ${g.closed_rev})` };
      }
      g.status = "closed";
      g.closed_session = session;
      g.closed_rev = ctx.rev;
      ctx.notes.push(`close_gap ${op.id}: tombstone kept (status closed, closed_session ${session}, closed_rev ${ctx.rev})`);
      return { ok: true, id: op.id };
    }
    case "reopen_gap": {
      // T-275: a recurrence reopens the same gap instead of filing a new id (as reopen_task does for a task).
      const g = s.gaps.find((x) => x.id === op.id);
      if (!g) return { ok: false, error: `unknown gap ${op.id}` };
      if (g.status !== "closed") return { ok: false, error: `gap ${op.id} is not closed; nothing to reopen` };
      ctx.notes.push(`reopen_gap ${op.id}: status open (was closed session ${g.closed_session}, rev ${g.closed_rev})`);
      g.status = "open";
      g.closed_session = null;
      g.closed_rev = null;
      g.evidence = `${g.evidence}${NOTE_JOIN}s${session} reopened: ${op.evidence}`;
      return { ok: true, id: g.id };
    }
    case "add_decision": {
      const id = op.id ?? nextId("D", s.decisions.map((d) => d.id));
      if (s.decisions.some((d) => d.id === id)) return { ok: false, error: `decision ${id} already exists` };
      const row = { id, title: op.title, date: op.date, note: op.note, ...(op.standing === true ? { standing: true as const } : {}) };
      s.decisions.push(row);
      if (op.standing === true) ctx.notes.push(`add_decision ${id}: standing true`);
      return { ok: true, id };
    }
    case "set_standing": {
      const d = s.decisions.find((x) => x.id === op.id);
      if (!d) return { ok: false, error: `unknown decision ${op.id}` };
      const before = d.standing === true;
      if (op.standing) d.standing = true;
      else delete d.standing;
      ctx.notes.push(`set_standing ${op.id}: standing ${before ? "true" : "false"} → ${op.standing ? "true" : "false"}`);
      return { ok: true, id: op.id };
    }
    case "set_objective": {
      s.objective = op.text === null ? null : { text: op.text, since_session: session };
      return { ok: true, id: null };
    }
    case "set_handoff": {
      // The planner's rows are enforced by the schema too, but that refusal names
      // a zod path. This one names the op and what to do about it, and it runs
      // BEFORE the entry is stored so a refused batch changes nothing.
      if (op.seat === "planner" && (op.loop_state === null || op.loop_state === undefined)) {
        return { ok: false, error: "a planner handoff must carry loop_state - open_prs, frozen_sha, questions_for_aaron and rulings may be EMPTY but not absent (C3)" };
      }
      // T-163: keyed by the WRITING SESSION, not the seat. v2 keyed by seat, and
      // SeatName is a role: three developer checkouts shared one slot, so a
      // developer's close-out erased another developer's (Step 0, record 118).
      // A session adds its own entry or updates it; it cannot reach another's.
      if (ctx.handoffCaps) {
        const broken = handoffCapViolations(op.pick_up, op.watch_out);
        if (broken.length > 0) return { ok: false, error: `set_handoff refused (handoff_caps is on for this repo): ${broken.join("; ")}` };
      }
      if (ctx.uuid === null) {
        return { ok: false, error: "set_handoff needs the writing session, and there is no registered session (call ob_set_session) — a handoff nobody can attribute is one the next close-out could not be kept from erasing" };
      }
      const entry = {
        seat: op.seat,
        pick_up: op.pick_up,
        watch_out: op.watch_out,
        open_questions: op.open_questions,
        session,
        loop_state: op.loop_state ?? null,
        session_uuid: ctx.uuid,
        checkout: ctx.checkout,
        first_rev: ctx.firstRev,
        // T-298 step 2: the revision THIS write produces, so the greeting can say how far the record moved after the handoff.
        written_rev: ctx.rev,
      };
      const idx = s.handoffs.findIndex((h) => h.session_uuid === ctx.uuid);
      if (idx === -1) s.handoffs.push(entry);
      else s.handoffs[idx] = entry;
      return { ok: true, id: op.seat };
    }
  }
}

/** Today as YYYY-MM-DD in local time — the date a human at this machine would write. */
function localIsoDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** An entry of one of the per-session arrays, reduced to what retention reads. */
export interface InstanceEntry {
  seat: string | null;
  checkout: string | null;
  /** Its session's first-write revision; null for a legacy entry. The session NUMBER is not here: retention never reads it. */
  first_rev: number | null;
}

/**
 * Is `entry` superseded? Decided by write ORDER (`first_rev`), never by the
 * session number, which is the caller's for a session the record has not seen
 * (R179-1 as amended, QA 125's D1: a number typed 1124 for 124 dropped two
 * other sessions' entries in one write).
 *
 * - A KEYED entry is superseded only when a newer entry of the same seat
 *   instance — same seat AND same checkout — exists, and more than
 *   RECORD_RETENTION_SESSIONS distinct sessions (`sessionFirstRevs`, one per
 *   entry of sessions[]) first wrote after it. The newest entry of an instance
 *   is never superseded, so a seat still working keeps its last word however
 *   long it goes quiet, and a wrong number cannot age anybody: a session counts
 *   once however it is numbered.
 * - A LEGACY HANDOFF (null first_rev and checkout: migrated from v2, or
 *   imported from prose) is superseded by the FIRST keyed handoff of its seat
 *   (R179-3, QA 125's D5): it is that seat's last word from before v3, and its
 *   seat has now spoken. `legacyYields` says the entry is a handoff. A legacy
 *   SESSION record is never superseded: it carries the uuid the migration swore
 *   to keep, and it renders nowhere.
 *
 * Exported because the record-erasure check recomputes exactly this rule: a
 * removal it explains is retention, and any other removal of another session's
 * entry is an erasure.
 */
export function isSuperseded(
  entry: InstanceEntry,
  all: readonly InstanceEntry[],
  sessionFirstRevs: readonly (number | null)[],
  legacyYields = false,
): boolean {
  if (entry.first_rev === null && entry.checkout === null) {
    return legacyYields && all.some((o) => o !== entry && o.seat === entry.seat && o.first_rev !== null);
  }
  const since = sessionFirstRevs.filter((r) => compareFirstRev(r, entry.first_rev) > 0).length;
  if (!(since > RECORD_RETENTION_SESSIONS)) return false;
  return all.some((o) => o !== entry && o.seat === entry.seat && o.checkout === entry.checkout && compareFirstRev(o.first_rev, entry.first_rev) > 0);
}

/**
 * Drops superseded handoffs and session records (see `isSuperseded`). Returns a
 * label per dropped entry so the caller prints it — retention that is not
 * reported is the G-024 shape.
 */
export function applyInstanceRetention(s: State): string[] {
  const revs = s.sessions.map((x) => x.first_rev);
  const out: string[] = [];
  const hAll = s.handoffs.map((h) => ({ seat: h.seat, checkout: h.checkout, first_rev: h.first_rev, ref: h }));
  const hDrop = new Set(hAll.filter((e) => isSuperseded(e, hAll, revs, true)).map((e) => e.ref));
  s.handoffs = s.handoffs.filter((h) => {
    if (!hDrop.has(h)) return true;
    out.push(`handoff ${h.session_uuid ?? `${h.seat}@${h.session}`} (${h.seat}, ${h.checkout ?? "legacy"}, session ${h.session})`);
    return false;
  });
  const sAll = s.sessions.map((x) => ({ seat: x.seat, checkout: x.checkout, first_rev: x.first_rev, ref: x }));
  const sDrop = new Set(sAll.filter((e) => isSuperseded(e, sAll, revs)).map((e) => e.ref));
  s.sessions = s.sessions.filter((x) => {
    if (!sDrop.has(x)) return true;
    out.push(`session ${x.uuid ?? `#${x.n}`} (${x.seat ?? "no seat"}, ${x.checkout ?? "legacy"}, session ${x.n})`);
    return false;
  });
  return out;
}

function findTask(s: State, id: string): Task | undefined {
  return s.tasks.find((t) => t.id === id);
}

const GAP_ID = /^G-(\d+)$/;

/**
 * The next gap id that is neither in the record nor cited in the tracked tree.
 * Walks forward from the record's max, so a hole that nobody cites can still
 * be used, and a cited id above the record (G-046 while gaps[] ends at G-045)
 * is named in `skipped` with the reason.
 */
export function assignGapId(
  recordIds: readonly string[],
  cited: ReadonlyMap<string, readonly string[]>,
): { id: string; skipped: Array<{ id: string; why: string }> } {
  const record = new Set(recordIds);
  let n = 0;
  for (const id of recordIds) {
    const m = id.match(GAP_ID);
    if (m) n = Math.max(n, parseInt(m[1], 10));
  }
  const skipped: Array<{ id: string; why: string }> = [];
  for (;;) {
    n += 1;
    const id = `G-${String(n).padStart(3, "0")}`;
    const files = cited.get(id);
    if (!record.has(id) && !files) return { id, skipped };
    const why: string[] = [];
    if (record.has(id)) why.push("in the record, tombstones included");
    if (files) {
      const shown = files.slice(0, 3).join(", ");
      const more = files.length > 3 ? ` +${files.length - 3} more` : "";
      why.push(`cited in ${files.length} tracked file(s) outside the record and its rendered views — ${shown}${more}`);
    }
    skipped.push({ id, why: why.join("; ") });
  }
}

/** `T-007` style: max existing numeric suffix + 1, zero-padded to 3. */
export function nextId(prefix: "T" | "V" | "G" | "D", existing: string[]): string {
  let max = 0;
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  for (const id of existing) {
    const m = id.match(re);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}

/**
 * Drops done tasks outside the retention window: closed before at least
 * DONE_RETENTION_SESSIONS distinct sessions first wrote (`isDroppedByRetention`).
 * Reads sessions[] as it stands, so call it after this write's own session
 * record is in. Returns the dropped ids so the caller can say so.
 */
export function applyRetention(
  s: State,
  cited: ReadonlyMap<string, string[]> = new Map()
): { dropped: string[]; kept: string[] } {
  const dropped: string[] = [];
  const kept: string[] = [];
  const revs = s.sessions.map((x) => x.first_rev);
  s.tasks = s.tasks.filter((t) => {
    // Same predicate the INBOX view filters on, so the record and the rendered
    // Done list cannot disagree about what still exists (T-144).
    const old = isDroppedByRetention(t, revs);
    if (!old) return true;
    // T-157 / G-024: an id the tracked tree refers to must not leave the record.
    // Rev 48 evicted T-151, which G-031 exists to correct; rev 49 evicted T-153,
    // which three tracked documents cite by id. Both were preserved by hand, and
    // both were noticed only because a dry run printed "Dropped done tasks" in
    // passing. A write made without a dry run destroys the entry silently.
    if (cited.has(t.id)) {
      kept.push(t.id);
      return true;
    }
    dropped.push(t.id);
    return false;
  });
  return { dropped, kept };
}

/**
 * Task ids named anywhere in the tracked tree, mapped to the files that name
 * them, EXCLUDING the record itself and its own rendered views.
 *
 * The exclusion is the whole subtlety. `state.json` contains every task's id by
 * construction, and so do INBOX.md, task.md, next-session.md and SUMMARY.md,
 * which are generated FROM it. Counting those would make every task cite itself,
 * retention would never drop anything, and the protection would be a check that
 * cannot fail — which is worse than no protection, because it would look like
 * one.
 *
 * Tracked files only: untracked files do not ship, and a reference in one is not
 * a reference the project holds.
 *
 * Returns an EMPTY map when git cannot answer, which leaves retention behaving
 * exactly as it did before. This protects; it does not gate. A git failure must
 * not silently start retaining every done task forever — that failure would be
 * invisible, whereas the eviction it guards against is at least recorded.
 *
 * ## Its precision, stated because the caller reports it
 *
 * This matches the ID PATTERN, not a reference. A task id appearing in a test
 * fixture, a code example or a sentence about something else counts as a
 * citation — measured on this repo, `T-999` is "cited" because
 * `state-writer.test.ts` uses it as a deliberately-unknown id.
 *
 * That is the SAFE direction: the failure mode is retaining a task nobody refers
 * to, which is visible in the record, rather than destroying one three documents
 * name, which is not. But it is a real limit, so the citing FILES travel with
 * the id and the writer's note prints them — a reader can then see at a glance
 * whether a retention was earned or was a test fixture.
 */
/**
 * Gap ids named anywhere in the tracked tree, excluding the record and its
 * rendered views. Same exclusion as `citedTaskIds`: counting state.json would
 * make every live gap cite itself. G-046, G-047 and G-048 are cited only
 * outside the record; a scan that misses them is how a closed id gets reused.
 */
export type GapCitationScan =
  | { ok: true; cited: Map<string, string[]> }
  | { ok: false; reason: string };

/**
 * Gap ids cited in the tracked tree. `git grep` exit 1 is no match and means
 * none. Any other failure refuses `add_gap`; it is not an empty citation list.
 */
export function citedGapIds(projectRoot: string): GapCitationScan {
  const grep = trackedGrep(projectRoot, "G-[0-9]+");
  if (grep.status === 1) return { ok: true, cited: new Map() };
  if (grep.status !== 0) {
    const detail = grep.detail ? `: ${grep.detail}` : "";
    return { ok: false, reason: `git grep exited ${grep.status}${detail}` };
  }
  return { ok: true, cited: parseCitedLines(grep.text) };
}

export function citedTaskIds(projectRoot: string): Map<string, string[]> {
  return citedIds(projectRoot, "T-[0-9]+");
}

function citedIds(projectRoot: string, pattern: string): Map<string, string[]> {
  const grep = trackedGrep(projectRoot, pattern);
  // Exit 1 (no match) and a real failure both mean no protection this write, which is the safe direction.
  if (grep.status !== 0) return new Map();
  return parseCitedLines(grep.text);
}

/** The record and its rendered views: counting them would make every live id cite itself. */
const CITATION_EXCLUDES = [
  ":(exclude).agents/state.json",
  ":(exclude).agents/TASKS/INBOX.md",
  ":(exclude).agents/TASKS/task.md",
  ":(exclude).agents/SESSIONS/next-session.md",
  ":(exclude).agents/SYSTEM/SUMMARY.md",
];

/**
 * T-194: a worktree `git grep` skips the files a sparse checkout leaves out (git 2.55, a docs/.agents/.claude cone:
 * 219 of 280 cited task ids, 74 of 75 gap ids), so the scan also reads the index, which still holds them. The union
 * keeps a full checkout's answer, unstaged edits included, and gives a sparse checkout the same one. Exit 1 means no
 * match in either; any other status is the first failure, unchanged.
 */
function trackedGrep(projectRoot: string, pattern: string): { status: number; text: string; detail: string } {
  const modes: string[][] = [[], ["--cached"]];
  const scans = modes.map((mode) =>
    gitGrep(projectRoot, ["grep", ...mode, "--no-color", "-oI", "-E", pattern, "--", ".", ...CITATION_EXCLUDES]));
  const failed = scans.find((s) => s.status !== 0 && s.status !== 1);
  if (failed) return failed;
  const text = scans.filter((s) => s.status === 0).map((s) => s.text).join("\n");
  return text === "" ? { status: 1, text: "", detail: "" } : { status: 0, text, detail: "" };
}

function parseCitedLines(out: string): Map<string, string[]> {
  const cited = new Map<string, string[]>();
  for (const line of out.split(/\r?\n/)) {
    // `path:match`, and a Windows path can contain a drive-letter colon, so the
    // split is on the LAST colon rather than the first.
    const cut = line.lastIndexOf(":");
    if (cut <= 0) continue;
    const file = line.slice(0, cut).trim();
    const id = line.slice(cut + 1).trim();
    if (!file || !id) continue;
    const files = cited.get(id);
    if (files) {
      if (!files.includes(file)) files.push(file);
    } else {
      cited.set(id, [file]);
    }
  }
  return cited;
}

/**
 * execFileSync with an args array: no shell, so the `:(exclude)` pathspecs reach
 * git verbatim rather than being read as globs or comments by cmd.exe.
 * `git grep` exits 1 on NO MATCHES; both that and a real failure land in the catch.
 */
function gitGrep(cwd: string, args: string[]): { status: number; text: string; detail: string } {
  try {
    const text = execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 32 * 1024 * 1024,
    });
    return { status: 0, text, detail: "" };
  } catch (err) {
    const e = err as { status?: number; stderr?: string; message?: string };
    const status = typeof e.status === "number" ? e.status : -1;
    const detail = (e.stderr || e.message || "").split(/\r?\n/).find((line) => line.trim()) ?? "";
    return { status, text: "", detail };
  }
}

/** Temp file beside the target, then rename: readers never see a half-written file. */
function atomicWrite(path: string, text: string): void {
  const tmp = `${path}.tmp-${process.pid}`;
  try {
    writeFileSync(tmp, text, "utf-8");
    renameSync(tmp, path);
  } catch (err) {
    try { if (existsSync(tmp)) unlinkSync(tmp); } catch { /* best effort */ }
    throw err;
  }
}
