import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    build: {
      // v33: no module-preload helper. The artifact shell loads the main
      // bundle as a classic script, where the helper's import.meta is a
      // syntax error; the lazy OpenVFX chunk needs no CSS preload anyway.
      modulePreload: false,
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        // v33: the artifact shell loads the main bundle as a classic
        // script, where import.meta is a parse-time syntax error. Vite's
        // dynamic-import preload helper references it (with an empty deps
        // list here, so it never runs); rewrite those references to a
        // classic-safe equivalent in the entry chunk. The lazy OpenVFX
        // chunk itself is a real module and is left untouched.
        name: 'classic-safe-import-meta',
        apply: 'build',
        generateBundle(_options: unknown, bundle: Record<string, { type: string; isEntry?: boolean; code?: string }>): void {
          for (const item of Object.values(bundle)) {
            if (item.type === 'chunk' && item.isEntry && item.code) {
              item.code = item.code
                .replaceAll('import.meta.resolve', 'undefined')
                .replaceAll('import.meta.url', 'document.baseURI');
            }
          }
        },
      },
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
