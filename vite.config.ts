import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const isSingleFile = process.env.VITE_SINGLEFILE === '1';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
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
