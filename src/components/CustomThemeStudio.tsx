import React, { useState } from 'react';
import { Check, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  type CustomBackdropStyle,
  type CustomSoundVoice,
  type CustomSurfaceFinish,
  type CustomThemeConfig,
  STUDIO_THEMES,
  useSettingsStore,
} from '../store/settingsStore';
import {
  buildCustomThemeCssVariables,
  CUSTOM_THEME_STARTER_PRESETS,
  DEFAULT_CUSTOM_THEME_DRAFT,
  isLightColor,
  normalizeHex,
} from '../utils/themeColorMath';

const BACKDROP_OPTIONS: Array<{ id: CustomBackdropStyle; label: string }> = [
  { id: 'aurora', label: 'Aurora Silk' },
  { id: 'glass', label: 'Spatial Crystal' },
  { id: 'oled-void', label: 'OLED Starlight' },
  { id: 'studio-graphite', label: 'Cinema Beams' },
  { id: 'porcelain-sunbeams', label: 'Sunbeams' },
  { id: 'anime', label: 'Twilight Sky' },
];

const FINISH_OPTIONS: Array<{ id: CustomSurfaceFinish; label: string }> = [
  { id: 'glass', label: 'Frosted Glass' },
  { id: 'matte', label: 'Studio Matte' },
  { id: 'anime', label: 'Cel-Shaded' },
];

const VOICE_OPTIONS: Array<{ id: CustomSoundVoice; label: string }> = [
  { id: 'liquid-glass', label: 'Crystal Glass' },
  { id: 'pitch-black', label: 'OLED Taptic' },
  { id: 'studio-dark', label: 'Analog Relay' },
  { id: 'studio-light', label: 'Wood Marimba' },
  { id: 'neo-anime', label: 'Mecha FM HUD' },
];

interface ColorPickerFieldProps {
  label: string;
  value: string;
  testId: string;
  onChange: (hex: string) => void;
}

const ColorPickerField: React.FC<ColorPickerFieldProps> = ({
  label,
  value,
  testId,
  onChange,
}) => (
  <label className="glass-well rounded-lg p-2 flex items-center gap-2 cursor-pointer">
    <input
      type="color"
      aria-label={label}
      data-testid={testId}
      value={normalizeHex(value, '#000000')}
      onChange={(e) => onChange(e.target.value)}
      className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer shrink-0 p-0"
    />
    <div className="min-w-0 flex-1">
      <div className="text-[10px] studio-text-muted leading-tight truncate">{label}</div>
      <div className="font-mono text-[10.5px] studio-text uppercase leading-tight mt-0.5">
        {normalizeHex(value, '#000000')}
      </div>
    </div>
  </label>
);

