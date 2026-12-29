import fs from 'node:fs';
import path from 'node:path';
import {defineConfig} from 'vite';

const root = import.meta.dirname;

export default defineConfig({
  base: './',
  plugins: [
    {
      // app.js, logic.js y cuenta.js son scripts clásicos: Vite no los empaqueta, así que se copian tal cual.
      name: 'copy-classic-scripts',
      apply: 'build',
      closeBundle(error?: Error): void {
        if (error) return;
        for (const file of ['logic.js', 'cuenta.js', 'app.js']) {
          fs.cpSync(path.resolve(root, file), path.resolve(root, 'dist', file), {force: true});
        }
      },
    },
  ],
  server: {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify: file watching is disabled to prevent flickering during agent edits.
    hmr: process.env.DISABLE_HMR !== 'true',
    // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
});
