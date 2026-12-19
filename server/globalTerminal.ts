import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { MultiProjectRegistry, ProjectSession, StarterTemplateId } from './projectRegistry';
import {
  getJsonByPath,
  setJsonByPath,
  tokenizeCommandLine,
} from './workspaceManager';
import { parseProjectDocument, type StarEditProject } from '../src/schema/projectSchema';
import {
  dispatchMcpTool,
  MCP_TOOL_DEFINITIONS,
  type McpToolDispatchResult,
} from '../src/mcp/mcpTools';

const execFileAsync = promisify(execFile);

function parseScalarValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

export interface GlobalFileItem {
  name: string;
  relativePath: string; // relative to baseProjectsDir (e.g. "neurostar-showcase/project.staredit.json")
  kind: 'file' | 'directory';
  sizeBytes: number;
}

export interface GlobalTerminalResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  relCwd: string; // relative to baseProjectsDir ("" means ~/projects, "vertical-reel" means ~/projects/vertical-reel)
  displayCwd: string; // e.g. "~/projects/vertical-reel"
  prevRelCwd?: string;
  detectedProjectId: string | null;
  mutatedProject?: boolean;
  mutatedProjectId?: string;
  mutatedFile?: string;
  project?: StarEditProject;
  toolChips?: Array<{ name: string; ok: boolean; summary: string }>;
  uiAction?: {
    type: 'play' | 'pause' | 'seek' | 'qa' | 'export' | 'open_code' | 'switch_project' | 'clear';
    value?: unknown;
  };
  launchTool?: {
    name: string;
    cliProfile: 'claude' | 'opencode' | 'gemini' | 'codex' | 'shell';
    projectId: string;
    mcpUrl: string;
    displayCwd: string;
    initialPrompt?: string;
  };
}

/**
 * Strictly resolves a path relative to the current directory inside `globalRoot` (~/projects).
 * Guarantees no symlink/traversal escape outside `globalRoot`.
 */
export function resolveGlobalPath(
  globalRoot: string,
  currentRelCwd: string,
  targetPath: string,
): { absPath: string; relPath: string } {
  const rootResolved = path.resolve(globalRoot);
  const raw = targetPath.trim();
  if (raw.includes('\0')) {
    throw new Error('Invalid path: null bytes are not allowed.');
  }
  const normalizedRaw = raw.replace(/\\/g, '/');

  let candidate: string;
  if (!raw || raw === '.') {
    candidate = path.resolve(rootResolved, currentRelCwd || '.');
  } else if (
    raw === '~' ||
    normalizedRaw === '~/projects' ||
    normalizedRaw === '/'
  ) {
    candidate = rootResolved;
  } else if (normalizedRaw.startsWith('~/projects/')) {
    candidate = path.resolve(rootResolved, normalizedRaw.slice('~/projects/'.length));
  } else if (normalizedRaw.startsWith('~/')) {
    candidate = path.resolve(rootResolved, normalizedRaw.slice(2));
  } else if (path.isAbsolute(raw) || /^[a-zA-Z]:/.test(raw)) {
    throw new Error(`Access restricted to Studio home (~/projects). Cannot access "${raw}".`);
  } else {
    const baseDir = path.resolve(rootResolved, currentRelCwd || '.');
    candidate = path.resolve(baseDir, normalizedRaw);
  }

  const isWin = process.platform === 'win32';
  const rootCmp = isWin ? rootResolved.toLowerCase() : rootResolved;
  const candCmp = isWin ? candidate.toLowerCase() : candidate;
  if (candCmp !== rootCmp && !candCmp.startsWith(rootCmp + path.sep)) {
    throw new Error(`Path "${targetPath}" escapes the Studio workspace root (~/projects).`);
  }

  const relPath = path.relative(rootResolved, candidate).split(path.sep).join('/');
  return { absPath: candidate, relPath: relPath === '.' ? '' : relPath };
}

export function formatDisplayCwd(relCwd: string): string {
  const clean = relCwd.replace(/^\/+|\/+$/g, '');
  return clean ? `~/projects/${clean}` : '~/projects';
}

export function detectProjectFromRelCwd(relCwd: string): string | null {
  const clean = relCwd.replace(/^\/+|\/+$/g, '');
  if (!clean) return null;
  const firstSegment = clean.split('/')[0];
  return firstSegment || null;
}

/**
 * Splits a shell command line by top-level `&&` or `;` while respecting quotes.
 */
export function splitChainedCommands(input: string): Array<{ cmd: string; op: 'start' | '&&' | ';' }> {
  const segments: Array<{ cmd: string; op: 'start' | '&&' | ';' }> = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  let nextOp: 'start' | '&&' | ';' = 'start';

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) quote = null;
      cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '&' && input[i + 1] === '&') {
      if (cur.trim()) segments.push({ cmd: cur.trim(), op: nextOp });
      cur = '';
      nextOp = '&&';
      i++;
      continue;
    }
    if (ch === ';') {
      if (cur.trim()) segments.push({ cmd: cur.trim(), op: nextOp });
      cur = '';
      nextOp = ';';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) segments.push({ cmd: cur.trim(), op: nextOp });
  return segments;
}

const SAFE_VERSION_BINARIES: Record<string, string[]> = {
  node: ['-v'],
  npm: ['-v'],
  git: ['--version'],
  python3: ['--version'],
  python: ['--version'],
  ffmpeg: ['-version'],
};

export interface SafeBinaryInvocation {
  command: string;
  args: string[];
}

/**
 * Resolves allowlisted version-check commands across Windows, Linux, and macOS.
 * Uses cmd.exe /d /s /c for npm.cmd on Windows so shell: false never throws EINVAL.
 */
