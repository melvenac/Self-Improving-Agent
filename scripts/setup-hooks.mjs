/**
 * The Claude Code hook registrations setup.mjs writes into ~/.claude/settings.json.
 *
 * Pure: takes the parsed settings and returns new ones, so a test can run it
 * without a home directory. setup.mjs reads and writes the file.
 *
 * R179-5 (QA 125's D3): SessionEnd is registered here, beside SessionStart.
 * Before, only the README's manual block registered it, so T179-2's handoff
 * guard and end.md's "the SessionEnd hook writes the session summary" rested on
 * a step a machine set up the documented way never ran. And the old function
 * RETURNED as soon as SessionStart was already present, so a second hook added
 * after that check would never have reached any machine set up before it — each
 * event is now checked on its own.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

/** T-284: the tracked directory (by name) git's core.hooksPath points at; setup writes its ABSOLUTE path (T-284b). */
export const COMMIT_HOOKS_PATH = '.githooks';

/** A core.hooksPath value compared as a path: trimmed, forward slashes, no trailing slash. */
const normHooksPath = (p) => String(p ?? '').trim().replace(/\\/g, '/').replace(/\/+$/, '');

/**
 * T-284: whether setup should set core.hooksPath, given its current value (`git config --get`; '' or null when unset)
 * and `target`, the main checkout's .githooks as an absolute path. T-284b (Aaron 10-28): the legacy relative
 * '.githooks' is upgraded, because git resolves a relative value in each worktree and the sparse seat worktrees have no
 * .githooks/, so the hook never ran there. Any other value is left alone and reported, never overwritten.
 * @returns {{ set: boolean, note: string }}
 */
export function commitHooksPlan(current, target) {
  const c = normHooksPath(current);
  const t = normHooksPath(target);
  if (c === t) return { set: false, note: `git core.hooksPath already ${t}` };
  if (c === COMMIT_HOOKS_PATH) return { set: true, note: `git core.hooksPath upgraded from the relative ${COMMIT_HOOKS_PATH} to ${t} (sparse worktrees have no ${COMMIT_HOOKS_PATH}/, T-284b)` };
  if (c !== '') return { set: false, note: `git core.hooksPath is ${c}: left alone, so the commit-msg hook (T-284) does not run in this clone` };
  return { set: true, note: `git core.hooksPath set to ${t} (commit-msg stamps Claude-Session, T-284)` };
}

export const SESSION_HOOKS = [
  ['SessionStart', 'cli-bootstrap.js'],
  ['SessionEnd', 'cli-session-end.js'],
];

// Compare normalised, not literal. path.join yields backslashes on Windows
// while an earlier install may have written forward slashes; exact-string
// matching then misses the existing entry and appends a SECOND registration,
// so the hook fires twice. (This is exactly what a re-run of setup.mjs did on
// 2026-07-28 for SessionStart.)
const norm = (s) => String(s || '').replace(/\\/g, '/').toLowerCase();

/**
 * @returns {{ settings: object, changed: boolean, notes: string[] }}
 *
 * LIMIT, stated because it is the existing behaviour for SessionStart and now
 * holds for SessionEnd too: a registration of the same script from ANOTHER
 * checkout of this repository counts as a path-spelling duplicate and is
 * replaced by this checkout's. Run setup.mjs from the checkout the hooks should
 * serve (the main tree), not from a seat worktree.
 */
