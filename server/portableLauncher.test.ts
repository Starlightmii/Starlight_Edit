import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  generateLinuxSingleFileLauncher,
  generateWindowsSingleFileLauncher,
} from './portableLauncher';

const SAMPLE_HTML = '<!doctype html><html><head><title>StarEdit Test</title></head><body><h1>OK</h1></body></html>';

test('generateLinuxSingleFileLauncher creates a valid bash script with embedded HTML and all startup modes', () => {
  const script = generateLinuxSingleFileLauncher(SAMPLE_HTML);
  assert.ok(script.startsWith('#!/usr/bin/env bash'));
  assert.ok(script.includes('--mode'));
  assert.ok(script.includes('--headless'));
  assert.ok(script.includes('--no-webui'));
  assert.ok(script.includes('--mcp-stdio'));
  assert.ok(script.includes('__STAREDIT_HTML_BASE64__'));

  // Validate bash syntax AND actually execute `--mode check --json` in a temp dir!
  const tmpFile = path.join(os.tmpdir(), `staredit-test-${Date.now()}.sh`);
  fs.writeFileSync(tmpFile, script, { mode: 0o755 });
  try {
    execFileSync('bash', ['-n', tmpFile]);
    const checkOut = execFileSync('bash', [tmpFile, '--mode', 'check', '--json'], {
      encoding: 'utf-8',
    });
    const parsed = JSON.parse(checkOut);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.embeddedHtmlBytes, Buffer.byteLength(SAMPLE_HTML, 'utf-8'));
  } catch (err) {
    if (process.platform === 'win32' && (err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      // Native Windows cmd/PowerShell without Git Bash installed — skip bash execution check
      return;
    }
    throw err;
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});

test('generateWindowsSingleFileLauncher creates a CRLF hybrid batch+PowerShell single-file launcher with embedded HTML', () => {
  const cmd = generateWindowsSingleFileLauncher(SAMPLE_HTML);
  assert.ok(cmd.startsWith('@echo off\r\n'));
  assert.ok(cmd.includes('powershell -NoProfile -ExecutionPolicy Bypass'));
  assert.ok(cmd.includes('--headless'));
  assert.ok(cmd.includes('--no-webui'));
  assert.ok(cmd.includes('#__STAREDIT_HTML_BASE64__'));
  const expectedB64 = Buffer.from(SAMPLE_HTML, 'utf-8').toString('base64');
  assert.ok(cmd.replace(/\r?\n/g, '').includes(expectedB64));
});
