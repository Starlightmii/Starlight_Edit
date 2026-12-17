import React, { useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  Film,
  FolderPlus,
  Layers,
  PanelBottomClose,
  Plus,
  X,
} from 'lucide-react';
import {
  buildStudioUrl,
  type DockablePanelId,
  PANEL_META,
  useWindowStore,
} from '../store/windowStore';
import { EjectPanelIcon, MultiWindowIcon, StarEditEmblem } from './StudioIcons';

interface WindowsManagerModalProps {
  open: boolean;
  onClose: () => void;
}

const ALL_PANELS: DockablePanelId[] = ['library', 'preview', 'inspector', 'timeline', 'terminal'];

export const WindowsManagerModal: React.FC<WindowsManagerModalProps> = ({ open, onClose }) => {
  const activeProjectId = useWindowStore((s) => s.activeProjectId);
  const projects = useWindowStore((s) => s.projects);
  const windows = useWindowStore((s) => s.windows);
  const fetchProjects = useWindowStore((s) => s.fetchProjects);
  const createProject = useWindowStore((s) => s.createProject);
  const switchProjectInCurrentWindow = useWindowStore((s) => s.switchProjectInCurrentWindow);
  const ejectPanel = useWindowStore((s) => s.ejectPanel);
  const dockPanel = useWindowStore((s) => s.dockPanel);
  const dockAllPanels = useWindowStore((s) => s.dockAllPanels);

  const [newTitle, setNewTitle] = useState('');
  const [newTemplate, setNewTemplate] = useState<'minimal' | 'vertical' | 'neurostar'>('minimal');
  const [creating, setCreating] = useState(false);
  const [createdProjectId, setCreatedProjectId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    void fetchProjects();
    setCreatedProjectId(null);
    setErrorMsg(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, fetchProjects, onClose]);

  if (!open) return null;

  const detachedCount = ALL_PANELS.filter((id) => windows[id].detached).length;

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || creating) return;
    setCreating(true);
    setErrorMsg(null);
    const res = await createProject(newTitle.trim(), newTemplate);
    setCreating(false);
    if (res.ok && res.projectId) {
      setCreatedProjectId(res.projectId);
      setNewTitle('');
    } else {
      setErrorMsg(res.error ?? 'Could not create project');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Windows and Multi-Project Manager"
      className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[780px] max-h-[86vh] glass-capsule studio-modal-enter rounded-xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="h-12 px-3 sm:px-4 border-b studio-border flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <StarEditEmblem size={22} />
            <h2 className="font-display text-xs sm:text-sm font-semibold studio-text truncate">
              Windows, Floating Panels & Multi-Project Instances
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {detachedCount > 0 && (
              <button
                type="button"
                onClick={dockAllPanels}
                className="h-7 px-2.5 rounded-md studio-accent-active border text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <PanelBottomClose className="w-3.5 h-3.5" />
                <span>Dock All ({detachedCount})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close windows manager"
              className="h-7 w-7 rounded-md studio-ghost flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 space-y-5 sm:space-y-6">
          {/* 1. Ejectable Panels */}
          <section className="space-y-3">
            <div>
              <h3 className="font-display text-xs font-semibold studio-text flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 studio-accent-text" />
                <span>Ejectable Studio Panels</span>
              </h3>
              <p className="text-[11px] studio-text-muted mt-0.5">
                Float any panel to place and resize it anywhere in this workspace, or pop it out into a dedicated live-synced browser window.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_PANELS.map((panelId) => {
                const meta = PANEL_META[panelId];
                const isDetached = windows[panelId].detached;
                const soloUrl = buildStudioUrl(activeProjectId, panelId);
                return (
                  <div
                    key={panelId}
                    className="p-2.5 rounded-lg glass-well flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium studio-text truncate">
                        {meta.title}
                      </div>
                      <div className="text-[10px] font-mono studio-text-muted">
                        {isDetached ? 'Floating on canvas' : 'Docked in workspace'}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => (isDetached ? dockPanel(panelId) : ejectPanel(panelId))}
                        className={`h-7 px-2.5 rounded-md text-[11px] font-medium flex items-center gap-1 border transition-colors ${
                          isDetached
                            ? 'studio-accent-active'
                            : 'studio-btn'
                        }`}
                      >
                        {isDetached ? (
                          <>
                            <PanelBottomClose className="w-3 h-3" />
                            <span>Dock</span>
                          </>
                        ) : (
                          <>
                            <EjectPanelIcon className="w-3 h-3" />
                            <span>Eject</span>
                          </>
                        )}
                      </button>

                      <a
                        href={soloUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Open ${meta.title} in a separate browser window`}
                        className="h-7 px-2 rounded-md studio-btn text-[11px] flex items-center gap-1 whitespace-nowrap"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Pop Out</span>
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2. Multi-Instance Browser Windows */}
          <section className="space-y-3 pt-4 border-t studio-border">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-xs font-semibold studio-text flex items-center gap-2">
                  <MultiWindowIcon className="w-3.5 h-3.5 studio-accent-text" />
                  <span>Multi-Window Projects & Live Instances</span>
                </h3>
                <p className="text-[11px] studio-text-muted mt-0.5">
                  Open the same project in multiple windows with live real-time sync, or run completely different projects side-by-side.
                </p>
              </div>
              <a
                href={buildStudioUrl(activeProjectId)}
                target="_blank"
                rel="noopener noreferrer"
                className="h-7 px-3 rounded-md btn-luminous text-[11px] font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Duplicate Current Window</span>
              </a>
            </div>

            <div className="space-y-2">
              {projects.map((proj) => {
                const isCurrent = proj.id === activeProjectId;
                return (
                  <div
                    key={proj.id}
                    className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                      isCurrent
                        ? 'studio-accent-active'
                        : 'glass-well'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-md studio-btn flex items-center justify-center shrink-0">
                        <Film className="w-4 h-4 studio-accent-text" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold studio-text truncate">
                            {proj.title}
                          </span>
                          {isCurrent && (
                            <span className="text-[10px] font-mono studio-accent-text">
                              · Current Window
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono studio-text-muted mt-0.5">
                          {proj.id} · {proj.width}×{proj.height} · {proj.fps}fps · {proj.durationSec}s · {proj.activeWindows} live {proj.activeWindows === 1 ? 'window' : 'windows'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => {
                            switchProjectInCurrentWindow(proj.id);
                            onClose();
                          }}
                          className="h-7 px-2.5 rounded-md studio-btn text-[11px] font-medium whitespace-nowrap"
                        >
                          Switch Here
                        </button>
                      )}
                      <a
                        href={buildStudioUrl(proj.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-7 px-2.5 rounded-md btn-luminous text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>New Window</span>
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. Create Brand-New Independent Project */}
          <section className="pt-4 border-t studio-border space-y-2.5">
            <h3 className="font-display text-xs font-semibold studio-text flex items-center gap-2">
              <FolderPlus className="w-3.5 h-3.5 studio-accent-text" />
              <span>Create Independent Video Project</span>
            </h3>
            <form onSubmit={handleCreateProject} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                aria-label="New project title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Product Teaser v3"
                className="flex-1 min-w-[190px] h-8 px-3 rounded-md glass-well text-xs studio-text placeholder:text-[var(--studio-text-muted)] focus:outline-none"
              />
              <select
                aria-label="Starter template"
                value={newTemplate}
                onChange={(e) =>
                  setNewTemplate(e.target.value as 'minimal' | 'vertical' | 'neurostar')
                }
                className="h-8 px-2.5 rounded-md glass-well text-xs studio-text focus:outline-none cursor-pointer"
              >
                <option value="minimal">16:9 Clean Cinema</option>
                <option value="vertical">9:16 Vertical Reel (60fps)</option>
                <option value="neurostar">Neurostar 7-Scene Clone</option>
              </select>
              <button
                type="submit"
                disabled={!newTitle.trim() || creating}
                className="h-8 px-3.5 rounded-md btn-luminous disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{creating ? 'Creating…' : 'Create Project'}</span>
              </button>
            </form>

            {errorMsg && <div className="text-[11px] text-rose-500 font-mono">{errorMsg}</div>}

            {createdProjectId && (
              <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs text-emerald-700 dark:text-emerald-200">
                <div className="flex items-center gap-2 min-w-0">
                  <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="truncate">
                    Created <code className="font-mono">projects/{createdProjectId}/</code>
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      switchProjectInCurrentWindow(createdProjectId);
                      onClose();
                    }}
                    className="h-6 px-2 rounded studio-btn text-[11px] font-medium"
                  >
                    Open Here
                  </button>
                  <a
                    href={buildStudioUrl(createdProjectId)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-6 px-2 rounded btn-luminous text-[11px] font-semibold flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open in New Window</span>
                  </a>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