export function withSessionHooks(settings, openBrainDir) {
  const before = JSON.stringify(settings ?? {});
  const s = JSON.parse(before);
  if (!s.hooks) s.hooks = {};
  const notes = [];

  for (const [event, file] of SESSION_HOOKS) {
    const command = `node "${path.join(openBrainDir, 'build', file)}"`;
    if (!Array.isArray(s.hooks[event])) s.hooks[event] = [];
    if (s.hooks[event].some((e) => e.hooks?.some((h) => norm(h.command) === norm(command)))) {
      notes.push(`${event} hook already registered (${file})`);
      continue;
    }
    let replaced = 0;
    s.hooks[event] = s.hooks[event].filter((e) => {
      const ours = (e.hooks || []).some((h) => norm(h.command).includes(file));
      if (ours) replaced++;
      return !ours;
    });
    if (replaced > 0) notes.push(`Replaced ${replaced} ${file} ${event} registration(s) differing by path`);
    s.hooks[event].push({ matcher: '', hooks: [{ type: 'command', command }] });
    notes.push(`${event} hook registered (${file})`);
  }

  // Stale registrations from retired pipelines.
  const drop = (event, needle, label) => {
    if (!Array.isArray(s.hooks[event])) return;
    const n = s.hooks[event].length;
    s.hooks[event] = s.hooks[event].filter((e) => !(e.hooks?.map((h) => h.command) || []).some((c) => String(c).includes(needle)));
    if (n > s.hooks[event].length) notes.push(`Removed ${n - s.hooks[event].length} stale ${label} hook(s)`);
  };
  drop('SessionStart', 'session-bootstrap.mjs', 'session-bootstrap.mjs');
  drop('SessionEnd', 'knowledge-mcp', 'knowledge-mcp SessionEnd');

  return { settings: s, changed: JSON.stringify(s) !== before, notes };
}

const fwd = (s) => String(s).replace(/\\/g, '/');

/**
 * T-235 P2-1: Cursor's open-brain MCP entry, with the ABSOLUTE path of the Node that
 * ran setup as `command`. A bare `node` is resolved by whatever launches the server,
 * and under cursor-agent that was a different Node (better-sqlite3 NODE_MODULE_VERSION
 * 127 vs 137), so ob_* failed. An existing bare-`node` entry is upgraded.
 *
 * @returns {{ config: object, changed: boolean, notes: string[] }}
 */
export function withCursorMcp(config, serverPath, nodePath) {
  const before = JSON.stringify(config ?? {});
  const c = JSON.parse(before);
  if (!c.mcpServers) c.mcpServers = {};
  const existing = c.mcpServers['open-brain'];
  // OPEN_BRAIN_IDE scopes this session's slot in active-session.json (see setup.mjs).
  c.mcpServers['open-brain'] = {
    ...(existing || {}),
    command: nodePath,
    args: [serverPath],
    env: { ...(existing?.env || {}), OPEN_BRAIN_IDE: 'cursor' },
  };
  const changed = JSON.stringify(c) !== before;
  const notes = [changed
    ? (existing?.command === nodePath ? 'open-brain registered in ~/.cursor/mcp.json' : `open-brain registered in ~/.cursor/mcp.json (command ${nodePath})`)
    : 'Cursor open-brain MCP already registered'];
  return { config: c, changed, notes };
}

/**
 * T-235 P2-1: the Cursor sessionStart hook command, with the absolute Node path.
 * An earlier entry running the same bootstrap (untagged, or still on a bare `node`)
 * is REPLACED, not left alongside: two entries would fire the hook twice.
 *
 * @returns {{ config: object, changed: boolean, notes: string[] }}
 */
export function withCursorSessionHook(config, bootstrapPath, nodePath) {
  const before = JSON.stringify(config ?? { version: 1, hooks: {} });
  const c = JSON.parse(before);
  if (!c.hooks) c.hooks = {};
  if (!Array.isArray(c.hooks.sessionStart)) c.hooks.sessionStart = [];
  const command = `"${fwd(nodePath)}" "${fwd(bootstrapPath)}" --ide cursor`;
  const notes = [];

  const stale = c.hooks.sessionStart.filter((e) => e.command?.includes('cli-bootstrap.js') && e.command !== command);
  if (stale.length > 0) {
    c.hooks.sessionStart = c.hooks.sessionStart.filter((e) => !stale.includes(e));
    notes.push(`Upgraded ${stale.length} stale Cursor sessionStart hook entry(ies)`);
  }
  if (!c.hooks.sessionStart.some((e) => e.command === command)) {
    c.hooks.sessionStart.push({ command });
    notes.push('Cursor sessionStart hook registered in ~/.cursor/hooks.json');
  } else {
    notes.push('Cursor sessionStart hook already configured');
  }
  return { config: c, changed: JSON.stringify(c) !== before, notes };
}

