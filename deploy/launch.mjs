import { appendFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const configPath = path.resolve(process.argv[2]);
const logPath = path.join(path.dirname(configPath), 'logs', 'server.log');
const log = message => appendFileSync(logPath, new Date().toISOString() + ' ' + message + '\n');
console.log = (...args) => log(args.join(' '));
console.error = (...args) => log(args.map(x => x?.stack || String(x)).join(' '));
process.on('uncaughtExceptionMonitor', error => console.error(error));
try {
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  const { startServer } = await import(pathToFileURL(path.join(config.release, 'serve.mjs')).href);
  await startServer(config);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
