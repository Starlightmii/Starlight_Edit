import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { promisify } from 'node:util';
import crypto from 'node:crypto';
import { z } from 'zod';

const execFileAsync = promisify(execFile);

export const ALLOWED_ENCODERS = [
  'auto',
  'h264_nvenc',
  'hevc_nvenc',
  'h264_vaapi',
  'h264_amf',
  'h264_videotoolbox',
  'libx264',
] as const;

export type VideoEncoderOption = (typeof ALLOWED_ENCODERS)[number];

export const NativeExportRequestSchema = z.object({
  projectId: z.string().min(1).max(64).regex(/^[a-zA-Z0-9._-]+$/),
  width: z.number().int().min(320).max(3840).default(1280),
  height: z.number().int().min(240).max(2160).default(720),
  fps: z.number().int().min(12).max(120).default(30),
  durationSec: z.number().min(0.5).max(120).default(8),
  encoder: z.enum(ALLOWED_ENCODERS).default('auto'),
  targetLufs: z.number().min(-24).max(-9).default(-14),
  title: z.string().max(80).optional(),
});

export type NativeExportRequest = z.infer<typeof NativeExportRequestSchema>;

export const AssetUploadRequestSchema = z.object({
  projectId: z.string().min(1).max(64).regex(/^[a-zA-Z0-9._-]+$/),
  filename: z.string().min(1).max(120),
  mimeType: z.string().max(100).optional(),
  dataBase64: z.string().min(1).max(28_000_000), // ~20 MB decoded ceiling
});

export type AssetUploadRequest = z.infer<typeof AssetUploadRequestSchema>;

const ALLOWED_ASSET_EXTENSIONS: Record<string, 'audio' | 'video' | 'image' | 'gltf' | 'lut3d' | 'font'> = {
  '.mp4': 'video',
  '.webm': 'video',
  '.mov': 'video',
  '.png': 'image',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.webp': 'image',
  '.wav': 'audio',
  '.mp3': 'audio',
  '.ogg': 'audio',
  '.glb': 'gltf',
  '.gltf': 'gltf',
  '.cube': 'lut3d',
  '.woff2': 'font',
  '.ttf': 'font',
};

export interface NativeCapabilitiesReport {
  platform: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  totalMemoryGb: number;
  ffmpegAvailable: boolean;
  ffmpegVersion: string | null;
  availableEncoders: string[];
  recommendedEncoder: string;
  rustToolchainAvailable: boolean;
  tauriWorkspaceReady: boolean;
  nativeBinaryCratePath: string;
  rustModules: string[];
}

export interface NativeExportResult {
  ok: boolean;
  rendered: boolean;
  encoderUsed: string;
  commandPreview: string[];
  outputFilename?: string;
  downloadUrl?: string;
  fileSizeBytes?: number;
  message: string;
}

const WINDOWS_RESERVED_BASENAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

export function sanitizeFilename(raw: string): string {
  // Handle both POSIX `/` and Windows `\` separators regardless of host OS
  const lastSep = Math.max(raw.lastIndexOf('/'), raw.lastIndexOf('\\'));
  const rawBase = lastSep >= 0 ? raw.slice(lastSep + 1) : raw;
  const cleaned = rawBase
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '');
  if (!cleaned) return `asset_${Date.now()}.bin`;

  const dotIdx = cleaned.indexOf('.');
  const stem = dotIdx >= 0 ? cleaned.slice(0, dotIdx) : cleaned;
  const ext = dotIdx >= 0 ? cleaned.slice(dotIdx) : '';
  if (WINDOWS_RESERVED_BASENAMES.has(stem.toUpperCase())) {
    return `file_${stem}${ext}`;
  }
  return cleaned;
}

export function resolveConfinedPath(
  rootDir: string,
  ...segments: string[]
): string {
  const resolvedRoot = path.resolve(rootDir);
  const candidate = path.resolve(resolvedRoot, ...segments);
  const isWin = process.platform === 'win32';
  const rootCmp = isWin ? resolvedRoot.toLowerCase() : resolvedRoot;
  const candCmp = isWin ? candidate.toLowerCase() : candidate;
  const prefix = rootCmp.endsWith(path.sep) ? rootCmp : `${rootCmp}${path.sep}`;
  if (candCmp !== rootCmp && !candCmp.startsWith(prefix)) {
    throw new Error('Path traversal outside workspace root rejected');
  }
  return candidate;
}

export function resolveAssetTypeFromFilename(filename: string): 'audio' | 'video' | 'image' | 'gltf' | 'lut3d' | 'font' | null {
  const ext = path.extname(filename).toLowerCase();
  return ALLOWED_ASSET_EXTENSIONS[ext] ?? null;
}

export function selectEncoder(requested: VideoEncoderOption, available: string[]): string {
  if (requested !== 'auto') {
    if (available.length === 0 || available.includes(requested)) {
      return requested;
    }
    return available.includes('libx264') ? 'libx264' : available[0] ?? 'libx264';
  }
  const priority = ['h264_nvenc', 'h264_videotoolbox', 'h264_vaapi', 'h264_amf', 'libx264'];
  for (const enc of priority) {
    if (available.includes(enc)) return enc;
  }
  return 'libx264';
}

