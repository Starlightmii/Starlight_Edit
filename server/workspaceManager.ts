import fs from 'node:fs/promises';
import { watch, type FSWatcher } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseProjectDocument, type StarEditProject } from '../src/schema/projectSchema';
import {
  dispatchMcpTool,
  MCP_TOOL_DEFINITIONS,
  type McpToolDispatchResult,
  type ProjectHistoryStore,
} from '../src/mcp/mcpTools';

export interface WorkspaceFileEntry {
  name: string;
  relativePath: string;
  kind: 'file' | 'directory';
  sizeBytes: number;
  updatedAt: string;
}

export interface WorkspaceCommandResult {
  ok: boolean;
  stdout: string;
  stderr?: string;
  cwd: string;
  mutatedProject?: boolean;
  mutatedFile?: string;
  toolChips?: Array<{ name: string; ok: boolean; summary: string }>;
  uiAction?: { type: string; value?: unknown };
  launchTool?: {
    name: string;
    cliProfile: 'claude' | 'opencode' | 'gemini' | 'codex' | 'shell';
    initialPrompt?: string;
  };
}

const MAX_FILE_WRITE_BYTES = 512 * 1024; // 512 KB cap for safe workspace writes

export function hashText(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * Strictly confines any relative path inside `workspaceRoot`.
 * Prevents `../` traversal, absolute escapes, null bytes, and sibling-prefix bypasses.
 */
export function resolveWorkspacePath(workspaceRoot: string, userRelativePath = ''): string {
  const normalizedRoot = path.resolve(workspaceRoot);
  const cleaned = String(userRelativePath ?? '').trim();

  if (cleaned.includes('\0')) {
    throw new Error('Invalid path: null bytes are not allowed.');
  }

  if (!cleaned || cleaned === '.' || cleaned === './') {
    return normalizedRoot;
  }

  if (path.isAbsolute(cleaned) || /^[a-zA-Z]:/.test(cleaned)) {
    throw new Error('Path must be relative to the project folder.');
  }

  const posixCleaned = cleaned.replace(/\\/g, '/');
  const resolved = path.resolve(normalizedRoot, posixCleaned);
  const isWin = process.platform === 'win32';
  const rootCmp = isWin ? normalizedRoot.toLowerCase() : normalizedRoot;
  const resCmp = isWin ? resolved.toLowerCase() : resolved;
  const prefix = rootCmp.endsWith(path.sep) ? rootCmp : `${rootCmp}${path.sep}`;
  if (resCmp !== rootCmp && !resCmp.startsWith(prefix)) {
    throw new Error(`Access denied: "${userRelativePath}" escapes the project workspace.`);
  }

  return resolved;
}

/**
 * Shell-style tokenizer supporting single/double quotes without invoking an OS shell.
 */
export function tokenizeCommandLine(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escapeNext = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escapeNext) {
      current += ch;
      escapeNext = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escapeNext = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }
  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

/**
 * Safe dot-path reader supporting numeric array indices (e.g. `tracks.2.clips.0.props.line1`).
 */
export function getJsonByPath(obj: unknown, dotPath: string): unknown {
  const cleaned = dotPath.replace(/^\.+/, '').trim();
  if (!cleaned) return obj;
  const parts = cleaned.split('.').filter(Boolean);
  let cursor: unknown = obj;
  for (const part of parts) {
    if (part === '__proto__' || part === 'constructor' || part === 'prototype') {
      throw new Error(`Forbidden property segment: ${part}`);
    }
    if (cursor === null || cursor === undefined || typeof cursor !== 'object') {
      return undefined;
    }
    if (Array.isArray(cursor)) {
      const idx = Number(part);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cursor.length) {
        return undefined;
      }
      cursor = cursor[idx];
    } else {
      cursor = (cursor as Record<string, unknown>)[part];
    }
  }
  return cursor;
}

/**
 * Safe immutable dot-path updater returning a cloned object.
 * Blocks prototype pollution keys.
 */
