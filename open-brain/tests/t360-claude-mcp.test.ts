/**
 * T-360: setup.mjs registered open-brain in ~/.claude/.mcp.json, which Claude Code never reads for user scope, so on a
 * fresh install open-brain never connected. Setup now reads ~/.claude.json and registers through the `claude` CLI, as
 * `node <repo>/open-brain/build/build-proxy.js` (T-315 S2). Fixture files and a stub `claude` on an injected PATH only:
 * no row reads or writes the real ~/.claude.json, and no row can run the real CLI (the child's PATH is the stub
 * directory alone).
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
// @ts-expect-error: a plain .mjs module outside the TypeScript project (as tests/setup-hooks.test.ts imports it)
import { claudeMcpPlan, readUserMcpServers, claudeCommandLine, runClaude } from "../../scripts/setup-hooks.mjs";

type Plan = { calls: string[][]; notes: string[] };
type Read = { ok: boolean; servers?: Record<string, unknown>; error?: string };
type Run = { ok: boolean; status: number | null; out: string };

const REPO = join(import.meta.dirname, "..", "..");
const PROXY = String.raw`C:\repo\open-brain\build\build-proxy.js`;
const ADD = ["mcp", "add", "--scope", "user", "open-brain", "--", "node", PROXY];
const REMOVE = ["mcp", "remove", "open-brain", "--scope", "user"];
const REMOVE_STALE = ["mcp", "remove", "open-brain-knowledge", "--scope", "user"];
const plan = (servers: unknown): Plan => claudeMcpPlan(servers, PROXY) as Plan;

describe("T-360 claudeMcpPlan: the CLI calls that register open-brain at user scope", () => {
  it("C1 open-brain absent (empty, null, other servers only): one add, as node <build-proxy.js>", () => {
    for (const servers of [{}, null, { gitnexus: { command: "gitnexus", args: ["mcp"] } }]) {
      expect(plan(servers)).toEqual({ calls: [ADD], notes: ["open-brain registered at user scope (node C:/repo/open-brain/build/build-proxy.js)"] });
    }
  });

  it("C2 already registered at this path, spelt with other slashes and case: no call", () => {
    expect(plan({ "open-brain": { type: "stdio", command: "node", args: ["c:/REPO/open-brain/build/build-proxy.js"], env: {} } })).toEqual({
      calls: [],
      notes: ["open-brain already registered at user scope"],
    });
  });

  it("C3 an absolute Node command is kept: no call", () => {
    for (const command of [String.raw`C:\Program Files\nodejs\node.exe`, "/usr/local/bin/node"]) {
      expect(plan({ "open-brain": { command, args: [PROXY] } }).calls).toEqual([]);
    }
  });

  it("C4 the old setup's build/server.js is replaced: remove, then add", () => {
    expect(plan({ "open-brain": { command: "node", args: [String.raw`C:\repo\open-brain\build\server.js`] } })).toEqual({
      calls: [REMOVE, ADD],
      notes: ["open-brain re-registered at user scope: node C:/repo/open-brain/build/server.js -> node C:/repo/open-brain/build/build-proxy.js"],
    });
  });

  it("C5 the retired open-brain-knowledge entry is removed first, and alone when open-brain is current", () => {
    const p = plan({ "open-brain-knowledge": { command: "node", args: ["x.js"] } });
    expect(p.calls).toEqual([REMOVE_STALE, ADD]);
    expect(p.notes[0]).toBe("Removed stale open-brain-knowledge MCP entry (user scope)");
    const q = plan({ "open-brain-knowledge": { command: "node", args: ["x.js"] }, "open-brain": { command: "node", args: [PROXY] } });
    expect(q.calls).toEqual([REMOVE_STALE]);
  });

  it("C6 another command, another checkout, an extra arg or no args: remove, then add", () => {
    const entries = [
      { command: "npx", args: ["tsx", PROXY] },
      { command: "node", args: [String.raw`D:\other\open-brain\build\build-proxy.js`] },
      { command: "node", args: [PROXY, "--x"] },
      { command: "node" },
    ];
    for (const entry of entries) {
      expect(plan({ "open-brain": entry }).calls, JSON.stringify(entry)).toEqual([REMOVE, ADD]);
    }
  });
});

describe("T-360 readUserMcpServers reads ~/.claude.json and never writes it", () => {
  let home: string;
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "t360-home-"));
  });
  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
  });
  const file = (): string => join(home, ".claude.json");
  const read = (): Read => readUserMcpServers(file()) as Read;

  it("R1 an absent file is no servers, and is not created", () => {
    expect(read()).toEqual({ ok: true, servers: {} });
    expect(existsSync(file())).toBe(false);
  });

  it("R2 the user-scope mcpServers map is returned, a project's is not, and the file is unchanged", () => {
    const body = JSON.stringify({ numStartups: 3, mcpServers: { "open-brain": { command: "node", args: [PROXY] } }, projects: { x: { mcpServers: { y: {} } } } });
    writeFileSync(file(), body);
    expect(read()).toEqual({ ok: true, servers: { "open-brain": { command: "node", args: [PROXY] } } });
    expect(readFileSync(file(), "utf8")).toBe(body);
    writeFileSync(file(), JSON.stringify({ numStartups: 3 }));
    expect(read()).toEqual({ ok: true, servers: {} });
  });

  it("R3 a file that is not JSON is refused, naming the file", () => {
    writeFileSync(file(), "{ not json");
    const r = read();
    expect(r.ok).toBe(false);
    expect(r.error).toContain(file());
    expect(r.error).toContain("is not valid JSON");
  });
});

describe("T-360 runClaude spawns the CLI (a .cmd shim on Windows) with each argument intact", () => {
  const win = process.platform === "win32";
  let root: string;
  let bin: string;
  let log: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "t360-run-"));
    bin = join(root, "bin");
    mkdirSync(bin);
    log = join(root, "argv.log");
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });
  /** The child's environment: PATH is ONLY the stub directory, so the real claude can never run. */
  const env = (): NodeJS.ProcessEnv => {
    const e: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (k.toUpperCase() !== "PATH") e[k] = v;
    e.PATH = bin;
    e.T360_LOG = log;
    return e;
  };
  /** A stub `claude` in bin: `claude.cmd` on Windows, `claude` (mode 755) elsewhere. */
  const stub = (win32: string, posix: string): void => {
    const f = join(bin, win ? "claude.cmd" : "claude");
    writeFileSync(f, win ? win32 : posix);
    chmodSync(f, 0o755);
  };

  it("X1 the add call reaches the stub with a path that holds a space as ONE argument", () => {
    stub('@echo off\r\necho %*>>"%T360_LOG%"\r\n', '#!/bin/sh\nprintf \'%s\\n\' "$@" >> "$T360_LOG"\n');
    const proxy = join(root, "with space", "build-proxy.js");
    const argv = ["mcp", "add", "--scope", "user", "open-brain", "--", "node", proxy];
    const r = runClaude(argv, env()) as Run;
    expect(r.ok, r.out).toBe(true);
    expect(r.status).toBe(0);
    const got = readFileSync(log, "utf8");
    if (win) expect(got).toBe(`mcp add --scope user open-brain -- node "${proxy}"\r\n`);
    else expect(got).toBe(argv.join("\n") + "\n");
  });

  it("X2 no claude on PATH: not ok, and nothing ran", () => {
    const r = runClaude(["--version"], env()) as Run;
    expect(r.ok).toBe(false);
    expect(existsSync(log)).toBe(false);
    if (win) expect(r.status).toBe(1);
    else expect(r.status).toBeNull();
  });

  it("X3 a stub that exits non-zero is not ok, with its status and its output", () => {
    stub("@echo off\r\n>&2 echo refused\r\nexit /b 3\r\n", "#!/bin/sh\necho refused >&2\nexit 3\n");
    const r = runClaude(["mcp", "remove", "open-brain", "--scope", "user"], env()) as Run;
    expect(r).toEqual({ ok: false, status: 3, out: "refused" });
  });

  it("X4 claudeCommandLine quotes only the arguments that need it", () => {
    expect(claudeCommandLine(["mcp", "add", "--scope", "user", "open-brain", "--", "node", String.raw`C:\a b\build-proxy.js`])).toBe(
      String.raw`claude mcp add --scope user open-brain -- node "C:\a b\build-proxy.js"`,
    );
    expect(claudeCommandLine(REMOVE)).toBe("claude mcp remove open-brain --scope user");
  });
});

describe("T-360 setup.mjs and the README name the CLI and build-proxy.js", () => {
  it("S1 setup.mjs reads ~/.claude.json, registers build-proxy.js, and no longer builds a ~/.claude/.mcp.json path", () => {
    const src = readFileSync(join(REPO, "scripts", "setup.mjs"), "utf8");
    expect(src).toContain("readUserMcpServers(path.join(HOME, '.claude.json'))");
    expect(src).toContain("path.join(OPEN_BRAIN_DIR, 'build', 'build-proxy.js')");
    expect(src).not.toContain("path.join(CLAUDE_DIR, '.mcp.json')");
  });

  it("S2 the README gives the CLI command, and its old settings-file instruction is gone", () => {
    const readme = readFileSync(join(REPO, "README.md"), "utf8");
    expect(readme).toContain('claude mcp add --scope user open-brain -- node "<path-to-repo>/open-brain/build/build-proxy.js"');
    expect(readme).not.toContain("`~/.claude/.mcp.json` or `~/.claude/settings.json`");
  });
});
