import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createAssetServer } from '../deploy/serve.mjs';

test('real HTTP origin serves only verified build assets and enforces its network boundary', async t => {
  const release = mkdtempSync(path.join(tmpdir(), 'chx-workshop-origin-'));
  mkdirSync(path.join(release, 'dist', 'assets'), { recursive: true });
  const bodies = { 'index.html': '<!doctype html><title>Workshop fixture</title>',
    'assets/worker.js': 'self.onmessage = () => postMessage(42);',
    'assets/font.woff2': 'fixture-font' };
  const files = {};
  for (const [name, body] of Object.entries(bodies)) {
    writeFileSync(path.join(release, 'dist', name), body);
    files[name] = { sha256: createHash('sha256').update(body).digest('hex') };
  }
  writeFileSync(path.join(release, '.env'), 'PRIVATE_VALUE=must-not-be-served');
  writeFileSync(path.join(release, 'release-manifest.json'), JSON.stringify({ build: 'fixture', source: 'test', files }));
  const server = createAssetServer({ release, allowedPeers: ['127.0.0.1'] });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); rmSync(release, { recursive: true }); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const home = await fetch(base + '/');
  assert.equal(home.status, 200); assert.equal(await home.text(), bodies['index.html']);
  assert.equal(home.headers.get('cache-control'), 'no-cache');
  const worker = await fetch(base + '/assets/worker.js');
  assert.match(worker.headers.get('content-type'), /^text\/javascript/);
  assert.match(worker.headers.get('cache-control'), /immutable/);
  assert.equal(await worker.text(), bodies['assets/worker.js']);
  assert.equal((await fetch(base + '/assets/font.woff2')).headers.get('content-type'), 'font/woff2');
  assert.equal((await fetch(base + '/', { method: 'HEAD' })).headers.get('content-length'), String(Buffer.byteLength(bodies['index.html'])));
  assert.equal((await fetch(base + '/', { headers: { 'If-None-Match': home.headers.get('etag') } })).status, 304);
  for (const name of ['.env', 'release-manifest.json', 'assets/', '%2e%2e%2f.env', 'missing.js']) {
    assert.equal((await fetch(base + '/' + name)).status, 404, name);
  }
  assert.equal((await fetch(base + '/%ZZ')).status, 400);
  assert.equal((await fetch(base + '/', { method: 'POST' })).status, 405);
  assert.deepEqual(await (await fetch(base + '/healthz')).json(), { ok: true, build: 'fixture', source: 'test' });
  const blocked = createAssetServer({ release, allowedPeers: ['192.0.2.1'] });
  await new Promise(resolve => blocked.listen(0, '127.0.0.1', resolve));
  try { assert.equal((await fetch('http://127.0.0.1:' + blocked.address().port + '/')).status, 403); }
  finally { await new Promise(resolve => blocked.close(resolve)); }
  writeFileSync(path.join(release, 'dist', 'index.html'), 'tampered');
  assert.throws(() => createAssetServer({ release, allowedPeers: ['127.0.0.1'] }), /integrity mismatch/);
});
