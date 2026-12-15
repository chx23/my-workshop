// Writes src/data/commits.json: one [day, hour, minute] per commit of the four build days,
// in the author's own time zone. Usage: node talk/scripts/commits.mjs [ref]  (default 54b11b9,
// the last commit before this talk existed, so the chart does not count the talk itself).
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ref = process.argv[2] ?? '54b11b9';
const out = execFileSync('git', ['log', '--format=%ad', '--date=format:%m %d %H %M', ref], { encoding: 'utf8' });
const commits = out
  .trim()
  .split('\n')
  .map((l) => l.split(' ').map(Number))
  .filter(([m, d]) => m === 12 && d >= 9 && d <= 12)
  .map(([, d, h, min]) => [d, h, min])
  .reverse();
writeFileSync(path.join(here, '../src/data/commits.json'), JSON.stringify({ ref, commits }) + '\n');
const per = commits.reduce((a, [d]) => ((a[d] = (a[d] ?? 0) + 1), a), {});
console.log(`${commits.length} commits from ${ref}:`, per);