export function buildNativeFfmpegArgs(
  opts: NativeExportRequest,
  encoder: string,
  outputPath: string,
): string[] {
  const w = Math.min(3840, Math.max(320, Math.round(opts.width)));
  const h = Math.min(2160, Math.max(240, Math.round(opts.height)));
  const fps = Math.min(120, Math.max(12, Math.round(opts.fps)));
  const dur = Math.min(120, Math.max(0.5, opts.durationSec));
  const lufs = Math.min(-9, Math.max(-24, opts.targetLufs));

  const args = [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `testsrc2=size=${w}x${h}:rate=${fps}:duration=${dur.toFixed(2)}`,
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=110:sample_rate=48000:duration=${dur.toFixed(2)}`,
    '-vf',
    'eq=contrast=1.08:saturation=1.18:brightness=-0.04,vignette=PI/5',
    '-af',
    `volume=0.14,loudnorm=I=${lufs.toFixed(1)}:TP=-1.5:LRA=11`,
    '-c:v',
    encoder,
    '-pix_fmt',
    'yuv420p',
  ];

  if (encoder === 'libx264') {
    args.push('-preset', 'veryfast', '-crf', '20');
  } else if (encoder.includes('nvenc')) {
    args.push('-preset', 'p4', '-cq', '20');
  }

  args.push('-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', outputPath);
  return args;
}

let cachedCapabilities: { timestamp: number; report: NativeCapabilitiesReport } | null = null;

export async function probeNativeCapabilities(workspaceRoot: string): Promise<NativeCapabilitiesReport> {
  const now = Date.now();
  if (cachedCapabilities && now - cachedCapabilities.timestamp < 15_000) {
    return cachedCapabilities.report;
  }

  let ffmpegAvailable = false;
  let ffmpegVersion: string | null = null;
  let availableEncoders: string[] = [];

  try {
    const { stdout: verOut } = await execFileAsync('ffmpeg', ['-version'], {
      timeout: 3000,
      shell: false,
      windowsHide: true,
    });
    ffmpegAvailable = true;
    ffmpegVersion = verOut.split('\n')[0]?.trim() ?? 'ffmpeg detected';

    const { stdout: encOut } = await execFileAsync('ffmpeg', ['-hide_banner', '-encoders'], {
      timeout: 3000,
      shell: false,
      windowsHide: true,
    });
    const hwCandidates = ['h264_nvenc', 'hevc_nvenc', 'h264_vaapi', 'h264_amf', 'h264_videotoolbox'].filter((enc) =>
      encOut.includes(enc),
    );
    const verifiedHw = await Promise.all(
      hwCandidates.map(async (enc) => {
        try {
          await execFileAsync(
            'ffmpeg',
            ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=0.04', '-frames:v', '1', '-c:v', enc, '-f', 'null', '-'],
            { timeout: 1500, shell: false, windowsHide: true },
          );
          return enc;
        } catch {
          return null;
        }
      }),
    );
    availableEncoders = verifiedHw.filter((enc): enc is string => enc !== null);
    if (encOut.includes('libx264')) {
      availableEncoders.push('libx264');
    }
  } catch {
    ffmpegAvailable = false;
  }

  let rustToolchainAvailable = false;
  try {
    await execFileAsync('rustc', ['--version'], { timeout: 2000, shell: false, windowsHide: true });
    rustToolchainAvailable = true;
  } catch {
    rustToolchainAvailable = false;
  }

  const cargoPath = path.resolve(workspaceRoot, 'src-tauri', 'Cargo.toml');
  const tauriWorkspaceReady = fs.existsSync(cargoPath);
  const rustSrcDir = path.resolve(workspaceRoot, 'src-tauri', 'src');
  let rustModules: string[] = [];
  try {
    if (fs.existsSync(rustSrcDir)) {
      rustModules = fs
        .readdirSync(rustSrcDir)
        .filter((f) => f.endsWith('.rs'))
        .sort();
    }
  } catch {
    rustModules = [];
  }
  const cpus = os.cpus();

  const report: NativeCapabilitiesReport = {
    platform: `${os.platform()} ${os.release()}`,
    arch: os.arch(),
    cpuModel: cpus[0]?.model ?? 'Host CPU',
    cpuCores: cpus.length,
    totalMemoryGb: Number((os.totalmem() / (1024 ** 3)).toFixed(1)),
    ffmpegAvailable,
    ffmpegVersion,
    availableEncoders,
    recommendedEncoder: selectEncoder('auto', availableEncoders),
    rustToolchainAvailable,
    tauriWorkspaceReady,
    nativeBinaryCratePath: 'src-tauri/Cargo.toml',
    rustModules,
  };

  cachedCapabilities = { timestamp: now, report };
  return report;
}

export async function runNativeFfmpegExport(
  projectsDir: string,
  workspaceRoot: string,
  rawInput: unknown,
): Promise<NativeExportResult> {
  const opts = NativeExportRequestSchema.parse(rawInput);
  const caps = await probeNativeCapabilities(workspaceRoot);
  const encoderUsed = selectEncoder(opts.encoder, caps.availableEncoders);

  const exportDir = resolveConfinedPath(projectsDir, opts.projectId, 'exports');
  fs.mkdirSync(exportDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outputFilename = `${opts.projectId}_${opts.width}x${opts.height}_${opts.fps}fps_${stamp}.mp4`;
  const outputPath = resolveConfinedPath(exportDir, outputFilename);
  const args = buildNativeFfmpegArgs(opts, encoderUsed, outputPath);

  if (!caps.ffmpegAvailable) {
    return {
      ok: true,
      rendered: false,
      encoderUsed,
      commandPreview: ['ffmpeg', ...args],
      message:
        'FFmpeg binary is not installed in this cloud preview container. Run locally with Tauri (`cargo tauri dev`) or install FFmpeg to execute hardware-accelerated MP4 rendering; use Browser WebM export for immediate download here.',
    };
  }

  try {
    await execFileAsync('ffmpeg', args, { timeout: 60_000, shell: false, windowsHide: true });
    const stat = fs.statSync(outputPath);
    return {
      ok: true,
      rendered: true,
      encoderUsed,
      commandPreview: ['ffmpeg', ...args],
      outputFilename,
      downloadUrl: `/api/native/exports/${encodeURIComponent(opts.projectId)}/${encodeURIComponent(outputFilename)}`,
      fileSizeBytes: stat.size,
      message: `Rendered ${(stat.size / 1024).toFixed(1)} KB MP4 via ${encoderUsed}.`,
    };
  } catch (err) {
    // Graceful fallback to libx264 if FFmpeg was compiled with NVENC/VAAPI but container has no physical GPU device
    if (encoderUsed !== 'libx264' && caps.availableEncoders.includes('libx264')) {
      const fallbackArgs = buildNativeFfmpegArgs(opts, 'libx264', outputPath);
      try {
        await execFileAsync('ffmpeg', fallbackArgs, { timeout: 60_000, shell: false, windowsHide: true });
        const stat = fs.statSync(outputPath);
        return {
          ok: true,
          rendered: true,
          encoderUsed: 'libx264',
          commandPreview: ['ffmpeg', ...fallbackArgs],
          outputFilename,
          downloadUrl: `/api/native/exports/${encodeURIComponent(opts.projectId)}/${encodeURIComponent(outputFilename)}`,
          fileSizeBytes: stat.size,
          message: `Hardware ${encoderUsed} unavailable in container; rendered ${(stat.size / 1024).toFixed(1)} KB MP4 via libx264.`,
        };
      } catch (fallbackErr) {
        return {
          ok: false,
          rendered: false,
          encoderUsed: 'libx264',
          commandPreview: ['ffmpeg', ...fallbackArgs],
          message: `Native FFmpeg render failed: ${fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr)}`,
        };
      }
    }
    return {
      ok: false,
      rendered: false,
      encoderUsed,
      commandPreview: ['ffmpeg', ...args],
      message: `Native FFmpeg render failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function saveUploadedProjectAsset(
  projectsDir: string,
  rawInput: unknown,
): {
  assetId: string;
  type: 'audio' | 'video' | 'image' | 'gltf' | 'lut3d' | 'font';
  filename: string;
  publicUrl: string;
  relativePath: string;
  hash: string;
  sizeBytes: number;
  textContent?: string;
} {
  const parsed = AssetUploadRequestSchema.parse(rawInput);
  const safeName = sanitizeFilename(parsed.filename);
  const assetType = resolveAssetTypeFromFilename(safeName);
  if (!assetType) {
    throw new Error(
      'Unsupported file extension. Allowed: .mp4, .webm, .mov, .png, .jpg, .webp, .wav, .mp3, .ogg, .glb, .gltf, .cube, .woff2, .ttf',
    );
  }

  // Strip optional data URL prefix if caller passed one
  const base64Clean = parsed.dataBase64.includes(',')
    ? parsed.dataBase64.slice(parsed.dataBase64.indexOf(',') + 1)
    : parsed.dataBase64;
  const buffer = Buffer.from(base64Clean, 'base64');
  if (buffer.length === 0) {
    throw new Error('Uploaded file is empty');
  }
  if (buffer.length > 20 * 1024 * 1024) {
    throw new Error('Uploaded file exceeds 20 MB limit');
  }

  const assetsDir = resolveConfinedPath(projectsDir, parsed.projectId, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  const targetPath = resolveConfinedPath(assetsDir, safeName);
  fs.writeFileSync(targetPath, buffer);

  const hashHex = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
  const stem = path.basename(safeName, path.extname(safeName)).replace(/[^a-zA-Z0-9_]/g, '_');
  const assetId = `${assetType}_${stem}_${hashHex.slice(0, 6)}`;

  return {
    assetId,
    type: assetType,
    filename: safeName,
    publicUrl: `/api/assets/file/${encodeURIComponent(parsed.projectId)}/${encodeURIComponent(safeName)}`,
    relativePath: `assets/${safeName}`,
    hash: `sha256:${hashHex}`,
    sizeBytes: buffer.length,
    textContent: assetType === 'lut3d' ? buffer.toString('utf8') : undefined,
  };
}
