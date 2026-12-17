import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronRight,
  CornerDownLeft,
  FileCode2,
  Folder,
  FolderOpen,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Save,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import { parseProjectDocument, type StarEditProject } from '../schema/projectSchema';
import { getAiProviderPayload, TERMINAL_THEMES, useSettingsStore } from '../store/settingsStore';
import { useWindowStore } from '../store/windowStore';
import { EjectPanelIcon } from './StudioIcons';

interface ToolChip {
  name: string;
  ok: boolean;
  summary: string;
}

interface TerminalEntry {
  id: string;
  kind: 'banner' | 'command' | 'output' | 'error' | 'agent' | 'sync';
  promptLabel?: string;
  text: string;
  toolChips?: ToolChip[];
}

interface ActiveAgentSession {
  name: string;
  cliProfile: 'claude' | 'opencode' | 'gemini' | 'codex' | 'shell';
  promptLabel: string;
  projectId: string;
  displayCwd: string;
  mcpUrl: string;
}

interface TerminalTab {
  id: string;
  title: string;
  relCwd: string;
  prevRelCwd: string;
  displayCwd: string;
  entries: TerminalEntry[];
  history: string[];
  historyIdx: number;
  agent: ActiveAgentSession | null;
}

interface GlobalFileItem {
  name: string;
  relativePath: string;
  kind: 'file' | 'directory';
  sizeBytes: number;
}

interface WorkspaceTerminalProps {
  widthStyle?: React.CSSProperties;
  expanded: boolean;
  onToggleExpand: () => void;
  isFloating?: boolean;
}

function formatCwd(relCwd: string): string {
  const clean = relCwd.replace(/^\/+|\/+$/g, '');
  return clean ? `~/projects/${clean}` : '~/projects';
}

function makeInitialEntries(displayCwd: string): TerminalEntry[] {
  return [
    {
      id: `boot-${Date.now()}`,
      kind: 'banner',
      text: `Global Studio Shell · ${displayCwd} · cross-project navigation, code ., and live MCP sync`,
    },
    {
      id: `tip-${Date.now() + 1}`,
      kind: 'output',
      text: 'Navigate anywhere (cd .., ls, mkdir, tree), open files (code . / code <file>), or launch opencode / claude / gemini / codex inside any folder.',
    },
  ];
}

function createTerminalTab(index: number, relCwd: string): TerminalTab {
  const displayCwd = formatCwd(relCwd);
  return {
    id: `term-${Date.now()}-${index}`,
    title: `shell ${index}`,
    relCwd,
    prevRelCwd: relCwd,
    displayCwd,
    entries: makeInitialEntries(displayCwd),
    history: [],
    historyIdx: -1,
    agent: null,
  };
}

