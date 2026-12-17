import React, { useState } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { SHADER_PRESETS } from '../engine/shaders';
import { MOTION_TEMPLATES } from '../engine/templates';
import { TRANSITION_PRESETS } from '../engine/transitions';
import { SCENE3D_PRESETS } from '../engine/scene3d';
import { MCP_TOOL_DEFINITIONS } from '../mcp/mcpTools';
import { useEditorStore } from '../store/editorStore';
import { useWindowStore } from '../store/windowStore';
import { SFX_CATALOG } from '../utils/sfxStudioOps';
import {
  AiSkillsStudioIcon,
  AudioConsoleIcon,
  CaptionsSyncIcon,
  CreatePlateIcon,
  EjectPanelIcon,
  McpAgentIcon,
  MediaVaultIcon,
  MotionTitleIcon,
  ShaderPrismIcon,
  Stage3DCubeIcon,
  TransitionBridgeIcon,
} from './StudioIcons';
import { StudioGeneratorPanel } from './StudioGeneratorPanel';
import { AiEditingSkillsPanel } from './AiEditingSkillsPanel';
import { CaptionsStudioPanel } from './CaptionsStudioPanel';
import { MediaVaultPanel } from './MediaVaultPanel';
import { TransitionBridgesPanel } from './TransitionBridgesPanel';
import { MotionTemplatesPanel } from './MotionTemplatesPanel';
import { ShaderLibraryPanel } from './ShaderLibraryPanel';
import { Scene3DStudioPanel } from './Scene3DStudioPanel';
import { SfxAudioStudioPanel } from './SfxAudioStudioPanel';
import { McpToolsStudioPanel } from './McpToolsStudioPanel';

type RailSection =
  | 'ai_skills'
  | 'generate'
  | 'shaders'
  | 'templates'
  | 'captions'
  | 'transitions'
  | 'scene3d'
  | 'sfx'
  | 'assets'
  | 'mcp';

const RAIL_ITEMS: Array<{
  id: RailSection;
  label: string;
  short: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'ai_skills', label: 'AI Skills & Script', short: 'AI Skills', icon: AiSkillsStudioIcon },
  { id: 'generate', label: 'Generator', short: 'Create', icon: CreatePlateIcon },
  { id: 'shaders', label: 'Shaders', short: 'Shaders', icon: ShaderPrismIcon },
  { id: 'templates', label: 'Motion', short: 'Motion', icon: MotionTitleIcon },
  { id: 'captions', label: 'SRT Captions', short: 'Captions', icon: CaptionsSyncIcon },
  { id: 'transitions', label: 'Bridges', short: 'Bridges', icon: TransitionBridgeIcon },
  { id: 'scene3d', label: '3D Stage', short: '3D', icon: Stage3DCubeIcon },
  { id: 'sfx', label: 'SFX Audio', short: 'Audio', icon: AudioConsoleIcon },
  { id: 'assets', label: 'Assets', short: 'Media', icon: MediaVaultIcon },
  { id: 'mcp', label: 'MCP Tools', short: 'MCP', icon: McpAgentIcon },
];

