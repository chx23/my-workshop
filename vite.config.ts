import { searchForWorkspaceRoot } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const configDir = path.dirname(fileURLToPath(import.meta.url));

function resolveModuleEntry(pkgName: string, subpath: string): string {
  const fullSpecifier = `${pkgName}/${subpath}`;
  try {
    return require.resolve(fullSpecifier);
  } catch {
    // Walk up ancestor directories (works identically in my-workshop/ and my-workshop/.worktrees/<name>/)
    let dir = configDir;
    for (let i = 0; i < 8; i += 1) {
      const candidate = path.join(dir, 'node_modules', ...pkgName.split('/'), ...subpath.split('/'));
      if (existsSync(candidate)) {
        return candidate;
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    try {
      const mainEntry = require.resolve(pkgName);
      const marker = `${path.sep}node_modules${path.sep}${pkgName.split('/').join(path.sep)}`;
      const idx = mainEntry.lastIndexOf(marker);
      if (idx !== -1) {
        return path.join(mainEntry.slice(0, idx + marker.length), ...subpath.split('/'));
      }
    } catch {
      // Fallback below
    }
    return fileURLToPath(new URL(`./node_modules/${fullSpecifier}`, import.meta.url));
  }
}

function ancestorNodeModules(): string[] {
  const out: string[] = [];
  let dir = path.dirname(configDir);
  for (let i = 0; i < 4; i += 1) {
    const candidate = path.join(dir, 'node_modules');
    if (existsSync(candidate)) out.push(candidate);
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return out;
}

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: [
      { find: 'digitaljs', replacement: resolveModuleEntry('digitaljs', 'src/circuit.mjs') },
      { find: '@joint/core', replacement: resolveModuleEntry('@joint/core', 'joint.mjs') },
      // @react-three/postprocessing imports the contact shading library on every page, though only
      // rooms use it. Its own import gets an empty stand-in; Occlusion.tsx loads the real one lazily.
      { find: /^n8ao$/, replacement: fileURLToPath(new URL('./src/platform/three/n8aoUnused.ts', import.meta.url)) },
    ],
  },
  server: {
    fs: {
      // Inside .worktrees/<name>/ packages (e.g. fonts) resolve from the parent checkout's node_modules.
      allow: [searchForWorkspaceRoot(process.cwd()), ...ancestorNodeModules()],
    },
  },
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Long-lived vendor chunks: worlds load lazily and share these instead of re-bundling them.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          // Keep the shared portal runtime out of the lazily loaded circuit editor.
          if (/node_modules\/(react-dom|three|@react-three|postprocessing|three-stdlib|camera-controls|maath|troika-)/.test(id)) return 'vendor-three';
          if (/node_modules\/(@codemirror|@lezer|crelt|style-mod|w3c-keyname)/.test(id)) return 'vendor-codemirror';
          if (/node_modules\/(@xyflow|d3-|elkjs)/.test(id)) return 'vendor-flow';
          return undefined;
        },
      },
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    server: {
      deps: {
        inline: ['digitaljs', '@joint/core', '@joint/layout-directed-graph'],
      },
    },
  },
});
