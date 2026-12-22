// Production preview only. Default Chrome frame pacing, real click navigation, no seeded progress.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const [, , base, folder] = process.argv;
if (new URL(base).hostname !== '127.0.0.1') throw Error('Run on loopback');
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu-rasterization'] });
const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
// The first-run guide would cover the first click. It is a device preference, not progress.
await p.addInitScript(() => localStorage.getItem('cs-workshop:prefs:v1') ?? localStorage.setItem('cs-workshop:prefs:v1', JSON.stringify({ guide: { welcome: true, home: true, world: true, level: true } })));
const errors = [];
p.on('pageerror', e => errors.push(String(e)));
const remote = await p.context().newCDPSession(p);
const report = { errors, frames: {}, steps: [], samples: [] };
const percentile = (v, r) => v.slice().sort((a,b) => a-b)[Math.ceil(v.length*r)-1];
const measure = async name => {
  const times = await p.evaluate(() => new Promise(done => {
    const frames = [];
    let prev, start;
    function tick(t) {
      start ??= t;
      if (prev) frames.push(t-prev);
      prev = t;
      if (t-start < 2200) requestAnimationFrame(tick);
      else done(frames);
    }
    requestAnimationFrame(tick);
  }));
  report.frames[name] = { fps: times.length*1000/times.reduce((a,b)=>a+b,0), p95: percentile(times,.95), worst: Math.max(...times), long: times.filter(t=>t>50).length };
  await p.screenshot({ path: folder+'/'+name+'.jpg', type: 'jpeg', quality: 92, scale: 'css' });
};
try {
  await p.goto(base+'/?quality=high&measure#/');
  await p.waitForSelector('.stage canvas');
  await p.waitForTimeout(4800);
  report.gpu = await p.evaluate(()=>{
    const gl=document.querySelector('.stage canvas').getContext('webgl2');
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  await measure('home');
  for (let n=0; n<Number(process.argv[4]??8); n++) {
    for (const [i,sel] of ['[data-testid=open-atlas]','[data-testid=world-link-bits]','[data-testid=rail-lesson-D01]','.topbar__crumbs button','.topbar__brand'].entries()) {
      await p.evaluate(()=>{
        const app=document.querySelector('.app'), prev=document.querySelector('.stage canvas');
        let feedback, pressed;
        const events=[];
        window.tourEvents=events;
        const observer=new PerformanceObserver(list=>{
          for(const e of list.getEntries()) if(e.name==='pointerdown' && Math.abs(e.startTime-pressed)<2)events.push(e.duration);
        });
        observer.observe({type:'event',durationThreshold:16});
        setTimeout(()=>observer.disconnect(),1500);
        document.addEventListener('pointerdown',e=>{
          const press = pressed = e.timeStamp;
          requestAnimationFrame(()=>{feedback=performance.now()-press});
        },{once:true,capture:true});
        document.addEventListener('click',()=>{
          const t=performance.now(), marks=window.tourMarks={};
          let last=t, worst=0;
          const observer=new MutationObserver(()=>{
            const phase=app.getAttribute('data-transition');
            marks[phase]=Math.round(performance.now()-t);
            if(phase==='idle'){
              observer.disconnect();
              marks.pressToFrame=feedback;
              marks.reused=prev===document.querySelector('.stage canvas');
              marks.longestFrame=Math.round(worst);
            }
          });
          observer.observe(app,{attributes:true,attributeFilter:['data-transition']});
          requestAnimationFrame(function frame(){
            const now=performance.now();
            worst=Math.max(worst,now-last); last=now;
            if(!marks.idle && now-t<7500) requestAnimationFrame(frame);
          });
        },{once:true,capture:true});
      });
      await p.locator(sel).click({timeout:5000});
      await p.waitForFunction(()=>window.tourMarks?.idle,null,{ timeout:7500 });
      const step=await p.evaluate(()=>({...window.tourMarks, eventDuration:window.tourEvents[0]??null, target:location.hash}));
      report.steps.push(step);
      if (i===2) {
        const skip=p.getByTestId('skip-intro-btn');
        if(await skip.isVisible()) await skip.click();
      }
      await p.waitForTimeout(350);
      if(n===0 && i<3) await measure(['atlas','bits','D01'][i]);
    }
    await remote.send('HeapProfiler.collectGarbage');
    const counts=await remote.send('Memory.getDOMCounters');
    const heap=await remote.send('Runtime.getHeapUsage');
    const resources=await p.locator('.stage canvas').evaluate(c=>({ canvases:document.querySelectorAll('.stage canvas').length, renderer:c.dataset.resources }));
    report.samples.push({ ...counts, bytes:heap.usedSize,...resources });
  }
  const hot=report.steps.slice(5).map(s=>s.idle);
  report.hot={p50:percentile(hot,.5),p95:percentile(hot,.95), max:Math.max(...hot)};
} finally {
  console.log(JSON.stringify(report,null,2));
  await writeFile(folder+'/measurements.json',JSON.stringify(report,null,2));
  await browser.close();
}
