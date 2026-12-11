import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

/**
 * Two builds:
 *  - `npm run build`          → normal multi-file build for the web (Vercel) with PWA
 *                               (manifest, icons, service worker).
 *  - `npm run build:artifact` → single self-contained HTML (vite-plugin-singlefile), no PWA.
 *                               No Supabase either: claude.ai artifact pages block fetch/WebSocket to
 *                               other hosts, so that build keeps the artifact `db` leaderboards.
 */

// Removes the PWA tags (between the markers in index.html) from the single-file artifact build.
const stripPwaTags = (): Plugin => ({
  name: 'strip-pwa-tags',
  transformIndexHtml: (html) => html.replace(/<!-- pwa:start -->[\s\S]*?<!-- pwa:end -->\n?/, ''),
});

// Emits dist/sw.js from src/pwa/sw-template.js with this build's id and precache list.
const pwaPlugin = (): Plugin => ({
  name: 'futboliq-pwa',
  apply: 'build',
  generateBundle(_, bundle) {
    const files = Object.keys(bundle).filter((f) => f !== 'index.html' && !f.endsWith('.map'));
    const precache = [...files.map((f) => '/' + f), '/manifest.json', '/icons/icon-192.png', '/icons/icon-512.png'];
    const hash = createHash('sha256');
    for (const f of files.sort()) {
      const item = bundle[f];
      hash.update(f).update(item.type === 'chunk' ? item.code : item.source);
    }
    const source = readFileSync(new URL('./src/pwa/sw-template.js', import.meta.url), 'utf8')
      .replace('__BUILD_ID__', JSON.stringify(hash.digest('hex').slice(0, 12)))
      .replace('__PRECACHE__', JSON.stringify(precache));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
});

export default defineConfig(({ mode }) => {
  const artifact = mode === 'artifact';
  return {
    plugins: artifact ? [react(), stripPwaTags(), viteSingleFile()] : [react(), pwaPlugin()],
    publicDir: artifact ? false : 'public',
    define: { __PWA__: JSON.stringify(!artifact), __SUPABASE__: JSON.stringify(!artifact) },
    build: {
      target: 'es2019',
      chunkSizeWarningLimit: 7000,
      // Web build: keep the big, rarely changing data and React in their own chunks so an app-code
      // update doesn't make phones re-download the ~6 MB player pool. (Ignored by the single-file build.)
      rollupOptions: artifact ? undefined : {
        output: {
          manualChunks(id: string) {
            if (id.includes('/node_modules/react') || id.includes('/node_modules/scheduler')) return 'react';
            if (id.includes('/src/data/players/poolData')) return 'player-pool';
            if (id.includes('/src/data/careerData')) return 'career-data';
          },
        },
      },
    },
  };
});
