import { createReadStream, existsSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Connect, type Plugin } from 'vite';

/*
 * The talk page and the game share one origin so the talk can drive the game inside its iframe.
 * The talk lives at /, the production build of the game (repo-root dist/) at /game/.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const game = path.join(repo, 'dist');

const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

const serveGame: Connect.NextHandleFunction = (req, res, next) => {
  const url = new URL(req.url ?? '/', 'http://talk.local');
  if (!url.pathname.startsWith('/game/') && url.pathname !== '/game') return next();
  let rel = decodeURIComponent(url.pathname.slice('/game'.length));
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = path.join(game, rel);
  if (!file.startsWith(game + path.sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.statusCode = existsSync(path.join(game, 'index.html')) ? 404 : 503;
    res.end(res.statusCode === 503 ? 'Game build missing: run npm run build first.' : 'Not found');
    return;
  }
  res.setHeader('Content-Type', mime[path.extname(file)] ?? 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-cache');
  createReadStream(file).pipe(res);
};

function gameAtSubpath(): Plugin {
  return {
    name: 'talk-serve-game',
    configureServer: (server) => void server.middlewares.use(serveGame),
    configurePreviewServer: (server) => void server.middlewares.use(serveGame),
  };
}

/** The films are a fallback for the speaker's own Mac: a build that is published goes without them. */
function filmsStayHome(): Plugin {
  let away = false;
  return {
    name: 'talk-films-stay-home',
    apply: 'build',
    configResolved: (c) => void (away = c.mode === 'public-talk'),
    closeBundle: () => void (away && rmSync(path.join(here, 'dist/rec'), { recursive: true, force: true })),
  };
}

export default defineConfig({
  root: here,
  base: '/',
  plugins: [react(), gameAtSubpath(), filmsStayHome()],
  server: { host: 'localhost', port: 5300, strictPort: true, fs: { allow: [repo, path.resolve(repo, '..', '..')] } },
  preview: { host: 'localhost', port: 5300, strictPort: true },
  build: { outDir: path.join(here, 'dist'), emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
