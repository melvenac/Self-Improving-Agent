<!-- generated from .agents/state.json rev 671 by open-brain v0.45.0 — do not edit; change state via ob_state -->

# Next Session Handoff

## planner [sia-planner] _(written session 181)_

### Pick up here

T-361 (P2, SIA under Grok Build) is BRIEFED and waiting on Step 0. Brief: docs/loops/t361-brief.md at master eaf8a0d3 (#1189), base 846c5eb2, every prediction UNSIMULATED. Step 0 is a MEASURE run (probe hook in ~/.grok/hooks, one fresh Grok Build TUI session, reply `STEP0 t361 A|B|C`); the BUILD (QA PC CC one-off, run type BUILD-verbatim; first live check of F5-F7 effort/TIME/HARNESS) launches only on outcome A. Aaron 12-10 (popups): clark runs Step 0; keep SessionEnd proof removal. clark put Step 0 on hold (Greg on the QA PC console); Atlas RULED a desktop measure counts (the 12-05 probe ran on the desktop), conditions: record grok --version on both machines, start in a VS Code terminal not SSH, ask Aaron to start the session if screen driving cannot. STATUS 12-15: clark placed C:/Users/melve/.grok/hooks/t361-probe.mjs + .json on the DESKTOP, but %TEMP%/t361-probe does not exist, so no Grok session has started; Atlas told Aaron: open a VS Code terminal, run `grok`, quit after startup, tell clark. On clark's STEP0 reply: rule A/B/C from the brief's outcome rules, then send the BUILD launch line (run type + estimate, no effort text; briefs.md). Also done this session: D-172 S1 audit hunks A, C-E, G-H, J-M merged in #1187 (CLAUDE.md no longer says 'You are Forge'); clark holds hunks B, F, I and authority conflicts 8-10 for Aaron. T-360 still owes ONE fresh-machine check (Micro 7010 or QA PC Members install: setup.mjs registers open-brain as build-proxy.js and the next session shows it connected); close with observed saying the desktop half was checked READ-ONLY. HUB ROOM 'SIA Grok Build' k578j3a9m1nmacxfn9tw4rcvkd8khycc (HUB_URL http://100.124.212.87:4000, hub-talk --as atlas --session <id>); no listener running; run --inbox at start (cursor 11).

### Watch out

- Use `predicted` on a task when its change claims an effect; such a task cannot close without `observed`. T-359 is live: update_task refuses a second observed, so set T-360's observed only once the fresh-machine check is seen.
- relay-check.mjs matches typed text only; popup (AskUserQuestion) answers need the grep of '"answers":{...}' in clark's transcripts (stored knowledge 944).
- Do NOT re-run scripts/setup.mjs on the desktop as a live check: it also runs npm install/build and rewrites hooks. Check the registration plan read-only by importing setup-hooks.mjs (knowledge 1053).
- A build brief that adds a test file must stage it (git add -N) before its full-suite step, or s4-guards D1b goes red. A new test importing a scripts/*.mjs needs the @ts-expect-error line setup-hooks.test.ts uses (TS7016 under tsconfig.tests.json).
- Live checks still owed: T-348 (needs a start that lists a read owed), T-339 (next Beam skills-audit). Herald and Beam first-greeting reports not yet read. Review tasks T-345..T-355 still open.
- open-brain/tests/trigger/no-network.test.ts:142 still says 'the arm is ON in the shipped policy'; stale after #1175, harmless.
- T-046 is listed MAYBE SHIPPED but is a recurrence guard for an upstream defect (s168 note); do not close it on the commit mentions.
- T-358 review notes N2 (no size cap) and N3 (three test gaps) are not fixed and have no task.
- Grok double hook firing: Grok's docs (10-hooks.md:177, read by Atlas) run Cursor-format ~/.cursor/hooks.json entries only with [features] cursor_hook_entries on, off by default, so SessionStart is predicted to fire once. Unmeasured until Step 0; change no [compat.cursor] setting before it.
- The T-361 probe hook files sit in the DESKTOP's ~/.grok/hooks (t361-probe.mjs/.json) since ~12-10: every Grok Build session there fires them and writes %TEMP%/t361-probe/*.json. clark removes them after Step 0; if Step 0 is abandoned, make sure they are removed.
- T-361 brief open points (subagent draft, Atlas spot-checked the two doc claims only): Grok session-id format unknown (UUID-only readers may ignore it; Step 0 'ids' row); e2e rows copy node.exe (noexec tmp on Linux CI); mutant m7 worth a SIM before the BUILD.
- Model test (Aaron 12-10, 'Same task, both models'): after T-361 ships, one small already-ruled SIA task built twice in separate branches (Grok 4.7 vs Google's newest, e.g. gemini-4-carbon, under Grok Build), QA judges both on the same checks. Atlas picks the task.
- The Write tool turns a literal backslash-u escape (backslash u2014) in drafted code into the real character; check escapes after every Write of code text (knowledge 1051).
- Atlas tools that misled in s181: impact-names.sh reports MISSING for symbols outside open-brain/src (git grep scripts/ instead); tree-sync.sh refuses while an untracked brief sits in docs/ (move it aside, sync, move back); docs-pr.sh takes files, not a directory; hub-talk --list lists peers with their rooms, not rooms by name; pr-status.sh takes --wait BEFORE the PR number; records-pr.sh takes <branch> <msgfile> [extra paths]; ob_state add_decision takes title/date/note; a planner set_handoff needs loop_state.
- Session_180.md was taken by a session that wrote nothing to the record (this session is 181): check whether another Atlas window ran.
- Still owed from s179: T-357 runs 11-30, 12-07, 12-14; after the Micro 7010 move confirm ~/.claude.json registers open-brain, clark's Clark-ctx-metrics-weekly task exists, and the knowledge DB path is intact.
- After a compaction, rebuild a handoff from the previous handoff in state.json, not from the summary (s181 lost five s179 watch-outs that way once; knowledge 1055).

### Open questions

- T-361 Step 0: has Aaron started the Grok Build session on the desktop (or will clark run it on the QA PC once Greg is off)? Nothing ran as of 12-15.

### Loop state

**Open PRs:** _None._

**SHA frozen for QA:** _None._

**Questions pending for Aaron:** 
- T-361 Step 0: start one Grok Build session in a VS Code terminal on the desktop (probe hook is in place), then tell clark.
- Fresh-machine T-360 check on the Micro 7010 or the QA PC Members install.

**Rulings made mid-loop:** 
- D-172: S1 audit hunks A, C-E, G-H, J-M merged in #1187 on Aaron's popup picks.
- T-361 brief landed (#1189, eaf8a0d3); Aaron: clark runs Step 0, keep SessionEnd removal, model test = same task on both models after T-361 ships.
- Atlas: a desktop Step 0 measure counts (12-05 probe ran there); record grok --version on both machines.

## developer [sia-builder] _(written session 156)_

### Pick up here

Builder seat (Claude Code, sia-builder checkout on the QA PC), rolled at Aaron's word. Nothing is uncommitted or unpushed. Since the last handoff: T-219 (PR #262, merged), T-220 (PR #266, merged), T-164 port (PR #270, loop/t164-port fbf94ae6, last seen BLOCKED pending its push-run re-run) and T-211 (PR #272, loop/t211-standing-cron 9f6fcea4, stacked on T-164, last seen CLEAN) are delivered and frozen for QA; I merged none of them. Earlier: slice four step 2 (loop/15-slice-4-step2, final 1311c2a7), T-217/T-218 (#256), T-216, T-214. No assignment is open: the next work is a dispatch from atlas-sia (plain name, no [ref]; Relay is relay-a2a; clark is the fallback). Handoffs: docs/loops/t164-port-developer-handoff.md, t211-developer-handoff.md, t219-developer-handoff.md, t220-developer-handoff.md, loop-15-slice-4-step2-developer-handoff.md (r1 to r5), t217-t218-developer-handoff.md. SIA master has ruleset 24343321: PR plus the CI test required.

### Watch out

- T-221: a push run and its PR run share a concurrency group, so the push run's `test` is cancelled and the PR reads BLOCKED until the planner re-runs it. Report it; never push empty commits.
- The record already holds TWO uuids under session 156 (mine, and the planner's 83f0e630), so the number I took collided. Re-read the record's last n after a fetch immediately before any write; T-164's port (PR #270) is the fix, once merged.
- NEVER run the full vitest suite on the QA PC (free RAM 1.2 to 1.9 GB, shared with Chisel; Claude Code killed a queued full run). Single files, one at a time; mutants sequentially; QA runs the full suite on Plumb. Heavy runs need Aaron's approval or a 'MANUAL MODE -> sia-builder: <action> (<why>)' line to clark.
- The Bash tool mangles git ref:path (MSYS) and node cannot read /tmp from it: use PowerShell, MSYS_NO_PATHCONV=1, or the scratchpad. A heredoc with a nested EOF aborts the whole command: use the Write tool for files.
- A diff-based guard scanning from a fixed base reads master's LATER docs and fails on the merge ref (PR #254). Give each guard only its row's paths from one table (SCOPES), and test on a scratch merge into current origin/master. git diff never sees an untracked file.
- Redaction has two layers (JevTransport's error text and each record writer); a mutant on one is hidden by the other, so test each layer directly with a hostile echoing fake, a planted-canary scan, and a global fetch that throws.
- Red-first for a group that adds source: copy src to the scratchpad, commit the tests, git checkout HEAD -- open-brain/src and git clean -fdq open-brain/src, run red, copy src back, run green. Capture a mutant with Edit, git diff > file, git checkout open-brain/src; every mutant must pass tsc --noEmit.
- Adding lines to .claude/commands/start.md needs the same lines in project-template/.claude/commands/start.md and either in the Cursor copy or listed under claude_only in docs/loops/cursor-start-differences.json (the cursor-start-parity check waives only exact lines).
- S4-4b independence stays disclosed four/four (#182, #187, #195, #209 read some code first; #165, #227, #220, #218 did not).

### Open questions

- Whether PR #270 (T-164) and #272 (T-211) pass QA and merge, and when the planner writes its own AGENT.local.md standing-cron keys after T-211 merges: not known from this seat.
- Step 4 of slice four (the QA live calls) and the close-out belong to the QA seat; regenerate tables with `harness closeout-tables` (T-220 is merged).

## developer [sia-forge] _(written session 151)_

### Pick up here

Forge (Claude Code, checkout sia-forge) is MOVING to the QA PC; the hub enrollment (forge.key) happens there and Aaron runs it. EVERYTHING IS PUSHED AND READ BACK, no branch is local-only that is mine. State of the work: C r4 (T-155) is on loop/15-slice-3-candidate-c at 0dc20ff with 7 loop/15-slice-3-candidate-c-r4-mut-* branches, docs/loops/loop-15-slice-3-c-r4-developer-handoff.md; T-198 r2 is on loop/t198-presence at a40fc77 with 5 loop/t198-presence-r2-mut-* branches, docs/loops/t198-r2-developer-handoff.md (QA 230 pending); T-199 is on loop/t199-missing-handoff at 621d49e with 6 mut branches, docs/loops/t199-developer-handoff.md, and its planner.md commit 58aad85 is a ROLE FILE that merges only on Aaron's word; T-203 (closes G-049) is on loop/t203-seat-by-checkout at a5a1206 with 6 loop/t203-seat-by-checkout-mut-* branches, built ON t198, docs/loops/t203-developer-handoff.md; merge order t198, then #220, then T-203. NEXT for the next Forge session: T-204 (P1, the QA PC compute lease, brief on origin/docs/session-150-c until PR #221 merges): plan per row to the planner BEFORE code, and the plan must include the re-copy step for docs/loops/qa-queue.ps1 on the QA machines, written for Aaron to run. Every branch above has a handoff file that states, per row, which red is a true base red and which is mutant-only.

### Watch out

- git show ref:path is MANGLED by MSYS in the Bash tool (becomes a backslash path); use PowerShell for ref:path reads, or git -C with plumbing.
- A node child_process.spawnSync of npx.cmd returns status null on this machine and a mutant run reported null for every mutant; call process.execPath on node_modules/typescript/bin/tsc and node_modules/vitest/vitest.mjs directly and REFUSE a null status. A mutant that fails tsc is not a mutant (mutant a of T-203 needed two rewrites).
- The full suite on this desktop is load-noisy: exit 1 with 0 failed tests happens (a vitest-worker 'Timeout calling onTaskUpdate' error, the G-042 shape), and 5000 ms timeouts hit different files on different runs. Known failures: qa104-a9-probe2 R72 (EPERM symlink), state-schema T-171 r3b (moving origin/master). Report every run separately with its exit code and failing tests, and re-run a file alone before attributing a failure; do not call a load failure clean or caused.
- Python on Windows rewrote a UTF-8 file with the wrong codec and CRLF endings (git file said 'data'); do not edit source with Python. Use the Edit tool, or node with explicit utf8. A node -e heredoc turns backslash-n in a template literal into a real newline; prefer the Edit tool for anything with escapes.
- The auto-mode classifier DENIED the hub enrollment (--init-key --invite) as Secret-Store Writes and a detached ( ... ) & subshell as Unauthorized Persistence. Do not retry or route around either; run a background command with run_in_background and no subshell. The enrollment belongs to Aaron in his own window, on the QA PC. The one-time code Aaron pasted into the earlier window is in that transcript (expires 24 h); treat it as exposed.
- An identity is not a seat: sia-builder and sia-infra AGENT.local.md say Forge / developer, which is why T-203 exists (the seat file is the single map, keyed by checkout basename). Do NOT edit another seat's untracked AGENT.local.md; each seat fixes its own once T-203 merges. The .git of this desktop is SHARED by every seat worktree: local branches of other seats (t194, t200, t164) are visible here and are not mine to push; push clearance is per branch.
- A developer never runs CI (D-061), no push without the planner's clearance for those branches, no PR unless told, and every push is read back with git ls-remote. Aaron speaks only to the planner (D-038).

### Open questions

- T-203 set seats.forge.cursor to false in hub-partner-seats.json (the forge seat is Claude Code now); the planner accepted it (it is true now).
- Session number 151 is used for this record write (the record's last session is 150 and this worktree's local counter would collide, T-164); the planner accepted it.
- T-163's /sync check (no close-out removes another seat's uuid) was not verified; T-199's note asked for it to be reconciled when T-199 lands.

## qa [legacy] _(written session 75)_

### Pick up here

THIS IS THE QA SEAT'S HANDOFF for Loop 16, the G-039 recall trigger, ACCEPTED at 5351270 and released as v0.44.0. Read the planner's close-out at docs/loops/loop-16-closeout.md for the loop's disposition; the four QA reports are in #85 (75e307d) — report 1 at a13f3c5 with its correction at ef79340, report 2 at c1b977a, report 3 at 87b4cef, report 4 at 31fec1a. Seats roll after every complete loop, so the next QA session is a FRESH one for whatever the planner briefs — Loop 15 slice three per D-023, whose mandatory first repair is G-045. Its first act is the same as this seat's was: write docs/loops/loop-<N>-qa-criteria.md from the brief's rows BEFORE any candidate exists, in the shape of loop-16-qa-criteria.md at 75f05eb, every pass clause derived from the brief's words, anything added marked [mine] and returned to the planner in a numbered section rather than applied. Nine criteria commits this loop and not one of them moved while a candidate was under evaluation; that is the property worth keeping. The probe shapes are in report 1 §10, report 2 §14 and report 3 §10 and are rerunnable from the descriptions — the scripts were scratchpad-only and are not tracked. Evaluate in ~/Worktrees/sia-qa; the tree carries its own .gitnexus/ index so /sync runs 0 skipped. TWO GAPS THIS SEAT FOUND ARE UNWRITTEN AND ARE IN V-071 AND THE OPEN QUESTIONS BELOW, because writing them would have reused two closed gap ids.

### Watch out

- CLOSED GAP IDS ARE HANDED BACK BY THE NEXT add_gap. At rev 60 a dry run assigned G-046 and G-047 — ids closed at rev 59 whose OLD meanings are cited in ten tracked files, including .claude/commands/end.md, which explains the per-seat handoff by citing G-046. Done-task retention now protects ids the tree cites (it KEPT T-157 in this very write, with a NOTE); gaps have no such guard, and the gap failure is worse: an evicted task id goes DANGLING and announces itself, while a reused gap id points at something WRONG and does not. DRY RUN EVERY add_gap AND CHECK THE ASSIGNED ID AGAINST `git grep` BEFORE THE REAL CALL.
- ob_stats SHOWING `hook: 1` IS NOT EVIDENCE THE SERVER KNOWS ABOUT THE TRIGGER. That census is a GROUP BY over recall_log values, so a stale build prints it from data alone. The three fire counts from trigger_fires are the discriminator, and the planner's check was worded to require them — one word looser and a pre-0.44.0 server would have been declared current.
- A QUOTING LAYER BETWEEN YOU AND THE ARTIFACT EDITS THE CONTENT AND REPORTS SUCCESS. Four instances this session: a heredoc'd backslash became a real newline inside a TypeScript string literal (syntax-broken mutant, all twelve tests red, looks exactly like the result you wanted); a heredoc'd regex never compiled so a fixture was never modified and the test passed against it — which read as A FALSE ACCUSATION against a working guard; a backticked word in a hub message was executed as a command substitution and the clause arrived missing its subject; and json.dumps without ensure_ascii=False escaped every em-dash in Aaron's settings.json. WRITE EVERY SCRIPT AND EVERY MESSAGE TO A FILE, including one-liners, and have mutation scripts ASSERT THE EDIT LANDED before running anything.
- tsc --noEmit ON EVERY MUTANT, BEFORE COUNTING IT. Three mutants this session were type-invalid and proved nothing while looking red or green as convenient — TS2349 from calling an object instead of its method, and an invented field that fell back to the real one at run time. A mutant that breaks syntax or types is not a mutant.
- A FIXTURE CAN FAIL IN THE FLATTERING DIRECTION, and that is harder to see than a vacuous one because it looks like rigour. My first A1 decoy carried all three query terms in one short sentence and beat entry 299; the developer's rank-9 fixture gave every decoy a length advantage. Both exaggerated the defect. Measure your fixture's shape — decoy lengths against the target's — and report the range.
- THE DERIVATION READS ELEMENTS, NOT WORDS. `zzqqxxyy 2>&1 | tail -3; echo $?` derives all three terms and injects, because the recogniser sees a trimmer pipeline and a $? read. You cannot produce a SILENT fire with nonsense command text; use a three-document store, where bm25's IDF collapses and nothing clears the floor.
- EVERY ROW YOU RUN, RUNS ON THIS MACHINE. CI is the second machine and it found two faults in one file the first time it looked, both of which passed every local run including three full suites. Cite a CI run id as evidence, and treat an empty statusCheckRollup as PRE-REGISTRATION and not a pass — mine was genuinely empty for ~3.5 minutes after the push before the run appeared.
- NOTHING IS PUSHED FROM THIS SEAT. The planner pushes QA branches by the SHA this seat reports, on Aaron's word for that push. Every push names a BRANCH TIP, never an interior commit — a report correction is auditable only if the thing it corrects travels with it.
- REGISTERING THE HOOK IN ~/.claude/settings.json IS MACHINE-WIDE, not QA-tree-wide: two of the ten fire rows from the A7 probe carry other seats' session uuids. Aaron's word is for THAT ACT AT THAT SHA and does not carry forward. Back up first, hash before and after, and verify the restore BY BYTES — 'PostToolUse is [] again' is a semantic restore, not a restore.

### Open questions

- WHERE DOES A CLAUDE CODE SESSION'S TRANSCRIPT ACTUALLY LIVE? Not at ~/.claude/projects/<slug>/<uuid>.jsonl for this session — three .jsonl files there, none this uuid, none holding the probe string; a recursive search found it only in open-brain/knowledge-v2.db-wal, the trigger's own fire row. Until that is answered, no criteria row can evidence that the host DELIVERED a hook's additionalContext to the model, only that the hook emitted it. A7 was scored on the fire rows for exactly this reason. UNWRITTEN AS A GAP because the id would have collided.
- DOES A SEAT APPLY WHAT THE TRIGGER SURFACES? Unchanged and unmeasured, and the loop's own premise was demonstrated against it while the candidate was being built — the developer piped to tail and read tail's exit code while measuring A10, against a store containing entry 299, with the hook built and not registered. A trigger built and not registered is exactly as useful as no trigger.
- IS THE RANKING GAP (R26) WORSE THAN THE LIVE STORE SUGGESTS? Entry 299 ranks first on the real 599-entry store only because five entries there carry all three derived terms — a thin field. Against ten same-topic competitors it ranks 4th (developer, comparable length) or 3rd (mine). The key-weight table is in the close-out as evidence; the loop that owns ranking chooses.
- IS G-042 ANYTHING BUT THIS MACHINE? Eight sightings, one machine, and now three clean full runs in a row in the QA tree at rising counts (1021, 1027, 1031). CI has never shown the worker-heartbeat signature — but CI has now shown two OTHER load-dependent faults in the same file, which is the first evidence that the QA tree is a fast machine rather than a representative one. UNWRITTEN AS A GAP because the id would have collided.

_10 older handoff(s), superseded within their seat and checkout, are in state.json and not rendered here._

## Last session

Session 181 — 2026-12-21 — planner [sia-planner] — `51183db4-ea5a-495a-b089-acf0fd9992e7` (14 writing session(s) in the record)
