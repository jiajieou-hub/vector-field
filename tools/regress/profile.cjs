// CPU 采样：按真实时间让几个典型场景各跑几秒，统计每个函数自己花的时间（毫秒/秒），找每帧的热点。
// 用法：node tools/regress/profile.cjs <html 文件> [每个场景几秒，默认 4]
// 注意：这里的 WebGL 是软件渲染，(program) 那一项（浏览器自己的活）会比有显卡的机器大得多；主要看页面里的函数之间谁多谁少
const fs = require('fs');
const { launch, page } = require('./lib.cjs');
const [FILE, SECS = '4'] = process.argv.slice(2);
if (!FILE) { console.error('用法：node tools/regress/profile.cjs <html 文件> [秒数]'); process.exit(1); }
const HTML = fs.readFileSync(FILE);
const openSecs = () => document.querySelectorAll('details.sec').forEach((d) => (d.open = true));
/* 场景：名字、打开哪个例子、打开后再做什么 */
const SC = [
  ['2d-dipole', 'dipole', null],
  ['2d-both-curl', 'van-der-pol', async (p) => { await p.click('#styleSeg [data-st=both]', { force: true }); await p.click('#bgSeg [data-bg=curl]', { force: true }); }],
  ['3d-helix', 'helix', null],
  ['3d-lorenz-lines', 'lorenz', async (p) => { await p.click('#styleSeg [data-st=both]', { force: true }); }],
  ['demo-green', 'rotation', async (p) => {
    await p.evaluate(openSecs); await p.evaluate(() => document.querySelectorAll('#demos .demo-b')[1].click()); await p.waitForTimeout(300);
    await p.evaluate(() => { const s = document.querySelector('#dm input[type=range]'); s.value = 4; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); });
  }],
  ['demo-stokes', 'rotation-z', async (p) => {
    await p.click('#m3', { force: true }); await p.waitForTimeout(300);
    await p.evaluate(openSecs); await p.evaluate(() => document.querySelectorAll('#demos .demo-b')[3].click());
  }],
];
(async () => {
  const b = await launch();
  const total = {};
  for (const [name, hash, setup] of SC) {
    const { ctx, p } = await page(b, HTML, { det: false });
    await p.goto('http://vf.local/#' + hash);
    await p.waitForTimeout(1500);
    if (setup) { await setup(p); await p.waitForTimeout(800); }
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else r(n); }; requestAnimationFrame(f); }));
    await cdp.send('Profiler.start');
    await p.waitForTimeout(+SECS * 1000);
    const { profile } = await cdp.send('Profiler.stop');
    /* 每个采样点记到它所在的函数上（页面里的函数带上行号） */
    const dt = (profile.endTime - profile.startTime) / 1e6, per = (profile.endTime - profile.startTime) / profile.samples.length / 1000;
    const byId = {}, cnt = {}, self = {};
    for (const n of profile.nodes) byId[n.id] = n;
    for (const s of profile.samples) cnt[s] = (cnt[s] || 0) + 1;
    for (const [id, c] of Object.entries(cnt)) { const cf = byId[id].callFrame, key = (cf.functionName || '(anon)') + (cf.url.includes('vf.local') ? ':' + (cf.lineNumber + 1) : ''); self[key] = (self[key] || 0) + c * per; }
    console.log(`\n== ${name}（${dt.toFixed(1)} 秒，开始前约 ${fps} 帧/秒）`);
    for (const [k, v] of Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 14)) { console.log('  ' + (v / dt).toFixed(1).padStart(6) + ' ms/s  ' + k); total[k] = (total[k] || 0) + v / dt; }
    await ctx.close();
  }
  console.log('\n== 所有场景加起来');
  for (const [k, v] of Object.entries(total).sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log('  ' + v.toFixed(1).padStart(6) + ' ms/s  ' + k);
  await b.close();
})();
