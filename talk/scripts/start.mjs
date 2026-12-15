// npm run talk: build the game if needed, build the talk, serve both on http://localhost:5300.
//   --rebuild   rebuild the game even if dist/ exists
//   --no-open   do not open a browser (used by the preview tooling and the walk-through check)
//   --port N    serve on another talk port, 5300–5309 (default 5300), e.g. when one talk is already open.
//               Only this range: opening the talk resets the game's saves on its origin, so it must never share
//               an origin (host + port) with a game someone actually plays.
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const argv = process.argv.slice(2);
const args = new Set(argv);
const portArg = argv.includes('--port') ? Number(argv[argv.indexOf('--port') + 1]) : 5300;
if (!Number.isInteger(portArg) || portArg < 5300 || portArg > 5309) {
  console.error('--port 只接受 5300–5309：汇报页打开时会重置这个地址下的游戏存档，不能和平时玩的游戏共用端口。');
  process.exit(1);
}
const port = portArg;
const configFile = path.join(repo, 'talk/vite.config.ts');

if (args.has('--rebuild') || !existsSync(path.join(repo, 'dist/index.html'))) {
  console.log('构建游戏正式包…');
  execSync('npm run build', { cwd: repo, stdio: 'inherit' });
}
await build({ configFile, logLevel: 'warn' });
const server = await preview({ configFile, preview: { port, open: !args.has('--no-open') } });
console.log(`汇报页已就绪：http://localhost:${port}/  （Ctrl+C 结束）`);
server.printUrls();
