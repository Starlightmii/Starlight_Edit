import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const isSingleFile = process.env.VITE_SINGLEFILE === '1';

/**
 * Copies referenced `/src/assets/images/*.jpg` files into `dist/src/assets/images/`
 * so production Node/Docker builds serve every theme icon, banner, shader card,
 * 3D stage thumbnail, and demo scene banner (matching Vite dev mode).
 */
function copyReferencedSrcImagesPlugin(): Plugin {
  return {
    name: 'staredit-copy-referenced-src-images',
    apply: 'build',
    closeBundle() {
      if (isSingleFile) return;
      const rootDir = process.cwd();
      const scanFiles = [
        'src/utils/themeAssets.ts',
        'src/utils/timelineTheme.ts',
        'src/presets/stareditIntroProject.ts',
      ];
      const outDir = path.join(rootDir, 'dist', 'src', 'assets', 'images');
      const seen = new Set<string>();
      for (const rel of scanFiles) {
        const abs = path.join(rootDir, rel);
        if (!fs.existsSync(abs)) continue;
        const text = fs.readFileSync(abs, 'utf-8');
        for (const m of text.matchAll(/\/src\/assets\/images\/([a-zA-Z0-9._-]+\.(?:jpg|jpeg|png|webp))/g)) {
          const fileName = m[1];
          if (seen.has(fileName)) continue;
          const src = path.join(rootDir, 'src', 'assets', 'images', fileName);
          if (!fs.existsSync(src)) continue;
          fs.mkdirSync(outDir, { recursive: true });
          fs.copyFileSync(src, path.join(outDir, fileName));
          seen.add(fileName);
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    copyReferencedSrcImagesPlugin(),
    ...(isSingleFile
      ? [
          viteSingleFile({
            removeViteModuleLoader: true,
          }),
        ]
      : []),
  ],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
  },
  build: {
    outDir: isSingleFile ? 'dist-singlefile' : 'dist',
    sourcemap: false,
    ...(isSingleFile
      ? {
          assetsInlineLimit: 100_000_000,
          cssCodeSplit: false,
        }
      : {}),
  },
});
