import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import net from 'node:net';
import {
  generateLinuxSingleFileLauncher,
  generateWindowsSingleFileLauncher,
} from './portableLauncher';

const execFileAsync = promisify(execFile);

async function reserveFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close(() => reject(new Error('Could not resolve ephemeral port')));
        return;
      }
      const p = addr.port;
      srv.close((err) => (err ? reject(err) : resolve(p)));
    });
  });
}

describe('server/portableLauncher cross-OS hardening', () => {
  it('generates Windows launcher with UTF-8 no-BOM, reserved-name sanitization, strict-port, CORS, and HTTP hardening', () => {
    const cmd = generateWindowsSingleFileLauncher(
      '<!doctype html><html><body>StarEdit Test</body></html>',
      JSON.stringify({ schemaVersion: '2.0.0', project: { id: 'staredit-intro', title: 'Demo' } }),
    );

    assert.ok(cmd.includes('$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)'));
    assert.ok(cmd.includes('function ConvertFrom-JsonSafe'));
    assert.ok(cmd.includes('TrimStart([char]0xFEFF)'));
    assert.ok(cmd.includes('function Sanitize-ProjectId'));
    assert.ok(cmd.includes('$WinReserved'));
    assert.ok(cmd.includes('--strict-port'));
    assert.ok(cmd.includes('$Method -eq "OPTIONS"'));
    assert.ok(cmd.includes('$Method -eq "HEAD"'));
    assert.ok(cmd.includes('/api/portable/status'));
    assert.ok(cmd.includes('/api/native/capabilities'));
    assert.ok(cmd.includes('retry: 15000'));
    assert.ok(cmd.includes('[Text.Encoding]::UTF8'));
    assert.ok(cmd.includes('try { $Res.Close() } catch {}'));
    assert.ok(cmd.includes('ConvertTo-Json -Depth 20 -Compress'));
    assert.ok(cmd.includes('projects = @($items)'));
    assert.ok(cmd.includes('$Path -eq "/api/projects" -and $Method -eq "POST"'));
    assert.ok(cmd.includes('$Path -eq "/api/terminal/ls"'));
    assert.ok(cmd.includes('$Path -eq "/api/terminal/exec"'));
    assert.ok(cmd.includes('--no-terminal'));
  });

  it('passes python3 -m py_compile and enforces HOME-less check, invalid port errors, and reserved-slug sanitization on Linux launcher', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'staredit-launcher-test-'));
    const launcherPath = path.join(tmpDir, 'staredit-linux-portable.sh');
    const workspaceDir = path.join(tmpDir, 'ws');
    const scriptText = generateLinuxSingleFileLauncher(
      '<!doctype html><html><body><h1>StarEdit Portable Smoke</h1></body></html>',
      JSON.stringify({ schemaVersion: '2.0.0', project: { id: 'staredit-intro', title: 'Demo' }, assets: [], tracks: [] }),
    );

    try {
      await fs.writeFile(launcherPath, scriptText, { mode: 0o755 });

      // Extract embedded Python and syntax-check it with python3 -m py_compile
      const pyStart = scriptText.indexOf("exec python3 -");
      assert.ok(pyStart !== -1, 'Embedded Python entrypoint missing');
      const heredocMarker = "<<'__STAREDIT_PY_END__'\n";
      const pyBodyStart = scriptText.indexOf(heredocMarker, pyStart) + heredocMarker.length;
      const pyBodyEnd = scriptText.indexOf('\n__STAREDIT_PY_END__\n', pyBodyStart);
      assert.ok(pyBodyEnd > pyBodyStart);
      const pyFile = path.join(tmpDir, 'extracted_launcher.py');
      await fs.writeFile(pyFile, scriptText.slice(pyBodyStart, pyBodyEnd), 'utf8');
      await execFileAsync('python3', ['-m', 'py_compile', pyFile]);

      // Verify --mode check --json works even when HOME is completely unset (container safety)
      const checkEnv = { ...process.env };
      delete checkEnv.HOME;
      checkEnv.TMPDIR = tmpDir;
      const { stdout: checkOut } = await execFileAsync(
        'bash',
        [launcherPath, '--mode', 'check', '--json'],
        { env: checkEnv },
      );
      const checkJson = JSON.parse(checkOut) as { ok: boolean; runtime?: string; app?: string };
      assert.equal(checkJson.ok, true);

      // Verify invalid --port exits non-zero cleanly
      await assert.rejects(
        () => execFileAsync('bash', [launcherPath, '--port', 'abc']),
        (err: unknown) => typeof (err as { code?: number }).code === 'number' && (err as { code: number }).code !== 0,
      );
      await assert.rejects(
        () => execFileAsync('bash', [launcherPath, '--port', '70000']),
        (err: unknown) => typeof (err as { code?: number }).code === 'number' && (err as { code: number }).code !== 0,
      );

      // Launch live headless server on ephemeral port and verify HEAD, OPTIONS, malformed JSON 400, and CON -> proj-con
      const port = await reserveFreePort();
      const child = spawn(
        'bash',
        [
          launcherPath,
          '--mode',
          'headless',
          '--host',
          '127.0.0.1',
          '--port',
          String(port),
          '--strict-port',
          '--workspace',
          workspaceDir,
          '--project',
          'CON',
          '--allow-cors',
          '--quiet',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] },
      );

      try {
        const baseUrl = `http://127.0.0.1:${port}`;
        let healthy = false;
        for (let attempt = 0; attempt < 30; attempt++) {
          try {
            const res = await fetch(`${baseUrl}/api/health`);
            if (res.ok) {
              healthy = true;
              break;
            }
          } catch {
            // Wait for python server socket bind
          }
          await new Promise((r) => setTimeout(r, 100));
        }
        assert.equal(healthy, true, 'Portable HTTP server failed to become healthy');

        // Windows reserved device name CON should be rewritten to proj-con
        const healthRes = await fetch(`${baseUrl}/api/health`);
        const healthJson = (await healthRes.json()) as { defaultProject: string };
        assert.equal(healthJson.defaultProject, 'proj-con');

        // HEAD requests return 200 cleanly
        const headRoot = await fetch(`${baseUrl}/`, { method: 'HEAD' });
        assert.equal(headRoot.status, 200);
        const headHealth = await fetch(`${baseUrl}/api/health`, { method: 'HEAD' });
        assert.equal(headHealth.status, 200);

        // OPTIONS preflight returns 204 with CORS headers
        const optRes = await fetch(`${baseUrl}/api/state`, { method: 'OPTIONS' });
        assert.equal(optRes.status, 204);
        assert.equal(optRes.headers.get('access-control-allow-origin'), '*');

        // Malformed JSON on PUT /api/state and POST /mcp returns clean 400 (not 500/stacktrace)
        const badState = await fetch(`${baseUrl}/api/state`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: '{not valid json',
        });
        assert.equal(badState.status, 400);

        const badMcp = await fetch(`${baseUrl}/mcp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{not valid json',
        });
        assert.equal(badMcp.status, 400);

        const missingEvents = await fetch(`${baseUrl}/api/events?project=does-not-exist`);
        assert.equal(missingEvents.status, 404);
        const missingState = await fetch(`${baseUrl}/api/state?project=does-not-exist`);
        assert.equal(missingState.status, 404);

        // POST /api/projects deduplicates colliding titles without overwriting existing projects
        const p1 = await fetch(`${baseUrl}/api/projects`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Neon Test' }),
        });
        assert.equal(p1.status, 201);
        const p1Json = (await p1.json()) as { project: { id: string } };
        assert.equal(p1Json.project.id, 'neon-test');

        const p2 = await fetch(`${baseUrl}/api/projects`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Neon Test' }),
        });
        assert.equal(p2.status, 201);
        const p2Json = (await p2.json()) as { project: { id: string } };
        assert.equal(p2Json.project.id, 'neon-test-2');

        // Workspace & confined terminal file routes work and block path traversal
        const wsInfo = await fetch(`${baseUrl}/api/workspace/info?project=neon-test`);
        assert.equal(wsInfo.status, 200);
        const lsRes = await fetch(`${baseUrl}/api/terminal/ls?cwd=neon-test`);
        assert.equal(lsRes.status, 200);
        const traversalRes = await fetch(`${baseUrl}/api/terminal/file?path=../../etc/passwd`);
        assert.equal(traversalRes.status, 400);

        const putFileRes = await fetch(`${baseUrl}/api/terminal/file`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: 'neon-test/notes.txt', content: 'hello portable' }),
        });
        assert.equal(putFileRes.status, 200);
        const getFileRes = await fetch(`${baseUrl}/api/terminal/file?path=neon-test/notes.txt`);
        assert.equal(getFileRes.status, 200);
        const getFileJson = (await getFileRes.json()) as { content: string };
        assert.equal(getFileJson.content, 'hello portable');

        // Asset upload + confined retrieval works cleanly
        const uploadRes = await fetch(`${baseUrl}/api/assets/upload`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: 'neon-test',
            filename: 'grade.cube',
            dataBase64: Buffer.from('LUT_3D_SIZE 2\n', 'utf8').toString('base64'),
          }),
        });
        assert.equal(uploadRes.status, 201);
        const uploadJson = (await uploadRes.json()) as { asset: { path: string } };
        const assetFetch = await fetch(`${baseUrl}${uploadJson.asset.path}`);
        assert.equal(assetFetch.status, 200);
        assert.equal(await assetFetch.text(), 'LUT_3D_SIZE 2\n');

        // Empty terminal command returns clean 400
        const emptyExec = await fetch(`${baseUrl}/api/terminal/exec`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command: '   ' }),
        });
        assert.equal(emptyExec.status, 400);
      } finally {
        child.kill('SIGTERM');
        await new Promise((resolve) => {
          child.once('exit', resolve);
          setTimeout(resolve, 1500);
        });
      }
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