export function setJsonByPath<T>(obj: T, dotPath: string, nextValue: unknown): T {
  const cleaned = dotPath.replace(/^\.+/, '').trim();
  if (!cleaned) {
    throw new Error('JSON path cannot be empty.');
  }
  const parts = cleaned.split('.').filter(Boolean);
  for (const part of parts) {
    if (part === '__proto__' || part === 'constructor' || part === 'prototype') {
      throw new Error(`Forbidden property segment: ${part}`);
    }
  }

  const clone = structuredClone(obj) as unknown;
  let cursor: unknown = clone;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (cursor === null || cursor === undefined || typeof cursor !== 'object') {
      throw new Error(`Cannot traverse path "${dotPath}" at "${part}".`);
    }
    if (Array.isArray(cursor)) {
      const idx = Number(part);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cursor.length) {
        throw new Error(`Array index out of bounds at "${part}" in "${dotPath}".`);
      }
      cursor = cursor[idx];
    } else {
      const record = cursor as Record<string, unknown>;
      if (!(part in record) || record[part] === null || typeof record[part] !== 'object') {
        record[part] = {};
      }
      cursor = record[part];
    }
  }

  const leaf = parts[parts.length - 1];
  if (cursor === null || cursor === undefined || typeof cursor !== 'object') {
    throw new Error(`Cannot assign "${leaf}" on non-object.`);
  }
  if (Array.isArray(cursor)) {
    const idx = Number(leaf);
    if (!Number.isInteger(idx) || idx < 0 || idx >= cursor.length) {
      throw new Error(`Array index out of bounds at "${leaf}".`);
    }
    cursor[idx] = nextValue;
  } else {
    (cursor as Record<string, unknown>)[leaf] = nextValue;
  }

  return clone as T;
}

export function parseSmartLiteral(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return raw;
    }
  }
  return raw;
}

export class ProjectWorkspaceManager {
  public readonly workspaceRoot: string;
  public readonly displayCwd: string;
  public readonly projectJsonFilename = 'project.staredit.json';
  private lastWrittenHash = '';
  private watcher: FSWatcher | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private mcpUrl: string;

