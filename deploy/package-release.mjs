import { readdirSync, readFileSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
const build = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z') + '-' + source.slice(0, 8);
const output = path.resolve(process.argv[2], build);
mkdirSync(output, { recursive: false });
cpSync(path.join(repo, 'dist'), path.join(output, 'dist'), { recursive: true });
for (const file of ['serve.mjs', 'launch.mjs', 'install-windows.ps1']) {
  cpSync(path.join(repo, 'deploy', file), path.join(output, file));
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