export const CustomThemeStudio: React.FC = () => {
  const prefs = useSettingsStore((s) => s.prefs);
  const saveCustomTheme = useSettingsStore((s) => s.saveCustomTheme);
  const activateCustomTheme = useSettingsStore((s) => s.activateCustomTheme);
  const deleteCustomTheme = useSettingsStore((s) => s.deleteCustomTheme);

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [draft, setDraft] = useState<Omit<CustomThemeConfig, 'id'>>(() => ({
    ...DEFAULT_CUSTOM_THEME_DRAFT,
  }));
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const previewComputed = buildCustomThemeCssVariables({
    id: 'preview',
    ...draft,
  });
  const previewIsLight = isLightColor(draft.panelColor);

  const handleSaveAndApply = () => {
    const saved = saveCustomTheme({
      ...draft,
      id: editingId,
    });
    setEditingId(saved.id);
    setSavedNotice(`Applied "${saved.name}"`);
    window.setTimeout(() => setSavedNotice(null), 2000);
  };

  const handleLoadStarter = (preset: Omit<CustomThemeConfig, 'id'>) => {
    setEditingId(undefined);
    setDraft({ ...preset });
  };

  const handleEditExisting = (theme: CustomThemeConfig) => {
    setEditingId(theme.id);
    setDraft({
      name: theme.name,
      bgColor: theme.bgColor,
      panelColor: theme.panelColor,
      accentColor: theme.accentColor,
      secondaryGlowColor: theme.secondaryGlowColor,
      backdropStyle: theme.backdropStyle,
      surfaceFinish: theme.surfaceFinish,
      soundVoice: theme.soundVoice,
      radiusPx: theme.radiusPx,
      blurPx: theme.blurPx,
    });
  };

  const handleNewBlank = () => {
    setEditingId(undefined);
    setDraft({ ...DEFAULT_CUSTOM_THEME_DRAFT, name: `My Studio ${prefs.customThemes.length + 1}` });
  };

  return (
    <div
      className="space-y-3 pt-4 border-t studio-border"
      data-testid="custom-theme-creator"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-xs font-semibold studio-text flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 studio-accent-text shrink-0" />
            <span>Custom Theme Studio (Any Color)</span>
          </h3>
          <p className="text-[11px] studio-text-muted mt-0.5">
            Pick any background, panel, accent, and ambient glow colors—contrast, borders, WebGL backdrop, and DSP sounds adapt automatically.
          </p>
        </div>

        <button
          type="button"
          onClick={handleNewBlank}
          className="h-6 px-2 rounded-md studio-btn text-[10.5px] font-medium flex items-center gap-1 shrink-0"
          title="Start a new custom theme"
        >
          <Plus className="w-3 h-3" />
          <span>New</span>
        </button>
      </div>

      {/* One-Click Starter Palettes */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10.5px] studio-text-muted mr-0.5">Starters:</span>
        {CUSTOM_THEME_STARTER_PRESETS.map((preset) => (
          <button
            key={preset.name}
            type="button"
            data-testid={`custom-starter-${preset.name.toLowerCase().replace(/\s+/g, '-')}`}
            onClick={() => handleLoadStarter(preset)}
            className="h-6 px-2 rounded-md studio-btn text-[10.5px] font-medium flex items-center gap-1.5"
          >
            <span className="flex items-center gap-0.5" aria-hidden="true">
              <span
                className="w-2 h-2 rounded-full border border-white/25"
                style={{ backgroundColor: preset.bgColor }}
              />
              <span
                className="w-2 h-2 rounded-full border border-white/25"
                style={{ backgroundColor: preset.accentColor }}
              />
              <span
                className="w-2 h-2 rounded-full border border-white/25"
                style={{ backgroundColor: preset.secondaryGlowColor }}
              />
            </span>
            <span className="studio-text">{preset.name}</span>
          </button>
        ))}
      </div>

      {/* Live Preview Banner + Name Input */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-stretch">
        {/* Mini Live Theme Architecture Preview */}
        <div
          className="sm:col-span-5 rounded-xl p-2 flex flex-col gap-1.5 border overflow-hidden"
          style={{
            background: `radial-gradient(circle at 20% 20%, ${draft.accentColor}44, transparent 58%), radial-gradient(circle at 84% 78%, ${draft.secondaryGlowColor}44, transparent 58%), ${draft.bgColor}`,
            borderColor: previewIsLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255, 255, 255, 0.18)',
          }}
        >
          <div className="flex items-center justify-between gap-1">
            <span
              className="text-[10px] font-semibold truncate px-1.5 py-0.5 rounded"
              style={{
                backgroundColor: previewComputed.vars['--studio-panel-bg'],
                color: previewComputed.vars['--studio-text'],
                border: `1px solid ${previewComputed.vars['--studio-island-border']}`,
              }}
            >
              {draft.name || 'Custom Studio'}
            </span>
            <span
              className="text-[9.5px] font-mono font-semibold px-1.5 py-0.5 rounded"
              style={{
                backgroundColor: draft.accentColor,
                color: previewComputed.vars['--studio-cta-text'],
              }}
            >
              {previewIsLight ? 'Light Auto' : 'Dark Auto'}
            </span>
          </div>
          <div className="flex-1 flex gap-1 min-h-[26px]">
            <div
              className="w-1/4 rounded border"
              style={{
                background: previewComputed.vars['--studio-island-top'],
                borderColor: previewComputed.vars['--studio-island-border'],
                borderRadius: `${Math.min(8, Math.round(draft.radiusPx * 0.45))}px`,
              }}
            />
            <div
              className="flex-1 rounded border relative overflow-hidden"
              style={{
                background: previewComputed.vars['--studio-island-bottom'],
                borderColor: previewComputed.vars['--studio-island-border'],
                borderRadius: `${Math.min(8, Math.round(draft.radiusPx * 0.45))}px`,
              }}
            >
              <span
                className="absolute top-1 left-1.5 h-1 w-8 rounded-full"
                style={{ backgroundColor: draft.accentColor }}
              />
              <span
                className="absolute bottom-1 right-1.5 h-1 w-5 rounded-full"
                style={{ backgroundColor: draft.secondaryGlowColor }}
              />
            </div>
          </div>
        </div>

        {/* Name + Backdrop + Finish Controls */}
        <div className="sm:col-span-7 space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              aria-label="Custom Theme Name"
              data-testid="custom-theme-name-input"
              value={draft.name}
              maxLength={32}
              onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
              placeholder="Theme name..."
              className="flex-1 min-w-0 h-8 px-2.5 rounded-lg glass-well text-xs studio-text focus:outline-none"
            />
            <button
              type="button"
              data-testid="save-custom-theme-btn"
              onClick={handleSaveAndApply}
              className="h-8 px-3 rounded-lg btn-luminous text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{editingId ? 'Update & Apply' : 'Save & Apply'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            <label className="space-y-0.5">
              <span className="block text-[10px] studio-text-muted">WebGL Backdrop</span>
              <select
                aria-label="Custom Backdrop Style"
                data-testid="custom-backdrop-select"
                value={draft.backdropStyle}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, backdropStyle: e.target.value as CustomBackdropStyle }))
                }
                className="w-full h-7 px-1.5 rounded-md glass-well text-[11px] studio-text focus:outline-none"
              >
                {BACKDROP_OPTIONS.map((opt) => (
                  <option
                    key={opt.id}
                    value={opt.id}
                    className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900"
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-0.5">
              <span className="block text-[10px] studio-text-muted">Surface Finish</span>
              <select
                aria-label="Custom Surface Finish"
                data-testid="custom-finish-select"
                value={draft.surfaceFinish}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, surfaceFinish: e.target.value as CustomSurfaceFinish }))
                }
                className="w-full h-7 px-1.5 rounded-md glass-well text-[11px] studio-text focus:outline-none"
              >
                {FINISH_OPTIONS.map((opt) => (
                  <option
                    key={opt.id}
                    value={opt.id}
                    className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900"
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-0.5">
              <span className="block text-[10px] studio-text-muted">DSP Sound Voice</span>
              <select
                aria-label="Custom Sound Voice"
                data-testid="custom-voice-select"
                value={draft.soundVoice}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, soundVoice: e.target.value as CustomSoundVoice }))
                }
                className="w-full h-7 px-1.5 rounded-md glass-well text-[11px] studio-text focus:outline-none"
              >
                {VOICE_OPTIONS.map((opt) => (
                  <option
                    key={opt.id}
                    value={opt.id}
                    className="dark:bg-[#141417] bg-white dark:text-zinc-100 text-zinc-900"
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>

      {/* 4 Full-Spectrum Color Pickers */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <ColorPickerField
          label="Canvas BG"
          value={draft.bgColor}
          testId="custom-color-bg"
          onChange={(hex) => setDraft((d) => ({ ...d, bgColor: hex }))}
        />
        <ColorPickerField
          label="Panel Surface"
          value={draft.panelColor}
          testId="custom-color-panel"
          onChange={(hex) => setDraft((d) => ({ ...d, panelColor: hex }))}
        />
        <ColorPickerField
          label="Accent Color"
          value={draft.accentColor}
          testId="custom-color-accent"
          onChange={(hex) => setDraft((d) => ({ ...d, accentColor: hex }))}
        />
        <ColorPickerField
          label="Ambient Glow"
          value={draft.secondaryGlowColor}
          testId="custom-color-glow"
          onChange={(hex) => setDraft((d) => ({ ...d, secondaryGlowColor: hex }))}
        />
      </div>

      {/* Saved Feedback */}
      {savedNotice && (
        <div className="text-[11px] studio-accent-text font-medium flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Saved Custom Themes List */}
      {prefs.customThemes.length > 0 && (
        <div className="space-y-1.5 pt-1" data-testid="saved-custom-themes-list">
          <div className="text-[10.5px] font-medium studio-text-secondary">
            Your Saved Themes ({prefs.customThemes.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {prefs.customThemes.map((custom) => {
              const active = prefs.activeCustomThemeId === custom.id;
              return (
                <div
                  key={custom.id}
                  className={`p-2 rounded-lg border flex items-center justify-between gap-2 transition-all ${
                    active ? 'studio-accent-active' : 'studio-btn'
                  }`}
                >
                  <button
                    type="button"
                    data-testid={`custom-theme-card-${custom.id}`}
                    onClick={() => activateCustomTheme(custom.id)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left"
                  >
                    <span className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/30"
                        style={{ backgroundColor: custom.bgColor }}
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/30"
                        style={{ backgroundColor: custom.panelColor }}
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/30"
                        style={{ backgroundColor: custom.accentColor }}
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold studio-text truncate">{custom.name}</div>
                      <div className="text-[10px] studio-text-muted truncate">
                        {custom.backdropStyle} · {STUDIO_THEMES[custom.soundVoice]?.badge ?? 'DSP'}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Edit ${custom.name}`}
                      onClick={() => handleEditExisting(custom)}
                      className="h-6 w-6 rounded studio-ghost flex items-center justify-center"
                      title="Load into editor"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${custom.name}`}
                      onClick={() => {
                        if (editingId === custom.id) setEditingId(undefined);
                        deleteCustomTheme(custom.id);
                      }}
                      className="h-6 w-6 rounded studio-ghost hover:text-rose-400 flex items-center justify-center"
                      title="Delete custom theme"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
