import React, { useState } from 'react';
import { Check, Copy, Palette, Pipette, Sparkles, Wand2, X } from 'lucide-react';
import type { Clip } from '../schema/projectSchema';
import { useEditorStore } from '../store/editorStore';
import { computeAutoWhiteBalanceGain, type PixelColorSample } from '../utils/pixelSampler';

interface MonitorEyedropperHudProps {
  sample: PixelColorSample | null;
  pinned: boolean;
  selectedClip: Clip | null;
  onUnpin: () => void;
  onClose: () => void;
}

/**
 * Floating Broadcast Color Sampler & Auto White Balance HUD for the Cinema Monitor.
 * Reads live RGB / HEX / HSL / Rec.709 IRE telemetry from any monitor pixel and applies
 * one-click D65 Auto White Balance, Chroma Key picking, or Template Accent syncing.
 */
export const MonitorEyedropperHud: React.FC<MonitorEyedropperHudProps> = ({
  sample,
  pinned,
  selectedClip,
  onUnpin,
  onClose,
}) => {
  const project = useEditorStore((s) => s.project);
  const updateMasterGrade = useEditorStore((s) => s.updateMasterGrade);
  const updateClip = useEditorStore((s) => s.updateClip);

  const [copiedHex, setCopiedHex] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const handleAutoWhiteBalance = () => {
    if (!sample) return;
    const nextGain = computeAutoWhiteBalanceGain(sample, project.masterGrade.gain);
    if (!nextGain) {
      flashNotice('Pick a brighter pixel (>7% IRE)');
      return;
    }
    updateMasterGrade({ gain: nextGain });
    flashNotice(`WB applied · R${nextGain.r.toFixed(2)} G${nextGain.g.toFixed(2)} B${nextGain.b.toFixed(2)}`);
  };

  const handleApplyAccent = () => {
    if (!sample || !selectedClip || selectedClip.kind !== 'template') return;
    updateClip(selectedClip.id, (c) => ({
      ...c,
      props: {
        ...(c.props ?? {}),
        accentColor: sample.hex,
      },
    }));
    flashNotice(`Accent synced to ${sample.hex}`);
  };

  const handleApplyChromaKey = () => {
    if (!sample || !selectedClip || (selectedClip.kind !== 'video' && selectedClip.kind !== 'shader')) {
      return;
    }
    updateClip(selectedClip.id, (c) => ({
      ...c,
      chromaKey: {
        enabled: true,
        colorHex: sample.hex,
        similarity: c.chromaKey?.similarity ?? 0.35,
      },
    }));
    flashNotice(`Chroma key locked to ${sample.hex}`);
  };

  const handleCopyHex = async () => {
    if (!sample) return;
    try {
      await navigator.clipboard.writeText(sample.hex);
    } catch {
      // Clipboard may be restricted in headless browser
    }
    setCopiedHex(true);
    window.setTimeout(() => setCopiedHex(false), 1600);
  };

  const canApplyAccent = selectedClip?.kind === 'template';
  const canApplyKey = selectedClip?.kind === 'video' || selectedClip?.kind === 'shader';

  return (
    <div
      data-testid="monitor-eyedropper-hud"
      onPointerDown={(e) => e.stopPropagation()}
      className="mt-1 mx-2 mb-1 md:mt-0 md:mx-0 md:mb-0 md:absolute md:top-3 md:left-3 z-30 md:w-[248px] glass-capsule rounded-xl border studio-border shadow-2xl overflow-hidden select-none"
    >
      {/* Header */}
      <div className="h-8 px-2.5 border-b studio-border flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Pipette className="w-3.5 h-3.5 studio-accent-text shrink-0" />
          <span className="text-[11px] font-semibold studio-text truncate">Color Sampler</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="eyedropper-pin-status"
            onClick={() => {
              if (pinned) onUnpin();
            }}
            title={pinned ? 'Click to resume live hover sampling' : 'Click anywhere on monitor to pin'}
            className={`px-1.5 py-0.5 rounded text-[9px] font-mono uppercase font-semibold border transition-colors ${
              pinned
                ? 'studio-accent-active'
                : 'glass-well studio-border studio-text-muted'
            }`}
          >
            {pinned ? 'Pinned' : 'Live'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Color Sampler"
            className="h-5 w-5 rounded studio-ghost flex items-center justify-center"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Telemetry Body */}
      <div className="p-2.5 space-y-2.5">
        {sample ? (
          <>
            <div className="flex items-center gap-2.5">
              <div
                data-testid="eyedropper-swatch"
                className="w-10 h-10 rounded-lg border border-white/25 shadow-inner shrink-0"
                style={{ backgroundColor: sample.hex }}
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-1">
                  <span
                    data-testid="eyedropper-hex"
                    className="font-mono text-[12.5px] font-bold studio-text tracking-tight"
                  >
                    {sample.hex}
                  </span>
                  <span className="font-mono text-[9.5px] tabular-nums studio-text-muted">
                    {sample.x},{sample.y}
                  </span>
                </div>
                <div
                  data-testid="eyedropper-rgb"
                  className="font-mono text-[10px] tabular-nums studio-text-secondary"
                >
                  RGB {sample.r} · {sample.g} · {sample.b}
                </div>
                <div className="font-mono text-[9.5px] tabular-nums studio-text-muted">
                  HSL {sample.hsl.h}° · {sample.hsl.s}% · {sample.hsl.l}%
                </div>
              </div>
            </div>

            {/* Rec.709 Broadcast IRE Luma Meter */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[9.5px] font-mono tabular-nums">
                <span className="studio-text-muted">Rec.709 Luma</span>
                <span data-testid="eyedropper-ire" className="studio-text font-semibold">
                  {sample.lumaIre.toFixed(1)} IRE · {sample.zoneLabel}
                </span>
              </div>
              <div className="relative h-1.5 w-full rounded-full overflow-hidden bg-gradient-to-r from-zinc-900 via-zinc-500 to-white border studio-border">
                <div
                  className="absolute top-0 bottom-0 w-1 -ml-0.5 bg-[var(--studio-accent)] shadow"
                  style={{ left: `${Math.max(1, Math.min(99, sample.lumaIre))}%` }}
                />
              </div>
            </div>

            {/* One-Click Color Actions */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="eyedropper-auto-wb-btn"
                onClick={handleAutoWhiteBalance}
                title="Neutralize color cast using this pixel as D65 white balance reference"
                className="h-7 px-2 rounded-md studio-btn text-[10.5px] font-medium flex items-center justify-center gap-1"
              >
                <Wand2 className="w-3 h-3 studio-accent-text shrink-0" />
                <span>Auto WB</span>
              </button>

              {canApplyAccent ? (
                <button
                  type="button"
                  data-testid="eyedropper-apply-accent-btn"
                  onClick={handleApplyAccent}
                  title="Sync selected title/template Accent Color to this sampled pixel"
                  className="h-7 px-2 rounded-md studio-btn text-[10.5px] font-medium flex items-center justify-center gap-1"
                >
                  <Palette className="w-3 h-3 studio-accent-text shrink-0" />
                  <span>Accent</span>
                </button>
              ) : canApplyKey ? (
                <button
                  type="button"
                  data-testid="eyedropper-apply-key-btn"
                  onClick={handleApplyChromaKey}
                  title="Enable Chroma Key on selected clip using this sampled color"
                  className="h-7 px-2 rounded-md studio-btn text-[10.5px] font-medium flex items-center justify-center gap-1"
                >
                  <Sparkles className="w-3 h-3 text-emerald-500 shrink-0" />
                  <span>Key Color</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="eyedropper-copy-hex-btn"
                  onClick={() => void handleCopyHex()}
                  className="h-7 px-2 rounded-md studio-btn text-[10.5px] font-medium flex items-center justify-center gap-1"
                >
                  {copiedHex ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-500" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy HEX</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {(canApplyAccent || canApplyKey) && (
              <button
                type="button"
                data-testid="eyedropper-copy-hex-btn"
                onClick={() => void handleCopyHex()}
                className="w-full h-6 rounded-md glass-well border studio-border hover:border-[var(--studio-accent)]/50 text-[10px] font-medium studio-text-secondary hover:studio-text flex items-center justify-center gap-1 transition-colors"
              >
                {copiedHex ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-500" />
                    <span>Copied {sample.hex}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy {sample.hex}</span>
                  </>
                )}
              </button>
            )}

            <div
              data-testid="eyedropper-notice"
              className="text-[9.5px] font-mono text-center studio-text-muted leading-tight"
            >
              {notice ?? (pinned ? 'Click monitor to pick another pixel' : 'Hover & click monitor to pin sample')}
            </div>
          </>
        ) : (
          <div className="py-4 text-center text-[10.5px] studio-text-muted">
            Hover or click anywhere on the monitor to inspect pixel RGB &amp; IRE luma.
          </div>
        )}
      </div>
    </div>
  );
};
