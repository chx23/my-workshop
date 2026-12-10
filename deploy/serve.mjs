import http from 'node:http';
import { createReadStream, readFileSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.wasm': 'application/wasm',
};

export function loadRelease(release) {
  const manifest = JSON.parse(readFileSync(path.join(release, 'release-manifest.json'), 'utf8'));
  const root = realpathSync(path.join(release, 'dist'));
  const files = new Map();
  for (const [name, expected] of Object.entries(manifest.files)) {
    const file = realpathSync(path.join(root, name));
    if (!file.startsWith(root + path.sep)) throw new Error('Asset escaped release root');
    const body = readFileSync(file);
    if (createHash('sha256').update(body).digest('hex') !== expected.sha256) {
      throw new Error('Asset integrity mismatch: ' + name);
    }
    files.set('/' + name, { file, size: body.length, etag: '"' + expected.sha256 + '"' });
  }
  if (!files.has('/index.html')) throw new Error('Release has no index.html');
  return { manifest, files };
}

export function createAssetServer({ release, allowedPeers }) {
  const { manifest, files } = loadRelease(release);
  const peers = new Set(allowedPeers);
  const health = JSON.stringify({ ok: true, build: manifest.build, source: manifest.source });
  return http.createServer({ requestTimeout: 15000, headersTimeout: 10000 }, (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const peer = req.socket.remoteAddress?.replace(/^::ffff:/, '');
    if (!peers.has(peer)) { res.writeHead(403).end(); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return;
    }
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://origin.invalid').pathname); }
    catch (error) {
      if (!(error instanceof URIError || error instanceof TypeError)) throw error;
      res.writeHead(400).end(); return;
    }
    if (pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(health) });
      res.end(req.method === 'HEAD' ? undefined : health); return;
    }
    const asset = files.get(pathname === '/' ? '/index.html' : pathname);
    if (!asset) { res.writeHead(404).end(); return; }
    res.setHeader('ETag', asset.etag);
    res.setHeader('Cache-Control', pathname.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable' : 'no-cache');
    if (req.headers['if-none-match'] === asset.etag) { res.writeHead(304).end(); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(asset.file)] || 'application/octet-stream',
      'Content-Length': asset.size });
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = createReadStream(asset.file);
    stream.on('error', error => { console.error(error); res.destroy(error); });
    stream.pipe(res);
  });
}

export async function startServer(config) {
  const server = createAssetServer(config);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, config.host, resolve);
  });
  console.log(JSON.stringify({ event: 'listening', host: config.host, port: config.port }));
  return server;
}
