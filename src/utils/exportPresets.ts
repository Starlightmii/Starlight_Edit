import type { StarEditProject } from '../schema/projectSchema';

export type ExportDeliveryPresetId =
  | 'project_native'
  | 'youtube_1080p60'
  | 'uhd_4k_master'
  | 'reels_vertical'
  | 'cinema_24fps';

export interface ExportDeliveryPreset {
  id: ExportDeliveryPresetId;
  label: string;
  platform: string;
  width: number;
  height: number;
  fps: number;
  videoBitrateMbps: number;
  audioBitrateKbps: number;
  targetLufs: number;
  aspectLabel: string;
}

export interface ExportEstimate {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  totalFrames: number;
  videoBitrateMbps: number;
  audioBitrateKbps: number;
  targetLufs: number;
  estimatedBytes: number;
  estimatedSizeLabel: string;
}

export function buildExportDeliveryPresets(project: StarEditProject): ExportDeliveryPreset[] {
  const w = project.project.width;
  const h = project.project.height;
  const fps = project.project.fps;
  const nativeBitrate = w >= 3840 ? 35 : w >= 1920 ? (fps >= 50 ? 16 : 12) : 8;

  return [
    {
      id: 'project_native',
      label: 'Project Native',
      platform: `${w}×${h} · ${fps}fps`,
      width: w,
      height: h,
      fps,
      videoBitrateMbps: nativeBitrate,
      audioBitrateKbps: 320,
      targetLufs: project.audioMaster.targetLufs,
      aspectLabel: 'Native',
    },
    {
      id: 'youtube_1080p60',
      label: 'YouTube 1080p60',
      platform: '1920×1080 · 60fps',
      width: 1920,
      height: 1080,
      fps: 60,
      videoBitrateMbps: 14,
      audioBitrateKbps: 320,
      targetLufs: -14,
      aspectLabel: '16:9',
    },
    {
      id: 'uhd_4k_master',
      label: '4K UHD Master',
      platform: '3840×2160 · 30fps',
      width: 3840,
      height: 2160,
      fps: 30,
      videoBitrateMbps: 38,
      audioBitrateKbps: 320,
      targetLufs: -14,
      aspectLabel: '16:9',
    },
    {
      id: 'reels_vertical',
      label: 'Reels / TikTok',
      platform: '1080×1920 · 30fps',
      width: 1080,
      height: 1920,
      fps: 30,
      videoBitrateMbps: 10,
      audioBitrateKbps: 256,
      targetLufs: -14,
      aspectLabel: '9:16',
    },
    {
      id: 'cinema_24fps',
      label: 'Cinema 24fps',
      platform: '2560×1080 · 24fps',
      width: 2560,
      height: 1080,
      fps: 24,
      videoBitrateMbps: 24,
      audioBitrateKbps: 320,
      targetLufs: -23,
      aspectLabel: '21:9',
    },
  ];
}

export function computeExportEstimate(
  preset: ExportDeliveryPreset,
  durationSec: number,
): ExportEstimate {
  const safeDur = Math.max(0.1, durationSec);
  const totalFrames = Math.max(1, Math.round(safeDur * preset.fps));
  const totalBitsPerSec = preset.videoBitrateMbps * 1_000_000 + preset.audioBitrateKbps * 1000;
  // Add ~3% MP4/WebM container mux overhead
  const estimatedBytes = Math.round((totalBitsPerSec / 8) * safeDur * 1.03);
  const mb = estimatedBytes / (1024 * 1024);
  const estimatedSizeLabel =
    mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : mb >= 10 ? `${mb.toFixed(1)} MB` : `${mb.toFixed(2)} MB`;

  return {
    width: preset.width,
    height: preset.height,
    fps: preset.fps,
    durationSec: Number(safeDur.toFixed(2)),
    totalFrames,
    videoBitrateMbps: preset.videoBitrateMbps,
    audioBitrateKbps: preset.audioBitrateKbps,
    targetLufs: preset.targetLufs,
    estimatedBytes,
    estimatedSizeLabel,
  };
}
