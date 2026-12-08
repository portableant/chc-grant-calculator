import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Keeps the GitHub Pages `docs/` bundle lightweight by omitting the ~100 MB
 * local NHLE GeoJSON shards during `vite build` (the app automatically falls
 * back to Historic England's live ArcGIS REST FeatureServices).
 * Set INCLUDE_NHLE_SHARDS=true if deploying to a host that bundles local shards.
 */
function prepareGitHubPagesBundle() {
  return {
    name: 'prepare-github-pages-bundle',
    closeBundle() {
      // 1. Keep GitHub Pages `docs/` lightweight by omitting ~100 MB local NHLE shards
      if (process.env.INCLUDE_NHLE_SHARDS !== 'true') {
        const nhleOutDir = path.resolve('docs', 'data', 'nhle');
        if (fs.existsSync(nhleOutDir)) {
          fs.rmSync(nhleOutDir, { recursive: true, force: true });
        }
        const dataDir = path.resolve('docs', 'data');
        if (fs.existsSync(dataDir) && fs.readdirSync(dataDir).length === 0) {
          fs.rmdirSync(dataDir);
        }
      }

      // 2. Strip dangling sourceMappingURL from copied maplibre-gl-worker-*.mjs to avoid DevTools 404s
      const assetsDir = path.resolve('docs', 'assets');
      if (fs.existsSync(assetsDir)) {
        for (const file of fs.readdirSync(assetsDir)) {
          if (file.startsWith('maplibre-gl-worker') && file.endsWith('.mjs')) {
            const fullPath = path.join(assetsDir, file);
            const content = fs.readFileSync(fullPath, 'utf8');
            const stripped = content.replace(/\n?\/\/# sourceMappingURL=.*$/m, '');
            if (stripped !== content) {
              fs.writeFileSync(fullPath, stripped, 'utf8');
            }
          }
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), prepareGitHubPagesBundle()],
  base: './',
  build: {
    outDir: 'docs',
    emptyOutDir: true,
  },
});