export const AgentTerminalPanel: React.FC<WorkspaceTerminalProps> = ({
  widthStyle,
  expanded,
  onToggleExpand,
  isFloating = false,
}) => {
  const applyServerProject = useEditorStore((s) => s.applyServerProject);
  const setIsPlaying = useEditorStore((s) => s.setIsPlaying);
  const setCurrentTimeSec = useEditorStore((s) => s.setCurrentTimeSec);
  const openContactSheet = useEditorStore((s) => s.openContactSheet);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);

  const activeProjectId = useWindowStore((s) => s.activeProjectId);
  const switchProjectInCurrentWindow = useWindowStore((s) => s.switchProjectInCurrentWindow);
  const fetchProjects = useWindowStore((s) => s.fetchProjects);
  const ejectPanel = useWindowStore((s) => s.ejectPanel);

  const terminalFontSizePx = useSettingsStore((s) => s.prefs.terminalFontSizePx);
  const terminalThemeId = useSettingsStore((s) => s.prefs.terminalTheme);
  const termTheme = TERMINAL_THEMES[terminalThemeId] ?? TERMINAL_THEMES.carbon;

  const [tabs, setTabs] = useState<TerminalTab[]>(() => [
    createTerminalTab(1, activeProjectId),
  ]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);

  const [filesOpen, setFilesOpen] = useState(false);
  const [explorerRelCwd, setExplorerRelCwd] = useState<string>(activeProjectId);
  const [files, setFiles] = useState<GlobalFileItem[]>([]);
  const [editingFile, setEditingFile] = useState<{ path: string; content: string; dirty: boolean } | null>(null);
  const [fileSaveMsg, setFileSaveMsg] = useState<string | null>(null);

  const tabCounterRef = useRef(2);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

  const loadExplorerDir = useCallback(async (relDir: string) => {
    try {
      const res = await fetch(`/api/terminal/ls?cwd=${encodeURIComponent(relDir)}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        relCwd?: string;
        files?: GlobalFileItem[];
      };
      if (data.ok && Array.isArray(data.files)) {
        setExplorerRelCwd(data.relCwd ?? relDir);
        setFiles(data.files);
      }
    } catch {
      // Offline fallback
    }
  }, []);

  useEffect(() => {
    void loadExplorerDir(activeTab.relCwd);
  }, [activeTab.relCwd, loadExplorerDir]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [activeTab?.entries.length, busy]);

  const updateActiveTab = useCallback(
    (updater: (tab: TerminalTab) => TerminalTab) => {
      setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? updater(t) : t)));
    },
    [activeTab.id],
  );

  const appendEntries = useCallback(
    (newEntries: Array<Omit<TerminalEntry, 'id'>>) => {
      const stamped: TerminalEntry[] = newEntries.map((entry, idx) => ({
        ...entry,
        id: `e-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      }));
      updateActiveTab((tab) => ({
        ...tab,
        entries: [...tab.entries, ...stamped].slice(-180),
      }));
    },
    [updateActiveTab],
  );

  const applyReturnedProject = useCallback(
    (rawProject: unknown, tool: string, summary: string, targetProjectId?: string) => {
      if (!rawProject) return;
      if (targetProjectId && targetProjectId !== activeProjectId) return;
      const checked = parseProjectDocument(rawProject);
      if (checked.ok && checked.data) {
        applyServerProject(checked.data, {
          id: `term-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString(),
          source: 'studio',
          tool,
          ok: true,
          summary,
          data: {},
        });
      }
    },
    [applyServerProject, activeProjectId],
  );

  const handleOpenFile = useCallback(async (relPath: string) => {
    try {
      const res = await fetch(`/api/terminal/file?path=${encodeURIComponent(relPath)}`);
      const data = (await res.json()) as {
        ok?: boolean;
        relativePath?: string;
        content?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || typeof data.content !== 'string') {
        setFileSaveMsg(data.error ?? 'Could not open file');
        return;
      }
      setEditingFile({ path: data.relativePath ?? relPath, content: data.content, dirty: false });
      setFileSaveMsg(null);
    } catch {
      setFileSaveMsg('Failed to read file');
    }
  }, []);

  const handleSaveFile = async () => {
    if (!editingFile) return;
    try {
      const res = await fetch('/api/terminal/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: editingFile.path, content: editingFile.content }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        mutatedProject?: boolean;
        mutatedProjectId?: string;
        project?: StarEditProject;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setFileSaveMsg(data.error ?? 'Save failed');
        return;
      }
      setEditingFile((prev) => (prev ? { ...prev, dirty: false } : null));
      setFileSaveMsg(data.mutatedProject ? 'Saved & synced live to Video UI' : 'Saved');
      if (data.mutatedProject && data.project) {
        applyReturnedProject(
          data.project,
          'file_edit',
          `Edited ${editingFile.path}`,
          data.mutatedProjectId,
        );
      }
      void loadExplorerDir(explorerRelCwd);
      setTimeout(() => setFileSaveMsg(null), 2200);
    } catch {
      setFileSaveMsg('Network error saving file');
    }
  };

  const runAgentPrompt = useCallback(
    async (agent: ActiveAgentSession, prompt: string) => {
      const res = await fetch(
        `/api/agent/prompt?project=${encodeURIComponent(agent.projectId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            cliProfile: agent.cliProfile,
            provider: getAiProviderPayload('director'),
          }),
        },
      );

      const payload = (await res.json()) as {
        ok: boolean;
        reply?: string;
        error?: string;
        mutated?: boolean;
        toolCalls?: Array<{ name: string; ok: boolean; summary: string }>;
        project?: StarEditProject;
      };

      if (!res.ok || !payload.ok) {
        appendEntries([
          {
            kind: 'error',
            text:
              payload.error ??
              `Unable to reach AI backend for ${agent.name}. You can still edit local files ("set project.title ...") or run "mcp call <tool>".`,
            toolChips: payload.toolCalls,
          },
        ]);
        return;
      }

      if (payload.mutated && payload.project) {
        applyReturnedProject(
          payload.project,
          payload.toolCalls?.[payload.toolCalls.length - 1]?.name ?? agent.name,
          payload.reply || 'Updated video project',
          agent.projectId,
        );
        void loadExplorerDir(explorerRelCwd);
      }

      appendEntries([
        {
          kind: 'agent',
          text: payload.reply || 'Completed project edit.',
          toolChips: payload.toolCalls,
        },
      ]);
    },
    [appendEntries, applyReturnedProject, explorerRelCwd, loadExplorerDir],
  );

  const handleExecute = async () => {
    const raw = input.trim();
    if (!raw || busy) return;

    const currentAgent = activeTab.agent;
    const promptPrefix = currentAgent
      ? `${currentAgent.promptLabel} (${currentAgent.projectId}) ›`
      : `${activeTab.displayCwd} $`;

    setInput('');
    updateActiveTab((tab) => ({
      ...tab,
      history: [raw, ...tab.history.slice(0, 49)],
      historyIdx: -1,
    }));

    if (raw.toLowerCase() === 'clear' || raw.toLowerCase() === 'cls' || raw.toLowerCase() === '/clear') {
      updateActiveTab((tab) => ({ ...tab, entries: [] }));
      return;
    }

    appendEntries([{ kind: 'command', promptLabel: promptPrefix, text: raw }]);

    // Inside a launched CLI agent tool (opencode / claude / gemini / codex)
    if (currentAgent) {
      const lower = raw.toLowerCase();
      if (lower === 'exit' || lower === '/exit' || lower === 'quit' || lower === '/quit') {
        updateActiveTab((tab) => ({
          ...tab,
          title: `shell`,
          agent: null,
        }));
        appendEntries([
          { kind: 'output', text: `Exited ${currentAgent.name}. Back in ${activeTab.displayCwd}` },
        ]);
        return;
      }

      if (lower === '/files' || lower === 'ls' || lower === 'dir') {
        setBusy(true);
        try {
          const res = await fetch('/api/terminal/exec', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              command: 'ls -la',
              relCwd: activeTab.relCwd,
              prevRelCwd: activeTab.prevRelCwd,
              activeProjectId: currentAgent.projectId,
            }),
          });
          const data = (await res.json()) as { stdout?: string; stderr?: string };
          appendEntries([{ kind: 'output', text: data.stdout || data.stderr || '' }]);
        } finally {
          setBusy(false);
          inputRef.current?.focus();
        }
        return;
      }

      if (lower === '/mcp') {
        setBusy(true);
        try {
          const res = await fetch('/api/terminal/exec', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              command: 'mcp list',
              relCwd: activeTab.relCwd,
              prevRelCwd: activeTab.prevRelCwd,
              activeProjectId: currentAgent.projectId,
            }),
          });
          const data = (await res.json()) as { stdout?: string };
          appendEntries([{ kind: 'output', text: data.stdout || '' }]);
        } finally {
          setBusy(false);
          inputRef.current?.focus();
        }
        return;
      }

      setBusy(true);
      try {
        await runAgentPrompt(currentAgent, raw);
      } catch (err) {
        appendEntries([
          { kind: 'error', text: err instanceof Error ? err.message : 'Agent request failed' },
        ]);
      } finally {
        setBusy(false);
        inputRef.current?.focus();
      }
      return;
    }

    // Standard Global OS-style Shell Execution
    setBusy(true);
    try {
      const res = await fetch('/api/terminal/exec', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          command: raw,
          relCwd: activeTab.relCwd,
          prevRelCwd: activeTab.prevRelCwd,
          activeProjectId,
        }),
      });

      const payload = (await res.json()) as {
        ok: boolean;
        stdout?: string;
        stderr?: string;
        relCwd?: string;
        prevRelCwd?: string;
        displayCwd?: string;
        mutatedProject?: boolean;
        mutatedProjectId?: string;
        mutatedFile?: string;
        toolChips?: ToolChip[];
        uiAction?: {
          type: 'play' | 'pause' | 'seek' | 'qa' | 'export' | 'open_code' | 'switch_project' | 'clear';
          value?: unknown;
        };
        launchTool?: {
          name: string;
          cliProfile: 'claude' | 'opencode' | 'gemini' | 'codex' | 'shell';
          projectId: string;
          mcpUrl: string;
          displayCwd: string;
          initialPrompt?: string;
        };
        project?: StarEditProject;
      };

      const nextRelCwd = typeof payload.relCwd === 'string' ? payload.relCwd : activeTab.relCwd;
      const nextPrevRelCwd =
        typeof payload.prevRelCwd === 'string' ? payload.prevRelCwd : activeTab.prevRelCwd;
      const nextDisplayCwd = payload.displayCwd || formatCwd(nextRelCwd);

      if (nextRelCwd !== activeTab.relCwd || nextDisplayCwd !== activeTab.displayCwd) {
        updateActiveTab((tab) => ({
          ...tab,
          relCwd: nextRelCwd,
          prevRelCwd: nextPrevRelCwd,
          displayCwd: nextDisplayCwd,
        }));
      }

      // Handle `code .` or `code <file>` or `staredit open <id>` or playback controls
      if (payload.uiAction) {
        const action = payload.uiAction;
        if (action.type === 'clear') {
          updateActiveTab((tab) => ({ ...tab, entries: [] }));
        } else if (action.type === 'play') {
          setIsPlaying(true);
        } else if (action.type === 'pause') {
          setIsPlaying(false);
        } else if (action.type === 'seek' && typeof action.value === 'number') {
          setCurrentTimeSec(action.value);
        } else if (action.type === 'qa') {
          openContactSheet(3, 3);
        } else if (action.type === 'export') {
          setExportModalOpen(true);
        } else if (action.type === 'switch_project' && typeof action.value === 'string') {
          switchProjectInCurrentWindow(action.value);
          void fetchProjects();
        } else if (action.type === 'open_code' && action.value && typeof action.value === 'object') {
          const v = action.value as { kind?: 'directory' | 'file'; relPath?: string };
          setFilesOpen(true);
          if (v.kind === 'file' && typeof v.relPath === 'string') {
            const parent = v.relPath.includes('/')
              ? v.relPath.slice(0, v.relPath.lastIndexOf('/'))
              : '';
            void loadExplorerDir(parent);
            void handleOpenFile(v.relPath);
          } else {
            const dir = typeof v.relPath === 'string' ? v.relPath : nextRelCwd;
            setEditingFile(null);
            void loadExplorerDir(dir);
          }
        }
      }

      // User launched a CLI tool (opencode / claude / gemini / codex) bound to cwd's project
      if (payload.launchTool) {
        const lt = payload.launchTool;
        const session: ActiveAgentSession = {
          name: lt.name,
          cliProfile: lt.cliProfile,
          promptLabel: lt.name,
          projectId: lt.projectId,
          displayCwd: lt.displayCwd,
          mcpUrl: lt.mcpUrl,
        };
        const configFile =
          session.cliProfile === 'opencode' ? './opencode.json' : './.mcp.json';

        if (!lt.initialPrompt) {
          updateActiveTab((tab) => ({
            ...tab,
            title: `${session.name}:${session.projectId.slice(0, 10)}`,
            agent: session,
          }));
        }

        appendEntries([
          {
            kind: 'banner',
            text: `${session.name} attached to ${lt.displayCwd} · project "${lt.projectId}" · loaded ${configFile} -> ${lt.mcpUrl} (type "exit" to return to shell)`,
          },
        ]);

        if (lt.initialPrompt) {
          await runAgentPrompt(session, lt.initialPrompt);
        }
        return;
      }

      if (payload.mutatedProject && payload.project) {
        applyReturnedProject(
          payload.project,
          payload.toolChips?.[0]?.name ?? 'global_terminal',
          payload.stdout || 'Updated project.staredit.json',
          payload.mutatedProjectId,
        );
        void loadExplorerDir(nextRelCwd);
        void fetchProjects();
      } else if (payload.mutatedFile) {
        void loadExplorerDir(nextRelCwd);
        void fetchProjects();
      }

      if (payload.ok) {
        if (payload.stdout) {
          appendEntries([
            {
              kind: payload.mutatedProject ? 'sync' : 'output',
              text: payload.stdout,
              toolChips: payload.toolChips,
            },
          ]);
        }
      } else {
        appendEntries([
          {
            kind: 'error',
            text: payload.stderr || 'Command failed.',
            toolChips: payload.toolChips,
          },
        ]);
      }
    } catch (err) {
      appendEntries([
        { kind: 'error', text: err instanceof Error ? err.message : 'Terminal execution error' },
      ]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const handleAddTab = () => {
    const num = tabCounterRef.current++;
    const next = createTerminalTab(num, activeTab.relCwd);
    setTabs((prev) => [...prev, next]);
    setActiveTabId(next.id);
    setTimeout(() => inputRef.current?.focus(), 20);
  };

  const handleCloseTab = (id: string) => {
    if (tabs.length <= 1) return;
    const remaining = tabs.filter((t) => t.id !== id);
    setTabs(remaining);
    if (activeTabId === id) {
      setActiveTabId(remaining[remaining.length - 1].id);
    }
  };

  const handleCtrlC = () => {
    if (activeTab.agent) {
      const prevName = activeTab.agent.name;
      updateActiveTab((tab) => ({ ...tab, title: 'shell', agent: null }));
      appendEntries([{ kind: 'output', text: `^C (exited ${prevName})` }]);
    } else if (input) {
      setInput('');
    }
  };

  const handleNavigateExplorerUp = () => {
    if (!explorerRelCwd) return;
    const parts = explorerRelCwd.split('/').filter(Boolean);
    parts.pop();
    const parent = parts.join('/');
    void loadExplorerDir(parent);
  };

  const isLightTerm = Boolean(termTheme.isLight);

  return (
    <section
      aria-label="Global Studio Terminal"
      style={
        isFloating
          ? undefined
          : ({
              '--terminal-w': expanded ? '62%' : widthStyle?.width ?? '43%',
            } as React.CSSProperties)
      }
      className={`${
        isFloating
          ? 'flex-1 min-w-0 h-full'
          : 'shrink-0 w-full md:w-[var(--terminal-w)] md:min-w-[340px] h-[240px] md:h-auto'
      } glass-island flex flex-col overflow-hidden`}
    >
      {/* Terminal Header: Multi-Tab Shells + Live Path + Files/Code Toggle */}
      <div className="h-9 px-2.5 border-b studio-border flex items-center justify-between gap-2 shrink-0 select-none">
        <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto">
          <Terminal className="w-3.5 h-3.5 shrink-0 studio-accent-text" />
          <div className="flex items-center gap-0.5">
            {tabs.map((tab) => {
              const active = tab.id === activeTab.id;
              return (
                <div
                  key={tab.id}
                  className={`flex items-center rounded-md border text-[10px] font-mono transition-all ${
                    active
                      ? 'studio-accent-active'
                      : 'border-transparent studio-ghost'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveTabId(tab.id)}
                    className="px-2 py-0.5 whitespace-nowrap"
                  >
                    {tab.title}
                  </button>
                  {tabs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleCloseTab(tab.id)}
                      aria-label={`Close ${tab.title}`}
                      className="pr-1.5 studio-text-muted hover:studio-text"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              onClick={handleAddTab}
              aria-label="New terminal tab"
              title="New terminal tab"
              className="h-5 w-5 rounded studio-ghost flex items-center justify-center shrink-0"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
          <span
            title={activeTab.displayCwd}
            className="hidden xl:inline text-[10px] font-mono studio-text-muted truncate pl-1"
          >
            {activeTab.displayCwd}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              const nextOpen = !filesOpen;
              setFilesOpen(nextOpen);
              if (nextOpen) {
                void loadExplorerDir(activeTab.relCwd);
              } else {
                setEditingFile(null);
              }
            }}
            aria-pressed={filesOpen}
            title="Open Studio Files & Code Explorer (same as running `code .`)"
            className={`h-6 px-2 rounded-md text-[10px] font-mono flex items-center gap-1 transition-colors whitespace-nowrap border ${
              filesOpen
                ? 'studio-accent-active'
                : 'border-transparent studio-ghost'
            }`}
          >
            {filesOpen ? <FolderOpen className="w-3 h-3" /> : <Folder className="w-3 h-3" />}
            <span>Code</span>
          </button>

          <button
            type="button"
            onClick={() => updateActiveTab((t) => ({ ...t, entries: [] }))}
            aria-label="Clear terminal output"
            title="Clear terminal"
            className="h-6 w-6 rounded-md studio-ghost flex items-center justify-center"
          >
            <Trash2 className="w-3 h-3" />
          </button>

          {!isFloating && (
            <button
              type="button"
              onClick={onToggleExpand}
              aria-label={expanded ? 'Restore terminal width' : 'Expand terminal width'}
              title={expanded ? 'Restore terminal width' : 'Expand terminal width'}
              className="hidden md:flex h-6 w-6 rounded-md studio-ghost items-center justify-center"
            >
              {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            </button>
          )}

          {!isFloating && (
            <button
              type="button"
              onClick={() => ejectPanel('terminal')}
              aria-label="Eject Terminal"
              title="Eject Global Terminal into floating window"
              className="h-6 w-6 rounded-md studio-ghost flex items-center justify-center"
            >
              <EjectPanelIcon size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Main Terminal Body + Interactive Multi-Folder Code Explorer */}
      <div className="flex-1 min-h-0 flex overflow-hidden" style={{ background: termTheme.bg }}>
        {filesOpen && (
          <div
            className={`w-[168px] shrink-0 border-r flex flex-col overflow-hidden ${
              isLightTerm
                ? 'border-black/10 bg-black/[0.03]'
                : 'border-white/[0.08] bg-black/30'
            }`}
          >
            <div
              className={`px-2 py-1.5 border-b flex items-center justify-between gap-1 text-[10px] font-mono ${
                isLightTerm
                  ? 'border-black/10 text-zinc-600'
                  : 'border-white/[0.07] text-zinc-400'
              }`}
            >
              <div className="flex items-center gap-1 min-w-0">
                {explorerRelCwd && (
                  <button
                    type="button"
                    onClick={handleNavigateExplorerUp}
                    aria-label="Go to parent directory"
                    title="Parent folder (..)"
                    className={`p-0.5 rounded ${
                      isLightTerm ? 'hover:bg-black/10 text-zinc-700' : 'hover:bg-white/10 text-zinc-300'
                    }`}
                  >
                    <ArrowUp className="w-2.5 h-2.5" />
                  </button>
                )}
                <span className="truncate" title={formatCwd(explorerRelCwd)}>
                  {explorerRelCwd || '~/projects'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void loadExplorerDir(explorerRelCwd)}
                aria-label="Refresh directory listing"
                className={isLightTerm ? 'hover:text-zinc-900' : 'hover:text-white'}
              >
                <RefreshCw className="w-2.5 h-2.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-1 space-y-0.5">
              {files.map((f) => (
                <button
                  key={f.relativePath}
                  type="button"
                  onClick={() => {
                    if (f.kind === 'directory') {
                      void loadExplorerDir(f.relativePath);
                    } else {
                      void handleOpenFile(f.relativePath);
                    }
                  }}
                  className={`w-full px-1.5 py-1 rounded text-left font-mono text-[10px] flex items-center gap-1.5 transition-colors border ${
                    editingFile?.path === f.relativePath
                      ? 'studio-accent-active'
                      : isLightTerm
                        ? 'border-transparent text-zinc-700 hover:bg-black/[0.06] hover:text-zinc-950'
                        : 'border-transparent text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  {f.kind === 'directory' ? (
                    <ChevronRight className="w-3 h-3 opacity-60 shrink-0" />
                  ) : (
                    <FileCode2 className="w-3 h-3 studio-accent-text shrink-0" />
                  )}
                  <span className="truncate">
                    {f.name}
                    {f.kind === 'directory' ? '/' : ''}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {editingFile ? (
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            <div
              className={`h-7 px-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${
                isLightTerm ? 'border-black/10 bg-black/[0.025]' : 'border-white/[0.07] bg-black/35'
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <FileCode2 className="w-3 h-3 studio-accent-text shrink-0" />
                <span
                  className={`font-mono text-[10px] truncate ${
                    isLightTerm ? 'text-zinc-800' : 'text-zinc-200'
                  }`}
                >
                  {editingFile.path}
                </span>
                {fileSaveMsg && (
                  <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-300 truncate">
                    · {fileSaveMsg}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleSaveFile()}
                  className="h-5 px-2 rounded btn-luminous text-[10px] font-semibold flex items-center gap-1"
                >
                  {editingFile.dirty ? <Save className="w-2.5 h-2.5" /> : <Check className="w-2.5 h-2.5" />}
                  <span>Save & Sync</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingFile(null)}
                  aria-label="Close file editor"
                  className={`h-5 w-5 rounded flex items-center justify-center ${
                    isLightTerm
                      ? 'text-zinc-500 hover:text-zinc-900 hover:bg-black/10'
                      : 'text-zinc-400 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
            <textarea
              aria-label={`Edit ${editingFile.path}`}
              value={editingFile.content}
              onChange={(e) =>
                setEditingFile((prev) =>
                  prev ? { ...prev, content: e.target.value, dirty: true } : null,
                )
              }
              spellCheck={false}
              style={{ fontSize: `${terminalFontSizePx}px`, color: termTheme.textColor }}
              className="flex-1 w-full p-2.5 bg-transparent font-mono leading-relaxed resize-none focus:outline-none"
            />
          </div>
        ) : (
          <div
            ref={scrollRef}
            onClick={() => inputRef.current?.focus()}
            style={{ fontSize: `${terminalFontSizePx}px`, color: termTheme.textColor }}
            className="flex-1 min-w-0 overflow-y-auto px-3 py-2 font-mono leading-[1.55] space-y-1.5 cursor-text"
          >
            {activeTab.entries.map((entry) => (
              <div key={entry.id} className="space-y-1">
                {entry.kind === 'banner' && (
                  <div className="text-[10px] font-medium" style={{ color: termTheme.promptColor }}>
                    {entry.text}
                  </div>
                )}

                {entry.kind === 'command' && (
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className="font-semibold shrink-0"
                      style={{ color: termTheme.promptColor }}
                    >
                      {entry.promptLabel}
                    </span>
                    <span
                      className={`break-words font-medium ${
                        isLightTerm ? 'text-zinc-950' : 'text-white'
                      }`}
                    >
                      {entry.text}
                    </span>
                  </div>
                )}

                {entry.kind === 'output' && (
                  <div className="whitespace-pre-wrap break-words opacity-90">
                    {entry.text}
                  </div>
                )}

                {entry.kind === 'sync' && (
                  <div
                    className={`whitespace-pre-wrap break-words ${
                      isLightTerm ? 'text-emerald-700' : 'text-emerald-300'
                    }`}
                  >
                    {entry.text}
                  </div>
                )}

                {entry.kind === 'agent' && (
                  <div
                    className={`whitespace-pre-wrap break-words ${
                      isLightTerm ? 'text-zinc-900' : 'text-zinc-100'
                    }`}
                  >
                    {entry.text}
                  </div>
                )}

                {entry.kind === 'error' && (
                  <div
                    className={`whitespace-pre-wrap break-words ${
                      isLightTerm ? 'text-rose-600' : 'text-rose-300'
                    }`}
                  >
                    {entry.text}
                  </div>
                )}

                {entry.toolChips && entry.toolChips.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {entry.toolChips.map((chip, idx) => (
                      <span
                        key={`${entry.id}-chip-${idx}`}
                        title={chip.summary}
                        style={chip.ok ? { backgroundColor: termTheme.chipBg } : undefined}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border ${
                          chip.ok
                            ? isLightTerm
                              ? 'border-orange-500/35 text-orange-800'
                              : 'border-emerald-400/35 text-emerald-200'
                            : isLightTerm
                              ? 'bg-rose-500/10 border-rose-500/35 text-rose-700'
                              : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                        }`}
                      >
                        [{chip.name}]
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {busy && (
              <div className="text-[10px]" style={{ color: termTheme.mutedColor }}>
                {activeTab.agent ? `${activeTab.agent.name} editing project…` : 'running…'}
              </div>
            )}
          </div>
        )}
      </div>

      {/* OS-Style Shell Prompt Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleExecute();
        }}
        style={{ background: termTheme.bg }}
        className={`h-9 px-3 border-t flex items-center gap-2 shrink-0 ${
          isLightTerm ? 'border-black/10' : 'border-white/[0.08]'
        }`}
      >
        <span
          className="font-mono text-[11px] font-semibold shrink-0 max-w-[180px] truncate"
          style={{ color: termTheme.promptColor }}
          title={activeTab.displayCwd}
        >
          {activeTab.agent
            ? `${activeTab.agent.promptLabel} ›`
            : `${activeTab.relCwd || '~'} $`}
        </span>
        <input
          ref={inputRef}
          type="text"
          aria-label="Global terminal input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.ctrlKey && e.key.toLowerCase() === 'c') {
              e.preventDefault();
              handleCtrlC();
              return;
            }
            if (e.key === 'ArrowUp' && activeTab.history.length > 0) {
              e.preventDefault();
              const nextIdx = Math.min(activeTab.history.length - 1, activeTab.historyIdx + 1);
              updateActiveTab((tab) => ({ ...tab, historyIdx: nextIdx }));
              setInput(activeTab.history[nextIdx]);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (activeTab.historyIdx <= 0) {
                updateActiveTab((tab) => ({ ...tab, historyIdx: -1 }));
                setInput('');
              } else {
                const nextIdx = activeTab.historyIdx - 1;
                updateActiveTab((tab) => ({ ...tab, historyIdx: nextIdx }));
                setInput(activeTab.history[nextIdx]);
              }
            }
          }}
          disabled={busy}
          style={{ fontSize: `${terminalFontSizePx}px`, color: termTheme.textColor }}
          placeholder={
            activeTab.agent
              ? `Prompt ${activeTab.agent.name} for "${activeTab.agent.projectId}", or type "exit"...`
              : 'cd .. && ls, code ., opencode, claude, staredit projects, help'
          }
          className={`flex-1 bg-transparent font-mono focus:outline-none min-w-0 ${
            isLightTerm ? 'placeholder:text-zinc-400' : 'placeholder:text-zinc-500'
          }`}
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          aria-label="Run terminal command"
          className="h-6 px-2 rounded-md btn-luminous disabled:opacity-30 text-[10px] font-mono font-semibold flex items-center gap-1 shrink-0"
        >
          <span>Run</span>
          <CornerDownLeft className="w-3 h-3" />
        </button>
      </form>
    </section>
  );
};
