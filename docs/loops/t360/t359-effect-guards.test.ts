/**
 * T-359 (T-358 review N1 + N5): a predicted or observed that is blank once trimmed is refused, so "  " can no longer
 * meet close_task's "observed required" rule; and update_task cannot overwrite an observed already set. close_task may
 * still record a new observed after reopen_task (T-358 E17 pins that), so a correction goes reopen, then close.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, cpSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { applyStateOps, type WriteResult } from "../../src/shared/state-writer.js";

const fixturesDir = join(import.meta.dirname, "../fixtures");
const stateFixture = join(import.meta.dirname, "../fixtures-state/state.json");
const STATE = ".agents/state.json";
const SESSION = 55; // the fixture's last session is 54
const UUID = "u-t359";

const PRED = "After this ships, a start with a read owed prints the reminder once.";
const OBS = "Held: printed once on the first applied write; a dry run printed nothing.";
const OBS2 = "Did not hold on the second start: the reminder printed twice.";
const BLANKS = [" ", "   ", "\t", " \n\t "];

const BLANK = (id: string, field: "predicted" | "observed") => `${id} ${field} is blank; write the effect in words`;
const NO_REPLACE = (id: string) =>
  `${id} already has an observed effect; update_task cannot replace it (reopen_task, then close_task with the new observed)`;

type RawTask = Record<string, unknown> & { id: string; status: string };

describe("T-359 blank and overwritten effects are refused", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "ob-t359-"));
    cpSync(fixturesDir, root, { recursive: true });
    cpSync(stateFixture, join(root, STATE));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
  });

  const text = (): string => readFileSync(join(root, STATE), "utf-8");
  const raw = (): { revision: number; tasks: RawTask[] } => JSON.parse(text());
  const task = (id: string): RawTask | undefined => raw().tasks.find((t) => t.id === id);
  const write = (ops: unknown[]): WriteResult =>
    applyStateOps(root, { session: SESSION, expected_revision: raw().revision, ops, dry_run: false, session_uuid: UUID });
  /** A write that must be refused with exactly this text, leaving the file byte for byte. */
  const refused = (ops: unknown[], error: string): void => {
    const before = text();
    const r = write(ops);
    expect(r.ok, JSON.stringify(ops)).toBe(false);
    expect(r.error).toBe(error);
    expect(text()).toBe(before);
  };

  it("G1 update_task: a blank predicted is refused, for every kind of blank", () => {
    for (const b of BLANKS) refused([{ op: "update_task", id: "T-008", predicted: b }], `ops[0] (update_task): ${BLANK("T-008", "predicted")}`);
    expect("predicted" in task("T-008")!).toBe(false);
  });

  it("G2 update_task: a blank observed is refused on a task that has predicted", () => {
    expect(write([{ op: "update_task", id: "T-008", predicted: PRED }]).ok).toBe(true);
    for (const b of BLANKS) refused([{ op: "update_task", id: "T-008", observed: b }], `ops[0] (update_task): ${BLANK("T-008", "observed")}`);
    expect("observed" in task("T-008")!).toBe(false);
  });

  it("G3 close_task: a blank observed does not meet the close rule, and the task stays open", () => {
    expect(write([{ op: "update_task", id: "T-008", predicted: PRED }]).ok).toBe(true);
    for (const b of BLANKS) refused([{ op: "close_task", id: "T-008", observed: b }], `ops[0] (close_task): ${BLANK("T-008", "observed")}`);
    expect(task("T-008")!.status).toBe("open");
  });

  it("G4 open_task: a blank predicted is refused and no task is created", () => {
    for (const b of BLANKS) {
      refused([{ op: "open_task", id: "T-900", title: "x", priority: "P2", predicted: b }], `ops[0] (open_task): ${BLANK("T-900", "predicted")}`);
    }
    expect(task("T-900")).toBeUndefined();
  });

  it("G5 update_task cannot replace an observed already set; the first one stays", () => {
    expect(write([{ op: "update_task", id: "T-008", predicted: PRED }, { op: "update_task", id: "T-008", observed: OBS }]).ok).toBe(true);
    refused([{ op: "update_task", id: "T-008", observed: OBS2 }], `ops[0] (update_task): ${NO_REPLACE("T-008")}`);
    refused([{ op: "update_task", id: "T-008", observed: OBS }], `ops[0] (update_task): ${NO_REPLACE("T-008")}`);
    expect(task("T-008")!.observed).toBe(OBS);
  });

  it("G6 the same holds inside one batch, and after reopen_task; there close_task records the new observed", () => {
    refused(
      [{ op: "update_task", id: "T-008", predicted: PRED, observed: OBS }, { op: "update_task", id: "T-008", observed: OBS2 }],
      `ops[1] (update_task): ${NO_REPLACE("T-008")}`,
    );
    expect(write([{ op: "update_task", id: "T-008", predicted: PRED }, { op: "close_task", id: "T-008", observed: OBS }]).ok).toBe(true);
    expect(write([{ op: "reopen_task", id: "T-008", note: "regressed" }]).ok).toBe(true);
    refused([{ op: "update_task", id: "T-008", observed: OBS2 }], `ops[0] (update_task): ${NO_REPLACE("T-008")}`);
    const r = write([{ op: "close_task", id: "T-008", observed: OBS2 }]);
    expect(r.ok).toBe(true);
    expect(task("T-008")!.observed).toBe(OBS2);
  });

  it("G7 a first observed with text around it is accepted as written (only an all-blank value is refused)", () => {
    const padded = `  ${OBS}  `;
    expect(write([{ op: "update_task", id: "T-008", predicted: PRED, observed: padded }]).ok).toBe(true);
    expect(task("T-008")!.observed).toBe(padded);
  });

  it("G8 the ob_state description names both new rules", () => {
    const server = readFileSync(join(import.meta.dirname, "../../src/server.ts"), "utf-8");
    const line = server.split("\n").find((l) => l.includes("Write .agents/state.json through typed operations"));
    expect(line).toContain("a blank (whitespace-only) predicted or observed is refused, and update_task cannot replace an observed already set (T-359)");
  });
});