/**
 * T-235 P2-5: register cli-recall-trigger on Cursor postToolUse (absolute Node path).
 *
 * @returns {{ config: object, changed: boolean, notes: string[] }}
 */
export function withCursorRecallHook(config, triggerPath, nodePath) {
  const before = JSON.stringify(config ?? { version: 1, hooks: {} });
  const c = JSON.parse(before);
  if (!c.hooks) c.hooks = {};
  if (!Array.isArray(c.hooks.postToolUse)) c.hooks.postToolUse = [];
  const command = `"${fwd(nodePath)}" "${fwd(triggerPath)}"`;
  const notes = [];

  const stale = c.hooks.postToolUse.filter((e) => e.command?.includes("cli-recall-trigger") && e.command !== command);
  if (stale.length > 0) {
    c.hooks.postToolUse = c.hooks.postToolUse.filter((e) => !stale.includes(e));
    notes.push(`Upgraded ${stale.length} stale Cursor postToolUse recall hook entry(ies)`);
  }
  if (!c.hooks.postToolUse.some((e) => e.command === command)) {
    c.hooks.postToolUse.push({ command });
    notes.push("Cursor postToolUse recall hook registered in ~/.cursor/hooks.json");
  } else {
    notes.push("Cursor postToolUse recall hook already configured");
  }
  return { config: c, changed: JSON.stringify(c) !== before, notes };
}

/**
 * The repo root for a script at `<root>/scripts/<file>`, from its import.meta.url.
 * T-235 Phase 0: a URL's pathname keeps percent-encoding, so a home directory with a
 * space (the QA PC's "Aaron Melven") became "Aaron%20Melven", open-brain/ was "not
 * found", and setup.mjs refused to run.
 */
export function repoRootFrom(metaUrl) {
  return path.resolve(path.dirname(fileURLToPath(metaUrl)), '..');
}

