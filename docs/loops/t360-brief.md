# T360: setup registers open-brain with Claude Code through the CLI, as build-proxy.js; ob_state refuses blank and overwritten effects (T-360, T-359)

Runtime: CC (claude -p, Opus)
SEAT: job runner on the QA PC (Windows), NOT the desktop, NOT a Linux host (the rows that matter spawn a `.cmd` shim
through cmd.exe). No hub key. Code. Ends at READY with a PR; no merge.
REPLY: the absolute reply path the launcher names. Print it FIRST.

**By:** Atlas (planner), 2026-12-05, session 181. **Tasks:** T-360 (P1), T-359 (P3, batched as its note asks).
**Tag:** `t360`. **Size:** SMALL (five source files, two new test files). **Base:** the START sha the launcher names (a
master that contains this brief; drafted against `6fc8de1c31c055983c6578690bb805467c05df1f`). **Authority:** T-360's
ruling is Atlas's (s179, in its note), amended 2026-12-05 by Aaron in Atlas's window (AskUserQuestion: register
`build-proxy.js`, not `server.js`). T-359: Aaron 11-30, typed (in its note). Merge on Atlas's QA ACCEPT and Aaron's word
(`scripts/setup.mjs` registers MCP servers, so it is not a tests-only PR). No auth, deps, workflows or hooks.

```text
IMPACT-TARGETS: registerMcpServer editEffect applyOne
```

New in `scripts/setup-hooks.mjs`, so not in the line above (none exists at the base): `CLAUDE_MCP_NAME`,
`CLAUDE_MCP_STALE`, `readUserMcpServers`, `isNodeCommand`, `claudeMcpPlan`, `winArg`, `claudeCommandLine`,
`runClaude`. New in `state-writer.ts`: `blankEffect`. `withCursorMcp` and every other Cursor function are not edited.

## Why

**T-360.** `scripts/setup.mjs` `registerMcpServer` (base lines 106-140) writes open-brain into `~/.claude/.mcp.json`.
Claude Code reads user-scope MCP servers from `~/.claude.json` and reads a `.mcp.json` only at a project root, so on
every fresh install open-brain never connected. Found 11-30 on the QA PC Members install (seat grumpy); grumpy worked
around it with `claude mcp add --scope user open-brain -- node <SIA>/open-brain/build/server.js`. The desktop never
showed the defect because its `~/.claude.json` already held a hand-made entry. `README.md:65` gives the same wrong
path.

The desktop's entry has run `build/build-proxy.js` since T-315 S2 (Aaron, 10-23): the proxy runs `build/server.js` as a
child and moves to a rebuilt build on the next call, so no `/mcp` reconnect is needed. Registering `server.js` would give
fresh installs the old behaviour and, on a re-run, replace the desktop's proxy entry. Aaron chose `build-proxy.js`
(12-05).

