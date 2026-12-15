import { readdirSync, readFileSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const talk = process.argv[3] === '--talk';
if (talk) {
  const { build } = await import('vite');
  await build({ configFile: path.join(repo, 'talk/vite.config.ts'), mode: 'public-talk', logLevel: 'error' });
}
const source = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
const build = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z') + '-' + source.slice(0, 8);
const output = path.resolve(process.argv[2], build);
mkdirSync(output, { recursive: false });
const dist = path.join(output, 'dist');
if (talk) cpSync(path.join(repo, 'talk/dist'), dist, { recursive: true });
cpSync(path.join(repo, 'dist'), talk ? path.join(dist, 'game') : dist, { recursive: true });
for (const file of ['serve.mjs', 'launch.mjs', 'install-windows.ps1']) {
  cpSync(path.join(repo, 'deploy', file), path.join(output, file));
}
if (talk) {
  const installer = path.join(output, 'install-windows.ps1');
  const text = readFileSync(installer, 'utf8')
    .replaceAll('chx-workshop', 'workshop-ppt').replaceAll('CHXWorkshop', 'WorkshopPPT')
    .replaceAll('CHX Workshop', 'Workshop PPT').replace('CS Workshop static', 'Workshop PPT static')
    .replace('[int]$Port = 19480', '[int]$Port = 19481');
  if (/chx-workshop|CHXWorkshop|19480/i.test(text) || !text.includes('WorkshopPPT-Web')) {
    throw new Error('Check isolation of the presentation installer before deploying');
  }
  writeFileSync(installer, text);
}
const files = {};
function walk(dir, prefix = '') {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const name = prefix + item.name;
    if (item.isDirectory()) walk(path.join(dir, item.name), name + '/');
    else if (item.isFile()) {
      const body = readFileSync(path.join(dir, item.name));
      files[name] = { bytes: body.length, sha256: createHash('sha256').update(body).digest('hex') };
    } else throw new Error('Unexpected non-regular build asset: ' + name);
  }
}
walk(path.join(output, 'dist'));
const manifest = { build, source, builtAt: new Date().toISOString(), files };
writeFileSync(path.join(output, 'release-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({ build, source, output, assets: Object.keys(files).length }));
