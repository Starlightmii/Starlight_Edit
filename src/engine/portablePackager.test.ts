import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAgentConnectConfigs,
  buildLaunchCommand,
  DEFAULT_STARTUP_OPTIONS,
  formatBytesHuman,
  getPortableBuildRecipe,
} from './portablePackager';

test('getPortableBuildRecipe returns valid All-Linux and Windows single-binary build instructions', () => {
  const linux = getPortableBuildRecipe('linux');
  assert.equal(linux.binaryName, 'staredit-linux-x86_64');
  assert.ok(linux.buildCommand.includes('build-portable-linux.sh'));
  assert.ok(linux.packageAlternative?.command.includes('makepkg'));

  const win = getPortableBuildRecipe('windows');
  assert.equal(win.binaryName, 'StarEdit-Portable.exe');
  assert.ok(win.buildCommand.includes('build-portable-windows.ps1'));
});

test('buildLaunchCommand formats webui, headless, mcp-stdio, render, and check startup parameters accurately', () => {
  const defLinux = buildLaunchCommand('linux-script', DEFAULT_STARTUP_OPTIONS);
  assert.equal(defLinux, './staredit-linux.sh');

  const headlessWin = buildLaunchCommand('windows-script', {
    ...DEFAULT_STARTUP_OPTIONS,
    mode: 'headless',
    host: '0.0.0.0',
    port: 4100,
    allowCors: true,
    allowTerminal: false,
    workspace: 'D:\\Videos',
  });
  assert.ok(headlessWin.startsWith('.\\StarEdit-Windows.cmd --mode headless'));
  assert.ok(headlessWin.includes('--host 0.0.0.0'));
  assert.ok(headlessWin.includes('--port 4100'));
  assert.ok(headlessWin.includes('--allow-cors'));
  assert.ok(headlessWin.includes('--no-terminal'));
  assert.ok(headlessWin.includes('--workspace "D:\\Videos"'));

  const stdioRust = buildLaunchCommand('rust-linux', {
    ...DEFAULT_STARTUP_OPTIONS,
    mode: 'mcp-stdio',
  });
  assert.equal(stdioRust, './staredit-linux-x86_64 --mode mcp-stdio');

  const renderCmd = buildLaunchCommand('rust-windows', {
    ...DEFAULT_STARTUP_OPTIONS,
    mode: 'render',
    encoder: 'h264_nvenc',
    outputPath: 'final.mp4',
  });
  assert.ok(renderCmd.includes('--mode render'));
  assert.ok(renderCmd.includes('--encoder h264_nvenc'));
  assert.ok(renderCmd.includes('--output "final.mp4"'));
});

test('buildAgentConnectConfigs produces valid JSON/CLI configs for OpenCode, Claude, Gemini, and Cursor', () => {
  const url = 'http://127.0.0.1:3000/mcp?project=demo';
  const configs = buildAgentConnectConfigs(url);
  assert.equal(configs.length, 4);

  const opencode = configs.find((c) => c.id === 'opencode');
  assert.ok(opencode);
  const parsedOpenCode = JSON.parse(opencode.commandOrSnippet);
  assert.equal(parsedOpenCode.mcp.staredit.url, url);

  const cursor = configs.find((c) => c.id === 'cursor');
  assert.ok(cursor);
  const parsedCursor = JSON.parse(cursor.commandOrSnippet);
  assert.equal(parsedCursor.mcpServers.staredit.url, url);

  const claude = configs.find((c) => c.id === 'claude');
  assert.ok(claude?.commandOrSnippet.includes(url));
});

test('formatBytesHuman formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatBytesHuman(0), '0 B');
  assert.equal(formatBytesHuman(512), '512 B');
  assert.equal(formatBytesHuman(2048), '2.0 KB');
  assert.equal(formatBytesHuman(1024 * 1024 * 1.5), '1.50 MB');
});
