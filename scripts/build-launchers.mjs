import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  generateLinuxSingleFileLauncher,
  generateWindowsSingleFileLauncher,
} from '../server/portableLauncher.ts';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlPath = path.join(rootDir, 'dist-singlefile', 'index.html');
const demoJsonPath = path.join(rootDir, 'dist-portable', 'staredit-intro.json');
const releaseDir = path.join(rootDir, 'release');

if (!fs.existsSync(htmlPath)) {
  console.error('dist-singlefile/index.html not found. Run "npm run build:singlefile" first.');
  process.exit(1);
}

const embeddedHtml = fs.readFileSync(htmlPath, 'utf-8');
const demoProjectJson = fs.existsSync(demoJsonPath)
  ? fs.readFileSync(demoJsonPath, 'utf-8')
  : undefined;

fs.mkdirSync(releaseDir, { recursive: true });

const linuxPath = path.join(releaseDir, 'staredit-linux-portable.sh');
const linuxScript = generateLinuxSingleFileLauncher(embeddedHtml, demoProjectJson);
fs.writeFileSync(linuxPath, linuxScript, { mode: 0o755 });

const winPath = path.join(releaseDir, 'StarEdit-Windows.cmd');
const winScript = generateWindowsSingleFileLauncher(embeddedHtml, demoProjectJson);
fs.writeFileSync(winPath, winScript, 'utf-8');

const webPath = path.join(releaseDir, 'staredit-studio-web.html');
fs.copyFileSync(htmlPath, webPath);

console.log('Generated single-file launchers & web bundle in release/:');
for (const file of [linuxPath, winPath, webPath]) {
  const sizeMb = (fs.statSync(file).size / (1024 * 1024)).toFixed(2);
  console.log(`  -> ${path.basename(file)} (${sizeMb} MB)`);
}
