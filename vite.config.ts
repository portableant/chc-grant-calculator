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
function stripLargeNhleShardsForPages() {
  return {
    name: 'strip-large-nhle-shards-for-pages',
    closeBundle() {
      if (process.env.INCLUDE_NHLE_SHARDS === 'true') return;
      const nhleOutDir = path.resolve('docs', 'data', 'nhle');
      if (fs.existsSync(nhleOutDir)) {
        fs.rmSync(nhleOutDir, { recursive: true, force: true });
      }
      const dataDir = path.resolve('docs', 'data');
      if (fs.existsSync(dataDir) && fs.readdirSync(dataDir).length === 0) {
        fs.rmdirSync(dataDir);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), stripLargeNhleShardsForPages()],
  base: './',
  build: {
    outDir: 'docs',
    emptyOutDir: true,
  },
});
