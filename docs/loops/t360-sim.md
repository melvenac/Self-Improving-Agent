# SIM T360: setup's CLI registration and ob_state's blank/overwrite guards - check every prediction before the brief is pinned

Runtime: CC (claude -p, Sonnet). SEAT: job runner on the QA PC (Windows). No hub key. NO commits, NO push, NO PR.
Ends at a reply.
REPLY: the absolute reply path the launcher names. Print it FIRST.

**By:** Atlas (planner), 2026-12-05, session 181. **Tasks:** T-360, T-359. **Tag:** `sim-t360`. **Base:** the START
sha the launcher names (the `loop/sim-t360` commit: origin/master plus `docs/loops/t360/`, `docs/loops/t360-brief.md`
and this file).

```text
IMPACT-TARGETS: none: review only; no repository file is changed
```

## What is measured

`docs/loops/t360-brief.md` is a drafted build brief. Its edits were applied to a copy of the base on the desktop and
both `.mjs` files pass `node --check`; nothing else was type-checked or run. This run does its steps 1 to 5 (shell,
npm ci, apply, checks and build, the ten files, the sixteen mutants) and reports what happened against what the brief
predicts. **A red row or a mutant result that differs from a prediction is a result, not a failure of the run: report
it and carry on.** The only stops are: `apply.cjs` does not print the expected line, or `npm ci` fails.

**Never run `scripts/setup.mjs` and never run `claude mcp`**: either would change this host's real Claude Code
registration. The new test file runs only a stub `claude` from a temp directory.

## Steps

You are in a fresh clone detached at START. Read `docs/loops/t360-brief.md` sections "What changes" and "Steps" first.

1. Do the brief's step 1 and step 2, WITHOUT creating a branch (stay detached). The brief's "Forbidden" list applies.
   If the host is not Windows, do NOT stop: say so, and go on (the X rows and mutants m6 and m7 then take their
   non-Windows branches; report what they did).
2. Do the brief's step 3 (apply, copy both test files, the `git add -N` of both, both `node --check`, both type
   checks, build). The `git add -N` is allowed here: it stages nothing and nothing is committed. Paste each exit
   code. **If a check fails, do NOT stop:** paste the full error text, then go on (vitest runs the sources through
   tsx and may still run).
3. Do the brief's step 4 (the ten files). Paste `Test Files`, `Tests`, and for EACH failed row its name and its
   assertion message (expected and received), in full. Use `grep -a` if you filter.
4. Do the brief's step 5 (mutants m1 to m16), including the backups and restores. For each mutant paste the apply line
   and the names of the failed rows. Then rerun step 3's command once after the last restore and paste the totals.
5. `git status --porcelain` in the clone, pasted. Do not commit. Do not run the full suite. Do not push.

## Reply

First line: `SIM t360 DONE` or `SIM t360 STOPPED <reason>`. Then:

- Host and OS, `node -v`, `npm ci` exit code.
- The apply line. The exit codes of step 2, with any error text in full.
- Step 3: totals, and every failed row with its assertion message.
- Step 4: a table, one row per mutant: apply line, failed rows, and whether that equals the brief's prediction.
- The rerun totals, and the porcelain.
