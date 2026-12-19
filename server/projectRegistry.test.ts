import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  createStarterProject,
  MultiProjectRegistry,
  sanitizeProjectId,
} from './projectRegistry';
import { parseProjectDocument } from '../src/schema/projectSchema';
import { validateTimeline } from '../src/schema/validator';

describe('MultiProjectRegistry & project isolation', () => {
  it('sanitizes unsafe or traversal project IDs into clean URL slugs', () => {
    assert.equal(sanitizeProjectId('../../etc/passwd'), 'etc-passwd');
    assert.equal(sanitizeProjectId('  My Launch Reel 2026! '), 'my-launch-reel-2026');
    assert.equal(sanitizeProjectId(''), 'staredit-intro');
    assert.equal(sanitizeProjectId(null, 'fallback-id'), 'fallback-id');
  });

  it('generates valid gap-free starter projects across all three templates', () => {
    const neurostar = createStarterProject('neurostar-test', 'Neurostar Test', 'neurostar');
    assert.equal(parseProjectDocument(neurostar).ok, true);
    assert.equal(neurostar.project.width, 1920);
    assert.equal(neurostar.project.height, 1080);
    assert.equal(validateTimeline(neurostar).valid, true);

    const vertical = createStarterProject('reel-test', 'Reel Test', 'vertical');
    assert.equal(parseProjectDocument(vertical).ok, true);
    assert.equal(vertical.project.width, 1080);
    assert.equal(vertical.project.height, 1920);
    assert.equal(vertical.project.fps, 60);
    assert.equal(validateTimeline(vertical).valid, true);

    const minimal = createStarterProject('minimal-test', 'Minimal Cut', 'minimal');
    assert.equal(parseProjectDocument(minimal).ok, true);
    assert.equal(minimal.project.durationSec, 10);
    assert.equal(minimal.project.title, 'Minimal Cut');
    assert.equal(validateTimeline(minimal).valid, true);
  });

  it('creates isolated concurrent projects with separate disk folders and unique slugs', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'staredit-registry-'));
    const registry = new MultiProjectRegistry(tmpDir, 3000);
    try {
      await registry.bootstrapDefaults();
      const createdA = await registry.createNewProject('Product Teaser', 'minimal');
      const createdB = await registry.createNewProject('Product Teaser', 'vertical');

      assert.equal(createdA.id, 'product-teaser');
      assert.equal(createdB.id, 'product-teaser-2');
      assert.notEqual(createdA.workspace.getProjectJsonPath(), createdB.workspace.getProjectJsonPath());
      assert.equal(createdA.store.project.project.width, 1920);
      assert.equal(createdB.store.project.project.width, 1080);

      const list = registry.listProjects();
      assert.equal(list.length, 5);
      assert.ok(list.some((p) => p.id === 'staredit-intro'));
      assert.ok(list.some((p) => p.id === 'neurostar-showcase'));
      assert.ok(list.some((p) => p.id === 'vertical-reel'));
      assert.ok(list.some((p) => p.id === 'product-teaser'));
      assert.ok(list.some((p) => p.id === 'product-teaser-2'));

      // Verify separate on-disk project files exist
      const fileA = await fs.readFile(createdA.workspace.getProjectJsonPath(), 'utf8');
      const fileB = await fs.readFile(createdB.workspace.getProjectJsonPath(), 'utf8');
      assert.ok(fileA.includes('"product-teaser"'));
      assert.ok(fileB.includes('"product-teaser-2"'));

      // Clean up watchers so node:test exits cleanly
      for (const summary of list) {
        registry.getSession(summary.id).workspace.stopWatching();
      }
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('discovers custom disk projects on startup and preserves existing project.staredit.json edits', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'staredit-disk-discovery-'));
    try {
      const customDir = path.join(tmpDir, 'custom-film');
      await fs.mkdir(customDir, { recursive: true });
      const customDoc = createStarterProject('custom-film', 'Custom Disk Cut', 'minimal');
      await fs.writeFile(
        path.join(customDir, 'project.staredit.json'),
        `\uFEFF${JSON.stringify(customDoc, null, 2)}`,
        'utf8',
      );

      const introDir = path.join(tmpDir, 'staredit-intro');
      await fs.mkdir(introDir, { recursive: true });
      const editedIntro = createStarterProject('staredit-intro', 'Edited Intro Title', 'intro');
      await fs.writeFile(
        path.join(introDir, 'project.staredit.json'),
        JSON.stringify(editedIntro, null, 2),
        'utf8',
      );

      const registry = new MultiProjectRegistry(tmpDir, 3000);
      await registry.bootstrapDefaults();

      const list = registry.listProjects();
      assert.ok(list.some((p) => p.id === 'custom-film' && p.title === 'Custom Disk Cut'));
      assert.equal(
        registry.getSession('staredit-intro').store.project.project.title,
        'Edited Intro Title',
      );

      for (const summary of list) {
        registry.getSession(summary.id).workspace.stopWatching();
      }
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
