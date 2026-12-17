export type PortableTargetOs = 'linux' | 'windows';
export type AgentClientId = 'opencode' | 'claude' | 'gemini' | 'cursor';
export type PortableStartMode =
  | 'webui'
  | 'headless'
  | 'mcp-stdio'
  | 'mcp-http'
  | 'render'
  | 'check';
export type LaunchRunnerKind = 'linux-script' | 'windows-script' | 'rust-linux' | 'rust-windows';

export interface StartupLaunchOptions {
  mode: PortableStartMode;
  host: string;
  port: number;
  workspace: string;
  project?: string;
  openBrowser: boolean;
  allowTerminal: boolean;
  allowCors: boolean;
  watchDisk: boolean;
  strictPort: boolean;
  quiet: boolean;
  encoder?: string;
  outputPath?: string;
}

export interface PortableBuildRecipe {
  os: PortableTargetOs;
  label: string;
  binaryName: string;
  requirements: string;
  buildCommand: string;
  launchStep: string;
  packageAlternative?: {
    label: string;
    command: string;
  };
}

export interface AgentConnectConfig {
  id: AgentClientId;
  label: string;
  transport: 'http' | 'stdio';
  commandOrSnippet: string;
  note: string;
}

export const DEFAULT_STARTUP_OPTIONS: StartupLaunchOptions = {
  mode: 'webui',
  host: '127.0.0.1',
  port: 3000,
  workspace: '',
  project: '',
  openBrowser: true,
  allowTerminal: true,
  allowCors: false,
  watchDisk: true,
  strictPort: false,
  quiet: false,
  encoder: 'auto',
  outputPath: 'output.mp4',
};

export function getPortableBuildRecipe(os: PortableTargetOs): PortableBuildRecipe {
  if (os === 'linux') {
    return {
      os: 'linux',
      label: 'All Linux (Arch, Ubuntu, Fedora, Debian, WSL)',
      binaryName: 'staredit-linux-x86_64',
      requirements: 'Rust toolchain (build time only — zero runtime dependencies)',
      buildCommand: 'chmod +x scripts/build-portable-linux.sh && ./scripts/build-portable-linux.sh --static',
      launchStep:
        'Single static binary runs on every Linux distro (Arch, Ubuntu, Debian, Fedora, NixOS, WSL). Double-click to open WebUI or run with --mode headless / --mode mcp-stdio.',
      packageAlternative: {
        label: 'Arch PKGBUILD (pacman native install)',
        command: 'cd packaging/arch && makepkg -si',
      },
    };
  }

  return {
    os: 'windows',
    label: 'Windows 10 / 11 (x64)',
    binaryName: 'StarEdit-Portable.exe',
    requirements: 'Rust MSVC toolchain (build time only — zero runtime dependencies)',
    buildCommand: 'powershell -ExecutionPolicy Bypass -File .\\scripts\\build-portable-windows.ps1',
    launchStep:
      'Single portable .exe runs on any Windows 10/11 PC with zero installers. Double-click for full WebUI or pass --mode headless / --mode mcp-stdio / --mode render.',
  };
}

export function buildLaunchCommand(
  runner: LaunchRunnerKind,
  opts: StartupLaunchOptions,
): string {
  const exe =
    runner === 'linux-script'
      ? './staredit-linux.sh'
      : runner === 'windows-script'
        ? '.\\StarEdit-Windows.cmd'
        : runner === 'rust-windows'
          ? '.\\StarEdit-Portable.exe'
          : './staredit-linux-x86_64';

  const parts: string[] = [exe];

  if (opts.mode !== 'webui') {
    parts.push('--mode', opts.mode);
  }

  if (opts.mode === 'webui' || opts.mode === 'headless' || opts.mode === 'mcp-http') {
    if (opts.host && opts.host !== '127.0.0.1') {
      parts.push('--host', opts.host);
    }
    if (opts.port && opts.port !== 3000) {
      parts.push('--port', String(opts.port));
    }
    if (opts.strictPort) {
      parts.push('--strict-port');
    }
    if (opts.mode === 'webui' && !opts.openBrowser) {
      parts.push('--no-browser');
    }
    if (!opts.allowTerminal) {
      parts.push('--no-terminal');
    }
    if (opts.allowCors) {
      parts.push('--allow-cors');
    }
    if (!opts.watchDisk) {
      parts.push('--no-watch');
    }
  }

  if (opts.workspace.trim()) {
    parts.push('--workspace', `"${opts.workspace.trim()}"`);
  }
  if (opts.project?.trim()) {
    parts.push('--project', opts.project.trim());
  }

  if (opts.mode === 'render') {
    if (opts.encoder && opts.encoder !== 'auto') {
      parts.push('--encoder', opts.encoder);
    }
    if (opts.outputPath?.trim()) {
      parts.push('--output', `"${opts.outputPath.trim()}"`);
    }
  }

  if (opts.mode === 'check') {
    parts.push('--json');
  }

  if (opts.quiet) {
    parts.push('--quiet');
  }

  return parts.join(' ');
}

export function buildAgentConnectConfigs(
  mcpHttpUrl: string,
  binaryPath = './staredit-linux.sh',
): AgentConnectConfig[] {
  const cleanUrl = mcpHttpUrl.trim() || 'http://127.0.0.1:3000/mcp';

  return [
    {
      id: 'opencode',
      label: 'OpenCode',
      transport: 'http',
      commandOrSnippet: JSON.stringify(
        {
          $schema: 'https://opencode.ai/config.json',
          mcp: {
            staredit: {
              type: 'remote',
              url: cleanUrl,
              enabled: true,
            },
          },
        },
        null,
        2,
      ),
      note: 'Works with both WebUI mode and --mode headless (no WebUI).',
    },
    {
      id: 'claude',
      label: 'Claude Code',
      transport: 'http',
      commandOrSnippet: `claude mcp add --transport http staredit "${cleanUrl}"`,
      note: `Or run headless zero-port stdio: claude mcp add staredit -- ${binaryPath} --mode mcp-stdio`,
    },
    {
      id: 'gemini',
      label: 'Gemini CLI',
      transport: 'http',
      commandOrSnippet: `gemini mcp add --transport http staredit "${cleanUrl}"`,
      note: 'Connects Gemini CLI straight to the local portable server.',
    },
    {
      id: 'cursor',
      label: 'Cursor / Windsurf',
      transport: 'http',
      commandOrSnippet: JSON.stringify(
        {
          mcpServers: {
            staredit: {
              url: cleanUrl,
            },
          },
        },
        null,
        2,
      ),
      note: 'Add to .cursor/mcp.json (or Windsurf MCP settings) for live video edits.',
    },
  ];
}

export function formatBytesHuman(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}
