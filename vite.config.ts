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

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      digitaljs: resolveModuleEntry('digitaljs', 'src/circuit.mjs'),
      '@joint/core': resolveModuleEntry('@joint/core', 'joint.mjs'),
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
