// npm run talk: build the game if needed, build the talk, serve both on http://127.0.0.1:5300.
//   --rebuild   rebuild the game even if dist/ exists
//   --no-open   do not open a browser (used by the preview tooling and the walk-through check)
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const args = new Set(process.argv.slice(2));
const configFile = path.join(repo, 'talk/vite.config.ts');

if (args.has('--rebuild') || !existsSync(path.join(repo, 'dist/index.html'))) {
  console.log('构建游戏正式包…');
  execSync('npm run build', { cwd: repo, stdio: 'inherit' });
}
await build({ configFile, logLevel: 'warn' });
const server = await preview({ configFile, preview: { open: !args.has('--no-open') } });
console.log('汇报页已就绪：http://localhost:5300/  （Ctrl+C 结束）');
server.printUrls();