export const LeftLibraryPanel: React.FC<{ isFloating?: boolean }> = ({ isFloating = false }) => {
  const [activeSection, setActiveSection] = useState<RailSection>('shaders');
  const [drawerOpen, setDrawerOpen] = useState(true);

  const project = useEditorStore((s) => s.project);
  const ejectPanel = useWindowStore((s) => s.ejectPanel);

  const handleSelectRail = (id: RailSection) => {
    if (activeSection === id && drawerOpen) {
      setDrawerOpen(false);
    } else {
      setActiveSection(id);
      setDrawerOpen(true);
    }
  };

  const activeMeta = RAIL_ITEMS.find((r) => r.id === activeSection) ?? RAIL_ITEMS[0];

  return (
    <div
      className={`flex gap-1.5 min-h-0 select-none ${
        isFloating
          ? 'flex-1 min-w-0 h-full'
          : 'order-2 md:order-none w-full md:w-auto flex-col md:flex-row max-h-[340px] md:max-h-none shrink-0'
      }`}
    >
      {/* Architectural Activity Rail (Horizontal Strip < md, Vertical Rail md+) */}
      <nav
        aria-label="Studio Library Rail"
        className={`${
          isFloating
            ? 'w-[54px] py-2 flex-col'
            : 'w-full md:w-[54px] px-1.5 py-1.5 md:px-0 md:py-2 flex-row md:flex-col'
        } glass-island flex items-center justify-between gap-1 shrink-0`}
      >
        <div
          className={`${
            isFloating
              ? 'flex-col w-full px-1 flex-1 min-h-0 overflow-y-auto'
              : 'flex-row md:flex-col flex-1 min-w-0 md:w-full md:min-h-0 md:px-1 overflow-x-auto md:overflow-x-visible md:overflow-y-auto'
          } flex items-center gap-1 no-scrollbar`}
        >
          {RAIL_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id && drawerOpen;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`rail-tab-${item.id}`}
                onClick={() => handleSelectRail(item.id)}
                aria-label={item.label}
                aria-pressed={active}
                title={item.label}
                className={`${
                  isFloating ? 'w-full py-1.5' : 'shrink-0 md:w-full px-2.5 md:px-0 py-1 md:py-1.5'
                } rounded-md flex flex-col items-center justify-center gap-0.5 transition-all border ${
                  active
                    ? 'studio-accent-active'
                    : 'border-transparent studio-ghost'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[9px] font-medium leading-none tracking-tight whitespace-nowrap">
                  {item.short}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setDrawerOpen((v) => !v)}
          aria-label={drawerOpen ? 'Collapse library drawer' : 'Expand library drawer'}
          title={drawerOpen ? 'Collapse drawer' : 'Expand drawer'}
          className="w-8 h-8 shrink-0 rounded-md studio-ghost flex items-center justify-center transition-colors"
        >
          {drawerOpen ? (
            <PanelLeftClose className="w-4 h-4" />
          ) : (
            <PanelLeftOpen className="w-4 h-4" />
          )}
        </button>
      </nav>

      {/* Architectural Visual Gallery Drawer */}
      {drawerOpen && (
        <aside
          aria-label={`${activeMeta.label} Drawer`}
          className={`${isFloating ? 'flex-1 min-w-0' : 'flex-1 min-h-0 min-w-0 md:flex-none md:w-[238px]'} glass-island flex flex-col overflow-hidden`}
        >
          {/* Drawer Header */}
          <div className="px-3 py-2 border-b studio-border flex items-center justify-between gap-2 shrink-0">
            <h2 className="font-display text-[13px] font-semibold studio-text tracking-tight truncate">
              {activeMeta.label}
            </h2>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[10px] font-mono studio-text-muted">
                {activeSection === 'ai_skills' && 'TS · AI'}
                {activeSection === 'generate' && 'Media · WAV'}
                {activeSection === 'shaders' && `${SHADER_PRESETS.length} WebGL2`}
                {activeSection === 'templates' && `${MOTION_TEMPLATES.length} presets`}
                {activeSection === 'captions' && 'SRT / CapCut'}
                {activeSection === 'transitions' && `${TRANSITION_PRESETS.length} bridges`}
                {activeSection === 'scene3d' && `${SCENE3D_PRESETS.length} stages`}
                {activeSection === 'sfx' && `${SFX_CATALOG.length} synths`}
                {activeSection === 'assets' && `${project.assets.length} files`}
                {activeSection === 'mcp' && `${MCP_TOOL_DEFINITIONS.length} tools`}
              </span>
              {!isFloating && (
                <button
                  type="button"
                  onClick={() => ejectPanel('library')}
                  aria-label="Eject Library panel"
                  title="Eject Library as floating window"
                  className="h-5 w-5 rounded-md studio-ghost flex items-center justify-center transition-colors"
                >
                  <EjectPanelIcon className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* -1. AI SKILLS, TRANSCRIPT EDITOR & AI DIRECTOR */}
          {activeSection === 'ai_skills' && <AiEditingSkillsPanel />}

          {/* 0. STUDIO GENERATOR: Local 16:9 Image Plates, Animated WebM Videos & WAV Music/SFX */}
          {activeSection === 'generate' && <StudioGeneratorPanel />}

          {/* 1. SHADERS */}
          {activeSection === 'shaders' && <ShaderLibraryPanel />}

          {/* 2. MOTION TEMPLATES */}
          {activeSection === 'templates' && <MotionTemplatesPanel />}

          {/* 2B. INTERACTIVE CAPTION CUES, AI STT & SRT SUBTITLE STUDIO */}
          {activeSection === 'captions' && <CaptionsStudioPanel />}

          {/* 3. BRIDGES */}
          {activeSection === 'transitions' && <TransitionBridgesPanel />}

          {/* 4. 3D STAGE */}
          {activeSection === 'scene3d' && <Scene3DStudioPanel />}

          {/* 5. SFX */}
          {activeSection === 'sfx' && <SfxAudioStudioPanel />}

          {/* 6. ASSETS / PRO MEDIA POOL BIN */}
          {activeSection === 'assets' && <MediaVaultPanel />}

          {/* 7. MCP AGENT TOOLKIT */}
          {activeSection === 'mcp' && <McpToolsStudioPanel />}
        </aside>
      )}
    </div>
  );
};