Setup must not write `~/.claude.json` itself: a running Claude Code rewrites that file, so a direct write races it. It
READS the file (as `/sync`'s `mcp-command-paths` check does, `checks.ts` ~1104) and registers through the `claude` CLI.

**T-359** (T-358 review notes N1 and N5). `predicted` and `observed` are `z.string().min(1)`, so `"  "` passes, and a
blank `observed` meets close_task's "observed required" rule. And `update_task` can overwrite an `observed` that is
already set, which loses the recorded result.

## What changes

`docs/loops/t360/edits.txt`, 9 edits in 5 files, plus two test files copied in. No new dependency, no hook, no
settings, no `package.json`, no `CHANGELOG.md` (the planner's at release), no schema change, no `.agents/` change.

**T-360**

1. **`scripts/setup-hooks.mjs`:** `import { spawnSync } from 'node:child_process';` and, after
   `copyCursorSlashCommands`, eight pure or thin additions:
   - `readUserMcpServers(claudeJsonPath)`: `{ ok: true, servers }` from the file's top-level `mcpServers` (a project's
     `mcpServers` is not user scope and is not read); an absent file is `{ ok: true, servers: {} }`; a file that is not
     JSON is `{ ok: false, error: "<path> is not valid JSON (<first line>)" }`. Never writes.
   - `claudeMcpPlan(servers, proxyPath)` returns `{ calls, notes }`, the `claude` argv lists to run, in order:
     a user-scope `open-brain-knowledge` is removed first (`mcp remove open-brain-knowledge --scope user`); `open-brain`
     absent: `mcp add --scope user open-brain -- node <proxyPath>`; present with a Node command (bare `node`, or an
     absolute path ending `node`/`node.exe`, kept) and exactly one arg equal to `proxyPath` with slashes and case
     ignored (the file's existing `norm`): no call; present with anything else: `mcp remove open-brain --scope user`,
     then the add.
   - `runClaude(argv, env = process.env)`: on Windows `claude` is an npm `.cmd` shim, which Node spawns only through a
     shell (EINVAL since Node 20.12), so it runs `claudeCommandLine(argv)` with `shell: true`; elsewhere
     `spawnSync('claude', argv)` with no shell. Returns `{ ok, status, out }`; `ok` is exit 0 with no spawn error.
   - `claudeCommandLine(argv)`: `claude` plus the args, each quoted for cmd.exe when it holds a space or one of
     `&|<>^()`. Also used for the "run it by hand" messages.
2. **`scripts/setup.mjs`:** the import gains the four functions. `registerMcpServer` is replaced: it reads
   `~/.claude.json`, plans with `path.join(OPEN_BRAIN_DIR, 'build', 'build-proxy.js')`, and:
   - the file is not JSON: FAIL, naming the file and the command to run after fixing it; `hadFailure`.
   - no calls: SKIP, `open-brain already registered at user scope \u2014 skipped`.
   - `claude --version` fails (no CLI on PATH): FAIL, `claude CLI not found on PATH, so open-brain is NOT registered.
     Run: <commands>`; `hadFailure`. No file is written.
   - otherwise each call in order; the first that fails is a FAIL naming it, its exit code, its first output line and
     the commands still to run by hand; `hadFailure`. All succeed: one OK line per note.

   `~/.claude/.mcp.json` is no longer written, and an existing one is left alone. **The base's line
   `  // Remove stale knowledge-mcp entry if present` is kept, text unchanged** (now above the plan call):
   `.agents/retirements.json` R-006 pins its hash in this file, and dropping it turns `retirements-live` red.
3. **`README.md` step 1:** the `.mcp.json` JSON block is replaced by the `claude mcp add --scope user open-brain -- node
   "<path-to-repo>/open-brain/build/build-proxy.js"` command and one sentence on what `build-proxy.js` does.

**T-359**

4. **`state-writer.ts`:** a new `blankEffect(id, field)` returns `<id> <field> is blank; write the effect in words`.
   `editEffect` checks, before its T-358 rules, that a given `predicted` and a given `observed` are not blank once
   trimmed. After the "prediction cannot change" rule (so T-358 E6 keeps its text), a new rule: not closing, `observed`
   given, and the task already has one: refused, `<id> already has an observed effect; update_task cannot replace it
   (reopen_task, then close_task with the new observed)`. `close_task` may still record a new `observed` (T-358 E17).
   `open_task` refuses a blank `predicted` with the same `blankEffect` text, after its `supersedes` check.
   A value with text around it is stored as given (no trimming on write).
5. **`server.ts`, the `ob_state` description:** one clause before "each is printed with its size":
   `a blank (whitespace-only) predicted or observed is refused, and update_task cannot replace an observed already set (T-359)`.

### What does not change (read at the base)

- **Cursor.** `registerCursorMcp` and `withCursorMcp` (`~/.cursor/mcp.json`, `server.js`, absolute Node) are untouched.
- **`/sync`.** `checkMcpCommandPaths` already reads user scope from `~/.claude.json` and does not expect
  `~/.claude/.mcp.json`; `checks.ts` is not edited.
- **The schema.** `TaskSchema` and `OpSchema` keep `min(1)`; `opShape` text is unchanged, so T-271 A6 and T-358 E15
  are unchanged. The blank rule lives in the writer, as T-358's rules do.
- **Retirements.** Besides the kept line above, no added line matches a retired pattern (all eleven patterns run over
  every new-side line of `edits.txt` on the desktop, plain node: the only hit is the kept line, whose trimmed text and
  so hash are unchanged).

### Not in this brief

- T-358 review N2 (no size cap on the fields) and N3 (three test gaps).
- A project-scope or local-scope `open-brain` (in a project's `.mcp.json` or `projects` in `~/.claude.json`). Setup
  registers user scope only and reports nothing about the others.

## Existing tests that pin this behaviour (planner read at `6fc8de1c31c055983c6578690bb805467c05df1f`; SIM sim-t360 on the QA PC at `2992e8af`: the ten files 158 passed, 0 failed; all 16 mutants red on exactly the predicted rows. Its one miss, TS7016 on the new file's import under `tsconfig.tests.json`, is fixed here with the `@ts-expect-error` line `tests/setup-hooks.test.ts` uses)

| file / row | verdict |
|---|---|
| `tests/shared/t358-predicted-observed.test.ts` E1-E18 | stay green. E6's second refusal (predicted with observed, on a task with observed) meets the T-358 rule first, so its text is unchanged; E17's close after reopen gives a new observed with `closing` true, so the new rule does not apply; E18's three `toContain` substrings are not edited |
| `tests/shared/t271-op-refusals.test.ts` A6, A10 | stay green: no op shape changes; A10 is `toContain` on text not edited |
| `tests/shared/op-shape.test.ts`, `tests/shared/state-writer.test.ts` (RG4 is `toContain`) | stay green |
| `tests/setup-hooks.test.ts`, `tests/setup-repo-root.test.ts`, `tests/setup-cursor-commands.test.ts` | stay green: no existing export is edited |
| `tests/t284-commit-msg-hook.test.ts` S4 (strings in `setup.mjs`) | stays green: the `core.hooksPath` code is not edited |
| `tests/pipelines/sync/retirements-live.test.ts` | stays green: R-006's `setup.mjs` line is kept (see above); `setup-hooks.mjs`'s pinned line 95 is not edited |
| `tests/harness/s4-guards.test.ts` | stays green: no `skip`, `skipIf`, `runIf` or `todo`; both new files are intent-to-add (`git add -N`) in step 3, before step 4 runs it |

New rows. `open-brain/tests/t360-claude-mcp.test.ts` (beside `setup-hooks.test.ts`; fixture files and a stub `claude`
only, the child's PATH is the stub directory alone, so no row can reach the real CLI or `~/.claude.json`):

- **C1** open-brain absent (`{}`, `null`, other servers only): one add, as `node <build-proxy.js>`, with its note.
- **C2** registered at this path with other slashes and case: no call, "already registered".
- **C3** an absolute Node command (`node.exe`, `/usr/local/bin/node`) is kept: no call.
- **C4** the old `build/server.js`: remove, then add, with the exact note.
- **C5** `open-brain-knowledge` is removed first; alone when open-brain is current.
- **C6** another command, another checkout, an extra arg, no args: remove, then add.
- **R1** absent file: no servers, and the file is not created. **R2** top-level `mcpServers` returned, a project's
  not, the file byte for byte unchanged; no `mcpServers` is no servers. **R3** not JSON: refused, naming the file.
- **X1** `runClaude` reaches a stub with a path holding a space as ONE argument (Windows: exactly
  `mcp add --scope user open-brain -- node "<path>"` + CRLF in the stub's log). **X2** no `claude` on PATH: not ok,
  nothing ran (Windows status 1). **X3** a stub that exits 3 with `refused` on stderr: `{ ok: false, status: 3, out:
  "refused" }`. **X4** `claudeCommandLine` quotes only the args that need it.
- **S1** `setup.mjs` reads `~/.claude.json`, names `build-proxy.js`, and has no `path.join(CLAUDE_DIR, '.mcp.json')`.
  **S2** the README has the CLI command, and its old "`~/.claude/.mcp.json` or `~/.claude/settings.json`" is gone.

`open-brain/tests/shared/t359-effect-guards.test.ts` (beside T-358's file, same fixture record):

- **G1** `update_task` refuses a blank `predicted` (`" "`, `"   "`, `"\t"`, `" \n\t "`), exact text, file unchanged.
- **G2** `update_task` refuses a blank `observed` on a task with `predicted`. **G3** `close_task` with a blank `observed`
  is refused and the task stays open. **G4** `open_task` refuses a blank `predicted`; no task is created.
- **G5** `update_task` cannot replace an `observed` (a different or the same text); the first stays.
- **G6** the same inside one batch (`ops[1]`) and after `reopen_task`, where `close_task` still records the new one.
- **G7** an `observed` with text around it is stored as given. **G8** the description names both rules.

## Steps

1. **Shell.** PowerShell on the QA PC: `$env:Path = 'C:\Program Files\nodejs;' + $env:Path`, `$env:NO_COLOR='1'`.
   `node -v` must print `v22.*` (if v24: STOP, `BLOCKED t360 node`). Paste it. If the host is not Windows: STOP,
   `BLOCKED t360 host`.
2. **Branch.** In the clone at START: `git checkout -q -b build/t360`. `git rev-parse HEAD` must equal START and
   `git status --porcelain` must be empty (else STOP). In `open-brain`: `npm ci` (exit code), then
   `node -e "require('better-sqlite3')"`; on "Could not locate the bindings file" run `npm rebuild better-sqlite3` and
   say so. Run every `apply.cjs` from the CLONE ROOT.
   - **Forbidden:** stash, reset --hard, force, rebase, amend, other checkouts, test:heavy, `vitest -u`, killing
     processes by name, **running `scripts/setup.mjs`** (it would register servers in this host's real
     `~/.claude.json`), **running `claude mcp` yourself**, the real `~/.claude/` and `~/.claude.json`, `git config`
     writes, `npm install`, hook registration, `settings*.json`, `package.json`, `CHANGELOG.md`, `.github/`, the repo's
     own `.agents/` (do NOT call `ob_state` or write this repository's `state.json`), anything under `docs/`.
3. **Apply.** `node docs/loops/t360/apply.cjs . docs/loops/t360/edits.txt` must print exactly
   `APPLIED 9 edits to 5 files`. Then, from the clone root:
   `Copy-Item docs/loops/t360/t360-claude-mcp.test.ts open-brain/tests/t360-claude-mcp.test.ts` and
   `Copy-Item docs/loops/t360/t359-effect-guards.test.ts open-brain/tests/shared/t359-effect-guards.test.ts`, then
   `git add -N open-brain/tests/t360-claude-mcp.test.ts open-brain/tests/shared/t359-effect-guards.test.ts`
   (s4-guards D1b reads git's view of the tree, and step 4 runs it: an untracked test file turns it red).
   `node --check scripts/setup.mjs` and `node --check scripts/setup-hooks.mjs` (exit 0 each). In `open-brain`:
   `npx tsc --noEmit` (exit 0), `npx tsc -p tsconfig.tests.json --noEmit` (exit 0), `npm run build` (exit 0). A type
   error is a STOP: `BLOCKED t360 tsc`, with the full error text.
4. **The ten files.** In `open-brain`:
   `npx vitest run tests/t360-claude-mcp.test.ts tests/shared/t359-effect-guards.test.ts tests/shared/t358-predicted-observed.test.ts tests/shared/t271-op-refusals.test.ts tests/shared/op-shape.test.ts tests/shared/state-writer.test.ts tests/setup-hooks.test.ts tests/t284-commit-msg-hook.test.ts tests/pipelines/sync/retirements-live.test.ts tests/harness/s4-guards.test.ts --no-file-parallelism --testTimeout=180000`.
   Expect 0 failed. Paste `Test Files` and `Tests`. A red row: STOP, `BLOCKED t360 rows <rows>`, with each assertion
   message (expected vs received). Paste output as printed; if you filter it, use `grep -a`.
5. **Mutants**, each on the applied tree. Back up once from the clone root to `$env:TEMP` with `Copy-Item` (never
   `Get-Content | Set-Content`): `scripts/setup-hooks.mjs` -> `t360-sh.bak`, `scripts/setup.mjs` -> `t360-su.bak`,
   `open-brain/src/shared/state-writer.ts` -> `t360-sw.bak`, `open-brain/src/server.ts` -> `t360-sv.bak`.
   For each `docs/loops/t360/mN.txt` (m1-m16): apply (must print `APPLIED 1 edits to 1 files`), run
   `npx vitest run tests/t360-claude-mcp.test.ts tests/shared/t359-effect-guards.test.ts tests/shared/t358-predicted-observed.test.ts --no-file-parallelism --testTimeout=180000`
   in `open-brain`, paste the failed rows, restore that file from its backup (never git checkout). No rebuild between
   mutants (vitest runs the sources). Predicted red, on Windows:
   - m1 (same-path compare without `norm`): C2.
   - m2 (stale entry never removed): C5.
   - m3 (re-register without the remove): C4, C6.
   - m4 (only a bare `node` counts as Node): C3.
   - m5 (an absent `~/.claude.json` is an error): R1.
   - m6 (`winArg` never quotes): X1, X4.
   - m7 (`runClaude` ok whatever the exit status): X2, X3.
   - m8 (`setup.mjs` plans with `server.js`): S1.
   - m9 (`setup.mjs` reads `~/.claude/.mcp.json`): S1.
   - m10 (`readUserMcpServers` returns the whole file): R2.
   - m11 (blank `predicted` let through on update): G1.
   - m12 (blank `observed` let through): G2, G3.
   - m13 (blank `predicted` let through on `open_task`): G4.
   - m14 (the no-replace rule also on close): G6, and T-358 E17.
   - m15 (the no-replace rule never fires): G5, G6.
   - m16 (the description clause removed): G8.

   **A mutant with NO red row is a STOP** (`BLOCKED t360 <m> survives`). Other differences from the prediction are not
   a STOP: paste the rows and go on; the planner rules. After the last restore, rerun step 4: 0 failed.
6. **Full suite** (the two new files are already intent-to-add from step 3). In `open-brain`:
   `npx vitest run --no-file-parallelism --testTimeout=180000` (60-minute cap). Expect 0 failed, subject to T-292's
   flake rule: a red row alongside `Timeout calling onTaskUpdate` or a hook timeout is rerun alone up to 3 times,
   pasting every run. Paste `Test Files`, `Tests`, and the whole `Unhandled Errors` section if any. A red
   `tests/harness/checks.test.ts` D4 is not a STOP: paste its last stderr line and go on. Any other red row: STOP,
   `BLOCKED t360 suite <rows>`, with each assertion message.
7. **Sync.** From the clone root:
   `node open-brain/build/cli.js sync 2>&1 | Select-String -Pattern "module-boundary|retirements|mcp-command"`, each line
   cut to 300 characters. Paste every line. `module-boundary` and `retirements` must be `[pass]`.
8. **Commits.** Two, in this order. Each message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
   No git identity on the host and `git config` writes forbidden: commit with GIT_AUTHOR_*/GIT_COMMITTER_* env vars
   (Forge, melvenac@gmail.com).
   - Commit 1, exactly these 4 paths: `scripts/setup-hooks.mjs`, `scripts/setup.mjs`, `README.md`,
     `open-brain/tests/t360-claude-mcp.test.ts`. Message:
     `T360: setup registers open-brain at user scope through the claude CLI, as build-proxy.js, not in ~/.claude/.mcp.json (T-360)`.
   - Commit 2, exactly these 3 paths: `open-brain/src/shared/state-writer.ts`, `open-brain/src/server.ts`,
     `open-brain/tests/shared/t359-effect-guards.test.ts`. Message:
     `T359: ob_state refuses a blank predicted or observed, and update_task cannot replace an observed (T-359)`.
   - `git log --oneline <START>..HEAD` shows 2 lines and `git status --porcelain` is empty (else paste and STOP).
   - `git diff --name-status <START>..HEAD` shows those 7 paths: five `M`, and `A` for the two test files.
     `git rev-parse HEAD:open-brain/tests/t360-claude-mcp.test.ts` must equal
     `git rev-parse HEAD:docs/loops/t360/t360-claude-mcp.test.ts`, and the same for `t359-effect-guards.test.ts`
     against `HEAD:open-brain/tests/shared/t359-effect-guards.test.ts`.
9. **Push and open the PR.**
   - `git push origin build/t360`, never force. `git ls-remote origin refs/heads/build/t360` must equal HEAD.
   - `gh pr create --base master --head build/t360 --title "T360: setup registers open-brain through the claude CLI as build-proxy.js; ob_state refuses blank and overwritten effects (T-360, T-359)" --body "Brief: docs/loops/t360-brief.md."`.
   - Then `gh pr checks <n> --watch --interval 30` (cap 30 min). Paste every check's name and conclusion.

## Reply

- **First line:** `READY t360 <sha40> PR #<n>` or `BLOCKED t360 <reason>`.
- At most 2 attempts at any step. A STOP still writes the reply. Every number is pasted output, with its command.
  Mark anything not run `NOT RUN`. Name any HIGH, CRITICAL or UNKNOWN impact target from the launcher's prompt and say
  which rows cover its callers (`registerMcpServer`: its only caller is `main()` in `setup.mjs`, covered by S1 and the
  C/R/X rows on the functions it calls; `editEffect` and `applyOne`: G1-G8, T-358's file and the writer files in
  step 4). Do not merge.

## After merge (not this run)

- `sia-rebuild.sh <mergesha>` (state-writer is in the build; `setup.mjs` is not). Seats are on build-proxy, so no
  reconnect.
- **Live checks.** (1) T-359: a dry run of `update_task <task> predicted: "   "` is refused with the blank text.
  (2) T-360, on the desktop: `node scripts/setup.mjs` from the main tree prints
  `open-brain already registered at user scope \u2014 skipped` and makes no `claude` call. (3) T-360, on a machine whose
  `~/.claude.json` has no `open-brain` (the Micro 7010 after the move, or the QA PC Members install): setup registers
  it, `claude mcp get open-brain` shows `Scope: User config` and `Args: <repo>/open-brain/build/build-proxy.js`, and the
  next Claude Code session shows open-brain connected. Check (3) needs Aaron or clark on that machine.
