import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Loader2,
  Play,
  RotateCcw,
  Search,
  Send,
  Wand2,
} from 'lucide-react';
import { MCP_TOOL_DEFINITIONS, type McpToolCategory } from '../mcp/mcpTools';
import { useEditorStore } from '../store/editorStore';
import { useWindowStore } from '../store/windowStore';
import {
  MCP_CATEGORIES,
  MCP_STUDIO_MACROS,
  buildMcpConnectSnippet,
  extractSchemaFields,
  filterMcpLogs,
  filterMcpTools,
  parseAndPatchArgsJson,
  safeParseArgsObject,
} from '../utils/mcpStudioOps';

export const McpToolsStudioPanel: React.FC = () => {
  const defaultTool =
    MCP_TOOL_DEFINITIONS.find((t) => t.name === 'scene_build_sequence') ??
    MCP_TOOL_DEFINITIONS[0];

  const [mcpCategory, setMcpCategory] = useState<'All' | McpToolCategory>('All');
  const [mcpSearch, setMcpSearch] = useState('');
  const [copiedConfig, setCopiedConfig] = useState(false);
  const [selectedTool, setSelectedTool] = useState(defaultTool.name);
  const [argsJson, setArgsJson] = useState(() =>
    JSON.stringify(defaultTool.sampleArgs, null, 2),
  );
  const [toolError, setToolError] = useState<string | null>(null);
  const [runningTool, setRunningTool] = useState(false);
  const [runStatus, setRunStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [logFilter, setLogFilter] = useState<'all' | 'ok' | 'errors'>('all');
  const [lastArgsByTool, setLastArgsByTool] = useState<Record<string, Record<string, unknown>>>({});

  const mcpLogs = useEditorStore((s) => s.mcpLogs);
  const runMcpTool = useEditorStore((s) => s.runMcpTool);
  const activeProjectId = useWindowStore((s) => s.activeProjectId);

  const filteredTools = useMemo(
    () => filterMcpTools(MCP_TOOL_DEFINITIONS, mcpCategory, mcpSearch),
    [mcpCategory, mcpSearch],
  );

  const activeToolDef = useMemo(
    () =>
      filteredTools.find((t) => t.name === selectedTool) ??
      filteredTools[0] ??
      MCP_TOOL_DEFINITIONS.find((t) => t.name === selectedTool) ??
      MCP_TOOL_DEFINITIONS[0],
    [filteredTools, selectedTool],
  );

  const quickFields = useMemo(
    () => extractSchemaFields(activeToolDef, 5),
    [activeToolDef],
  );

  const parsedArgsState = useMemo(() => safeParseArgsObject(argsJson), [argsJson]);

  const visibleLogs = useMemo(
    () => filterMcpLogs(mcpLogs, logFilter),
    [mcpLogs, logFilter],
  );

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const connectInfo = useMemo(
    () => buildMcpConnectSnippet(origin, activeProjectId),
    [origin, activeProjectId],
  );

  const handleSelectTool = (name: string) => {
    setSelectedTool(name);
    const def = MCP_TOOL_DEFINITIONS.find((t) => t.name === name);
    setArgsJson(JSON.stringify(def?.sampleArgs ?? {}, null, 2));
    setToolError(null);
  };

  const handleCopyConfig = async () => {
    try {
      await navigator.clipboard.writeText(connectInfo.cliCommand);
    } catch {
      // Clipboard API may be unavailable in restricted headless frames
    }
    setCopiedConfig(true);
    setTimeout(() => setCopiedConfig(false), 1800);
  };

  const handlePatchField = (key: string, value: unknown) => {
    setArgsJson((prev) => parseAndPatchArgsJson(prev, key, value));
    setToolError(null);
  };

  const handleRunTool = async (
    overrideTool?: string,
    overrideArgs?: Record<string, unknown>,
  ) => {
    const toolToRun = overrideTool ?? activeToolDef.name;
    let parsedArgs: Record<string, unknown> = {};
    if (overrideArgs) {
      parsedArgs = overrideArgs;
    } else {
      const check = safeParseArgsObject(argsJson);
      if (!check.ok) {
        setToolError('Arguments must be a valid JSON object.');
        return;
      }
      parsedArgs = check.args;
    }
    setToolError(null);
    setRunningTool(true);
    try {
      const res = await runMcpTool(toolToRun, parsedArgs);
      setLastArgsByTool((prev) => ({ ...prev, [toolToRun]: parsedArgs }));
      setRunStatus({
        ok: res.ok,
        text: `${toolToRun}: ${res.summary}`,
      });
    } finally {
      setRunningTool(false);
    }
  };

  return (
    <div
      className="flex-1 flex flex-col min-h-0 overflow-y-auto p-2.5 gap-2.5"
      data-testid="mcp-studio-panel"
    >
      {/* Local Agent MCP Connect */}
      <div
        className="p-2 rounded-lg glass-well border studio-border space-y-1.5 shrink-0"
        data-testid="mcp-connect-box"
      >
        <div className="flex items-center justify-between gap-1.5 min-w-0">
          <span className="text-[10px] font-mono studio-accent-text truncate">
            POST /mcp?project={activeProjectId}
          </span>
          <button
            type="button"
            data-testid="mcp-copy-cli-btn"
            onClick={() => void handleCopyConfig()}
            aria-label="Copy MCP CLI config"
            className="h-5 px-1.5 rounded studio-btn text-[9.5px] font-medium flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            {copiedConfig ? (
              <>
                <Check className="w-2.5 h-2.5 text-emerald-500" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-2.5 h-2.5" />
                <span>Copy CLI</span>
              </>
            )}
          </button>
        </div>
        <p className="text-[10px] studio-text-muted leading-snug">
          Connect OpenCode, Claude Code, Gemini CLI, or Codex directly to all{' '}
          {MCP_TOOL_DEFINITIONS.length} video, audio &amp; color tools.
        </p>
      </div>

      {/* 1-Click Agent Macros */}
      <div className="space-y-1.5 shrink-0" data-testid="mcp-macros-grid">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[11px] font-medium studio-text-secondary flex items-center gap-1">
            <Wand2 className="w-3 h-3 studio-accent-text" />
            <span>Agent Macros</span>
          </span>
          <span className="text-[9.5px] font-mono studio-text-muted">1-click</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {MCP_STUDIO_MACROS.map((macro) => (
            <button
              key={macro.id}
              type="button"
              data-testid={`mcp-macro-${macro.id}`}
              disabled={runningTool}
              onClick={() => void handleRunTool(macro.tool, macro.args)}
              className={`py-1.5 px-2 rounded-md text-[10.5px] text-left truncate disabled:opacity-50 ${
                macro.primary ? 'btn-luminous font-semibold' : 'studio-btn font-medium'
              }`}
            >
              {macro.label}
            </button>
          ))}
        </div>
      </div>

      {runStatus && (
        <div
          role="status"
          data-testid="mcp-run-status"
          className={`px-2 py-1.5 rounded-md border text-[10px] leading-snug shrink-0 ${
            runStatus.ok
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-700 dark:text-rose-300'
          }`}
        >
          {runStatus.text}
        </div>
      )}

      {/* Categorized & Schema-Guided Tool Runner */}
      <div className="space-y-1.5 shrink-0 border-t studio-border pt-2.5">
        <div className="relative">
          <Search className="w-3 h-3 studio-text-muted absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            data-testid="mcp-tool-search"
            value={mcpSearch}
            onChange={(e) => setMcpSearch(e.target.value)}
            placeholder={`Search ${MCP_TOOL_DEFINITIONS.length} tools...`}
            aria-label="Search MCP tools"
            className="w-full h-7 pl-6 pr-2 glass-well border studio-border rounded-md text-[11px] studio-text placeholder:opacity-50 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1" role="group" aria-label="MCP tool categories">
          {MCP_CATEGORIES.map((cat) => {
            const active = mcpCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                data-testid={`mcp-cat-${cat}`}
                aria-pressed={active}
                onClick={() => {
                  setMcpCategory(cat);
                  const firstInCat =
                    cat === 'All'
                      ? MCP_TOOL_DEFINITIONS[0]
                      : MCP_TOOL_DEFINITIONS.find((t) => t.category === cat);
                  if (firstInCat) handleSelectTool(firstInCat.name);
                }}
                className={`px-1.5 py-0.5 rounded text-[9.5px] font-medium border transition-colors ${
                  active ? 'studio-accent-active' : 'border-transparent studio-btn'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-0.5 gap-1">
          <label htmlFor="mcp-tool-select" className="text-[10.5px] studio-text-muted">
            Tool ({filteredTools.length})
          </label>
          <span className="text-[9.5px] font-mono studio-accent-text truncate">
            {activeToolDef.category}
          </span>
        </div>
        <select
          id="mcp-tool-select"
          data-testid="mcp-tool-select"
          value={activeToolDef.name}
          onChange={(e) => handleSelectTool(e.target.value)}
          className="w-full h-7 glass-well border studio-border rounded-md px-2 text-[11px] font-mono studio-text focus:outline-none"
        >
          {filteredTools.map((t) => (
            <option key={t.name} value={t.name}>
              {t.name}
            </option>
          ))}
        </select>

        <p className="text-[10px] studio-text-muted leading-snug">
          {activeToolDef.description}
        </p>

        {/* Schema-Guided Quick Parameters */}
        {quickFields.length > 0 && (
          <div
            className="p-2 rounded-md glass-well border studio-border space-y-1.5"
            data-testid="mcp-quick-fields"
          >
            <div className="flex items-center justify-between">
              <span className="text-[9.5px] font-semibold uppercase tracking-wide studio-text-muted">
                Quick Parameters
              </span>
              <span className="text-[9px] font-mono studio-text-muted">
                {quickFields.length} fields
              </span>
            </div>
            <div className="space-y-1.5">
              {quickFields.map((field) => {
                const currentVal = parsedArgsState.ok
                  ? parsedArgsState.args[field.key]
                  : undefined;

                if (field.kind === 'boolean') {
                  const boolVal =
                    typeof currentVal === 'boolean'
                      ? currentVal
                      : Boolean(field.defaultValue);
                  return (
                    <div
                      key={field.key}
                      className="flex items-center justify-between gap-2 text-[10px]"
                    >
                      <span className="font-mono studio-text-secondary truncate">
                        {field.key}
                        {field.required ? '*' : ''}
                      </span>
                      <button
                        type="button"
                        data-testid={`mcp-field-${field.key}`}
                        aria-pressed={boolVal}
                        onClick={() => handlePatchField(field.key, !boolVal)}
                        className={`h-5 px-2 rounded border text-[9.5px] font-mono font-semibold shrink-0 transition-colors ${
                          boolVal ? 'studio-accent-active' : 'studio-btn'
                        }`}
                      >
                        {boolVal ? 'true' : 'false'}
                      </button>
                    </div>
                  );
                }

                if (field.kind === 'enum' && field.enumValues) {
                  const strVal =
                    currentVal !== undefined ? String(currentVal) : '';
                  return (
                    <div key={field.key} className="space-y-0.5">
                      <label
                        htmlFor={`mcp-q-${field.key}`}
                        className="text-[9.5px] font-mono studio-text-muted block truncate"
                      >
                        {field.key}
                        {field.required ? '*' : ''}
                      </label>
                      <select
                        id={`mcp-q-${field.key}`}
                        data-testid={`mcp-field-${field.key}`}
                        value={strVal}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (!raw) {
                            handlePatchField(field.key, '');
                            return;
                          }
                          const match = field.enumValues?.find(
                            (ev) => String(ev) === raw,
                          );
                          handlePatchField(field.key, match ?? raw);
                        }}
                        className="w-full h-6 px-1.5 rounded glass-well border studio-border text-[10px] font-mono studio-text focus:outline-none"
                      >
                        <option value="">(unset)</option>
                        {field.enumValues.map((ev) => (
                          <option key={String(ev)} value={String(ev)}>
                            {String(ev)}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                }

                return (
                  <div key={field.key} className="space-y-0.5">
                    <label
                      htmlFor={`mcp-q-${field.key}`}
                      className="text-[9.5px] font-mono studio-text-muted block truncate"
                    >
                      {field.key}
                      {field.required ? '*' : ''}
                    </label>
                    <input
                      id={`mcp-q-${field.key}`}
                      data-testid={`mcp-field-${field.key}`}
                      type={field.kind === 'number' ? 'number' : 'text'}
                      value={currentVal !== undefined ? String(currentVal) : ''}
                      placeholder={
                        field.defaultValue !== undefined
                          ? String(field.defaultValue)
                          : field.kind
                      }
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (field.kind === 'number') {
                          if (!raw.trim()) {
                            handlePatchField(field.key, '');
                          } else {
                            const n = Number(raw);
                            if (Number.isFinite(n)) handlePatchField(field.key, n);
                          }
                        } else {
                          handlePatchField(field.key, raw);
                        }
                      }}
                      className="w-full h-6 px-1.5 rounded glass-well border studio-border text-[10px] font-mono studio-text focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-0.5">
          <label htmlFor="mcp-args-input" className="text-[10.5px] studio-text-muted">
            JSON Arguments
          </label>
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="mcp-format-args-btn"
              onClick={() => {
                const check = safeParseArgsObject(argsJson);
                if (check.ok) {
                  setArgsJson(JSON.stringify(check.args, null, 2));
                  setToolError(null);
                } else {
                  setToolError('Arguments must be a valid JSON object.');
                }
              }}
              title="Pretty-format JSON"
              className="h-5 px-1.5 rounded studio-ghost text-[9.5px] font-mono flex items-center gap-0.5"
            >
              <Code2 className="w-2.5 h-2.5" />
              <span>Fmt</span>
            </button>
            <button
              type="button"
              data-testid="mcp-reset-args-btn"
              onClick={() => {
                setArgsJson(JSON.stringify(activeToolDef.sampleArgs ?? {}, null, 2));
                setToolError(null);
              }}
              title="Reset to sample arguments"
              className="h-5 px-1.5 rounded studio-ghost text-[9.5px] font-mono flex items-center gap-0.5"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Sample</span>
            </button>
          </div>
        </div>
        <textarea
          id="mcp-args-input"
          data-testid="mcp-args-input"
          rows={4}
          value={argsJson}
          onChange={(e) => {
            setArgsJson(e.target.value);
            setToolError(null);
          }}
          className="w-full glass-well border studio-border rounded-md p-2 text-[10.5px] font-mono studio-text focus:outline-none resize-none"
        />
        {toolError && (
          <div className="text-[10px] text-rose-500 font-medium">{toolError}</div>
        )}
        <button
          type="button"
          data-testid="mcp-run-tool-btn"
          disabled={runningTool}
          onClick={() => void handleRunTool()}
          className="w-full py-1.5 px-2 rounded-md btn-luminous disabled:opacity-50 text-[11px] font-semibold flex items-center justify-center gap-1.5"
        >
          {runningTool ? (
            <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          ) : (
            <Send className="w-3 h-3 shrink-0" />
          )}
          <span className="truncate">
            {runningTool ? 'Executing...' : `Run ${activeToolDef.name}`}
          </span>
        </button>
      </div>

      {/* Activity Log */}
      <div
        className="min-h-[96px] flex flex-col border-t studio-border pt-2 shrink-0"
        data-testid="mcp-activity-log"
      >
        <div className="flex items-center justify-between gap-1 mb-1.5">
          <span className="text-[10.5px] studio-text-muted">
            Log ({mcpLogs.length})
          </span>
          <div className="flex items-center gap-0.5 glass-well p-0.5 rounded">
            {(['all', 'ok', 'errors'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                data-testid={`mcp-log-filter-${mode}`}
                aria-pressed={logFilter === mode}
                onClick={() => setLogFilter(mode)}
                className={`px-1.5 py-0.5 rounded text-[9px] font-mono capitalize transition-colors ${
                  logFilter === mode ? 'studio-accent-active' : 'studio-ghost'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
        <div className="max-h-[160px] overflow-y-auto divide-y divide-black/[0.06] dark:divide-white/[0.06]">
          {visibleLogs.length === 0 ? (
            <div className="text-[10.5px] studio-text-muted py-3 text-center leading-relaxed">
              {mcpLogs.length === 0
                ? 'Run any macro above or call tools from your local AI CLI.'
                : 'No log entries match this filter.'}
            </div>
          ) : (
            visibleLogs.map((log) => (
              <div key={log.id} className="py-1.5 text-[10.5px] space-y-0.5">
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`font-mono font-medium truncate ${
                      log.ok ? 'studio-accent-text' : 'text-rose-500'
                    }`}
                  >
                    {log.tool}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {lastArgsByTool[log.tool] && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleRunTool(log.tool, lastArgsByTool[log.tool])
                        }
                        title={`Re-run ${log.tool}`}
                        aria-label={`Re-run ${log.tool}`}
                        className="h-4 px-1 rounded studio-ghost text-[9px] font-mono flex items-center gap-0.5"
                      >
                        <Play className="w-2 h-2" />
                      </button>
                    )}
                    <span className="text-[9.5px] font-mono studio-text-muted">
                      {log.timestamp}
                    </span>
                  </div>
                </div>
                <div className="studio-text-secondary leading-snug">{log.summary}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