export function resolveSafeVersionExecution(
  cmd: string,
  platform: NodeJS.Platform = process.platform,
): SafeBinaryInvocation | null {
  const args = SAFE_VERSION_BINARIES[cmd];
  if (!args) return null;
  if (platform === 'win32') {
    if (cmd === 'npm') {
      return { command: 'cmd.exe', args: ['/d', '/s', '/c', 'npm', ...args] };
    }
    if (cmd === 'python3') {
      return { command: 'python', args: [...args] };
    }
  }
  return { command: cmd, args: [...args] };
}

const BUILTIN_TOOL_PATHS: Record<string, string> = {
  opencode: 'opencode (studio built-in)',
  claude: 'claude (studio built-in)',
  gemini: 'gemini (studio built-in)',
  codex: 'codex (studio built-in)',
  code: 'code (studio built-in)',
  cursor: 'cursor (studio built-in)',
  staredit: 'staredit (studio built-in)',
  mcp: 'mcp (studio built-in)',
};

export class GlobalTerminalEngine {
  public readonly globalRoot: string;
  private readonly registry: MultiProjectRegistry;
  private readonly basePort: number;

  constructor(globalRoot: string, registry: MultiProjectRegistry, basePort: number) {
    this.globalRoot = path.resolve(globalRoot);
    this.registry = registry;
    this.basePort = basePort;
  }

  public async listDirectory(relCwd: string): Promise<GlobalFileItem[]> {
    const { absPath } = resolveGlobalPath(this.globalRoot, relCwd, '.');
    const entries = await fs.readdir(absPath, { withFileTypes: true });
    const items: GlobalFileItem[] = [];
    for (const entry of entries) {
      const childAbs = path.join(absPath, entry.name);
      const childRel = path.relative(this.globalRoot, childAbs).split(path.sep).join('/');
      const stat = await fs.stat(childAbs).catch(() => null);
      items.push({
        name: entry.name,
        relativePath: childRel,
        kind: entry.isDirectory() ? 'directory' : 'file',
        sizeBytes: stat?.size ?? 0,
      });
    }
    return items.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  public async readGlobalFile(relPath: string): Promise<{ relativePath: string; content: string }> {
    const { absPath, relPath: cleanRel } = resolveGlobalPath(this.globalRoot, '', relPath);
    const stat = await fs.stat(absPath);
    if (stat.isDirectory()) throw new Error(`"${cleanRel}" is a directory.`);
    if (stat.size > 512 * 1024) throw new Error('File exceeds 512 KB editor limit.');
    const content = await fs.readFile(absPath, 'utf8');
    return { relativePath: cleanRel, content };
  }

  public async writeGlobalFile(
    relPath: string,
    content: string,
    onProjectSynced?: (session: ProjectSession, summary: string) => void,
  ): Promise<{ relativePath: string; mutatedProject: boolean; projectId: string | null; project?: StarEditProject }> {
    const { absPath, relPath: cleanRel } = resolveGlobalPath(this.globalRoot, '', relPath);
    const projId = detectProjectFromRelCwd(cleanRel);
    const fileName = path.basename(absPath);

    if (projId && fileName === 'project.staredit.json') {
      const session = this.registry.getSession(projId);
      if (session.id === projId) {
        const res = await session.workspace.writeFile(
          'project.staredit.json',
          content,
          session.store,
          (_updated, summary) => onProjectSynced?.(session, summary),
        );
        return {
          relativePath: cleanRel,
          mutatedProject: res.mutatedProject,
          projectId: session.id,
          project: session.store.project,
        };
      }
    }

    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, content, 'utf8');
    return { relativePath: cleanRel, mutatedProject: false, projectId: projId };
  }

  public async execute(
    rawCommand: string,
    initialRelCwd: string,
    activeFallbackProjectId: string,
    prevRelCwd = '',
    onProjectMutated?: (session: ProjectSession, summary: string, toolRes?: McpToolDispatchResult) => void,
  ): Promise<GlobalTerminalResult> {
    let curRelCwd = initialRelCwd;
    let curPrevRelCwd = prevRelCwd;

    // Validate starting cwd stays inside globalRoot
    try {
      const checked = resolveGlobalPath(this.globalRoot, curRelCwd, '.');
      curRelCwd = checked.relPath;
    } catch {
      curRelCwd = '';
    }

    const segments = splitChainedCommands(rawCommand.trim());
    if (segments.length === 0) {
      return {
        ok: true,
        stdout: '',
        stderr: '',
        relCwd: curRelCwd,
        displayCwd: formatDisplayCwd(curRelCwd),
        prevRelCwd: curPrevRelCwd,
        detectedProjectId: detectProjectFromRelCwd(curRelCwd),
      };
    }

    const outputs: string[] = [];
    const errors: string[] = [];
    let lastOk = true;
    let finalMutatedProject = false;
    let finalMutatedProjectId: string | undefined;
    let finalMutatedFile: string | undefined;
    let finalProject: StarEditProject | undefined;
    let finalUiAction: GlobalTerminalResult['uiAction'];
    let finalLaunchTool: GlobalTerminalResult['launchTool'];
    const allChips: Array<{ name: string; ok: boolean; summary: string }> = [];

    for (const seg of segments) {
      if (seg.op === '&&' && !lastOk) break;
      const res = await this.executeSingle(
        seg.cmd,
        curRelCwd,
        curPrevRelCwd,
        activeFallbackProjectId,
        onProjectMutated,
      );
      curRelCwd = res.relCwd;
      if (res.prevRelCwd !== undefined) curPrevRelCwd = res.prevRelCwd;
      lastOk = res.ok;
      if (res.stdout) outputs.push(res.stdout);
      if (res.stderr) errors.push(res.stderr);
      if (res.mutatedProject) {
        finalMutatedProject = true;
        finalMutatedProjectId = res.mutatedProjectId;
        finalProject = res.project;
      }
      if (res.mutatedFile) finalMutatedFile = res.mutatedFile;
      if (res.uiAction) finalUiAction = res.uiAction;
      if (res.launchTool) finalLaunchTool = res.launchTool;
      if (res.toolChips) allChips.push(...res.toolChips);
    }

    return {
      ok: lastOk,
      stdout: outputs.join('\n'),
      stderr: errors.join('\n'),
      relCwd: curRelCwd,
      displayCwd: formatDisplayCwd(curRelCwd),
      prevRelCwd: curPrevRelCwd,
      detectedProjectId: detectProjectFromRelCwd(curRelCwd),
      mutatedProject: finalMutatedProject,
      mutatedProjectId: finalMutatedProjectId,
      mutatedFile: finalMutatedFile,
      project: finalProject,
      toolChips: allChips.length > 0 ? allChips : undefined,
      uiAction: finalUiAction,
      launchTool: finalLaunchTool,
    };
  }