  constructor(baseProjectsDir: string, projectId: string, mcpUrl: string) {
    const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '') || 'neurostar-showcase';
    this.workspaceRoot = path.resolve(baseProjectsDir, safeId);
    this.displayCwd = `~/projects/${safeId}`;
    this.mcpUrl = mcpUrl;
  }

  public getProjectJsonPath(): string {
    return path.join(this.workspaceRoot, this.projectJsonFilename);
  }

  public async initialize(
    project: StarEditProject,
    options?: { preserveExisting?: boolean },
  ): Promise<void> {
    await fs.mkdir(this.workspaceRoot, { recursive: true });
    await fs.mkdir(path.join(this.workspaceRoot, 'shaders'), { recursive: true });
    await fs.mkdir(path.join(this.workspaceRoot, 'notes'), { recursive: true });

    if (options?.preserveExisting) {
      try {
        await fs.access(this.getProjectJsonPath());
      } catch {
        await this.syncProjectToDisk(project);
      }
    } else {
      await this.syncProjectToDisk(project);
    }

    const openCodeConfig = JSON.stringify(
      {
        $schema: 'https://opencode.ai/config.json',
        mcp: {
          staredit: {
            type: 'remote',
            url: this.mcpUrl,
            enabled: true,
          },
        },
      },
      null,
      2,
    );
    await this.writeIfMissing('opencode.json', openCodeConfig + '\n');

    const claudeMcpConfig = JSON.stringify(
      {
        mcpServers: {
          staredit: {
            type: 'http',
            url: this.mcpUrl,
          },
        },
      },
      null,
      2,
    );
    await this.writeIfMissing('.mcp.json', claudeMcpConfig + '\n');

    const readme = `# ${project.project.title} — StarEdit Studio v2.0 Project

This folder is live-synced with the running StarEdit Studio video editor.

## Live Files
- \`project.staredit.json\` — Declarative video timeline, keyframes, shaders, 3D stage & color grade. Any edit to this file reloads the video editor canvas instantaneously.
- \`AGENT_PLAYBOOK.md\` — Complete cheat-sheet of all ${MCP_TOOL_DEFINITIONS.length} live MCP tools, preset IDs, and 1-call agent macros.
- \`opencode.json\` — Pre-wired OpenCode MCP config pointing to \`${this.mcpUrl}\`.
- \`.mcp.json\` — Pre-wired Claude Code / MCP config pointing to \`${this.mcpUrl}\`.
- \`shaders/custom_wave.glsl\` — Custom WebGL2 fragment shader template.
- \`notes/storyboard.md\` — Scene-by-scene shot list.

## Quick Terminal Commands
- \`opencode\` / \`claude\` / \`gemini\` / \`codex\` — Launch your preferred AI agent inside this project folder
- \`ls\`, \`tree\`, \`cat AGENT_PLAYBOOK.md\` — Browse local project files & agent guide
- \`set project.title "New Title"\` — Edit \`project.staredit.json\` directly and see live UI updates
- \`mcp list [category]\` / \`mcp playbook\` / \`mcp call timeline_validate\` — Invoke live MCP tools
`;
    await this.writeIfMissing('README.md', readme);

    const groupedTools = new Map<string, typeof MCP_TOOL_DEFINITIONS>();
    for (const def of MCP_TOOL_DEFINITIONS) {
      const list = groupedTools.get(def.category) ?? [];
      list.push(def);
      groupedTools.set(def.category, list);
    }
    const toolSections = Array.from(groupedTools.entries())
      .map(
        ([cat, list]) =>
          `### ${cat} (${list.length})\n` +
          list.map((t) => `- \`${t.name}\` — ${t.description}`).join('\n'),
      )
      .join('\n\n');

    const playbookMd = `# StarEdit Studio v2.0 — Local Agent Playbook

Connect any local coding agent (OpenCode, Claude Code, Gemini CLI, Codex) to this live video project via:

- **MCP HTTP Endpoint**: \`${this.mcpUrl}\`
- **Claude Code**: \`claude mcp add staredit --transport http ${this.mcpUrl}\`
- **OpenCode**: auto-loaded via \`./opencode.json\`
- **Direct File Sync**: edit \`./project.staredit.json\` (validated & hot-reloaded in real time)

## Fastest Workflows
1. **Build a full multi-scene video in 1 call**: call \`scene_build_sequence\` with \`replaceExisting: true\`, optional \`lutId\`, \`autoCaptions: true\`, and \`scenes\` (\`title\`, \`subtitle\`, \`shaderPreset\`, \`durationSec\`, \`transitionOut\`, \`sfx\`, \`scene3dPreset\`).
2. **Audio & Captions polish**: call \`audio_detect_beats\` → \`audio_generate_sfx\` → \`audio_mix_set\` (\`targetLufs: -14\`, \`sidechainEnabled: true\`) → \`captions_import_srt\` (\`autoGenerate: true\`, \`accentColor: "#38BDF8"\`).
3. **Color & VFX**: call \`color_apply_lut\` (\`lutId\`: \`builtin_kodak_2383\` | \`builtin_teal_orange\` | \`builtin_fuji_eterna\` | \`builtin_noir_mono\`) + \`color_grade_set\` (lift/gamma/gain) + \`clip_set_crop_chroma\` / \`clip_set_shader_code\`.
4. **Always QA before export**: call \`timeline_validate\` (\`autoFixGaps: true\`), \`render_contact_sheet\`, then \`export_project\` (\`staredit_json\` | \`otio\` | \`ffmpeg_payload\`).

## All ${MCP_TOOL_DEFINITIONS.length} Live MCP Tools

${toolSections}
`;
    await this.writeIfMissing('AGENT_PLAYBOOK.md', playbookMd);

    const sampleShader = `#version 300 es
precision highp float;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_beat;
uniform float u_speed;
uniform float u_intensity;
out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution;
  float wave = sin(uv.x * 10.0 + u_time * 1.8 * u_speed) * 0.5 + 0.5;
  vec3 deep = vec3(0.03, 0.05, 0.10);
  vec3 accent = vec3(0.22, 0.74, 0.97);
  vec3 col = mix(deep, accent, wave * 0.42 * u_intensity);
  col += vec3(0.08, 0.16, 0.22) * u_beat;
  outColor = vec4(col, 1.0);
}
`;
    await this.writeIfMissing('shaders/custom_wave.glsl', sampleShader);

    const storyboard = `# Storyboard — ${project.project.title}

1. **00.0s – 05.0s**: Obsidian Void + Orbital Torus 3D + Kinetic Headline Slam ("AI AGENTS FORGET. MINE DREAM.")
2. **05.0s – 10.0s**: Liquid Glass + Bento Architecture Showcase
3. **10.0s – 15.0s**: Neural Synapse + 3D Knowledge Graph
4. **15.0s – 20.0s**: Aurora Veil + Bioluminescent Dreamer Constellation
5. **20.0s – 25.0s**: Amber CRT + Live Code Terminal
6. **25.0s – 30.0s**: Prism Refract + Voice Studio Captions
7. **30.0s – 35.0s**: Holo Grid + Architecture Benchmarks
`;
    await this.writeIfMissing('notes/storyboard.md', storyboard);
  }

  private async writeIfMissing(relPath: string, content: string): Promise<void> {
    const full = resolveWorkspacePath(this.workspaceRoot, relPath);
    try {
      await fs.access(full);
    } catch {
      await fs.writeFile(full, content, 'utf8');
    }
  }

  public async syncProjectToDisk(project: StarEditProject): Promise<void> {
    const serialized = JSON.stringify(project, null, 2) + '\n';
    const nextHash = hashText(serialized);
    if (nextHash === this.lastWrittenHash) return;
    this.lastWrittenHash = nextHash;
    const targetPath = this.getProjectJsonPath();
    await fs.mkdir(this.workspaceRoot, { recursive: true });
    const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, serialized, 'utf8');
    try {
      await fs.rename(tmpPath, targetPath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'EPERM' || code === 'EBUSY' || code === 'EEXIST') {
        await fs.writeFile(targetPath, serialized, 'utf8');
        await fs.rm(tmpPath, { force: true }).catch(() => undefined);
      } else {
        await fs.rm(tmpPath, { force: true }).catch(() => undefined);
        throw err;
      }
    }
  }

  public startWatching(onExternalProjectChange: (project: StarEditProject, filename: string) => void): void {
    this.stopWatching();
    try {
      this.watcher = watch(this.workspaceRoot, (_eventType, filename) => {
        if (filename && filename !== this.projectJsonFilename) return;
        if (this.debounceTimer) clearTimeout(this.debounceTimer);
        this.debounceTimer = setTimeout(async () => {
          try {
            const raw = (await fs.readFile(this.getProjectJsonPath(), 'utf8')).replace(/^\uFEFF/, '');
            const currentHash = hashText(raw);
            if (currentHash === this.lastWrittenHash) return;
            const parsedJson = JSON.parse(raw) as unknown;
            const checked = parseProjectDocument(parsedJson);
            if (checked.ok && checked.data) {
              this.lastWrittenHash = currentHash;
              onExternalProjectChange(checked.data, this.projectJsonFilename);
            }
          } catch {
            // Ignore partial writes while external editor/tool is mid-save
          }
        }, 120);
      });
    } catch {
      // Watcher optional on environments without fs.watch support
    }
  }

  public stopWatching(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
  }

  public async listFiles(subPath = ''): Promise<WorkspaceFileEntry[]> {
    const targetDir = resolveWorkspacePath(this.workspaceRoot, subPath);
    const entries = await fs.readdir(targetDir, { withFileTypes: true });
    const results: WorkspaceFileEntry[] = [];

    for (const entry of entries) {
      const fullPath = path.join(targetDir, entry.name);
      let stat;
      try {
        stat = await fs.stat(fullPath);
      } catch {
        // Skip broken symlinks or concurrently deleted files across OSes
        continue;
      }
      const rel = path.relative(this.workspaceRoot, fullPath).split(path.sep).join('/');
      results.push({
        name: entry.name,
        relativePath: rel,
        kind: entry.isDirectory() ? 'directory' : 'file',
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
      });
    }

    return results.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  public async listTree(subPath = '', prefix = ''): Promise<string[]> {
    const entries = await this.listFiles(subPath);
    const lines: string[] = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const isLast = i === entries.length - 1;
      const connector = isLast ? '└── ' : '├── ';
      lines.push(`${prefix}${connector}${entry.name}${entry.kind === 'directory' ? '/' : ''}`);
      if (entry.kind === 'directory') {
        const subLines = await this.listTree(entry.relativePath, prefix + (isLast ? '    ' : '│   '));
        lines.push(...subLines);
      }
    }
    return lines;
  }

  public async readFile(relPath: string): Promise<{ relativePath: string; content: string; sizeBytes: number }> {
    const full = resolveWorkspacePath(this.workspaceRoot, relPath);
    const stat = await fs.stat(full);
    if (stat.isDirectory()) {
      throw new Error(`"${relPath}" is a directory.`);
    }
    if (stat.size > MAX_FILE_WRITE_BYTES * 2) {
      throw new Error(`File "${relPath}" exceeds safe preview size limit.`);
    }
    const content = await fs.readFile(full, 'utf8');
    const normalizedRel = path.relative(this.workspaceRoot, full).split(path.sep).join('/');
    return { relativePath: normalizedRel, content, sizeBytes: stat.size };
  }

  public async writeFile(
    relPath: string,
    content: string,
    stateStore: ProjectHistoryStore,
    onMutatedProject?: (project: StarEditProject, summary: string) => void,
  ): Promise<{ relativePath: string; mutatedProject: boolean }> {
    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_WRITE_BYTES) {
      throw new Error('File content exceeds 512 KB workspace limit.');
    }
    const full = resolveWorkspacePath(this.workspaceRoot, relPath);
    const normalizedRel = path.relative(this.workspaceRoot, full).split(path.sep).join('/');

    if (normalizedRel === this.projectJsonFilename) {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(content.replace(/^\uFEFF/, ''));
      } catch (err) {
        throw new Error(`Invalid JSON in ${this.projectJsonFilename}: ${err instanceof Error ? err.message : 'parse error'}`);
      }
      const checked = parseProjectDocument(parsedJson);
      if (!checked.ok || !checked.data) {
        throw new Error(`Schema validation failed for ${this.projectJsonFilename}:\n${(checked.errors ?? []).join('\n')}`);
      }
      stateStore.past.push(structuredClone(stateStore.project));
      if (stateStore.past.length > 50) stateStore.past.shift();
      stateStore.future = [];
      stateStore.project = checked.data;
      await this.syncProjectToDisk(checked.data);
      onMutatedProject?.(checked.data, `Edited ${this.projectJsonFilename} locally`);
      return { relativePath: normalizedRel, mutatedProject: true };
    }

    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
    return { relativePath: normalizedRel, mutatedProject: false };
  }

  public async removeFile(relPath: string): Promise<string> {
    const full = resolveWorkspacePath(this.workspaceRoot, relPath);
    const normalizedRel = path.relative(this.workspaceRoot, full).split(path.sep).join('/');
    if (!normalizedRel || normalizedRel === this.projectJsonFilename) {
      throw new Error(`Cannot delete protected workspace file "${normalizedRel || '.'}".`);
    }
    await fs.rm(full, { recursive: false });
    return normalizedRel;
  }

  /**
   * Executes a safe, sandboxed workspace shell command rooted inside the project folder.
   * Never invokes OS `exec` or `spawn` with `shell: true`.
   */
  public async executeCommand(
    rawCommand: string,
    stateStore: ProjectHistoryStore,
    onMutatedProject?: (project: StarEditProject, summary: string, toolResult?: McpToolDispatchResult) => void,
  ): Promise<WorkspaceCommandResult> {
    const trimmed = rawCommand.trim();
    if (!trimmed) {
      return { ok: true, stdout: '', cwd: this.displayCwd };
    }

    const tokens = tokenizeCommandLine(trimmed);
    const cmd = (tokens[0] ?? '').toLowerCase();
    const args = tokens.slice(1);

    // 1. User decides which CLI agent tool to launch inside this project directory!
    const agentMap: Record<string, 'opencode' | 'claude' | 'gemini' | 'codex'> = {
      opencode: 'opencode',
      claude: 'claude',
      'claude-code': 'claude',
      gemini: 'gemini',
      codex: 'codex',
    };

    if (cmd in agentMap) {
      const cliProfile = agentMap[cmd];
      const initialPrompt = args.length > 0 ? args.join(' ') : undefined;
      return {
        ok: true,
        stdout: '',
        cwd: this.displayCwd,
        launchTool: {
          name: cmd,
          cliProfile,
          initialPrompt,
        },
      };
    }

    try {
      if (cmd === 'help' || cmd === '?') {
        return {
          ok: true,
          cwd: this.displayCwd,
          stdout: [
            `StarEdit Project Terminal — cwd: ${this.displayCwd}`,
            '',
            'Launch any AI coding agent inside this video project:',
            '  opencode [prompt]              Launch OpenCode CLI (uses ./opencode.json + MCP)',
            '  claude [prompt]                Launch Claude Code CLI (uses ./.mcp.json + MCP)',
            '  gemini [prompt]                Launch Gemini CLI connected to live MCP',
            '  codex [prompt]                 Launch Codex CLI connected to live MCP',
            '',
            'Inspect & edit live project files (auto-syncs to Video Editor UI):',
            '  ls [-la] [dir]                 List files in the video project directory',
            '  tree                           Show project folder tree',
            '  pwd                            Print current project path',
            '  cat <file>                     Display file contents (e.g. cat opencode.json)',
            '  head [N] <file>                Show first N lines (default 20)',
            '  grep <pattern> <file>          Search inside a project file',
            '  jq <dot.path> [file]           Read JSON path (default: project.staredit.json)',
            '  set <dot.path> <value>         Edit project.staredit.json & hot-reload UI!',
            '  touch <file> | mkdir <dir>     Create project file or folder',
            '  write <file> <text>            Write content to a local file',
            '  rm <file>                      Remove a non-protected file',
            '',
            'Live MCP & Studio Controls:',
            `  mcp list [category]            List all ${MCP_TOOL_DEFINITIONS.length} live MCP tools`,
            '  mcp playbook                   Print local-agent workflow cheat-sheet & presets',
            '  mcp call <tool> [jsonArgs]     Invoke any MCP tool directly',
            '  mcp config                     Show external CLI MCP connection snippets',
            '  staredit validate|play|pause|seek <sec>|undo|redo|qa|export',
          ].join('\n'),
        };
      }

      if (cmd === 'pwd') {
        return { ok: true, cwd: this.displayCwd, stdout: this.displayCwd };
      }

      if (cmd === 'which') {
        const target = (args[0] ?? '').toLowerCase();
        const builtins = ['opencode', 'claude', 'gemini', 'codex', 'mcp', 'jq', 'set', 'staredit', 'ls', 'cat', 'tree', 'grep'];
        if (!target) {
          return { ok: false, cwd: this.displayCwd, stdout: '', stderr: 'usage: which <tool>' };
        }
        if (builtins.includes(target)) {
          const prefix = process.platform === 'win32' ? `${target}` : `/usr/local/bin/${target}`;
          return { ok: true, cwd: this.displayCwd, stdout: `${prefix} (workspace-linked)` };
        }
        return { ok: false, cwd: this.displayCwd, stdout: '', stderr: `${target} not found` };
      }

      if (cmd === 'ls') {
        const longMode = args.includes('-l') || args.includes('-la') || args.includes('-al');
        const dirArg = args.find((a) => !a.startsWith('-')) ?? '';
        const entries = await this.listFiles(dirArg);
        if (entries.length === 0) {
          return { ok: true, cwd: this.displayCwd, stdout: '(empty directory)' };
        }
        if (longMode) {
          const lines = entries.map((e) => {
            const perms = e.kind === 'directory' ? 'drwxr-xr-x' : '-rw-r--r--';
            const size = String(e.sizeBytes).padStart(7, ' ');
            const label = e.kind === 'directory' ? `${e.name}/` : e.name;
            return `${perms}  ${size}  ${e.updatedAt.slice(0, 19).replace('T', ' ')}  ${label}`;
          });
          return { ok: true, cwd: this.displayCwd, stdout: lines.join('\n') };
        }
        return {
          ok: true,
          cwd: this.displayCwd,
          stdout: entries.map((e) => (e.kind === 'directory' ? `${e.name}/` : e.name)).join('   '),
        };
      }

      if (cmd === 'tree') {
        const lines = [this.displayCwd, ...(await this.listTree())];
        return { ok: true, cwd: this.displayCwd, stdout: lines.join('\n') };
      }

      if (cmd === 'cat') {
        const target = args[0];
        if (!target) {
          return { ok: false, cwd: this.displayCwd, stdout: '', stderr: 'usage: cat <file>' };
        }
        const file = await this.readFile(target);
        const lines = file.content.split('\n');
        const maxPreviewLines = 120;
        const preview =
          lines.length > maxPreviewLines
            ? `${lines.slice(0, maxPreviewLines).join('\n')}\n... (${lines.length - maxPreviewLines} more lines — use "jq <path>" to inspect JSON sections)`
            : file.content;
        return { ok: true, cwd: this.displayCwd, stdout: preview };
      }

      if (cmd === 'head') {
        let count = 20;
        let fileArg = args[0];
        if (args[0] === '-n' && args[1]) {
          count = Math.max(1, Math.min(200, Number(args[1]) || 20));
          fileArg = args[2];
        } else if (args[0] && /^\d+$/.test(args[0]) && args[1]) {
          count = Math.max(1, Math.min(200, Number(args[0])));
          fileArg = args[1];
        }
        if (!fileArg) {
          return { ok: false, cwd: this.displayCwd, stdout: '', stderr: 'usage: head [-n 20] <file>' };
        }
        const file = await this.readFile(fileArg);
        return {
          ok: true,
          cwd: this.displayCwd,
          stdout: file.content.split('\n').slice(0, count).join('\n'),
        };
      }

      if (cmd === 'grep') {
        const pattern = args[0];
        const fileArg = args[1] ?? this.projectJsonFilename;
        if (!pattern) {
          return { ok: false, cwd: this.displayCwd, stdout: '', stderr: 'usage: grep <text> [file]' };
        }
        const file = await this.readFile(fileArg);
        const needle = pattern.toLowerCase();
        const matches = file.content
          .split('\n')
          .map((line, i) => ({ line, num: i + 1 }))
          .filter((row) => row.line.toLowerCase().includes(needle))
          .slice(0, 40);
        if (matches.length === 0) {
          return { ok: true, cwd: this.displayCwd, stdout: `(no matches for "${pattern}" in ${file.relativePath})` };
        }
        return {
          ok: true,
          cwd: this.displayCwd,
          stdout: matches.map((m) => `${String(m.num).padStart(4, ' ')}: ${m.line}`).join('\n'),
        };
      }

      if (cmd === 'mkdir') {
        const dir = args[0];
        if (!dir) return { ok: false, cwd: this.displayCwd, stdout: '', stderr: 'usage: mkdir <dir>' };
        const full = resolveWorkspacePath(this.workspaceRoot, dir);
        await fs.mkdir(full, { recursive: true });
        return { ok: true, cwd: this.displayCwd, stdout: `Created directory ${dir}/` };
      }

      if (cmd === 'touch') {
        const target = args[0];
        if (!target) return { ok: false, cwd: this.displayCwd, stdout: '', stderr: 'usage: touch <file>' };
        const full = resolveWorkspacePath(this.workspaceRoot, target);
        await fs.mkdir(path.dirname(full), { recursive: true });
        try {
          await fs.access(full);
        } catch {
          await fs.writeFile(full, '', 'utf8');
        }
        return { ok: true, cwd: this.displayCwd, stdout: `Touched ${target}` };
      }

      if (cmd === 'write') {
        const target = args[0];
        const content = args.slice(1).join(' ');
        if (!target) {
          return { ok: false, cwd: this.displayCwd, stdout: '', stderr: 'usage: write <file> <content>' };
        }
        const written = await this.writeFile(target, content, stateStore, (proj, summary) => {
          onMutatedProject?.(proj, summary);
        });
        return {
          ok: true,
          cwd: this.displayCwd,
          mutatedProject: written.mutatedProject,
          mutatedFile: written.relativePath,
          stdout: `Wrote ${written.relativePath}${written.mutatedProject ? ' -> synced live to Video Editor UI' : ''}`,
        };
      }

      if (cmd === 'rm') {
        const target = args[0];
        if (!target) return { ok: false, cwd: this.displayCwd, stdout: '', stderr: 'usage: rm <file>' };
        const removed = await this.removeFile(target);
        return { ok: true, cwd: this.displayCwd, stdout: `Removed ${removed}` };
      }

      if (cmd === 'jq') {
        const dotPath = args[0] ?? '.';
        const fileArg = args[1] ?? this.projectJsonFilename;
        const file = await this.readFile(fileArg);
        const parsed = JSON.parse(file.content) as unknown;
        const value = dotPath === '.' ? parsed : getJsonByPath(parsed, dotPath);
        if (value === undefined) {
          return { ok: false, cwd: this.displayCwd, stdout: '', stderr: `Path "${dotPath}" not found in ${file.relativePath}` };
        }
        const formatted = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
        return { ok: true, cwd: this.displayCwd, stdout: formatted.slice(0, 3500) };
      }

      if (cmd === 'set') {
        const dotPath = args[0];
        const rawVal = args.slice(1).join(' ');
        if (!dotPath || !rawVal) {
          return {
            ok: false,
            cwd: this.displayCwd,
            stdout: '',
            stderr: 'usage: set <dot.path> <value>  (e.g. set project.title "My Film" or set project.bpm 128)',
          };
        }
        const nextVal = parseSmartLiteral(rawVal);
        const candidate = setJsonByPath(stateStore.project, dotPath, nextVal);
        const checked = parseProjectDocument(candidate);
        if (!checked.ok || !checked.data) {
          return {
            ok: false,
            cwd: this.displayCwd,
            stdout: '',
            stderr: `Schema guard rejected "${dotPath}": ${(checked.errors ?? []).join('; ')}`,
          };
        }
        stateStore.past.push(structuredClone(stateStore.project));
        if (stateStore.past.length > 50) stateStore.past.shift();
        stateStore.future = [];
        stateStore.project = checked.data;
        await this.syncProjectToDisk(checked.data);
        onMutatedProject?.(checked.data, `Updated ${dotPath} in ${this.projectJsonFilename}`);
        return {
          ok: true,
          cwd: this.displayCwd,
          mutatedProject: true,
          mutatedFile: this.projectJsonFilename,
          toolChips: [{ name: 'file:project.staredit.json', ok: true, summary: `${dotPath} = ${JSON.stringify(nextVal)}` }],
          stdout: `Updated ${this.projectJsonFilename}: ${dotPath} = ${JSON.stringify(nextVal)} (UI synced live)`,
        };
      }

      if (cmd === 'mcp') {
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
          return {
            ok: true,
            cwd: this.displayCwd,
            stdout: [
              `Live MCP Server: ${this.mcpUrl} (${filtered.length}/${MCP_TOOL_DEFINITIONS.length} tools)`,
              ...filtered.map((t) => `  • [${t.category}] ${t.name.padEnd(26)} ${t.description}`),
            ].join('\n'),
          };
        }
        if (sub === 'playbook') {
          const res = dispatchMcpTool(stateStore, 'agent_get_playbook', {});
          return {
            ok: res.ok,
            cwd: this.displayCwd,
            toolChips: [{ name: 'agent_get_playbook', ok: res.ok, summary: res.summary }],
            stdout: `${res.summary}\nRead ./AGENT_PLAYBOOK.md for full categorized tool list and 1-call macros.`,
          };
        }
        if (sub === 'config') {
          return {
            ok: true,
            cwd: this.displayCwd,
            stdout: [
              `MCP HTTP Endpoint: ${this.mcpUrl}`,
              `Local config files already written inside ${this.displayCwd}:`,
              '  • ./opencode.json   (auto-loaded by OpenCode)',
              '  • ./.mcp.json       (auto-loaded by Claude Code / MCP clients)',
              '',
              `Claude Code CLI:  claude mcp add staredit --transport http ${this.mcpUrl}`,
              `Gemini CLI:       gemini mcp add staredit --transport http ${this.mcpUrl}`,
              `Codex CLI:        codex mcp add staredit --url ${this.mcpUrl}`,
            ].join('\n'),
          };
        }
        if (sub === 'call') {
          const toolName = args[1];
          if (!toolName) {
            return { ok: false, cwd: this.displayCwd, stdout: '', stderr: 'usage: mcp call <tool_name> [json_args]' };
          }
          let parsedArgs: Record<string, unknown> = {};
          if (args.length > 2) {
            try {
              parsedArgs = JSON.parse(args.slice(2).join(' ')) as Record<string, unknown>;
            } catch {
              return { ok: false, cwd: this.displayCwd, stdout: '', stderr: 'Arguments must be valid JSON (e.g. {"autoFixGaps":true}).' };
            }
          }
          const res = dispatchMcpTool(stateStore, toolName, parsedArgs);
          if (res.mutated) {
            await this.syncProjectToDisk(stateStore.project);
            onMutatedProject?.(stateStore.project, res.summary, res);
          }
          return {
            ok: res.ok,
            cwd: this.displayCwd,
            mutatedProject: res.mutated,
            mutatedFile: res.mutated ? this.projectJsonFilename : undefined,
            toolChips: [{ name: res.tool, ok: res.ok, summary: res.summary }],
            stdout: res.summary + (Object.keys(res.data).length > 0 ? `\n${JSON.stringify(res.data, null, 2).slice(0, 1400)}` : ''),
            stderr: res.ok ? undefined : res.summary,
          };
        }
        return { ok: false, cwd: this.displayCwd, stdout: '', stderr: 'usage: mcp list | mcp config | mcp call <tool> [json]' };
      }

      if (cmd === 'staredit') {
        const sub = (args[0] ?? 'status').toLowerCase();
        if (sub === 'status') {
          return {
            ok: true,
            cwd: this.displayCwd,
            stdout: `Project: ${stateStore.project.project.title} · ${stateStore.project.project.width}x${stateStore.project.project.height} @ ${stateStore.project.project.fps}fps · ${stateStore.project.tracks.length} tracks · ${stateStore.project.project.durationSec}s`,
          };
        }
        if (sub === 'validate') {
          const res = dispatchMcpTool(stateStore, 'timeline_validate', { autoFixGaps: false });
          return {
            ok: res.ok,
            cwd: this.displayCwd,
            toolChips: [{ name: 'timeline_validate', ok: res.ok, summary: res.summary }],
            stdout: res.summary,
          };
        }
        if (sub === 'undo' || sub === 'redo') {
          const toolName = sub === 'undo' ? 'project_undo' : 'project_redo';
          const res = dispatchMcpTool(stateStore, toolName, {});
          if (res.mutated) {
            await this.syncProjectToDisk(stateStore.project);
            onMutatedProject?.(stateStore.project, res.summary, res);
          }
          return {
            ok: res.ok,
            cwd: this.displayCwd,
            mutatedProject: res.mutated,
            toolChips: [{ name: toolName, ok: res.ok, summary: res.summary }],
            stdout: res.summary,
          };
        }
        if (sub === 'play' || sub === 'pause' || sub === 'qa' || sub === 'export') {
          return {
            ok: true,
            cwd: this.displayCwd,
            uiAction: { type: sub },
            stdout: `Triggered studio action: ${sub}`,
          };
        }
        if (sub === 'seek') {
          const sec = Number(args[1]);
          if (Number.isNaN(sec) || sec < 0) {
            return { ok: false, cwd: this.displayCwd, stdout: '', stderr: 'usage: staredit seek <seconds>' };
          }
          return {
            ok: true,
            cwd: this.displayCwd,
            uiAction: { type: 'seek', value: sec },
            stdout: `Seeked playhead to ${sec.toFixed(2)}s`,
          };
        }
        return { ok: false, cwd: this.displayCwd, stdout: '', stderr: `Unknown staredit subcommand "${sub}". Try: status, validate, play, pause, seek, undo, redo, qa, export` };
      }

      return {
        ok: false,
        cwd: this.displayCwd,
        stdout: '',
        stderr: `command not found: ${tokens[0]}\nTip: type "opencode", "claude", "gemini", or "codex" to launch an agent in this project, "ls" to inspect files, or "help".`,
      };
    } catch (err) {
      return {
        ok: false,
        cwd: this.displayCwd,
        stdout: '',
        stderr: err instanceof Error ? err.message : 'Command failed',
      };
    }
  }
}
