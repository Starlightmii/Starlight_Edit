import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { preparePortableAssets } from './prepare-portable-assets.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');

// 1. Export real demo project JSON + optimize/collect all referenced UI & demo assets
const { embeddedMap } = preparePortableAssets({ inlineDataUris: true });

// 2. Run Vite single-file production build (without React dev warnings)
const result = spawnSync(process.execPath, [viteBin, 'build'], {
  cwd: rootDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'production',
    VITE_SINGLEFILE: '1',
  },
});

if (result.error) {
  console.error('Failed to launch Vite single-file build:', result.error);
  process.exit(1);
}
if ((result.status ?? 1) !== 0) {
  process.exit(result.status ?? 1);
}

// 3. Inject embedded UI artwork & demo audio map before the main module script
//    so the standalone HTML works 100% offline even when opened over file://
const singlefileHtmlPath = path.join(rootDir, 'dist-singlefile', 'index.html');
const html = fs.readFileSync(singlefileHtmlPath, 'utf-8');
const injectTag = `<script>window.__STAREDIT_EMBEDDED_ASSETS__=${JSON.stringify(embeddedMap)};</script>`;
const markerIdx = html.indexOf('<script type="module"');
const patched =
  markerIdx !== -1
    ? `${html.slice(0, markerIdx)}${injectTag}${html.slice(markerIdx)}`
    : html.replace('</head>', `${injectTag}</head>`);

fs.writeFileSync(singlefileHtmlPath, patched, 'utf-8');
const sizeMb = (fs.statSync(singlefileHtmlPath).size / (1024 * 1024)).toFixed(2);
console.log(
  `Injected ${Object.keys(embeddedMap).length} embedded assets into dist-singlefile/index.html (${sizeMb} MB)`,
);
