// Films every segment of the talk as a fallback for the live game: talk/public/rec/<segment>.mp4 and index.json.
//   npm run talk:record [-- --only trace,how] [-- --url http://localhost:5300/]     (needs `npm run talk -- --no-open` running)
// In the talk, V switches between the live game and these films. They are not in git: make them on the speaker's Mac.
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const url = arg('url', 'http://localhost:5300/');
const only = arg('only')?.split(',');
const out = fileURLToPath(new URL('../public/rec/', import.meta.url));
await mkdir(out, { recursive: true });
/** Seconds a beat is held after the game has got there. */
const HOLD = { why: 4.2, how: 3, learned: 5, trace: 1.6 };
/** Beats whose words take longer to arrive than the game does. */
const LONG = { 'how#1': 9, 'how#2': 6, 'how#3': 8, 'how#4': 9, 'how#6': 5, 'how#7': 5, 'how#8': 4, 'how#9': 6, 'how#10': 9, 'what#7': 24, 'why#2': 6 };

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu-rasterization'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const cdp = await page.context().newCDPSession(page);
await page.goto(url);
await page.waitForFunction(() => window.__talk && document.querySelector('.game iframe')?.contentDocument?.querySelector('.app'), null, { timeout: 60000 });
// a film is a file that gets copied about: it does not carry the student number
await page.addStyleTag({ content: '.who p span{display:none!important}' });
await page.waitForTimeout(3000);
const { segments } = await page.evaluate(() => ({ segments: window.__talk.segments }));
const reels = await readFile(out + 'index.json', 'utf8').then(JSON.parse, () => ({}));
const settled = () => page.waitForFunction(() => window.__talk.status !== 'driving', null, { timeout: 90000 });

for (const [n, seg] of segments.entries()) {
  if (only && !only.includes(seg.id)) continue;
  await page.evaluate((s) => window.__talk.goto(s, 0), n);
  await page.waitForTimeout(300);
  await settled();
  await page.waitForTimeout(1200);
  // frames come when something changes: each is held until the next one, at a steady 30 a second
  const mp4 = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', '30', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-g', '30', '-movflags', '+faststart', `${out}${seg.id}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  let latest = null;
  let written = 0;
  let begin = 0;
  const onFrame = (f) => {
    latest = Buffer.from(f.data, 'base64');
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => 0);
  };
  cdp.on('Page.screencastFrame', onFrame);
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1920, maxHeight: 1080 });
  while (!latest) await page.waitForTimeout(20);
  begin = performance.now();
  const pump = setInterval(() => {
    const due = Math.floor(((performance.now() - begin) / 1000) * 30);
    while (written < due) {
      mp4.stdin.write(latest);
      written++;
    }
  }, 15);
  const at = [];
  for (let b = 0; b < seg.beats; b++) {
    if (b) await page.evaluate(() => window.__talk.next());
    at.push(+((performance.now() - begin) / 1000).toFixed(2));
    await page.waitForTimeout(200);
    if (seg.id === 'together' && b === 1) {
      await settled();
      await page.waitForTimeout(900);
      for (const k of '18') await page.keyboard.press(k);
    }
    const start = performance.now();
    await settled();
    const least = (LONG[`${seg.id}#${b}`] ?? 0) * 1000 - (performance.now() - start);
    await page.waitForTimeout(Math.max(least, (HOLD[seg.id] ?? 2.4) * 1000));
  }
  const end = +((performance.now() - begin) / 1000).toFixed(2);
  clearInterval(pump);
  await cdp.send('Page.stopScreencast');
  cdp.off('Page.screencastFrame', onFrame);
  mp4.stdin.end();
  await new Promise((r) => mp4.on('close', r));
  const { errors } = await page.evaluate(() => ({ errors: window.__talk.errors }));
  if (errors.length) throw Error(errors.join('\n'));
  reels[seg.id] = { file: seg.id + '.mp4', at, end };
  await writeFile(out + 'index.json', JSON.stringify(reels, null, 2));
  console.log(seg.id, end + ' s', at.join(' '));
}
await browser.close();
