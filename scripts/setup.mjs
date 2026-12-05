#!/usr/bin/env node

/**
 * Self-Improving Agent — Setup Script
 * Builds open-brain MCP server, registers hooks, copies slash commands, and scaffolds the Obsidian vault.
 *
 * Usage:
 *   node scripts/setup.mjs          # normal install
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { withSessionHooks, withCursorMcp, withCursorSessionHook, withCursorRecallHook, repoRootFrom, copyCursorSlashCommands, commitHooksPlan, COMMIT_HOOKS_PATH, readUserMcpServers, claudeMcpPlan, claudeCommandLine, runClaude } from './setup-hooks.mjs';

const HOME = os.homedir();
const CLAUDE_DIR = path.join(HOME, '.claude');
const CURSOR_DIR = path.join(HOME, '.cursor');
const REPO_ROOT = repoRootFrom(import.meta.url);
const OPEN_BRAIN_DIR = path.join(REPO_ROOT, 'open-brain');
const OPEN_BRAIN_SERVER = path.join(OPEN_BRAIN_DIR, 'build', 'server.js');
const OPEN_BRAIN_BOOTSTRAP = path.join(OPEN_BRAIN_DIR, 'build', 'cli-bootstrap.js');
const OPEN_BRAIN_RECALL_TRIGGER = path.join(OPEN_BRAIN_DIR, 'build', 'cli-recall-trigger.js');

// Status indicators
const OK = '\u2713';
const SKIP = '\u00b7';
const FAIL = '\u2717';

let hadFailure = false;

function log(icon, msg) {
  console.log(`${icon} ${msg}`);
}

function checkPrerequisites() {
  const major = parseInt(process.version.slice(1).split('.')[0], 10);
  if (major < 22) {
    log(FAIL, `Node v22+ required, found ${process.version}`);
    process.exit(1);
  }

  try {
    execSync('npm --version', { stdio: 'pipe' });
  } catch {
    log(FAIL, 'npm not found on PATH');
    process.exit(1);
  }

  if (!fs.existsSync(OPEN_BRAIN_DIR)) {
    log(FAIL, `Cannot find open-brain/ — run this from the repo root`);
    process.exit(1);
  }

  log(OK, `Prerequisites OK (Node ${process.version})`);
}

function fileHash(filePath) {
  const content = fs.readFileSync(filePath);
  return createHash('sha256').update(content).digest('hex');
}

function filesIdentical(a, b) {
  if (!fs.existsSync(a) || !fs.existsSync(b)) return false;
  return fileHash(a) === fileHash(b);
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function copyFileIfChanged(src, dest) {
  if (filesIdentical(src, dest)) return false;
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
  return true;
}

function buildOpenBrain() {
  const serverJs = path.join(OPEN_BRAIN_DIR, 'build', 'server.js');

  try {
    // Install dependencies if node_modules is missing
    if (!fs.existsSync(path.join(OPEN_BRAIN_DIR, 'node_modules'))) {
      execSync('npm install', { cwd: OPEN_BRAIN_DIR, stdio: 'pipe' });
    }
    execSync('npm run build', { cwd: OPEN_BRAIN_DIR, stdio: 'pipe' });
  } catch (e) {
    log(FAIL, `open-brain build failed: ${e.message}`);
    hadFailure = true;
    return;
  }

  if (fs.existsSync(serverJs)) {
    log(OK, `open-brain built \u2192 ${OPEN_BRAIN_DIR}/build/`);
  } else {
    log(FAIL, 'open-brain build completed but server.js not found');
    hadFailure = true;
  }
}

function registerMcpServer() {
  // T-360: Claude Code reads user-scope MCP servers from ~/.claude.json. It never reads ~/.claude/.mcp.json, the file
  // setup used to write, so on a fresh install open-brain never connected. Read ~/.claude.json; register with the CLI.
  const proxyPath = path.join(OPEN_BRAIN_DIR, 'build', 'build-proxy.js');
  const byHand = (calls) => calls.map(claudeCommandLine).join(' && ');
  const r = readUserMcpServers(path.join(HOME, '.claude.json'));
  if (!r.ok) {
    log(FAIL, `open-brain MCP not registered: ${r.error}. Fix that file, then run: ${byHand(claudeMcpPlan({}, proxyPath).calls)}`);
    hadFailure = true;
    return;
  }

  // Remove stale knowledge-mcp entry if present
  const plan = claudeMcpPlan(r.servers, proxyPath);
  if (plan.calls.length === 0) {
    log(SKIP, `${plan.notes.join('; ')} \u2014 skipped`);
    return;
  }
  if (!runClaude(['--version']).ok) {
    log(FAIL, `claude CLI not found on PATH, so open-brain is NOT registered. Run: ${byHand(plan.calls)}`);
    hadFailure = true;
    return;
  }
  for (const call of plan.calls) {
    const res = runClaude(call);
    if (!res.ok) {
      log(FAIL, `${claudeCommandLine(call)} failed (exit ${res.status}): ${res.out.split('\n')[0]}. Run the rest by hand: ${byHand(plan.calls.slice(plan.calls.indexOf(call)))}`);
      hadFailure = true;
      return;
    }
  }
  for (const n of plan.notes) log(OK, n);
}

function registerHooks() {
  const settingsPath = path.join(CLAUDE_DIR, 'settings.json');
  let settings = {};

  if (fs.existsSync(settingsPath)) {
    settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
  }

  // SessionStart and SessionEnd, each checked on its own (R179-5).
  const r = withSessionHooks(settings, OPEN_BRAIN_DIR);
  for (const n of r.notes) log(n.includes('already registered') ? SKIP : OK, n);
  if (!r.changed) return;
  fs.writeFileSync(settingsPath, JSON.stringify(r.settings, null, 2) + '\n');
  log(OK, `Hooks written to ${settingsPath}`);
}

function registerCommitHooks() {
  let current = '';
  try {
    current = execSync('git config --get core.hooksPath', { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    current = ''; // exit 1: unset
  }
  // T-284b: the MAIN checkout's .githooks as an absolute path, so every worktree (sparse or not) runs the same hook.
  let target;
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    target = path.join(path.dirname(common), COMMIT_HOOKS_PATH).replace(/\\/g, '/');
  } catch (err) {
    log(FAIL, `git core.hooksPath not set: the main checkout was not found (${String(err.message).split('\n')[0]})`);
    hadFailure = true;
    return;
  }
  const plan = commitHooksPlan(current, target);
  if (!plan.set) {
    log(SKIP, plan.note);
    return;
  }
  try {
    execFileSync('git', ['config', 'core.hooksPath', target], { cwd: REPO_ROOT, stdio: 'pipe' });
    log(OK, plan.note);
  } catch (err) {
    log(FAIL, `git core.hooksPath not set: ${String(err.message).split('\n')[0]}`);
    hadFailure = true;
  }
}

function copySlashCommands() {
  const destDir = path.join(CLAUDE_DIR, 'commands');
  ensureDir(destDir);

  const repoCommandsDir = path.join(REPO_ROOT, 'project-template', '.claude', 'commands');

  if (!fs.existsSync(repoCommandsDir)) {
    log(SKIP, 'No .claude/commands/ in repo \u2014 skipped');
    return;
  }

  let copied = 0;
  for (const file of fs.readdirSync(repoCommandsDir)) {
    if (!file.endsWith('.md')) continue;
    const src = path.join(repoCommandsDir, file);
    const dest = path.join(destDir, file);
    if (copyFileIfChanged(src, dest)) copied++;
  }

  if (copied > 0) {
    log(OK, `${copied} Claude slash command(s) copied \u2192 ${destDir}`);
  } else {
    log(SKIP, 'Claude slash commands already up to date \u2014 skipped');
  }
}

function registerCursorMcp() {
  const mcpJsonPath = path.join(CURSOR_DIR, 'mcp.json');
  let config = {};

  if (fs.existsSync(mcpJsonPath)) {
    config = JSON.parse(fs.readFileSync(mcpJsonPath, 'utf-8'));
  }

  // T-235 P2-1: command is the ABSOLUTE path of the Node running this script, so
  // cursor-agent cannot resolve a bare `node` to a different Node (ABI mismatch).
  // OPEN_BRAIN_IDE (added by withCursorMcp) keeps Cursor's slot apart from Claude Code's.
  const r = withCursorMcp(config, OPEN_BRAIN_SERVER, process.execPath);
  if (!r.changed) {
    log(SKIP, 'Cursor open-brain MCP already registered — skipped');
    return;
  }

  ensureDir(CURSOR_DIR);
  fs.writeFileSync(mcpJsonPath, JSON.stringify(r.config, null, 2) + '\n');
  log(OK, r.notes[0]);
}

function registerCursorHooks() {
  const hooksPath = path.join(CURSOR_DIR, 'hooks.json');

  let config = { version: 1, hooks: {} };
  if (fs.existsSync(hooksPath)) {
    config = JSON.parse(fs.readFileSync(hooksPath, 'utf-8'));
  }

  const r = withCursorSessionHook(config, OPEN_BRAIN_BOOTSTRAP, process.execPath);
  for (const n of r.notes) log(n.includes('already') ? SKIP : OK, n);
  if (!r.changed) return;

  ensureDir(CURSOR_DIR);
  fs.writeFileSync(hooksPath, JSON.stringify(r.config, null, 2) + '\n');
}

function registerCursorRecallHook() {
  const hooksPath = path.join(CURSOR_DIR, 'hooks.json');

  let config = { version: 1, hooks: {} };
  if (fs.existsSync(hooksPath)) {
    config = JSON.parse(fs.readFileSync(hooksPath, 'utf-8'));
  }

  const r = withCursorRecallHook(config, OPEN_BRAIN_RECALL_TRIGGER, process.execPath);
  for (const n of r.notes) log(n.includes('already') ? SKIP : OK, n);
  if (!r.changed) return;

  ensureDir(CURSOR_DIR);
  fs.writeFileSync(hooksPath, JSON.stringify(r.config, null, 2) + '\n');
}

function installCursorSlashCommands() {
  const r = copyCursorSlashCommands(REPO_ROOT, CURSOR_DIR);
  const destDir = path.join(CURSOR_DIR, 'commands');
  if (r.missingTemplate) {
    log(SKIP, 'No project-template/.cursor/commands/ in repo \u2014 skipped');
    return;
  }
  for (const m of r.movedAside ?? []) {
    log(OK, `Preserved user Cursor command: moved ${m.from} \u2192 ${m.to}`);
  }
  if (r.copied > 0) {
    log(OK, `${r.copied} Cursor slash command(s) copied \u2192 ${destDir}`);
  } else if ((r.movedAside ?? []).length === 0) {
    log(SKIP, 'Cursor slash commands already up to date \u2014 skipped');
  }
}

function setupObsidianVault() {
  // Mirrors obsidianVaultDir() in open-brain/src/shared/paths.ts. This was
  // hardcoded to the abandoned v1 vault, so a v2 install never got a seeded
  // SKILL-INDEX.md — and skill-scan silently treats a missing index as
  // "no skills exist yet", re-proposing every distilled skill forever.
  const vaultRoot = process.env.OPEN_BRAIN_VAULT_DIR || path.join(HOME, 'Obsidian Vault v2');
  const dirs = ['Archive', 'Checkpoints', 'Experiences', 'Skill-Candidates', 'Skills', 'Summaries'];
  const templateFiles = {
    // The Domain column is the contract: parseExistingSkills() reads it to
    // decide which candidate clusters have already graduated into a skill.
    [path.join(vaultRoot, 'Skill-Candidates', 'SKILL-INDEX.md')]:
      '# Skill Index\n\n> Approved, reusable skills distilled from experience patterns.\n\n'
      + '## Skills\n\n'
      + '| Name | File | Domain | Problem Class | Source Project | Version |\n'
      + '|---|---|---|---|---|---|\n\n'
      + '## Pending Proposals\n\n'
      + '| Proposed Skill | Related Experiences | Domain | Status |\n'
      + '|---|---|---|---|\n',
    [path.join(vaultRoot, 'Skill-Candidates', 'SKILL-CANDIDATES.md')]:
      '# Skill Candidates\n\n> Experience clusters that may be worth distilling into skills.\n\n(none yet)\n'
  };

  let created = 0;

  for (const dir of dirs) {
    const fullPath = path.join(vaultRoot, dir);
    if (!fs.existsSync(fullPath)) {
      fs.mkdirSync(fullPath, { recursive: true });
      created++;
    }
  }

  for (const [filePath, content] of Object.entries(templateFiles)) {
    if (!fs.existsSync(filePath)) {
      ensureDir(path.dirname(filePath));
      fs.writeFileSync(filePath, content);
      created++;
    }
  }

  if (created > 0) {
    log(OK, `Obsidian vault scaffolded (${created} items) \u2192 ${vaultRoot}`);
  } else {
    log(SKIP, 'Obsidian vault already exists \u2014 skipped');
  }
}

function main() {
  console.log('\nSelf-Improving Agent Setup\n');

  checkPrerequisites();
  buildOpenBrain();
  registerMcpServer();
  registerHooks();
  registerCommitHooks();
  copySlashCommands();
  registerCursorMcp();
  registerCursorHooks();
  registerCursorRecallHook();
  installCursorSlashCommands();
  setupObsidianVault();

  console.log('');
  if (hadFailure) {
    console.log('Setup completed with errors. Review the output above.');
    process.exit(1);
  } else {
    console.log('Setup complete! Restart Claude Code and Cursor to activate MCP + hooks.');
  }
}

main();
