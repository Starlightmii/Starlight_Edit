import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs/promises';
import path from 'node:path';
import { MultiProjectRegistry } from './projectRegistry';
import {
  GlobalTerminalEngine,
  resolveGlobalPath,
  resolveSafeVersionExecution,
  splitChainedCommands,
} from './globalTerminal';

describe('GlobalTerminalEngine multi-folder OS shell & security boundaries', () => {
  it('blocks path traversal and absolute/Windows drive OS paths outside ~/projects', () => {
    const root = '/tmp/staredit-home-test';
    assert.throws(() => resolveGlobalPath(root, 'neurostar-showcase', '../../../etc/passwd'));
    assert.throws(() => resolveGlobalPath(root, 'neurostar-showcase', '..\\..\\etc\\passwd'));
    assert.throws(() => resolveGlobalPath(root, '', '/etc/shadow'));
    assert.throws(() => resolveGlobalPath(root, '', 'C:\\Windows\\System32'));
    assert.throws(() => resolveGlobalPath(root, '', 'C:relative.txt'));
    assert.throws(() => resolveGlobalPath(root, '', 'bad\0file.txt'));
    assert.equal(resolveGlobalPath(root, 'neurostar-showcase', '..').relPath, '');
    assert.equal(
      resolveGlobalPath(root, '', '~/projects\\vertical-reel').relPath,
      'vertical-reel',
    );
    assert.equal(
      resolveGlobalPath(root, 'neurostar-showcase', '../vertical-reel').relPath,
      'vertical-reel',
    );
  });

  it('resolves safe version check binaries cleanly for Windows and Linux/macOS', () => {
    const winNpm = resolveSafeVersionExecution('npm', 'win32');
    assert.deepEqual(winNpm, { command: 'cmd.exe', args: ['/d', '/s', '/c', 'npm', '-v'] });

    const winPy = resolveSafeVersionExecution('python3', 'win32');
    assert.deepEqual(winPy, { command: 'python', args: ['--version'] });

    const linuxNpm = resolveSafeVersionExecution('npm', 'linux');
    assert.deepEqual(linuxNpm, { command: 'npm', args: ['-v'] });

    assert.equal(resolveSafeVersionExecution('rm', 'linux'), null);
  });

  it('splits chained commands cleanly while preserving quoted strings', () => {
    const parts = splitChainedCommands('cd ../vertical-reel && echo "hello && world" ; ls -la');
    assert.equal(parts.length, 3);
    assert.equal(parts[0].cmd, 'cd ../vertical-reel');
    assert.equal(parts[1].cmd, 'echo "hello && world"');
    assert.equal(parts[1].op, '&&');
    assert.equal(parts[2].cmd, 'ls -la');
    assert.equal(parts[2].op, ';');
  });

  it('navigates across projects, creates files, opens code ., launches opencode, and hides secrets in env', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'staredit-global-term-'));
    const registry = new MultiProjectRegistry(tmpDir, 3000);
    await registry.bootstrapDefaults();
    const engine = new GlobalTerminalEngine(tmpDir, registry, 3000);

    try {
      // Navigate up to ~/projects and list all projects
      const up = await engine.execute('cd .. && ls', 'neurostar-showcase', 'neurostar-showcase');
      assert.equal(up.ok, true);
      assert.equal(up.relCwd, '');
      assert.equal(up.displayCwd, '~/projects');
      assert.ok(up.stdout.includes('neurostar-showcase/'));
      assert.ok(up.stdout.includes('vertical-reel/'));

      // Navigate into vertical-reel, create folder & file, read back
      const navAndWrite = await engine.execute(
        'cd vertical-reel && mkdir scratch && cd scratch && echo "global terminal works" > note.txt && cat note.txt',
        '',
        'neurostar-showcase',
      );
      assert.equal(navAndWrite.ok, true);
      assert.equal(navAndWrite.relCwd, 'vertical-reel/scratch');
      assert.equal(navAndWrite.detectedProjectId, 'vertical-reel');
      assert.ok(navAndWrite.stdout.includes('global terminal works'));

      // Run `code .` in current folder
      const codeRes = await engine.execute('code .', 'vertical-reel', 'neurostar-showcase');
      assert.equal(codeRes.ok, true);
      assert.equal(codeRes.uiAction?.type, 'open_code');

      // Launch `opencode` inside vertical-reel -> automatically binds to vertical-reel MCP!
      const openCodeRes = await engine.execute('opencode', 'vertical-reel', 'neurostar-showcase');
      assert.equal(openCodeRes.ok, true);
      assert.equal(openCodeRes.launchTool?.name, 'opencode');
      assert.equal(openCodeRes.launchTool?.projectId, 'vertical-reel');
      assert.ok(openCodeRes.launchTool?.mcpUrl.includes('project=vertical-reel'));

      // Verify `env` never leaks secrets
      const envRes = await engine.execute('env', 'vertical-reel', 'neurostar-showcase');
      assert.equal(envRes.ok, true);
      assert.ok(envRes.stdout.includes('STAREDIT_PROJECT=vertical-reel'));
      assert.equal(envRes.stdout.includes('GEMINI_API_KEY'), false);

      // Verify CRLF Windows line endings normalize cleanly across cat/head/tail/wc/grep
      await engine.execute('mkdir crlf && cd crlf', 'vertical-reel', 'neurostar-showcase');
      const wsRoot = registry.getSession('vertical-reel').workspace.workspaceRoot;
      await fs.writeFile(path.join(wsRoot, 'crlf', 'win.txt'), 'alpha\r\nbeta\r\ngamma', 'utf8');
      const headRes = await engine.execute('head -n 2 win.txt', 'vertical-reel/crlf', 'neurostar-showcase');
      assert.equal(headRes.ok, true);
      assert.equal(headRes.stdout, 'alpha\nbeta');
      assert.equal(headRes.stdout.includes('\r'), false);
      const tailRes = await engine.execute('tail -n 1 win.txt', 'vertical-reel/crlf', 'neurostar-showcase');
      assert.equal(tailRes.ok, true);
      assert.equal(tailRes.stdout, 'gamma');
      const grepRes = await engine.execute('grep beta win.txt', 'vertical-reel/crlf', 'neurostar-showcase');
      assert.equal(grepRes.ok, true);
      assert.ok(grepRes.stdout.includes('2: beta'));
      const wcRes = await engine.execute('wc win.txt', 'vertical-reel/crlf', 'neurostar-showcase');
      assert.equal(wcRes.ok, true);
      assert.ok(wcRes.stdout.includes('3'));

      // Verify traversal via `cd ../../..` is blocked
      const blocked = await engine.execute('cd ../../..', 'vertical-reel', 'neurostar-showcase');
      assert.equal(blocked.ok, false);
      assert.ok(blocked.stderr.includes('escapes'));
    } finally {
      for (const summary of registry.listProjects()) {
        registry.getSession(summary.id).workspace.stopWatching();
      }
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
