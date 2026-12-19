import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import {
  getJsonByPath,
  ProjectWorkspaceManager,
  resolveWorkspacePath,
  setJsonByPath,
  tokenizeCommandLine,
} from './workspaceManager';
import { createNeurostarDemoProject } from '../src/presets/neurostarDemo';
import type { ProjectHistoryStore } from '../src/mcp/mcpTools';

test('resolveWorkspacePath strictly blocks traversal, absolute/Windows drive paths, and prefix bypasses', () => {
  const root = path.resolve('/tmp/staredit-root/proj');
  assert.equal(resolveWorkspacePath(root, ''), root);
  assert.equal(resolveWorkspacePath(root, 'project.staredit.json'), path.join(root, 'project.staredit.json'));
  assert.equal(resolveWorkspacePath(root, 'shaders/wave.glsl'), path.join(root, 'shaders', 'wave.glsl'));

  assert.throws(() => resolveWorkspacePath(root, '../secret.txt'), /escapes/);
  assert.throws(() => resolveWorkspacePath(root, '..\\secret.txt'), /escapes/);
  assert.throws(() => resolveWorkspacePath(root, '../proj-evil/file.txt'), /escapes/);
  assert.throws(() => resolveWorkspacePath(root, '/etc/passwd'), /relative/);
  assert.throws(() => resolveWorkspacePath(root, 'C:\\Windows\\win.ini'), /relative/);
  assert.throws(() => resolveWorkspacePath(root, 'D:drive-rel.txt'), /relative/);
  assert.throws(() => resolveWorkspacePath(root, 'foo\0bar.txt'), /null/);
});

test('tokenizeCommandLine and safe JSON path helpers handle quotes and block prototype pollution', () => {
  const tokens = tokenizeCommandLine('set project.title "Aurora Launch Film"');
  assert.deepEqual(tokens, ['set', 'project.title', 'Aurora Launch Film']);

  const obj = { project: { title: 'Before', bpm: 116 }, items: [{ name: 'A' }] };
  assert.equal(getJsonByPath(obj, 'project.title'), 'Before');
  assert.equal(getJsonByPath(obj, 'items.0.name'), 'A');

  const updated = setJsonByPath(obj, 'project.title', 'After');
  assert.equal(updated.project.title, 'After');
  assert.equal(obj.project.title, 'Before');

  assert.throws(() => setJsonByPath(obj, '__proto__.polluted', true), /Forbidden/);
});

test('ProjectWorkspaceManager materializes local project files and syncs live edits', async () => {
  const tmpBase = await fs.mkdtemp(path.join(os.tmpdir(), 'staredit-ws-'));
  try {
    const project = createNeurostarDemoProject();
    const store: ProjectHistoryStore = { project, past: [], future: [] };
    const ws = new ProjectWorkspaceManager(tmpBase, project.project.id, 'http://localhost:3000/mcp');
    await ws.initialize(project);

    const entries = await ws.listFiles('');
    const names = entries.map((e) => e.name);
    assert.ok(names.includes('project.staredit.json'));
    assert.ok(names.includes('opencode.json'));
    assert.ok(names.includes('.mcp.json'));
    assert.ok(names.includes('README.md'));

    // Launching user-chosen agent CLI returns structured launchTool without executing OS shell
    const launch = await ws.executeCommand('opencode', store);
    assert.equal(launch.ok, true);
    assert.equal(launch.launchTool?.cliProfile, 'opencode');
    assert.equal(launch.launchTool?.name, 'opencode');

    // Editing project.staredit.json via `set` validates schema, updates store, and writes disk
    let mutatedTitle = '';
    const editRes = await ws.executeCommand('set project.title "Aurora Launch Film"', store, (nextProj) => {
      mutatedTitle = nextProj.project.title;
    });
    assert.equal(editRes.ok, true);
    assert.equal(editRes.mutatedProject, true);
    assert.equal(store.project.project.title, 'Aurora Launch Film');
    assert.equal(mutatedTitle, 'Aurora Launch Film');

    // Verify disk file reflects updated title
    const diskRaw = await fs.readFile(ws.getProjectJsonPath(), 'utf8');
    const diskJson = JSON.parse(diskRaw) as { project: { title: string } };
    assert.equal(diskJson.project.title, 'Aurora Launch Film');

    // Protected project.staredit.json cannot be deleted
    const rmRes = await ws.executeCommand('rm project.staredit.json', store);
    assert.equal(rmRes.ok, false);

    // UTF-8 BOM written by Windows PowerShell / Notepad is stripped gracefully
    const bomJson = '\uFEFF' + JSON.stringify({ ...store.project, project: { ...store.project.project, title: 'BOM Clean Title' } });
    let bomTitle = '';
    await ws.writeFile('project.staredit.json', bomJson, store, (nextProj) => {
      bomTitle = nextProj.project.title;
    });
    assert.equal(bomTitle, 'BOM Clean Title');
  } finally {
    await fs.rm(tmpBase, { recursive: true, force: true });
  }
});
