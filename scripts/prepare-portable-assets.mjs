import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(rootDir, 'dist-portable');
const outImagesDir = path.join(outDir, 'images');
const outAudioDir = path.join(outDir, 'audio');

const IMAGE_SCAN_FILES = [
  'src/utils/themeAssets.ts',
  'src/utils/timelineTheme.ts',
  'src/presets/stareditIntroProject.ts',
];

function hasFfmpeg() {
  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', windowsHide: true });
  return probe.status === 0;
}

export function collectReferencedAssets() {
  const imagePaths = new Set();
  for (const rel of IMAGE_SCAN_FILES) {
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) continue;
    const text = fs.readFileSync(abs, 'utf-8');
    for (const m of text.matchAll(/\/src\/assets\/images\/[a-zA-Z0-9._-]+\.(?:jpg|jpeg|png|webp)/g)) {
      const diskPath = path.join(rootDir, m[0].slice(1));
      if (fs.existsSync(diskPath)) imagePaths.add(m[0]);
    }
  }

  const audioPaths = new Set();
  const introPath = path.join(rootDir, 'src/presets/stareditIntroProject.ts');
  if (fs.existsSync(introPath)) {
    const text = fs.readFileSync(introPath, 'utf-8');
    for (const m of text.matchAll(/\/assets\/aistudio\/[a-zA-Z0-9._-]+\.(?:mp3|wav|ogg|m4a)/g)) {
      const diskPath = path.join(rootDir, 'public', m[0].slice(1));
      if (fs.existsSync(diskPath)) audioPaths.add(m[0]);
    }
  }

  return {
    images: [...imagePaths].sort(),
    audio: [...audioPaths].sort(),
  };
}

function optimizeOrCopyImage(urlPath, useFfmpeg) {
  const src = path.join(rootDir, urlPath.slice(1));
  const fileName = path.basename(urlPath);
  const dest = path.join(outImagesDir, fileName);

  if (useFfmpeg) {
    const maxW = urlPath.includes('icon') ? 256 : urlPath.includes('scene_banner') ? 960 : 640;
    const res = spawnSync(
      'ffmpeg',
      ['-y', '-loglevel', 'error', '-i', src, '-vf', `scale='min(${maxW},iw)':-2`, '-q:v', '6', dest],
      { stdio: 'inherit', windowsHide: true },
    );
    if (res.status === 0 && fs.existsSync(dest)) return dest;
  }
  fs.copyFileSync(src, dest);
  return dest;
}

function optimizeOrCopyAudio(urlPath, useFfmpeg) {
  const src = path.join(rootDir, 'public', urlPath.slice(1));
  const fileName = path.basename(urlPath);
  const dest = path.join(outAudioDir, fileName);

  if (useFfmpeg) {
    const isBgm = urlPath.includes('jade_horizon');
    const res = spawnSync(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-i',
        src,
        '-ac',
        isBgm ? '2' : '1',
        '-b:a',
        isBgm ? '64k' : '40k',
        dest,
      ],
      { stdio: 'inherit', windowsHide: true },
    );
    if (res.status === 0 && fs.existsSync(dest)) return dest;
  }
  fs.copyFileSync(src, dest);
  return dest;
}

function exportDemoProjectJson() {
  const tsxBin = path.join(rootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const script =
    "import { createStarEditIntroProject } from './src/presets/stareditIntroProject.ts'; process.stdout.write(JSON.stringify(createStarEditIntroProject()));";
  const res = spawnSync(process.execPath, [tsxBin, '-e', script], {
    cwd: rootDir,
    encoding: 'utf-8',
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  if (res.status !== 0 || !res.stdout.trim()) {
    throw new Error(`Failed to export demo project JSON: ${res.stderr || res.error?.message}`);
  }
  // Validate JSON round-trip
  JSON.parse(res.stdout);
  const dest = path.join(outDir, 'staredit-intro.json');
  fs.writeFileSync(dest, res.stdout, 'utf-8');
  return dest;
}

function mimeFromExt(fileName) {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.m4a') return 'audio/mp4';
  return 'application/octet-stream';
}

export function preparePortableAssets({ inlineDataUris = false } = {}) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outImagesDir, { recursive: true });
  fs.mkdirSync(outAudioDir, { recursive: true });

  const useFfmpeg = hasFfmpeg();
  const { images, audio } = collectReferencedAssets();
  const embeddedMap = {};
  const manifest = {
    generatedAt: new Date().toISOString(),
    ffmpegOptimized: useFfmpeg,
    images: [],
    audio: [],
  };

  let imgBytes = 0;
  for (const urlPath of images) {
    const dest = optimizeOrCopyImage(urlPath, useFfmpeg);
    const buf = fs.readFileSync(dest);
    imgBytes += buf.length;
    const fileName = path.basename(urlPath);
    manifest.images.push({ url: urlPath, file: fileName, bytes: buf.length });
    if (inlineDataUris) {
      embeddedMap[urlPath] = `data:${mimeFromExt(fileName)};base64,${buf.toString('base64')}`;
    }
  }

  let audioBytes = 0;
  for (const urlPath of audio) {
    const dest = optimizeOrCopyAudio(urlPath, useFfmpeg);
    const buf = fs.readFileSync(dest);
    audioBytes += buf.length;
    const fileName = path.basename(urlPath);
    manifest.audio.push({ url: urlPath, file: fileName, bytes: buf.length });
    if (inlineDataUris) {
      embeddedMap[urlPath] = `data:${mimeFromExt(fileName)};base64,${buf.toString('base64')}`;
    }
  }

  const demoJsonPath = exportDemoProjectJson();
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8');

  if (inlineDataUris) {
    fs.writeFileSync(
      path.join(outDir, 'embedded-assets.json'),
      JSON.stringify(embeddedMap),
      'utf-8',
    );
  }

  console.log(
    `Prepared portable assets (${useFfmpeg ? 'ffmpeg-optimized' : 'raw-copy'}): ` +
      `${images.length} images (${(imgBytes / 1024).toFixed(0)} KB), ` +
      `${audio.length} audio (${(audioBytes / 1024).toFixed(0)} KB), ` +
      `demo JSON (${(fs.statSync(demoJsonPath).size / 1024).toFixed(1)} KB)`,
  );

  return { outDir, demoJsonPath, manifest, embeddedMap };
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  const a = path.resolve(process.argv[1]);
  const b = fileURLToPath(import.meta.url);
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
})();
if (isDirectRun) {
  preparePortableAssets({ inlineDataUris: process.argv.includes('--inline') });
}
