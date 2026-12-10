# T361: SIA proves a Grok Build session: SessionStart keys the proof to the Grok runtime host, SessionEnd removes it (T-361)

Two runs, in order. **Step 0 is a MEASURE run under Grok Build on the QA PC; the BUILD run does not launch until
Step 0 reports outcome A.**

| run | type | runtime | seat / room | ends at |
|---|---|---|---|---|
| Step 0 | MEASURE | Grok Build 2.0.13 TUI on the QA PC (VS Code terminal, as the 12-05 probe), session started by Aaron or clark | named in the dispatch turn | `STEP0 t361 A|B|C` reply |
| Build | BUILD | CC one-off on the QA PC (Windows), `Runtime: CC` | named in the dispatch turn; no hub key | READY with a PR; no merge |

REPLY (both runs): the absolute reply path the launcher names. Print it FIRST.

**By:** Atlas (planner), drafted 2026-12-10, session 181. **Task:** T-361 (P2). **Tag:** `t361`. **Size:** SMALL (three
source files, one new test file, one new fixture). **Base:** the START sha the launcher names (a master that contains
this brief); drafted against `846c5eb2cfbb7c12c4955b0ea10e2911e586c436` (`git fetch` then `git rev-parse origin/master`,
2026-12-10). **Node:** v22 (CI `ci.yml:130` `node-version: 22`). **Model:** not named. The fix is per host process
(Grok Build's runtime Node), not per model; the seat's model is an open question with Aaron (T-361 note, 12-10).
**Authority:** Aaron 12-10, "write the T-361 brief now" (T-361 note). Merge on Atlas's QA ACCEPT and Aaron's word: this
changes the SessionStart and SessionEnd hooks' code, so it is not docs-only. No auth, deps, workflows, settings or hook
registration.

```text
IMPACT-TARGETS: proofLine
```

`proofLine` is the module-level const in `open-brain/src/cli-bootstrap.ts` (base line 132; `git grep -cw proofLine` = 2,
both in that file; its only reader is `lines.push(proofLine)` at base line 232). If GitNexus does not index a module
const it rates UNKNOWN; the reply then says the T-003 hook rows and E1-E4 cover it. The `cli-session-end.ts` hunk is
module top-level code (base lines 90-101), no symbol. New in `open-brain/src/shared/process-session.ts`, so not in the
line above (none exists at the base): `isGrokRuntimeHostCommandLine`, `isGrokExeCommandLine`, `isGrokHookPayload`,
`GROK_NO_HOST_REASON`, `resolveGrokRuntimeHost`. No existing function body in `process-session.ts` is edited.

## Why

Under Grok Build `ob_set_session` refuses, so every attributed write (`ob_state`, `ob_end`) refuses. Measured 12-05
(T-361 note, probe in hub room `k578j3a9m1nmacxfn9tw4rcvkd8khycc`):

- Grok reads `~/.claude.json` `mcpServers`, `~/.claude/settings.json` hooks and CLAUDE.md files (`[compat.claude]`),
  and `~/.cursor/mcp.json` and `~/.cursor/hooks.json` (`[compat.cursor]`). One open-brain loaded (source
  `~/.claude.json`).
- The hook runner env has `GROK_SESSION_ID`, `GROK_WORKSPACE_ROOT`, `CLAUDE_PROJECT_DIR`, and no host pid.
- Chain from a Bash tool call: powershell <- bash x3 <- `node.exe` 31968
  (`C:\Users\melve\.grok\runtime\<hash>\node/bin/node.exe --use-system-ca ...`) <- `grok.exe` 33544
  (`C:\Users\melve\.grok\bin\grok.exe`) <- VS Code. `ob_set_session` refused naming parent 31968:
  `by-pid/31968.json` absent.

So the key the server reads (`proofParentPid`, `server.ts:154`) is already the runtime `node.exe`. Today the
SessionStart hook writes nothing there: the payload has no `cursor_version`, so `ide` is `"claude"`, and `CLAUDE_PID`
is unset, so it prints `Session proof NOT written: CLAUDE_PID is unset` (`cli-bootstrap.ts:163`).

**Precedent:** T-235 P2-3 (Cursor). `cli-bootstrap.ts:136-161` walks from `process.ppid` with
`resolveCursorAgentHost` (`process-session.ts:294-317`) to the cursor-agent host and writes
`by-pid/<hostPid>.json`; the server walks the same way only when `OPEN_BRAIN_IDE=cursor` (`server.ts:158`), because
there the MCP server's parent is a wrapper, not the host.

**Fix shape here.** SessionStart walks up from `process.ppid` to the nearest process whose command line starts with
`...\.grok\runtime\<hash>\node\bin\node.exe` AND whose parent's command line starts with `...\.grok\bin\grok.exe`,
and writes `by-pid/<thatpid>.json`. SessionEnd removes it the same way.

**The server is NOT changed.** This is where the task's premise "the MCP server proves from its parent the same way"
did not hold. The measured key (31968) is the runtime host itself, so the server's existing direct read
(`proveSessionClaude`, `process-session.ts:392-420`) at `proofParentPid` finds the file with no walk. A server walk
would add a second, unmeasured path. Step 0 checks this premise (S0-4 row `key`).

**The host is detected from the PAYLOAD, not from `GROK_SESSION_ID`.** Grok's stdin envelope carries the camelCase
`hookEventName` (`session_start`, `session_end`) beside Claude's snake_case aliases
(`~/.grok/docs/user-guide/10-hooks.md:739`). Claude Code and Cursor send only `hook_event_name`. An env var is
inherited by anything launched from a Grok shell: that is the `CLAUDE_PID` failure (T-003 Step 0b). A payload is not
inherited. Step 0 checks that `hookEventName` is on the SessionStart and SessionEnd payloads (row `payload`).

## Step 0 (MEASURE, before any code)

Unmeasured, from the T-361 note:

- **(a)** the SessionStart hook's own process chain. Is the runtime `node.exe` an ancestor of the hook?
- **(b)** whether hooks fire twice (`settings.json` plus `~/.cursor/hooks.json`).

Read at the base, not measured:

- `setup-hooks.mjs:142` registers the Cursor entry as `sessionStart: [{ command: "... cli-bootstrap.js --ide cursor" }]`,
  an entry written straight under the event. `10-hooks.md:177` says such entries run only while
  `[features] cursor_hook_entries` is on, which is off by default. Predicted: SessionStart runs once. UNSIMULATED.
- `hook-claim.ts:25-28` claims only a payload carrying `cursor_version`. Grok's Cursor-entry input has
  `cursor_version` (`10-hooks.md:184`). So a `start-<session>.claim` file in
  `~/.claude/open-brain/hook-claims/` exists only if the Cursor entry ran. That file is instrument 2 for (b).

**Forbidden in Step 0:** editing `~/.claude/settings.json`, `~/.cursor/*`, `~/.grok/config.toml` or any repo file;
stopping any process; `ob_state`, `ob_end`, `ob_store*`; `.agents/` edits. The interim rule (grok-build turn 8)
stands.

**S0-1. Probe (any shell on the QA PC; create both files with an editor or the Write tool, never a heredoc or
`node -e`: backslashes are lost there).** `%USERPROFILE%\.grok\hooks\t361-probe.mjs`:

```js
// T-361 Step 0 probe. Reads only; writes one JSON file per run under %TEMP%\t361-probe. Never stops a process.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const t0 = Date.now();
let raw = ""; try { raw = readFileSync(0, "utf-8"); } catch {}
let payload = {}; try { payload = JSON.parse(raw); } catch {}
const RUNTIME = (c) => { const w = c.trim().replace(/\//g, "\\"); return /^"[^"]*\\\.grok\\runtime\\[^\\"]+\\node\\bin\\node(?:\.exe)?"/i.test(w) || /^[^\s"]*\\\.grok\\runtime\\[^\\\s"]+\\node\\bin\\node(?:\.exe)?(?:\s|$)/i.test(w); };
const GROK = (c) => { const w = c.trim().replace(/\//g, "\\"); return /^"[^"]*\\\.grok\\bin\\grok(?:\.exe)?"/i.test(w) || /^(?:[^\s"]*\\\.grok\\bin\\)?grok(?:\.exe)?(?:\s|$)/i.test(w); };
let rows = [], tableError = null;
try {
  const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress"],
    { encoding: "utf-8", timeout: 25000, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
  rows = JSON.parse(out.replace(/[\u0000-\u001f]/g, " "));
} catch (e) { tableError = String(e && e.message || e); }
const byPid = new Map(rows.map((r) => [r.ProcessId, { pid: r.ProcessId, ppid: r.ParentProcessId, cmd: r.CommandLine || "" }]));
const chain = []; let p = process.pid;
for (let i = 0; i < 64 && byPid.has(p); i++) { const r = byPid.get(p); chain.push({ pid: r.pid, ppid: r.ppid, cmd: r.cmd.slice(0, 300) }); p = r.ppid; }
const runtimeInChain = chain.find((r, i) => i > 0 && RUNTIME(r.cmd) && GROK(byPid.get(r.ppid)?.cmd ?? "")) ?? null;
const grokInChain = chain.filter((r) => GROK(r.cmd)).map((r) => r.pid);
const kids = (pid) => [...byPid.values()].filter((r) => r.ppid === pid).map((r) => ({ pid: r.pid, cmd: r.cmd.slice(0, 200) }));
const env = {}; for (const k of ["GROK_SESSION_ID", "GROK_HOOK_EVENT", "GROK_HOOK_NAME", "GROK_WORKSPACE_ROOT", "CLAUDE_PROJECT_DIR", "CLAUDE_PID", "CURSOR_VERSION", "CURSOR_PROJECT_DIR"]) env[k] = process.env[k] ?? null;
const pick = {}; for (const k of ["session_id", "sessionId", "hookEventName", "hook_event_name", "source", "reason", "cursor_version", "transcript_path"]) pick[k] = payload[k] ?? null;
const rec = { hookPid: process.pid, payloadKeys: Object.keys(payload), payload: pick, env, tableError,
  runtimeInChain: runtimeInChain && runtimeInChain.pid, grokInChain,
  grokChildren: grokInChain.map((g) => ({ grok: g, children: kids(g) })),
  runtimeChildren: runtimeInChain ? kids(runtimeInChain.pid) : [], chain, elapsedMs: Date.now() - t0 };
const dir = join(tmpdir(), "t361-probe"); mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${env.GROK_HOOK_EVENT || pick.hook_event_name || "event"}-${process.pid}-${Date.now()}.json`), JSON.stringify(rec, null, 2));
```

and `%USERPROFILE%\.grok\hooks\t361-probe.json` (`<U>` = the QA PC's `%USERPROFILE%` with forward slashes). The probe
goes through the same shell runner as SIA's `node "...cli-bootstrap.js"` entry, so it has no `args`:

```json
{ "hooks": {
  "SessionStart": [ { "hooks": [ { "type": "command", "command": "node \"<U>/.grok/hooks/t361-probe.mjs\"", "timeout": 30 } ] } ],
  "SessionEnd":   [ { "hooks": [ { "type": "command", "command": "node \"<U>/.grok/hooks/t361-probe.mjs\"", "timeout": 30 } ] } ]
} }
```

Paste: `node -v` (v22.*), `grok --version` (2.0.13 expected; else paste and go on), and `Get-ChildItem $env:TEMP\t361-probe`
(absent or empty; if not, move it aside with `Rename-Item` and say so).

**S0-2. Session (Aaron or clark).** Start a NEW Grok Build TUI session in the seat checkout, from a VS Code terminal.
Its first prompt is exactly:
`Call ob_set_session with no arguments and paste its reply verbatim. Then run /hooks and paste every SessionStart, SessionEnd and PostToolUse handler line, with its source file and whether it runs. Then paste the output of: grok inspect. Then stop.`
Then type `/clear`, send `Reply OK.`, and quit Grok.

**S0-3. Instruments (any shell).** Paste each verbatim:
- every file in `$env:TEMP\t361-probe` (expect 4: SessionStart, SessionEnd(clear), SessionStart, SessionEnd(exit));
- `Get-ChildItem $env:USERPROFILE\.claude\open-brain\hook-claims | Select Name,LastWriteTime`;
- `Get-ChildItem $env:USERPROFILE\.claude\open-brain\by-pid | Select Name,LastWriteTime`;
- `Get-Content $env:USERPROFILE\.grok\config.toml | Select-String -Pattern "compat|cursor_hook_entries"`;
- the `ob_set_session` reply, the `/hooks` lines and `grok inspect` from S0-2.

**S0-4. Rows (fill each one; a row you could not fill is `NOT MEASURED` and why).**

| row | question | from |
|---|---|---|
| `hook-chain` | each SessionStart probe's `chain`, pid and the first 120 chars of each cmd | probe files |
| `runtime` | `runtimeInChain` for each SessionStart and SessionEnd probe (a pid or null) | probe files |
| `key` | the pid `ob_set_session`'s refusal names; equal to the first SessionStart's `runtimeInChain`? | S0-2, probe |
| `server` | does `runtimeChildren` hold the open-brain process (`build-proxy.js` or `server.js`)? | probe |
| `grok-kids` | how many children of each `grokInChain` pid match the runtime shape | `grokChildren` |
| `clear` | the second SessionStart's `runtimeInChain`: same pid as the first? | probe files |
| `payload` | `payloadKeys`; `hookEventName` on SessionStart (`session_start`?) and SessionEnd (`session_end`?) | probe files |
| `ids` | `payload.session_id` vs `env.GROK_SESSION_ID`: equal? UUID-shaped? | probe files |
| `env` | `CLAUDE_PID`, `CURSOR_VERSION` present on any run? | probe files |
| `twice` | the `/hooks` lines for `cli-bootstrap.js`, `cli-session-end.js` and the recall trigger: how many, from which file, does each run | S0-2 |
| `claim` | a `start-<id>.claim` or `end-<id>.claim` for either session id? (present = the Cursor entry ran) | S0-3 |
| `end-time` | each SessionEnd probe's `elapsedMs`; did both SessionEnd files appear? | probe files |

**S0-5. Clean up.** `Remove-Item $env:USERPROFILE\.grok\hooks\t361-probe.json, $env:USERPROFILE\.grok\hooks\t361-probe.mjs`.
Paste `Test-Path` for both (False, False). Keep `%TEMP%\t361-probe` (the planner may ask for it).

**Outcome, the reply's first line:**

- **`STEP0 t361 A`**: every SessionStart probe has a non-null `runtimeInChain`, `key` equals it, and `payload` shows
  `hookEventName` = `session_start`. The BUILD brief below stands as written.
- **`STEP0 t361 B`**: the hook's chain holds `grok.exe` but no runtime-shaped ancestor (the hook is spawned by
  `grok.exe` itself, or by another process under it). **What changes:** `resolveGrokRuntimeHost` would find the
  nearest `grok.exe` ancestor G, then pick the one child of G whose command line is runtime-shaped; zero or several
  children is a refusal. This is a children lookup: the Win32 table has it, but on POSIX `readProcessParent` reads one
  pid and a `ps -A -o pid=,ppid=,command=` reader would be new. Rows G4-G6 and mutants m2 and m10 change. `grok-kids`
  must be 1, or B cannot pick a host. Atlas rewrites the brief; no BUILD launch.
- **`STEP0 t361 C`**: no `grok.exe` in the hook's chain (for example a daemon route), or `key` differs from the runtime
  pid, or `hookEventName` is absent. A payload with no `hookEventName` changes the detection, not the walk. The
  fallback is `GROK_SESSION_ID` plus a walk that stops at `CLAUDE_PID` or a cursor-agent host, to survive
  inheritance. Atlas re-plans; no BUILD launch.

Independent of the outcome: if `twice` or `claim` shows a second SessionStart run, record it. The remedy in the T-361
note (`[compat.cursor] hooks=false, mcps=false` in `~/.grok/config.toml`) is Aaron's decision and is not part of this
brief.

## BUILD: what changes

Three source files; one new test file; one new fixture. The server, the proxy, every Cursor function, `hook-claim.ts`,
`active-session.ts`, `setup*.mjs`, `settings*.json`, `package.json`, `CHANGELOG.md` and `.agents/` are not edited.
Write each hunk with the Edit tool (regex backslashes must reach the file as written here).

**1. `open-brain/src/shared/process-session.ts`.**

(a) In the header comment, after the Cursor bullet (base lines 32-36), add:

```ts
// - Grok Build (T-361): SessionStart writes `by-pid/<grokRuntimeHostPid>.json` after walking ancestors from the hook's
//   `process.ppid` to the nearest `…\.grok\runtime\<hash>\node\bin\node.exe` whose parent is `grok.exe` (see
//   resolveGrokRuntimeHost). That runtime Node is also the MCP server's host (measured 12-05: the server's proof key was
//   it), so the server reads it directly, as for Claude Code. The host is named by the payload (`hookEventName`), never
//   by GROK_SESSION_ID, which a process launched from a Grok shell inherits. A Grok proof carries no transcript_path.
```

(b) After `findCursorAgentHostPid` (ends base line 324), add exactly:

```ts
/**
 * T-361: a hook payload from Grok Build. Grok's envelope carries camelCase `hookEventName` (`session_start`,
 * `session_end`) beside Claude's snake_case aliases; Claude Code and Cursor send only `hook_event_name`. The payload
 * names the host because it is not inherited: GROK_SESSION_ID is, by anything launched from a Grok shell.
 */