function fileHash(filePath) {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function filesIdentical(a, b) {
  if (!fs.existsSync(a) || !fs.existsSync(b)) return false;
  return fileHash(a) === fileHash(b);
}

/**
 * Copy every `.md` from `project-template/.cursor/commands/` into `~/.cursor/commands/`.
 * A destination that already exists and differs from the template is moved aside first
 * (`<name>.md.user-<UTC timestamp>`), never silently overwritten. Identical files are a no-op.
 */
export function copyCursorSlashCommands(repoRoot, cursorDir) {
  const repoCommandsDir = path.join(repoRoot, 'project-template', '.cursor', 'commands');
  const destDir = path.join(cursorDir, 'commands');
  if (!fs.existsSync(repoCommandsDir)) {
    return { copied: 0, missingTemplate: true, movedAside: [] };
  }
  fs.mkdirSync(destDir, { recursive: true });
  let copied = 0;
  const movedAside = [];
  const utcStamp = () => new Date().toISOString().replace(/:/g, '');
  for (const file of fs.readdirSync(repoCommandsDir)) {
    if (!file.endsWith('.md')) continue;
    const src = path.join(repoCommandsDir, file);
    const dest = path.join(destDir, file);
    if (filesIdentical(src, dest)) continue;
    if (fs.existsSync(dest)) {
      const aside = path.join(destDir, `${file}.user-${utcStamp()}`);
      fs.renameSync(dest, aside);
      movedAside.push({ from: dest, to: aside });
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    copied += 1;
  }
  return { copied, missingTemplate: false, movedAside };
}

/** T-360: Claude Code's user-scope server name for open-brain, and the retired name setup removes. */
export const CLAUDE_MCP_NAME = 'open-brain';
export const CLAUDE_MCP_STALE = 'open-brain-knowledge';

/**
 * T-360: the user-scope MCP servers Claude Code has registered, read from `~/.claude.json` (`mcpServers`, the file
 * /sync's mcp-command-paths check reads). READ ONLY: a running Claude Code rewrites that file, so setup never writes
 * it, and registers through the `claude` CLI instead (`claudeMcpPlan`, `runClaude`). An absent file is no servers.
 * @returns {{ ok: true, servers: object } | { ok: false, error: string }}
 */
export function readUserMcpServers(claudeJsonPath) {
  if (!fs.existsSync(claudeJsonPath)) return { ok: true, servers: {} };
  try {
    const cfg = JSON.parse(fs.readFileSync(claudeJsonPath, 'utf8'));
    const inner = cfg && typeof cfg === 'object' ? cfg.mcpServers : undefined;
    return { ok: true, servers: inner && typeof inner === 'object' ? inner : {} };
  } catch (err) {
    return { ok: false, error: `${claudeJsonPath} is not valid JSON (${String(err.message).split('\n')[0]})` };
  }
}

/** T-360: a `command` that runs Node: bare `node`, or an absolute path ending in node / node.exe (kept, not rewritten). */
const isNodeCommand = (c) => /(^|[\\/])node(\.exe)?$/i.test(String(c ?? ''));

/**
 * T-360: the `claude` CLI calls that leave open-brain registered at user scope as `node <proxyPath>`
 * (build/build-proxy.js, T-315 S2: a rebuild reaches a running session with no /mcp reconnect). Pure.
 * - the retired open-brain-knowledge entry, when present, is removed first;
 * - open-brain absent: add;
 * - open-brain present, a Node command and exactly one arg equal to proxyPath (slashes and case ignored): no call;
 * - open-brain present with anything else (the old build/server.js, another checkout, another command): remove, add.
 * @returns {{ calls: string[][], notes: string[] }}
 */
export function claudeMcpPlan(servers, proxyPath) {
  const s = servers ?? {};
  const calls = [];
  const notes = [];
  if (s[CLAUDE_MCP_STALE]) {
    calls.push(['mcp', 'remove', CLAUDE_MCP_STALE, '--scope', 'user']);
    notes.push(`Removed stale ${CLAUDE_MCP_STALE} MCP entry (user scope)`);
  }
  const add = ['mcp', 'add', '--scope', 'user', CLAUDE_MCP_NAME, '--', 'node', proxyPath];
  const existing = s[CLAUDE_MCP_NAME];
  if (!existing) {
    calls.push(add);
    notes.push(`open-brain registered at user scope (node ${fwd(proxyPath)})`);
    return { calls, notes };
  }
  const args = Array.isArray(existing.args) ? existing.args : [];
  if (isNodeCommand(existing.command) && args.length === 1 && norm(args[0]) === norm(proxyPath)) {
    notes.push('open-brain already registered at user scope');
    return { calls, notes };
  }
  calls.push(['mcp', 'remove', CLAUDE_MCP_NAME, '--scope', 'user'], add);
  notes.push(`open-brain re-registered at user scope: ${[existing.command, ...args].map(fwd).join(' ')} -> node ${fwd(proxyPath)}`);
  return { calls, notes };
}

/** T-360: one argument quoted for cmd.exe when it holds a space or a cmd metacharacter. */
const winArg = (a) => (/[\s&|<>^()]/.test(a) ? `"${a}"` : a);

/** T-360: a `claude` call as a person would type it, for the messages that ask them to run it by hand. */
export const claudeCommandLine = (argv) => ['claude', ...argv].map(winArg).join(' ');

/**
 * T-360: run `claude <argv>`. On Windows `claude` is an npm `.cmd` shim, which Node spawns only through a shell
 * (EINVAL since Node 20.12), so the line is quoted for cmd.exe there; elsewhere it runs with no shell. `env` lets a
 * test put a stub `claude` first on PATH.
 * @returns {{ ok: boolean, status: number | null, out: string }}
 */
export function runClaude(argv, env = process.env) {
  const r = process.platform === 'win32'
    ? spawnSync(claudeCommandLine(argv), { shell: true, env, encoding: 'utf8' })
    : spawnSync('claude', argv, { env, encoding: 'utf8' });
  if (r.error) return { ok: false, status: null, out: String(r.error.message) };
  return { ok: r.status === 0, status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() };
}
