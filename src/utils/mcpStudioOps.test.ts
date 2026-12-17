import test from 'node:test';
import assert from 'node:assert/strict';
import { MCP_TOOL_DEFINITIONS } from '../mcp/mcpTools';
import {
  buildMcpConnectSnippet,
  extractSchemaFields,
  filterMcpLogs,
  filterMcpTools,
  parseAndPatchArgsJson,
} from './mcpStudioOps';

test('filterMcpTools filters by category and search text', () => {
  const all = filterMcpTools(MCP_TOOL_DEFINITIONS, 'All', '');
  assert.equal(all.length, MCP_TOOL_DEFINITIONS.length);

  const audioOnly = filterMcpTools(MCP_TOOL_DEFINITIONS, 'Audio & Captions', 'lufs');
  assert.ok(audioOnly.some((t) => t.name === 'audio_mix_set'));
  assert.ok(audioOnly.every((t) => t.category === 'Audio & Captions'));
});

test('extractSchemaFields resolves enum, boolean, number, and string parameters cleanly', () => {
  const settingsTool = MCP_TOOL_DEFINITIONS.find((t) => t.name === 'project_update_settings');
  assert.ok(settingsTool);
  const fields = extractSchemaFields(settingsTool, 6);
  const aspect = fields.find((f) => f.key === 'aspectRatio');
  assert.equal(aspect?.kind, 'enum');
  assert.deepEqual(aspect?.enumValues, ['16:9', '9:16', '1:1', '21:9']);

  const validateTool = MCP_TOOL_DEFINITIONS.find((t) => t.name === 'timeline_validate');
  assert.ok(validateTool);
  const validateFields = extractSchemaFields(validateTool);
  assert.equal(validateFields[0]?.key, 'autoFixGaps');
  assert.equal(validateFields[0]?.kind, 'boolean');
  assert.equal(validateFields[0]?.defaultValue, false);
});

test('parseAndPatchArgsJson updates properties and strips cleared values cleanly', () => {
  const updated = parseAndPatchArgsJson('{"autoFixGaps": false}', 'autoFixGaps', true);
  assert.deepEqual(JSON.parse(updated), { autoFixGaps: true });

  const cleared = parseAndPatchArgsJson(updated, 'autoFixGaps', '');
  assert.deepEqual(JSON.parse(cleared), {});

  const fromMalformed = parseAndPatchArgsJson('{bad json', 'fps', 60);
  assert.deepEqual(JSON.parse(fromMalformed), { fps: 60 });
});

test('buildMcpConnectSnippet and filterMcpLogs handle URL encoding and log filters', () => {
  const { mcpUrl, cliCommand } = buildMcpConnectSnippet('http://localhost:3000/', 'proj demo');
  assert.equal(mcpUrl, 'http://localhost:3000/mcp?project=proj%20demo');
  assert.equal(cliCommand, `claude mcp add staredit --transport http ${mcpUrl}`);

  const logs = [
    { id: '1', timestamp: '10:00', source: 'studio' as const, tool: 'a', ok: true, summary: 'ok', data: {} },
    { id: '2', timestamp: '10:01', source: 'http-mcp' as const, tool: 'b', ok: false, summary: 'fail', data: {} },
  ];
  assert.equal(filterMcpLogs(logs, 'all').length, 2);
  assert.equal(filterMcpLogs(logs, 'ok').length, 1);
  assert.equal(filterMcpLogs(logs, 'errors')[0]?.id, '2');
});