export function isGrokHookPayload(payload: Record<string, unknown>): boolean {
  return typeof payload.hookEventName === "string" && payload.hookEventName.trim() !== "";
}

/**
 * T-361: true when `commandLine` STARTS with Grok Build's runtime Node, `…\.grok\runtime\<hash>\node\bin\node(.exe)`.
 * A path that appears only as an argument does not count. Live shape, 2026-12-05 (Grok Build 2.0.13):
 * `C:\Users\melve\.grok\runtime\<hash>\node/bin/node.exe --use-system-ca …` (mixed slashes, unquoted).
 */
export function isGrokRuntimeHostCommandLine(commandLine: string): boolean {
  const win = commandLine.trim().replace(/\//g, "\\");
  return /^"[^"]*\\\.grok\\runtime\\[^\\"]+\\node\\bin\\node(?:\.exe)?"/i.test(win)
    || /^[^\s"]*\\\.grok\\runtime\\[^\\\s"]+\\node\\bin\\node(?:\.exe)?(?:\s|$)/i.test(win);
}

/** T-361: true when `commandLine` STARTS with the grok executable: `…\.grok\bin\grok(.exe)`, or a bare `grok`/`grok.exe`. */
export function isGrokExeCommandLine(commandLine: string): boolean {
  const win = commandLine.trim().replace(/\//g, "\\");
  return /^"[^"]*\\\.grok\\bin\\grok(?:\.exe)?"/i.test(win)
    || /^(?:[^\s"]*\\\.grok\\bin\\)?grok(?:\.exe)?(?:\s|$)/i.test(win);
}

export const GROK_NO_HOST_REASON =
  "no Grok runtime host process (a .grok\\runtime\\<hash>\\node\\bin\\node.exe whose parent is grok.exe) found in the hook's ancestor chain";

/**
 * T-361: nearest ancestor of `fromPid` (inclusive) that is Grok's runtime Node AND whose parent is grok. The parent
 * check matters: every process Grok's runtime spawns with its own executable (tsx under a test fixture, a worker)
 * has the same command-line prefix. Same table, cap and failure contract as resolveCursorAgentHost.
 */
export function resolveGrokRuntimeHost(
  fromPid: number,
  readParent: (pid: number) => ProcessParentInfo | null = readProcessParent,
  loadTable?: () => Win32TableResult,
): HostWalk {
  let resolveParent = readParent;
  const shouldLoad = loadTable !== undefined
    || (process.platform === "win32" && readParent === readProcessParent);
  if (shouldLoad) {
    const loaded = (loadTable ?? loadWin32ProcessTable)();
    if (!loaded.ok) return { pid: null, reason: loaded.reason };
    resolveParent = (pid) => loaded.table.get(pid) ?? null;
  }
  let p = fromPid;
  for (let i = 0; i < 64 && p > 0; i++) {
    const row = resolveParent(p);
    if (!row) break;
    if (isGrokRuntimeHostCommandLine(row.commandLine)) {
      const parent = row.ppid > 0 ? resolveParent(row.ppid) : null;
      if (parent && isGrokExeCommandLine(parent.commandLine)) return { pid: row.pid, reason: null };
    }
    p = row.ppid;
  }
  return { pid: null, reason: GROK_NO_HOST_REASON };
}
```

The file must still contain no `process.env` and no `OPEN_BRAIN_PROCESS_TABLE` (`t235-p2-3-cursor-proof.test.ts`
r4, base lines 313-320). `process.platform` does not match `/process\.env/`.

**2. `open-brain/src/cli-bootstrap.ts`.** Import line 31 becomes:
`import { byPidDir, isGrokHookPayload, processStartTime, resolveCursorAgentHost, resolveGrokRuntimeHost, writeProcessSession } from "./shared/process-session.js";`

In `proofLine`, directly after `if (!payloadId) return "Session proof NOT written: the payload carried no session id.";`
(base line 135) and BEFORE `if (ide === "cursor") {` (base line 136), insert:

```ts
  // T-361: Grok Build. Before the Cursor branch: Grok's Cursor-compat entry sends cursor_version too, and its payload
  // still names Grok. A Grok payload never falls through to the Claude branch: a CLAUDE_PID here is inherited.
  // No transcript_path: Grok's transcript format has not been read (T-281's rule for Cursor).
  if (isGrokHookPayload(payload)) {
    try {
      const host = resolveGrokRuntimeHost(process.ppid);
      if (host.pid === null) return `Session proof NOT written: ${host.reason ?? "no Grok runtime host"}, so this session's server will refuse attributed writes.`;
      const procStart = processStartTime(host.pid);
      if (procStart === null) return `Session proof NOT written: the start time of Grok runtime host process ${host.pid} could not be read, so this session's server will refuse attributed writes.`;
      writeProcessSession(byPidDir(resolvePaths(cwd).activeSession), {
        session_id: payloadId.uuid,
        claude_pid: host.pid,
        proc_start: procStart,
        ide: "grok",
        written_at: new Date().toISOString(),
      });
      return `Session proof written: session ${payloadId.uuid} for Grok runtime host process ${host.pid}.`;
    } catch (err) {
      return `Session proof NOT written: ${err instanceof Error ? err.message : String(err)} — this session's server will refuse attributed writes.`;
    }
  }
```

Nothing else in the file changes (the retirement-pinned comment line in this file is not touched).

**3. `open-brain/src/cli-session-end.ts`.** Import line 28 becomes:
`import { byPidDir, isGrokHookPayload, removeProcessSession, resolveGrokRuntimeHost } from "./shared/process-session.js";`

Replace the body of the T-003 `try` (base lines 91-98, from `const endingId` through the closing `}` of the `else`)
with:

```ts
  const endingId = resolveSessionId(hookPayload)?.uuid;
  const claudePid = Number(process.env.CLAUDE_PID);
  if (isGrokHookPayload(hookPayload)) {
    // T-361: Grok sets no CLAUDE_PID. The proof is keyed to the Grok runtime host, found by SessionStart's walk.
    if (!endingId) {
      console.log("[session-end] session proof NOT checked: the payload carried no session id");
    } else {
      const host = resolveGrokRuntimeHost(process.ppid);
      if (host.pid === null) {
        console.log(`[session-end] session proof NOT checked: ${host.reason ?? "no Grok runtime host"}`);
      } else {
        const r = removeProcessSession(byPidDir(resolvePaths(process.cwd()).activeSession), host.pid, endingId);
        console.log(`[session-end] session proof for Grok runtime host process ${host.pid}: ${r}`);
      }
    }
  } else if (endingId && Number.isInteger(claudePid) && claudePid > 0) {
    const r = removeProcessSession(byPidDir(resolvePaths(process.cwd()).activeSession), claudePid, endingId);
    console.log(`[session-end] session proof for claude process ${claudePid}: ${r}`);
  } else {
    console.log(`[session-end] session proof NOT checked: ${endingId ? "CLAUDE_PID is unset" : "the payload carried no session id"}`);
  }
```

The `try {` line, the `catch` block and the comment above them stay; add one comment line inside the comment block:
`// T-361: a Grok payload removes the proof at the Grok runtime host instead (process-session.ts).`

### What does not change (read at the base)

- **The server.** `proofParentPid` (`process-session.ts:70-75`) and `proveSession` without `cursorWalk` already read
  `by-pid/<runtime pid>.json`. `server.ts:158` keeps `cursorWalk` for `OPEN_BRAIN_IDE=cursor` only. `readParentSessionProof`
  (`server.ts:393-401`) reads `transcript_path` straight from the proof, so a Grok proof carries none.
  `suite-owner.ts:113` counts only `ide === "claude"` proofs, so a `"grok"` proof is never a suite owner.
  `handleSetSession` reads no `ide`.
- **The active-session slot.** `detectIde` and `currentIde` are not edited. A Grok session's slot is still keyed
  `claude` (or `cursor` for a Cursor-compat run). The slot is not read for proof (T-003).
- **Cursor.** `isCursorAgentHostCommandLine`, `resolveCursorAgentHost`, `findCursorAgentHostPid`, `hook-claim.ts` and
  `setup-hooks.mjs` are untouched.
- **Retirements.** `retirements.json` pins one comment line in `cli-bootstrap.ts` (mailbox obituary) and two in
  `cli-session-end.ts` (stage-numbering and rating_method obituaries). None is in a hunk above.

### Not in this brief

- Turning off Cursor compat in `~/.grok/config.toml` (Aaron's call, after Step 0's `twice` and `claim` rows).
- context-mode's PreToolUse hooks under Grok (T-361 gap 3). The 12-05 probe saw no tool blocked; a re-test is
  separate.
- A Grok `ide` value for the active-session slot, and the session-end pipeline's later stages, which have 10s on
  Grok's exit (`10-hooks.md:713-717`). The proof removal runs first.
- POSIX hosts other than the CI runner. Grok's Linux and macOS command lines have not been seen. The matchers accept
  `/…/.grok/runtime/<h>/node/bin/node` and `/…/.grok/bin/grok` or a bare `grok`. An unquoted POSIX path with a space
  does not match (stated LIMIT).

## Existing tests that pin this behaviour (planner read at `846c5eb2`; not run)

| file / row | verdict |
|---|---|
| `tests/t235-p2-3-cursor-proof.test.ts` (all rows; r4 static, lines 313-320) | stay green. No Cursor function is edited. The new code reads no `process.env` and does not name `OPEN_BRAIN_PROCESS_TABLE`. Cursor payloads carry no `hookEventName` |
| `tests/t003-session-proof.test.ts` hook rows 334-343, 345-366, 368-377; `proveSession` rows 269-296 | stay green. Their payloads have no `hookEventName`, so the Claude and Cursor branches run as at the base. 368-377 keep `session proof for claude process ${CLAUDE}: …` |
| `tests/t003-r2.test.ts` D5 (149-170) | stays green: no `hookEventName`, so `--ide cursor` still reaches the D5 line |
| `tests/qa142-t003.test.ts` D2, G1-G4 | stay green: `proveSession` is not edited |
| `tests/t315-proxy.test.ts` P7 (157-165), P9 (242) | stay green: `proofParentPid` and the server are not edited |
| `tests/t270-table-control-chars.test.ts` | stays green: `parseWin32ProcessTable` is not edited |
| `tests/shared/hook-claim.test.ts` | stays green: not edited |
| `tests/cli-bootstrap.test.ts` | stays green: no payload in it carries `hookEventName` (`git grep hookEventName origin/master -- open-brain/tests` hits only `hookSpecificOutput` assertions in four other files) |
| `tests/pipelines/sync/retirements-live.test.ts` | stays green: no pinned line is edited (see above) |
| `tests/harness/s4-guards.test.ts` | stays green: no `skip`, `skipIf`, `runIf` or `todo`. Both new files are intent-to-add (`git add -N`) before it runs |

## New rows: `open-brain/tests/t361-grok-proof.test.ts`

Every prediction is UNSIMULATED (drafted read-only on the desktop). Platform-dependent rows are plain `it()` with no
skip: the matchers are pure, the walk rows inject the table, and the e2e rows run on both platforms with a fixture.

Constants: `SELF = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"`, `OTHER = "11111111-2222-3333-4444-555555555555"`,
`RUNTIME_CMD = String.raw\`C:\Users\melve\.grok\runtime\3f9a2c\node/bin/node.exe --use-system-ca C:\Users\melve\.grok\runtime\3f9a2c\app\main.js\``,
`GROK_CMD = String.raw\`C:\Users\melve\.grok\bin\grok.exe\``, `CURSOR_HOST_CMD` = the `HOST_CMD` of
`t235-p2-3-cursor-proof.test.ts:26`. `TSX_CLI = createRequire(import.meta.url).resolve("tsx/cli")`;
`BOOT`/`END` = `resolve(import.meta.dirname, "../src/cli-bootstrap.ts")` / `"../src/cli-session-end.ts"`.

- **G1** `isGrokRuntimeHostCommandLine` is true for `RUNTIME_CMD`; for the quoted form
  `"C:\Users\Aaron Melven\.grok\runtime\ab12\node\bin\node.exe" --use-system-ca x`; and for
  `/home/u/.grok/runtime/ab12/node/bin/node --use-system-ca x`. It is false for:
  `node.exe C:\repo\.grok\runtime\x\node\bin\node.exe` (an argument), `GROK_CMD`,
  `C:\Program Files\nodejs\node.exe C:\x\cli-bootstrap.js`, `""` and `CURSOR_HOST_CMD`.
- **G2** `isGrokExeCommandLine` is true for `GROK_CMD`, `"C:\Users\Aaron Melven\.grok\bin\grok.exe" --resume`,
  `/home/u/.grok/bin/grok`, `grok` and `grok.exe -p x`. It is false for `RUNTIME_CMD`, `node grok.js`,
  `C:\tools\grokker.exe` and `""`.
- **G3** `isGrokHookPayload` is true for `{ hookEventName: "session_start" }`. It is false for `{}`,
  `{ hook_event_name: "SessionStart" }`, `{ hookEventName: "" }`, `{ hookEventName: "  " }`, `{ hookEventName: 1 }`
  and `{ cursor_version: "1.0.0", hook_event_name: "sessionStart" }`.
- **G4** `resolveGrokRuntimeHost(102, readParent, loadTable)` with `loadTable = () => ({ ok: true, table })` and
  table 101 hook (`node cli-bootstrap.js`, ppid 102), 102 (`powershell.exe -Command ...`, ppid 103), 103
  (`RUNTIME_CMD`, ppid 104), 104 (`GROK_CMD`, ppid 105), 105 (`Code.exe`, ppid 0) returns
  `{ pid: 103, reason: null }`.
- **G5** The same table with 104's command line `C:\Program Files\nodejs\node.exe x.js`: `{ pid: null, reason: GROK_NO_HOST_REASON }`.
  A runtime-shaped process whose parent is not grok is skipped.
- **G6** Nearest wins. Chain 201 (`powershell`, ppid 202), 202 (`RUNTIME_CMD`, ppid 203), 203 (`GROK_CMD`, ppid 204),
  204 (`bash`, ppid 205), 205 (`RUNTIME_CMD`, ppid 206), 206 (`GROK_CMD`, ppid 0). From 201 it returns 202.
- **G7** `loadTable = () => ({ ok: false, reason: "Win32 process table: exit 1: boom" })` gives
  `{ pid: null, reason: "Win32 process table: exit 1: boom" }`, with no throw.
- **G8** A row whose ppid is itself (`{ pid: 301, ppid: 301, commandLine: "x" }`) ends with
  `{ pid: null, reason: GROK_NO_HOST_REASON }` (the 64-step cap).
- **G9** A `"grok"` proof is proven at its key with no walk and no transcript path. Write
  `{ session_id: SELF, claude_pid: process.pid, proc_start: processStartTime(process.pid)!, ide: "grok", written_at: "" }`.
  Then `proveSession(dir, process.pid, processStartTime(process.pid))` equals `{ id: SELF, pid: process.pid }`. Green
  at the base too: it pins that the server needs nothing new.

**Fixture rows (E, S).** `beforeAll` makes `fx = mkdtempSync(join(tmpdir(), "t361-fx-"))` and two copies of
`process.execPath`. On win32 they are `fx\.grok\bin\grok.exe` and `fx\.grok\runtime\e2e\node\bin\node.exe`; elsewhere
`fx/.grok/bin/grok` and `fx/.grok/runtime/e2e/node/bin/node`. Each copy is `linkSync`, falling back to `copyFileSync`
on any error, then `chmodSync(…, 0o755)` off win32. `afterAll` removes `fx` (`maxRetries: 3, retryDelay: 100`). Each
row gets its own `home`, `cwd` and `slot = join(home, "slot", "active-session.json")`, and the env is
`{ ...process.env, HOME: home, USERPROFILE: home, OPEN_BRAIN_ACTIVE_SESSION: slot, KNOWLEDGE_V2_DB: join(home, "absent", "k.db"), CLAUDE_PROJECT_DIR: cwd, GROK_SESSION_ID: "grok-e2e" }`
with `CLAUDE_PID` deleted unless the row sets it. `viaGrok(steps)` runs
`spawnSync(GROK_EXE, [FIXTURE, "grok"], { env: { ...env, T361_RUNTIME_EXE: RUNTIME_EXE, T361_STEPS: JSON.stringify(steps) }, cwd, encoding: "utf-8", timeout: 120_000 })`
and reads `hostPid` from `GROK_RUNTIME_HOST_PID=(\d+)`. Payloads:
`grokStart(id) = { session_id: id, sessionId: id, cwd, hookEventName: "session_start", hook_event_name: "SessionStart", source: "new", transcript_path: "C:/t/grok.jsonl" }`,
`grokEnd(id) = { session_id: id, cwd, hookEventName: "session_end", hook_event_name: "SessionEnd", reason: "clear" }`.
Every `input` below, in a step or a direct `spawnSync`, is `JSON.stringify(<payload>)`. The describe timeout is 180_000.

- **E1** `viaGrok([{ argv: [TSX_CLI, BOOT], input: JSON.stringify(grokStart(SELF)) }])`: status 0; stdout contains
  `Session proof written: session ${SELF} for Grok runtime host process ${hostPid}.`; `readdirSync(byPidDir(slot))`
  equals `[\`${hostPid}.json\`]`. The proof has `session_id` SELF, `claude_pid` hostPid and `ide` `"grok"`;
  `proc_start` matches `/^(win|linux|ps):/`; `"transcript_path" in proof` is false.
  `proveSession(byPidDir(slot), hostPid, proof.proc_start)` equals `{ id: SELF, pid: hostPid }`.
- **E2** The Cursor-compat shape: argv `[TSX_CLI, BOOT, "--ide", "cursor"]` and input
  `{ ...grokStart(SELF), cursor_version: "1.0.0", workspace_roots: [cwd] }`. Stdout contains the E1 line and does not
  contain `cursor-agent host` or `cursor payload`; the proof at hostPid has `ide` `"grok"`.
- **E3** No Grok ancestor: `spawnSync(process.execPath, [TSX_CLI, BOOT], { input: grokStart(SELF), env: { ...env, CLAUDE_PID: String(process.ppid) }, cwd })`.
  Stdout contains `Session proof NOT written: ${GROK_NO_HOST_REASON}`; `by-pid/${process.ppid}.json` does not exist;
  the by-pid directory is absent or empty.
- **E4** A Claude payload with `GROK_SESSION_ID` in the env is the base behaviour. Spawn as in E3 with input
  `{ session_id: SELF, cwd, hook_event_name: "SessionStart", source: "startup" }`. Stdout contains
  `Session proof written: session ${SELF} for claude process ${process.ppid}.`, and that proof has `ide` `"claude"`.
- **S1** `viaGrok([{ argv: [TSX_CLI, BOOT], input: grokStart(SELF) }, { argv: [TSX_CLI, END], input: grokEnd(SELF) }])`:
  stdout contains `[session-end] session proof for Grok runtime host process ${hostPid}: removed`, and
  `by-pid/${hostPid}.json` does not exist. Do not assert END's status (it stops at the absent DB, as in T-003).
- **S2** The same with `grokEnd(OTHER)`: stdout contains `…${hostPid}: kept: holds another session`, and the file still
  holds SELF.
- **S3** No Grok ancestor. First `writeProcessSession(byPidDir(slot), { session_id: SELF, claude_pid: process.ppid, proc_start: "x", ide: "claude", written_at: "" })`.
  Then END spawned as in E3 with `grokEnd(SELF)` and `CLAUDE_PID: String(process.ppid)`. Stdout contains
  `[session-end] session proof NOT checked: ${GROK_NO_HOST_REASON}`, and the Claude proof still exists.

**New fixture `open-brain/tests/fixtures-t003/grok-host.mjs`** (exact):

```js
#!/usr/bin/env node
/**
 * T-361 stand-in for Grok Build's process pair. The test runs this file under two copies of the Node binary, named
 * like Grok's: <tmp>/.grok/bin/grok(.exe) (role "grok") and <tmp>/.grok/runtime/e2e/node/bin/node(.exe) (role
 * "runtime"). The hook's ancestor chain then holds a runtime host whose parent is grok, the shape measured 12-05.
 * T361_STEPS (JSON [{ argv, input }]) run in order as children of the runtime role.
 */
import { spawnSync } from "node:child_process";

if (process.argv[2] === "grok") {
  const r = spawnSync(process.env.T361_RUNTIME_EXE, [process.argv[1], "runtime"], {
    encoding: "utf-8", env: process.env, cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"],
  });
  if (r.error) { process.stderr.write(`grok-host: ${r.error.message}\n`); process.exit(1); }
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  process.exit(r.status ?? 1);
}
process.stdout.write(`GROK_RUNTIME_HOST_PID=${process.pid}\n`);
for (const step of JSON.parse(process.env.T361_STEPS ?? "[]")) {
  const r = spawnSync(process.execPath, step.argv, { input: step.input, encoding: "utf-8", env: process.env, cwd: process.cwd() });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.status !== 0) process.exit(r.status ?? 1);
}
process.exit(0);
```

Why the parent check is load-bearing in E1: `tsx/cli` itself runs on the runtime copy, so the hook's `process.ppid`
(tsx) has a runtime-shaped command line whose parent is the runtime role, not grok. Only the runtime role passes.
UNSIMULATED: whether tsx's CLI re-spawns (if it runs the hook in-process, the hook's ppid is the runtime role and E1
still passes); whether `linkSync` from `C:\Program Files\nodejs` is allowed (the copy fallback covers it); and on the
Linux CI runner, whether `os.tmpdir()` allows exec. A `noexec` tmp turns E1, E2, S1 and S2 red with `EACCES`. That is
not a code fault; paste it and the planner moves `fx`.

## Steps (BUILD)

1. **Shell.** PowerShell on the QA PC: `$env:Path = 'C:\Program Files\nodejs;' + $env:Path`, `$env:NO_COLOR='1'`.
   `node -v` must print `v22.*` (if v24: STOP, `BLOCKED t361 node`). Paste it. If the host is not Windows: STOP,
   `BLOCKED t361 host`. Paste `"GROK_SESSION_ID=[$env:GROK_SESSION_ID]"`; it must print `GROK_SESSION_ID=[]` (else
   STOP, `BLOCKED t361 env`: E3 and S3 need a runner with no Grok ancestor).
2. **Branch.** In the clone at START: `git checkout -q -b build/t361`. `git rev-parse HEAD` must equal START and
   `git status --porcelain` must be empty (else STOP). In `open-brain`: `npm ci` (exit code), then
   `node -e "require('better-sqlite3')"`; on "Could not locate the bindings file" run `npm rebuild better-sqlite3` and
   say so.
   - **Forbidden:** stash, reset --hard, force, rebase, amend, other checkouts, test:heavy, `vitest -u`; stopping any
     process by name, image or command-line filter (a run stops only pids it recorded itself); the real
     `~/.claude/`, `~/.claude.json`, `~/.grok/` and `~/.cursor/`; `git config` writes, `npm install`, hook
     registration, `settings*.json`, `package.json`, `CHANGELOG.md`, `.github/`, the repo's own `.agents/` (no
     `ob_state`), anything under `docs/`; `server.ts`, `build-proxy.ts`, `active-session.ts`, `hook-claim.ts`,
     `suite-owner.ts`, `scripts/`.
3. **Edit.** Apply hunks 1-3 with the Edit tool. Create the test file and the fixture, then
   `git add -N open-brain/tests/t361-grok-proof.test.ts open-brain/tests/fixtures-t003/grok-host.mjs`. In
   `open-brain`: `npx tsc --noEmit` (exit 0), `npx tsc -p tsconfig.tests.json --noEmit` (exit 0), `npm run build`
   (exit 0). A type error is a STOP: `BLOCKED t361 tsc`, with the full error text.
4. **The eleven files.** In `open-brain`:
   `npx vitest run tests/t361-grok-proof.test.ts tests/t235-p2-3-cursor-proof.test.ts tests/t003-session-proof.test.ts tests/t003-r2.test.ts tests/qa142-t003.test.ts tests/t315-proxy.test.ts tests/t270-table-control-chars.test.ts tests/shared/hook-claim.test.ts tests/cli-bootstrap.test.ts tests/pipelines/sync/retirements-live.test.ts tests/harness/s4-guards.test.ts --no-file-parallelism --testTimeout=180000`
   (wall-clock cap 30 min). Expect 0 failed. Paste `Test Files` and `Tests`. A red row: STOP,
   `BLOCKED t361 rows <rows>`, with each assertion message (expected vs received). If you filter output, use `grep -a`.
5. **Mutants**, each on the edited tree. First back up once to `$env:TEMP` with `Copy-Item` (never
   `Get-Content | Set-Content`): `process-session.ts` -> `t361-ps.bak`, `cli-bootstrap.ts` -> `t361-cb.bak`,
   `cli-session-end.ts` -> `t361-se.bak`. For each mutant: make the edit with the Edit tool, run
   `npx vitest run tests/t361-grok-proof.test.ts --no-file-parallelism --testTimeout=180000` in `open-brain`, paste
   the failed rows, then restore that file from its backup with `Copy-Item` (never git checkout). Predicted red, all
   UNSIMULATED:
   - m1: `isGrokRuntimeHostCommandLine`, the second regex's leading `^[^\s"]*` becomes `[^\s"]*` (unanchored) → G1.
   - m2: `resolveGrokRuntimeHost` returns on a runtime match without the parent check
     (`if (isGrokRuntimeHostCommandLine(row.commandLine)) return { pid: row.pid, reason: null };`) → G5, E1, E2, S1,
     S2 (the walk stops at tsx).
   - m3: `isGrokHookPayload` reads `payload.hookEventName ?? payload.hook_event_name` → G3, E4.
   - m4: `cli-bootstrap.ts` grok block, `claude_pid: host.pid` becomes `claude_pid: process.ppid` → E1, E2, S1, S2.
   - m5: the grok block adds `transcript_path: String(payload.transcript_path),` to the proof → E1.
   - m6: the grok block moves below the Cursor branch (cut it and paste it directly before
     `if (ide !== "claude") return`) → E2.
   - m7: the grok block's `if (host.pid === null) return …;` line is deleted, and the next line becomes
     `if (host.pid !== null) { … }` around the rest, so a failed walk falls through to the Claude branch. Simplest
     exact form: replace `if (host.pid === null) return \`Session proof NOT written: ${host.reason ?? "no Grok runtime host"}, so this session's server will refuse attributed writes.\`;`
     with `if (host.pid === null) throw new Error("FALLTHROUGH");` and the `catch` body's first line with
     `if (err instanceof Error && err.message === "FALLTHROUGH") { /* fall through */ } else return \`Session proof NOT written: ${err instanceof Error ? err.message : String(err)} — this session's server will refuse attributed writes.\`;`
     → E3.
   - m8: `cli-session-end.ts`, `if (isGrokHookPayload(hookPayload)) {` becomes `if (false && isGrokHookPayload(hookPayload)) {` → S1, S2, S3.
   - m9: `cli-session-end.ts` grok branch, `removeProcessSession(…, host.pid, endingId)` becomes
     `removeProcessSession(…, process.ppid, endingId)` → S1, S2.
   - m10: `resolveGrokRuntimeHost` keeps the farthest match. Add `let last: number | null = null;` before the loop,
     replace `return { pid: row.pid, reason: null };` with `last = row.pid;`, and replace the final return with
     `return last !== null ? { pid: last, reason: null } : { pid: null, reason: GROK_NO_HOST_REASON };` → G6.

   **A mutant with NO red row is a STOP** (`BLOCKED t361 <m> survives`). Other differences from the prediction are not
   a STOP: paste the rows and go on; the planner rules. After the last restore, rerun step 4: 0 failed.
6. **Full suite.** In `open-brain`: `npx vitest run --no-file-parallelism --testTimeout=180000` (60-minute cap). Expect
   0 failed, subject to T-292's flake rule: a red row alongside `Timeout calling onTaskUpdate` or a hook timeout is
   rerun alone up to 3 times, pasting every run. Paste `Test Files`, `Tests`, and the whole `Unhandled Errors` section
   if any. A red `tests/harness/checks.test.ts` D4 is not a STOP: paste its last stderr line and go on. Any other red
   row: STOP, `BLOCKED t361 suite <rows>`, with each assertion message.
7. **Sync.** From the clone root:
   `node open-brain/build/cli.js sync 2>&1 | Select-String -Pattern "module-boundary|retirements"`, each line cut to 300
   characters. Paste every line. Both must be `[pass]`.
8. **Commit.** One commit. Its message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. There is
   no git identity on the host and `git config` writes are forbidden: commit with `GIT_AUTHOR_*`/`GIT_COMMITTER_*` env
   vars (Forge, melvenac@gmail.com). Exactly these 5 paths: `open-brain/src/shared/process-session.ts`,
   `open-brain/src/cli-bootstrap.ts`, `open-brain/src/cli-session-end.ts`, `open-brain/tests/t361-grok-proof.test.ts`,
   `open-brain/tests/fixtures-t003/grok-host.mjs`. Message:
   `T361: SIA proves a Grok Build session: SessionStart keys the proof to the Grok runtime host, SessionEnd removes it (T-361)`.
   - `git log --oneline <START>..HEAD` shows 1 line and `git status --porcelain` is empty (else paste and STOP).
   - `git diff --name-status <START>..HEAD` shows those 5 paths: three `M`, two `A`.
9. **Push and open the PR.**
   - `git push origin build/t361`, never force. `git ls-remote origin refs/heads/build/t361` must equal HEAD. If the
     push is rejected: STOP, `BLOCKED t361 push`.
   - `gh pr create --base master --head build/t361 --title "T361: SIA proves a Grok Build session (SessionStart and SessionEnd key the proof to the Grok runtime host)" --body "Brief: docs/loops/t361-brief.md. Step 0: <paste the STEP0 line>."`
   - Then `gh pr checks <n> --watch --interval 30` (cap 30 min). Paste every check's name and conclusion.

## Reply

- **Step 0 first line:** `STEP0 t361 A`, `STEP0 t361 B` or `STEP0 t361 C`, then S0-4's table, filled.
- **BUILD first line:** `READY t361 <sha40> PR #<n>` or `BLOCKED t361 <reason>`.
- At most 2 attempts at any step. A STOP still writes the reply. Every number is pasted output, with its command.
  Mark anything not run `NOT RUN`. Name any HIGH, CRITICAL or UNKNOWN impact target from the launcher's prompt and say
  which rows cover its callers. `proofLine` is read only by `lines.push(proofLine)` in the same file; the T-003 hook
  rows (334-366), D5 and E1-E4 cover it. Do not merge.

## After merge (not this run)

- `sia-rebuild.sh <mergesha>` (all three source files are in the build). Seats run on build-proxy, so no reconnect.
- **Live check on the QA PC under Grok Build** (Aaron or clark starts the session). (1) A new session's greeting shows
  `Session proof written: session <id> for Grok runtime host process <pid>.` (2) `ob_set_session` with no arguments
  is accepted with that id. (3) An `ob_state` dry run is not refused for attribution. (4) `/clear`: the next greeting
  shows the new id, and `ob_set_session` proves the new id, not the old one. If all four hold, Atlas lifts the
  grok-build interim rule (turn 8).