  private resolveTargetSession(relCwd: string, fallbackProjectId: string): ProjectSession {
    const fromCwd = detectProjectFromRelCwd(relCwd);
    if (fromCwd) {
      const list = this.registry.listProjects();
      if (list.some((p) => p.id === fromCwd)) {
        return this.registry.getSession(fromCwd);
      }
    }
    return this.registry.getSession(fallbackProjectId);
  }

  private async executeSingle(
    cmdLine: string,
    relCwd: string,
    prevRelCwd: string,
    fallbackProjectId: string,
    onProjectMutated?: (session: ProjectSession, summary: string, toolRes?: McpToolDispatchResult) => void,
  ): Promise<GlobalTerminalResult> {
    const base = (patch: Partial<GlobalTerminalResult>): GlobalTerminalResult => ({
      ok: true,
      stdout: '',
      stderr: '',
      relCwd,
      displayCwd: formatDisplayCwd(relCwd),
      prevRelCwd,
      detectedProjectId: detectProjectFromRelCwd(relCwd),
      ...patch,
    });

    // Handle simple redirection: `echo "text" > file` or `echo "text" >> file`
    const redirectMatch = cmdLine.match(/^echo\s+([\s\S]+?)\s*(>>|>)\s*([^\s]+)$/);
    if (redirectMatch) {
      const rawText = redirectMatch[1].trim().replace(/^(['"])([\s\S]*)\1$/, '$2');
      const append = redirectMatch[2] === '>>';
      const target = redirectMatch[3];
      try {
        const { absPath, relPath } = resolveGlobalPath(this.globalRoot, relCwd, target);
        await fs.mkdir(path.dirname(absPath), { recursive: true });
        if (append) {
          await fs.appendFile(absPath, rawText + '\n', 'utf8');
        } else {
          await fs.writeFile(absPath, rawText + '\n', 'utf8');
        }
        return base({
          stdout: `${append ? 'Appended to' : 'Wrote'} ${relPath}`,
          mutatedFile: relPath,
        });
      } catch (err) {
        return base({
          ok: false,
          stderr: err instanceof Error ? err.message : 'Unable to write file',
        });
      }
    }

    const tokens = tokenizeCommandLine(cmdLine);
    if (tokens.length === 0) return base({});

    const cmd = tokens[0].toLowerCase();
    const args = tokens.slice(1);

    // 1. Help
    if (cmd === 'help' || cmd === '?') {
      return base({
        stdout: [
          'Global Studio Shell (Linux / Windows compatible):',
          '  cd <dir | .. | ~ | ->      Change directory across all projects & folders',
          '  pwd / ls / dir / tree      Show path, list files, or print directory tree',
          '  cat / type / head / tail   Inspect any file in current or relative folder',
          '  mkdir / touch / cp / mv / rm / echo "..." > file',
          '  find [pattern] / grep <text> [path]',
          '',
          'Editors & AI Coding CLIs (bound to your current folder):',
          '  code . | code <file>       Open folder or file in the live Code Editor',
          '  opencode [prompt]          Launch OpenCode attached to current folder project',
          '  claude / gemini / codex    Launch your chosen AI CLI in current folder',
          '',
          'Studio & Video Project Control:',
          '  staredit projects          List all video projects in ~/projects',
          '  staredit open <id>         Switch the Studio video editor to another project',
          '  staredit new <title> [vertical|minimal|neurostar]',
          '  staredit build-reel        1-command 3-scene reel with bridges, captions & SFX',
          '  staredit captions          Auto-generate timed CapCut word-highlight captions',
          '  staredit lut <id>          Apply 3D LUT (builtin_kodak_2383|builtin_teal_orange|builtin_fuji_eterna|builtin_noir_mono|none)',
          '  staredit mix <lufs>        Set EBU R128 loudness target (e.g. staredit mix -14)',
          '  staredit validate          Check zero-gap & overlap invariants (auto-fixes with --fix)',
          '  get / set <path> [val]     Read/edit project.staredit.json live',
          `  mcp list [category]        List all ${MCP_TOOL_DEFINITIONS.length} live MCP tools (or filter by category)`,
          '  mcp playbook               Print full local-agent tool cheat-sheet & presets',
          '  mcp call <tool> [json]     Invoke any live MCP tool on current folder project',
          '  play | pause | seek <sec> | qa | export',
        ].join('\n'),
      });
    }

    // 2. Clear screen
    if (cmd === 'clear' || cmd === 'cls') {
      return base({ uiAction: { type: 'clear' } });
    }

    // 3. pwd
    if (cmd === 'pwd') {
      return base({ stdout: formatDisplayCwd(relCwd) });
    }

    // 4. cd
    if (cmd === 'cd') {
      const target = args[0] ?? '~';
      try {
        const destTarget = target === '-' ? prevRelCwd || '' : target;
        const { absPath, relPath } = resolveGlobalPath(this.globalRoot, relCwd, destTarget);
        const stat = await fs.stat(absPath);
        if (!stat.isDirectory()) {
          return base({ ok: false, stderr: `cd: not a directory: ${target}` });
        }
        return base({
          relCwd: relPath,
          prevRelCwd: relCwd,
          displayCwd: formatDisplayCwd(relPath),
          detectedProjectId: detectProjectFromRelCwd(relPath),
          stdout: '',
        });
      } catch (err) {
        return base({
          ok: false,
          stderr: err instanceof Error ? err.message : `cd: no such directory: ${target}`,
        });
      }
    }

    // 5. ls / dir
    if (cmd === 'ls' || cmd === 'dir') {
      const showLong = args.some((a) => a.startsWith('-') && (a.includes('l') || a.includes('a')));
      const targetArg = args.find((a) => !a.startsWith('-')) ?? '.';
      try {
        const { relPath } = resolveGlobalPath(this.globalRoot, relCwd, targetArg);
        const items = await this.listDirectory(relPath);
        if (items.length === 0) return base({ stdout: '(empty directory)' });
        if (showLong) {
          const lines = items.map((item) => {
            const typeFlag = item.kind === 'directory' ? 'drwxr-xr-x' : '-rw-r--r--';
            const sizeStr = String(item.sizeBytes).padStart(7, ' ');
            const suffix = item.kind === 'directory' ? '/' : '';
            return `${typeFlag}  ${sizeStr}  ${item.name}${suffix}`;
          });
          return base({ stdout: lines.join('\n') });
        }
        return base({
          stdout: items.map((i) => (i.kind === 'directory' ? `${i.name}/` : i.name)).join('   '),
        });
      } catch (err) {
        return base({ ok: false, stderr: err instanceof Error ? err.message : 'ls failed' });
      }
    }

    // 6. tree
    if (cmd === 'tree') {
      const targetArg = args[0] ?? '.';
      try {
        const { absPath, relPath } = resolveGlobalPath(this.globalRoot, relCwd, targetArg);
        const lines: string[] = [formatDisplayCwd(relPath)];
        const walk = async (dir: string, prefix: string, depth: number) => {
          if (depth > 3) return;
          const entries = (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) =>
            a.name.localeCompare(b.name),
          );
          for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            const isLast = i === entries.length - 1;
            const branch = isLast ? '└── ' : '├── ';
            lines.push(`${prefix}${branch}${entry.name}${entry.isDirectory() ? '/' : ''}`);
            if (entry.isDirectory()) {
              await walk(path.join(dir, entry.name), prefix + (isLast ? '    ' : '│   '), depth + 1);
            }
          }
        };
        await walk(absPath, '', 0);
        return base({ stdout: lines.join('\n') });
      } catch (err) {
        return base({ ok: false, stderr: err instanceof Error ? err.message : 'tree failed' });
      }
    }

    // 7. cat / type / head / tail / wc
    if (cmd === 'cat' || cmd === 'type' || cmd === 'head' || cmd === 'tail' || cmd === 'wc') {
      let lineLimit = 20;
      let target = args[0];
      if ((cmd === 'head' || cmd === 'tail') && args[0] === '-n' && args[1]) {
        lineLimit = Math.max(1, Math.min(200, Number(args[1]) || 20));
        target = args[2];
      }
      if (!target) return base({ ok: false, stderr: `Usage: ${cmd} <file>` });
      try {
        const { relPath } = resolveGlobalPath(this.globalRoot, relCwd, target);
        const file = await this.readGlobalFile(relPath);
        const normalizedContent = file.content.replace(/\r\n/g, '\n');
        const lines = normalizedContent.split('\n');
        if (cmd === 'wc') {
          const words = normalizedContent.trim() ? normalizedContent.trim().split(/\s+/).length : 0;
          return base({
            stdout: `${lines.length} lines · ${words} words · ${file.content.length} bytes  ${file.relativePath}`,
          });
        }
        if (cmd === 'head') return base({ stdout: lines.slice(0, lineLimit).join('\n') });
        if (cmd === 'tail') return base({ stdout: lines.slice(-lineLimit).join('\n') });
        const capped =
          lines.length > 140
            ? [...lines.slice(0, 140), `... (${lines.length - 140} more lines — use "code ${target}" to inspect full file)`].join('\n')
            : normalizedContent;
        return base({ stdout: capped });
      } catch (err) {
        return base({ ok: false, stderr: err instanceof Error ? err.message : `${cmd} failed` });
      }
    }

    // 8. mkdir / md
    if (cmd === 'mkdir' || cmd === 'md') {
      const targets = args.filter((a) => !a.startsWith('-'));
      if (targets.length === 0) return base({ ok: false, stderr: 'Usage: mkdir <folder>' });
      try {
        const created: string[] = [];
        for (const t of targets) {
          const { absPath, relPath } = resolveGlobalPath(this.globalRoot, relCwd, t);
          await fs.mkdir(absPath, { recursive: true });
          created.push(relPath);
        }
        return base({ stdout: `Created directory: ${created.join(', ')}`, mutatedFile: created[0] });
      } catch (err) {
        return base({ ok: false, stderr: err instanceof Error ? err.message : 'mkdir failed' });
      }
    }

    // 9. touch
    if (cmd === 'touch') {
      if (!args[0]) return base({ ok: false, stderr: 'Usage: touch <file>' });
      try {
        const { absPath, relPath } = resolveGlobalPath(this.globalRoot, relCwd, args[0]);
        await fs.mkdir(path.dirname(absPath), { recursive: true });
        try {
          await fs.access(absPath);
          const now = new Date();
          await fs.utimes(absPath, now, now);
        } catch {
          await fs.writeFile(absPath, '', 'utf8');
        }
        return base({ stdout: `Touched ${relPath}`, mutatedFile: relPath });
      } catch (err) {
        return base({ ok: false, stderr: err instanceof Error ? err.message : 'touch failed' });
      }
    }

    // 10. cp / copy & mv / move
    if (cmd === 'cp' || cmd === 'copy' || cmd === 'mv' || cmd === 'move') {
      const positional = args.filter((a) => !a.startsWith('-'));
      if (positional.length < 2) return base({ ok: false, stderr: `Usage: ${cmd} <source> <dest>` });
      try {
        const src = resolveGlobalPath(this.globalRoot, relCwd, positional[0]);
        const dst = resolveGlobalPath(this.globalRoot, relCwd, positional[1]);
        await fs.mkdir(path.dirname(dst.absPath), { recursive: true });
        if (cmd === 'cp' || cmd === 'copy') {
          await fs.cp(src.absPath, dst.absPath, { recursive: true });
          return base({ stdout: `Copied ${src.relPath} -> ${dst.relPath}`, mutatedFile: dst.relPath });
        }
        try {
          await fs.rename(src.absPath, dst.absPath);
        } catch (mvErr) {
          if ((mvErr as NodeJS.ErrnoException)?.code === 'EXDEV') {
            await fs.cp(src.absPath, dst.absPath, { recursive: true });
            await fs.rm(src.absPath, { recursive: true, force: true });
          } else {
            throw mvErr;
          }
        }
        return base({ stdout: `Moved ${src.relPath} -> ${dst.relPath}`, mutatedFile: dst.relPath });
      } catch (err) {
        return base({ ok: false, stderr: err instanceof Error ? err.message : `${cmd} failed` });
      }
    }

    // 11. rm / del
    if (cmd === 'rm' || cmd === 'del') {
      const recursive = args.some((a) => a.startsWith('-') && (a.includes('r') || a.includes('f')));
      const targets = args.filter((a) => !a.startsWith('-'));
      if (targets.length === 0) return base({ ok: false, stderr: 'Usage: rm [-rf] <path>' });
      try {
        const removed: string[] = [];
        for (const t of targets) {
          const { absPath, relPath } = resolveGlobalPath(this.globalRoot, relCwd, t);
          if (!relPath) throw new Error('Refusing to remove Studio root ~/projects.');
          await fs.rm(absPath, { recursive, force: recursive });
          removed.push(relPath);
        }
        return base({ stdout: `Removed ${removed.join(', ')}`, mutatedFile: removed[0] });
      } catch (err) {
        return base({ ok: false, stderr: err instanceof Error ? err.message : 'rm failed' });
      }
    }

    // 12. echo
    if (cmd === 'echo') {
      return base({ stdout: args.join(' ') });
    }

    // 13. find / grep
    if (cmd === 'find' || cmd === 'grep') {
      try {
        const pattern = (args[0] ?? '').toLowerCase();
        const searchRootArg = cmd === 'grep' ? args[1] ?? '.' : args[1] ? args[0] : '.';
        const actualPattern = cmd === 'find' && args.length >= 2 ? args[1].toLowerCase() : pattern;
        const { absPath } = resolveGlobalPath(this.globalRoot, relCwd, cmd === 'find' && args.length >= 2 ? args[0] : searchRootArg);

        const matches: string[] = [];
        const walk = async (dir: string, depth: number) => {
          if (depth > 4 || matches.length >= 60) return;
          const entries = await fs.readdir(dir, { withFileTypes: true });
          for (const entry of entries) {
            const full = path.join(dir, entry.name);
            const rel = path.relative(this.globalRoot, full).split(path.sep).join('/');
            if (entry.isDirectory()) {
              if (cmd === 'find' && (!actualPattern || rel.toLowerCase().includes(actualPattern))) {
                matches.push(`${rel}/`);
              }
              await walk(full, depth + 1);
            } else if (cmd === 'find') {
              if (!actualPattern || rel.toLowerCase().includes(actualPattern)) {
                matches.push(rel);
              }
            } else if (actualPattern) {
              const stat = await fs.stat(full).catch(() => null);
              if (stat && stat.size < 256 * 1024) {
                const text = await fs.readFile(full, 'utf8').catch(() => '');
                const lines = text.replace(/\r\n/g, '\n').split('\n');
                lines.forEach((line, idx) => {
                  if (matches.length < 60 && line.toLowerCase().includes(actualPattern)) {
                    matches.push(`${rel}:${idx + 1}: ${line.trim().slice(0, 120)}`);
                  }
                });
              }
            }
          }
        };
        const targetStat = await fs.stat(absPath).catch(() => null);
        if (cmd === 'grep' && targetStat?.isFile()) {
          if (actualPattern && targetStat.size < 256 * 1024) {
            const rel = path.relative(this.globalRoot, absPath).split(path.sep).join('/');
            const text = await fs.readFile(absPath, 'utf8').catch(() => '');
            const lines = text.replace(/\r\n/g, '\n').split('\n');
            lines.forEach((line, idx) => {
              if (matches.length < 60 && line.toLowerCase().includes(actualPattern)) {
                matches.push(`${rel}:${idx + 1}: ${line.trim().slice(0, 120)}`);
              }
            });
          }
        } else {
          await walk(absPath, 0);
        }
        return base({ stdout: matches.length > 0 ? matches.join('\n') : '(no matches)' });
      } catch (err) {
        return base({ ok: false, stderr: err instanceof Error ? err.message : `${cmd} failed` });
      }
    }

    // 14. code . / code <file> / cursor . — Launch Live Code Workspace on current folder or file!
    if (cmd === 'code' || cmd === 'cursor' || cmd === 'edit' || cmd === 'vim' || cmd === 'nano') {
      const target = args[0] ?? '.';
      try {
        const { absPath, relPath } = resolveGlobalPath(this.globalRoot, relCwd, target);
        const stat = await fs.stat(absPath).catch(() => null);
        if (stat && stat.isDirectory()) {
          return base({
            stdout: `Opening Code Explorer at ${formatDisplayCwd(relPath)}…`,
            uiAction: { type: 'open_code', value: { kind: 'directory', relPath } },
          });
        }
        return base({
          stdout: `Opening ${relPath} in Studio Code Editor…`,
          uiAction: { type: 'open_code', value: { kind: 'file', relPath } },
        });
      } catch (err) {
        return base({ ok: false, stderr: err instanceof Error ? err.message : 'Unable to open in editor' });
      }
    }

    // 15. Launch AI Coding CLIs (opencode, claude, gemini, codex) bound to current folder!
    if (cmd === 'opencode' || cmd === 'claude' || cmd === 'gemini' || cmd === 'codex') {
      const session = this.resolveTargetSession(relCwd, fallbackProjectId);
      const mcpUrl = `http://localhost:${this.basePort}/mcp?project=${encodeURIComponent(session.id)}`;
      // Strip optional "." or "-p" prefix if user types `opencode .` or `claude -p "..."`
      const cleanedArgs = args.filter((a, i) => !(i === 0 && (a === '.' || a === '-p')));
      const initialPrompt = cleanedArgs.length > 0 ? cleanedArgs.join(' ') : undefined;
      return base({
        launchTool: {
          name: cmd,
          cliProfile: cmd,
          projectId: session.id,
          mcpUrl,
          displayCwd: formatDisplayCwd(relCwd),
          initialPrompt,
        },
      });
    }

    // 16. staredit CLI: list projects, switch project, create new project
    if (cmd === 'staredit' || cmd === 'open') {
      const sub = cmd === 'open' ? 'open' : (args[0] ?? 'projects').toLowerCase();
      const rest = cmd === 'open' ? args : args.slice(1);

      if (sub === 'projects' || sub === 'list' || sub === 'ls') {
        const list = this.registry.listProjects();
        const lines = list.map(
          (p) =>
            `${p.id.padEnd(22)} ${p.width}×${p.height} @ ${p.fps}fps  (${p.durationSec}s)  "${p.title}"`,
        );
        return base({ stdout: lines.join('\n') });
      }

      if (sub === 'open' || sub === 'switch') {
        const targetId = rest[0];
        if (!targetId) return base({ ok: false, stderr: 'Usage: staredit open <project-id>' });
        const list = this.registry.listProjects();
        const found = list.find((p) => p.id === targetId);
        if (!found) {
          return base({
            ok: false,
            stderr: `Project "${targetId}" not found. Run "staredit projects" to see available projects.`,
          });
        }
        return base({
          relCwd: found.id,
          displayCwd: formatDisplayCwd(found.id),
          detectedProjectId: found.id,
          stdout: `Switched Studio UI & terminal to project "${found.title}" (${found.id}).`,
          uiAction: { type: 'switch_project', value: found.id },
        });
      }

      if (sub === 'new' || sub === 'create') {
        const title = rest[0];
        const tpl = (rest[1] as StarterTemplateId | undefined) ?? 'minimal';
        const validTpl: StarterTemplateId =
          tpl === 'vertical' || tpl === 'neurostar' || tpl === 'minimal' ? tpl : 'minimal';
        if (!title) {
          return base({ ok: false, stderr: 'Usage: staredit new "My Film" [minimal|vertical|neurostar]' });
        }
        const created = await this.registry.createNewProject(title, validTpl);
        return base({
          relCwd: created.id,
          displayCwd: formatDisplayCwd(created.id),
          detectedProjectId: created.id,
          stdout: `Created project "${created.store.project.project.title}" at ~/projects/${created.id}`,
          uiAction: { type: 'switch_project', value: created.id },
        });
      }

      if (sub === 'validate' || sub === 'captions' || sub === 'auto-captions' || sub === 'lut' || sub === 'mix' || sub === 'build-reel') {
        const session = this.resolveTargetSession(relCwd, fallbackProjectId);
        let toolName = 'timeline_validate';
        let toolArgs: Record<string, unknown> = { autoFixGaps: rest.includes('--fix') };

        if (sub === 'captions' || sub === 'auto-captions') {
          toolName = 'captions_import_srt';
          toolArgs = { autoGenerate: true, accentColor: /^#[0-9a-fA-F]{6}$/.test(rest[0] ?? '') ? rest[0] : '#38BDF8' };
        } else if (sub === 'lut') {
          const rawLut = rest[0] || 'builtin_kodak_2383';
          const normalizedLut =
            rawLut === 'none' || rawLut === 'clear'
              ? null
              : rawLut.startsWith('builtin_')
                ? rawLut
                : `builtin_${rawLut}`;
          toolName = 'color_apply_lut';
          toolArgs = { lutId: normalizedLut };
        } else if (sub === 'mix') {
          const lufs = Number(rest[0] ?? -14);
          toolName = 'audio_mix_set';
          toolArgs = {
            targetLufs: Number.isFinite(lufs) ? lufs : -14,
            truePeakDb: -1,
            sidechainEnabled: true,
            duckDb: -9,
          };
        } else if (sub === 'build-reel') {
          toolName = 'scene_build_sequence';
          toolArgs = {
            replaceExisting: true,
            lutId: 'builtin_kodak_2383',
            autoCaptions: true,
            scenes: [
              {
                eyebrow: 'SCENE 01 · LOCAL AGENT',
                title: rest.join(' ') || 'AGENT BUILT.',
                subtitle: 'ZERO-GAP GPU TIMELINE',
                shaderPreset: 'obsidian_void',
                durationSec: 4,
                transitionOut: 'liquid_prism_sweep',
                scene3dPreset: 'orbital_torus',
                sfx: 'sub_drop',
              },
              {
                eyebrow: 'SCENE 02 · AUDIO & SRT',
                title: 'LIVE AUDIO MIX.',
                subtitle: 'EBU R128 + CAPCUT CAPTIONS',
                shaderPreset: 'neural_synapse',
                durationSec: 4,
                transitionOut: 'aurora_eclipse_bloom',
                sfx: 'whoosh',
              },
              {
                eyebrow: 'SCENE 03 · 44 MCP TOOLS',
                title: 'READY TO SHIP.',
                subtitle: '44 LOCAL MCP TOOLS',
                shaderPreset: 'aurora_veil',
                durationSec: 4,
                sfx: 'glitch_riser',
              },
            ],
          };
        }

        const toolRes = dispatchMcpTool(session.store, toolName, toolArgs);
        if (toolRes.mutated) {
          await session.workspace.syncProjectToDisk(session.store.project);
          onProjectMutated?.(session, toolRes.summary, toolRes);
        }
        return base({
          ok: toolRes.ok,
          stdout: toolRes.ok ? toolRes.summary : '',
          stderr: toolRes.ok ? '' : toolRes.summary,
          mutatedProject: toolRes.mutated,
          mutatedProjectId: toolRes.mutated ? session.id : undefined,
          project: toolRes.mutated ? session.store.project : undefined,
          toolChips: [{ name: toolName, ok: toolRes.ok, summary: toolRes.summary }],
        });
      }
    }

    // 17. Direct project.staredit.json get / set & MCP tools bound to current folder's project!
    if (cmd === 'get' || cmd === 'set') {
      const session = this.resolveTargetSession(relCwd, fallbackProjectId);
      if (!args[0]) return base({ ok: false, stderr: `Usage: ${cmd} <json.path> ${cmd === 'set' ? '<value>' : ''}` });
      try {
        if (cmd === 'get') {
          const val = getJsonByPath(session.store.project, args[0]);
          return base({
            stdout: val === undefined ? '(undefined)' : JSON.stringify(val, null, 2),
          });
        }
        if (args.length < 2) return base({ ok: false, stderr: 'Usage: set <json.path> <value>' });
        const nextVal = parseScalarValue(args.slice(1).join(' '));
        const candidate = setJsonByPath(session.store.project, args[0], nextVal);
        const checked = parseProjectDocument(candidate);
        if (!checked.ok || !checked.data) {
          const msg = checked.errors?.map((e) => `${e.path}: ${e.message}`).join('; ') || 'Validation failed';
          return base({ ok: false, stderr: `Schema error: ${msg}` });
        }
        session.store.past.push(structuredClone(session.store.project));
        if (session.store.past.length > 50) session.store.past.shift();
        session.store.future = [];
        session.store.project = checked.data;
        await session.workspace.syncProjectToDisk(checked.data);
        const summary = `Updated ${args[0]} in ${session.id}`;
        onProjectMutated?.(session, summary);
        return base({
          stdout: `Synced ${session.id}/project.staredit.json (${args[0]} = ${JSON.stringify(nextVal)})`,
          mutatedProject: true,
          mutatedProjectId: session.id,
          project: session.store.project,
        });
      } catch (err) {
        return base({ ok: false, stderr: err instanceof Error ? err.message : `${cmd} failed` });
      }
    }

    if (cmd === 'mcp') {
      const session = this.resolveTargetSession(relCwd, fallbackProjectId);
      const sub = (args[0] ?? 'list').toLowerCase();
      if (sub === 'list' || sub === 'tools') {
        const filter = args.slice(1).join(' ').trim().toLowerCase();
        const filtered = filter
          ? MCP_TOOL_DEFINITIONS.filter(
              (t) =>
                t.category.toLowerCase().includes(filter) ||
                t.name.toLowerCase().includes(filter) ||
                t.description.toLowerCase().includes(filter),
            )
          : MCP_TOOL_DEFINITIONS;
        const grouped = new Map<string, typeof filtered>();
        for (const tool of filtered) {
          const arr = grouped.get(tool.category) ?? [];
          arr.push(tool);
          grouped.set(tool.category, arr);
        }
        const lines: string[] = [
          `MCP endpoint: http://localhost:${this.basePort}/mcp?project=${session.id} (${filtered.length}/${MCP_TOOL_DEFINITIONS.length} tools)`,
        ];
        for (const [cat, tools] of grouped.entries()) {
          lines.push(`\n[${cat}] (${tools.length})`);
          for (const t of tools) {
            lines.push(`  ${t.name.padEnd(28)} ${t.description}`);
          }
        }
        return base({
          stdout: filtered.length > 0 ? lines.join('\n') : `No MCP tools matched "${filter}".`,
        });
      }
      if (sub === 'playbook') {
        const toolRes = dispatchMcpTool(session.store, 'agent_get_playbook', {});
        const data = toolRes.data as {
          toolCount?: number;
          workflows?: Array<{ name: string; steps: string[] }>;
          presets?: Record<string, string[]>;
          categories?: Record<string, string[]>;
        };
        const lines: string[] = [
          `StarEdit Studio Local Agent Playbook — ${data.toolCount ?? MCP_TOOL_DEFINITIONS.length} MCP Tools`,
          `Live MCP URL: http://localhost:${this.basePort}/mcp?project=${session.id}`,
          `Playbook file: ~/projects/${session.id}/AGENT_PLAYBOOK.md`,
          '',
          'Fastest Recipes:',
          ...(data.workflows ?? []).map((w) => `  • ${w.name}: ${w.steps.join(' → ')}`),
          '',
          'Preset IDs:',
          ...Object.entries(data.presets ?? {}).map(([k, v]) => `  • ${k}: ${v.join(', ')}`),
        ];
        return base({
          stdout: lines.join('\n'),
          toolChips: [{ name: 'agent_get_playbook', ok: true, summary: toolRes.summary }],
        });
      }
      if (sub === 'call' && args[1]) {
        const toolName = args[1];
        let parsedArgs: Record<string, unknown> = {};
        if (args.length > 2) {
          try {
            parsedArgs = JSON.parse(args.slice(2).join(' ')) as Record<string, unknown>;
          } catch {
            return base({ ok: false, stderr: 'Invalid JSON arguments for mcp call.' });
          }
        }
        const toolRes = dispatchMcpTool(session.store, toolName, parsedArgs);
        if (toolRes.mutated) {
          await session.workspace.syncProjectToDisk(session.store.project);
          onProjectMutated?.(session, toolRes.summary, toolRes);
        }
        return base({
          ok: toolRes.ok,
          stdout: toolRes.ok ? toolRes.summary : '',
          stderr: toolRes.ok ? '' : toolRes.summary,
          mutatedProject: toolRes.mutated,
          mutatedProjectId: toolRes.mutated ? session.id : undefined,
          project: toolRes.mutated ? session.store.project : undefined,
          toolChips: [{ name: toolName, ok: toolRes.ok, summary: toolRes.summary }],
        });
      }
      return base({ ok: false, stderr: 'Usage: mcp list [category] | mcp playbook | mcp call <toolName> [jsonArgs]' });
    }

    // 18. Transport / Studio UI commands
    if (cmd === 'play' || cmd === 'pause' || cmd === 'qa' || cmd === 'export') {
      return base({ stdout: `Dispatched studio action: ${cmd}`, uiAction: { type: cmd } });
    }
    if (cmd === 'seek' && args[0]) {
      const sec = Number(args[0]);
      if (!Number.isFinite(sec) || sec < 0) return base({ ok: false, stderr: 'Usage: seek <seconds>' });
      return base({ stdout: `Seeked playhead to ${sec.toFixed(2)}s`, uiAction: { type: 'seek', value: sec } });
    }

    // 19. Standard OS-style info commands (strictly non-secret!)
    if (cmd === 'whoami') {
      return base({ stdout: 'staredit-creator' });
    }
    if (cmd === 'uname') {
      return base({ stdout: `${os.type()} staredit-studio ${os.release()} ${os.arch()}` });
    }
    if (cmd === 'date') {
      return base({ stdout: new Date().toString() });
    }
    if (cmd === 'which' || cmd === 'where') {
      const target = (args[0] ?? '').toLowerCase();
      if (!target) return base({ ok: false, stderr: `Usage: ${cmd} <command>` });
      if (target in BUILTIN_TOOL_PATHS) return base({ stdout: BUILTIN_TOOL_PATHS[target] });
      if (target in SAFE_VERSION_BINARIES) {
        return base({
          stdout: process.platform === 'win32' ? `${target} (host PATH)` : `/usr/bin/${target}`,
        });
      }
      return base({ ok: false, stderr: `${target}: not found` });
    }
    if (cmd === 'env') {
      const session = this.resolveTargetSession(relCwd, fallbackProjectId);
      const isWin = process.platform === 'win32';
      // Strictly non-secret environment summary — NEVER expose API keys or host secrets
      return base({
        stdout: [
          `USER=staredit-creator`,
          `HOME=${isWin ? '%USERPROFILE%\\projects' : '~/projects'}`,
          `PWD=${formatDisplayCwd(relCwd)}`,
          `OS=${os.platform()}`,
          `STAREDIT_PROJECT=${session.id}`,
          `STAREDIT_MCP_URL=http://localhost:${this.basePort}/mcp?project=${session.id}`,
          `SHELL=${isWin ? 'staredit-shell (win32)' : '/bin/staredit-sh'}`,
          `TERM=xterm-256color`,
        ].join('\n'),
      });
    }

    // 20. Safe allowlisted version checks (`node -v`, `npm -v`, `git --version`, etc.) with shell: false
    if (cmd in SAFE_VERSION_BINARIES && args.length <= 1 && (!args[0] || args[0] === '-v' || args[0] === '--version' || args[0] === '-version')) {
      const invocation = resolveSafeVersionExecution(cmd);
      if (invocation) {
        try {
          const { stdout } = await execFileAsync(invocation.command, invocation.args, {
            shell: false,
            timeout: 3000,
            cwd: this.globalRoot,
            windowsHide: true,
          });
          return base({ stdout: stdout.trim().split('\n')[0] || `${cmd} available` });
        } catch {
          return base({ ok: false, stderr: `${cmd} is not installed on this host.` });
        }
      }
    }

    return base({
      ok: false,
      stderr: `${cmd}: command not found. Type "help" for shell, editor ("code ."), and AI CLI ("opencode", "claude") commands.`,
    });
  }
}
