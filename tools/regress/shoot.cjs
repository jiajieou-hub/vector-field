// 确定性截图：按场景操作页面并截图，同一个 HTML 每次截出来都一样（时钟、随机数、动画都固定住）。
// 用法：node tools/regress/shoot.cjs <html 文件> <输出目录> [场景名过滤，多个用 | 隔开]
//   环境变量 COV=1：另外记下每个函数被调用了多少次（输出目录里的 cov.json），用来确认改过的代码测到了
const fs = require('fs'), path = require('path');
const { launch, page } = require('./lib.cjs');
const [FILE, OUT, ONLY] = process.argv.slice(2);
if (!FILE || !OUT) { console.error('用法：node tools/regress/shoot.cjs <html 文件> <输出目录> [场景名过滤]'); process.exit(1); }
const HTML = fs.readFileSync(FILE);
fs.mkdirSync(OUT, { recursive: true });
/* 关掉 CSS 过渡和动画、按钮的光晕；FREEZE：事件时间戳改用虚拟时钟，Element.animate 直接跳到结尾 */
const NOANIM = '*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}.glow{--glow:0!important}';
const FREEZE = () => { Object.defineProperty(Event.prototype, 'timeStamp', { get() { return performance.now(); }, configurable: true }); const o = Element.prototype.animate; Element.prototype.animate = function (k, opt) { const a = o.call(this, k, opt); try { a.finish(); } catch (e) {} return a; }; };
/* 全部例子的 id（和 index.html 里的 PRESETS 一致；加了例子要在这里补上） */
const P2 = ['rotation', 'source', 'saddle', 'spiral-sink', 'shear', 'gradient', 'point-charge', 'vortex', 'pendulum', 'van-der-pol', 'hopf', 'predator-prey', 'dipole', 'cylinder'];
const P3 = ['rotation-z', 'helix', 'radial', 'sink', 'grad-xyz', 'charge-3d', 'magnetic-dipole', 'wire', 'abc', 'lorenz', 'rossler', 'thomas', 'aizawa', 'halvorsen'];
/* 场景：name 名字（截图文件名的前缀）；o.hash 打开哪个例子，o.noGL 不用 WebGL，o.w、o.h 窗口大小；fn 里用 H 操作页面 */
const S = [];
const sc = (name, o, fn) => S.push({ name, o, fn });
// 每个预设：打开、走 1.5 秒、截图
for (const h of P2) sc('p2-' + h, { hash: h }, async (H) => { await H.t(45); await H.shot('a'); await H.t(30); await H.shot('b'); });
for (const h of P3) sc('p3-' + h, { hash: h }, async (H) => { await H.t(45); await H.shot('a'); await H.t(30); await H.shot('b'); });
// 二维的各种显示
sc('d2-display', { hash: 'van-der-pol' }, async (H) => {
  await H.t(20);
  await H.click('#styleSeg [data-st=stream]'); await H.t(30); await H.shot('stream');
  await H.click('#styleSeg [data-st=both]'); await H.t(30); await H.shot('both');
  await H.click('#bgSeg [data-bg=div]'); await H.t(30); await H.shot('div');
  await H.click('#bgSeg [data-bg=curl]'); await H.t(30); await H.shot('curl');
  await H.click('#styleSeg [data-st=arrows]'); await H.click('#tN'); await H.t(30); await H.shot('equal');
  await H.click('#tP'); await H.t(20); await H.shot('noparticles');
  for (const id of ['#tS', '#tEQ', '#tSep', '#tNC', '#tWh', '#tTS']) await H.click(id);
  await H.t(40); await H.shot('analysis');
  await H.js(() => { const s = document.querySelector('#sR'); s.value = +s.max; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); });
  await H.t(30); await H.shot('range');
  await H.js(() => { const s = document.querySelector('#sD'); s.value = +s.min + 3; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); });
  await H.t(30); await H.shot('density');
});
sc('d2-eq-click', { hash: 'pendulum' }, async (H) => {
  await H.click('#tEQ'); await H.click('#tSep'); await H.t(30);
  const q = await H.js(() => { const b = document.querySelector('#eqList button'); if (b) b.click(); return !!b; });
  await H.t(20); await H.shot('sel' + q);
});
sc('d2-panzoom', { hash: 'dipole' }, async (H) => {
  await H.t(20); const c = await H.center('#cv');
  await H.drag([c[0] + 80, c[1] + 60], [c[0] - 120, c[1] - 40], 12); await H.t(20); await H.shot('pan');
  await H.wheel(c[0] + 50, c[1], -240); await H.t(30); await H.shot('zoomin');
  await H.wheel(c[0] - 50, c[1], 600); await H.t(30); await H.shot('zoomout');
  await H.click('#bZin'); await H.t(25); await H.click('#bZin'); await H.t(25); await H.shot('btnzoom');
  await H.click('#bHome'); await H.t(40); await H.shot('home');
});
sc('d2-probe', { hash: 'vortex' }, async (H) => {
  await H.t(20); const pr = await H.js(() => { const r = document.querySelector('#cv').getBoundingClientRect(); return [r.left + r.width * 0.5, r.top + r.height * 0.5]; });
  await H.mv(pr[0] + 5, pr[1] + 5); await H.t(10); await H.shot('hover');
  await H.drag([pr[0] + 150, pr[1] - 60], [pr[0] + 60, pr[1] + 90], 10); await H.t(20); await H.shot('afterdrag');
});
sc('d2-pen', { hash: 'vortex' }, async (H) => {
  await H.t(20); const c = await H.center('#cv');
  await H.click('#bPen'); await H.t(5);
  await H.tap(c[0] - 160, c[1] + 40); await H.t(30); await H.shot('streamline');
  const pts = []; for (let k = 0; k <= 36; k++) { const a = (k / 36) * 2 * Math.PI; pts.push([c[0] + 140 * Math.cos(a) + 30, c[1] + 100 * Math.sin(a)]); }
  await H.path(pts); await H.t(40); await H.shot('loop');
  const op = [[c[0] - 200, c[1] - 150], [c[0] - 50, c[1] - 30], [c[0] + 100, c[1] - 160], [c[0] + 220, c[1] - 20]];
  await H.path(op); await H.t(40); await H.shot('open');
  await H.click('#bClr'); await H.t(20); await H.shot('clear');
});
sc('d2-formula', { hash: 'rotation' }, async (H) => {
  await H.t(10);
  await H.fill('#fP', 'sin(x*y) + a'); await H.t(30); await H.shot('param');
  await H.js(() => { const s = document.querySelector('#params input[type=range]'); if (s) { s.value = +s.min + (s.max - s.min) * 0.8; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); } });
  await H.t(30); await H.shot('slider');
  await H.fill('#fQ', '\\frac{x}{1+y^2}'); await H.t(30); await H.shot('latex');
  await H.fill('#fQ', 'x + (y'); await H.t(30); await H.shot('error');
  await H.fill('#fQ', 'r cos(theta) - 1/x'); await H.t(30); await H.shot('polar');
});
sc('d2-chips', { hash: 'rotation' }, async (H) => {
  await H.js(() => document.querySelectorAll('details.sec').forEach((d) => (d.open = true))); await H.t(10);
  const n = await H.js(() => document.querySelectorAll('#chips .chips button').length);
  for (let i = 0; i < n; i += 3) { await H.js((i) => document.querySelectorAll('#chips .chips button')[i].click(), i); await H.t(25); }
  await H.shot('last');
  const a = await H.js(() => document.querySelectorAll('#acts2 button').length);
  for (let i = 0; i < a; i++) { await H.js((i) => document.querySelectorAll('#acts2 button')[i].click(), i); await H.t(25); await H.shot('act' + i); }
});
// 演示
const DEMO = (i, mode, steps) => async (H) => {
  if (mode === '3d') { await H.click('#m3'); await H.t(20); }
  await H.js(() => { document.querySelectorAll('details.sec').forEach((d) => (d.open = true)); }); await H.t(5);
  await H.js((i) => document.querySelectorAll('#demos .demo-b')[i].click(), i); await H.t(20); await H.shot('open');
  await steps(H);
  await H.js(() => { const x = [...document.querySelectorAll('button')].find((b) => b.offsetParent && /Exit demo/.test(b.textContent)); if (x) x.click(); }); await H.t(30); await H.shot('exit');
};
const playThrough = async (H) => { for (let k = 0; k < 6; k++) { await H.t(20); await H.shot('t' + k); } };
sc('demo-path2', { hash: 'rotation' }, DEMO(0, '2d', async (H) => {
  await playThrough(H);
  const n = await H.js(() => document.querySelectorAll('#dmO .chip-s').length);
  for (let i = 0; i < n; i++) { await H.js((i) => document.querySelectorAll('#dmO .chip-s')[i].click(), i); await H.t(40); await H.shot('f' + i); }
}));
sc('demo-green', { hash: 'rotation' }, DEMO(1, '2d', async (H) => {
  await playThrough(H);
  for (let lv = 1; lv <= 4; lv++) { await H.js((lv) => { const s = document.querySelector('#dm input[type=range]'); s.value = lv; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); }, lv); await H.t(45); await H.shot('lv' + lv); }
  await H.js(() => document.querySelectorAll('#dm .seg.dm-seg button')[1].click()); await H.t(60); await H.shot('flux');
  await H.key('Space'); await H.t(30); await H.shot('space');
  await H.js(() => document.querySelectorAll('#dmO .chip-s')[2].click()); await H.t(60); await H.shot('field');
}));
sc('demo-path3', { hash: 'rotation-z' }, DEMO(0, '3d', playThrough));
sc('demo-gauss', { hash: 'rotation-z' }, DEMO(2, '3d', async (H) => {
  await playThrough(H);
  await H.js(() => { const s = document.querySelector('#dm input[type=range]'); if (s) { s.value = 2; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); } }); await H.t(60); await H.shot('lv2');
  await H.js(() => document.querySelectorAll('#dmO .chip-s')[1].click()); await H.t(60); await H.shot('field');
}));
sc('demo-stokes', { hash: 'rotation-z' }, DEMO(3, '3d', async (H) => {
  await playThrough(H);
  for (let k = 0; k < 3; k++) { await H.js((k) => { const b = document.querySelectorAll('#dm .seg.dm-seg button')[k]; if (b) b.click(); }, k); await H.t(60); await H.shot('surf' + k); }
}));
// 三维的显示和相机
sc('d3-display', { hash: 'helix' }, async (H) => {
  await H.t(30);
  await H.click('#styleSeg [data-st=stream]'); await H.t(40); await H.shot('stream');
  await H.click('#styleSeg [data-st=both]'); await H.t(40); await H.shot('both');
  await H.click('#bgSeg [data-bg=div]'); await H.t(40); await H.shot('div');
  await H.click('#tP'); await H.t(20); await H.click('#tN'); await H.t(30); await H.shot('misc');
  await H.click('#tS'); await H.t(30); await H.shot('sl');
  const c = await H.center('#cv');
  await H.drag([c[0] + 100, c[1]], [c[0] - 60, c[1] + 70], 12); await H.t(30); await H.shot('rot');
  await H.drag([c[0] - 60, c[1] - 120], [c[0] + 40, c[1] + 200], 14); await H.t(30); await H.shot('flip');
  await H.wheel(c[0], c[1], -300); await H.t(30); await H.shot('zoom');
  const nv = await H.js(() => document.querySelectorAll('#views button').length);
  for (let i = 0; i < nv; i++) { await H.js((i) => document.querySelectorAll('#views button')[i].click(), i); await H.t(45); await H.shot('view' + i); }
});
// 界面：设置、语言、全屏、抽屉、提示
sc('ui-settings', { hash: 'saddle' }, async (H) => {
  await H.t(20); await H.click('#bSet'); await H.t(20); await H.shot('set');
  for (const id of ['#sdt-keys', '#sdt-lang', '#sdt-contact']) { await H.click(id); await H.t(15); await H.shot(id.slice(5)); }
  await H.click('#sdt-lang'); await H.js(() => document.querySelectorAll('#langSeg button')[0].click()); await H.t(15); await H.shot('zh');
  await H.click('#sdX'); await H.t(20); await H.shot('zhpage');
});
sc('ui-fullscreen', { hash: 'cylinder' }, async (H) => {
  await H.t(20); await H.click('#fs'); await H.t(30); await H.shot('fs');
  await H.click('#bDrL'); await H.t(30); await H.shot('drawer');
  await H.click('#bDrL'); await H.t(20); await H.key('Escape'); await H.t(30); await H.shot('back');
});
sc('ui-tooltip', { hash: 'source' }, async (H) => {
  await H.t(20); await H.hover('#bPen'); await H.t(40); await H.shot('tip1'); await H.hover('.mid .tg[data-k=sep]'); await H.t(40); await H.shot('tip2');
});
sc('ui-mode', { hash: 'dipole' }, async (H) => {
  await H.t(20); await H.click('#m3'); await H.t(45); await H.shot('to3'); await H.click('#m2'); await H.t(45); await H.shot('to2');
});
// 没有 WebGL（画布画法）
for (const h of ['dipole', 'van-der-pol', 'helix', 'lorenz']) sc('nogl-' + h, { hash: h, noGL: true }, async (H) => {
  await H.t(45); await H.shot('a');
  await H.click('#styleSeg [data-st=both]'); await H.click('#bgSeg [data-bg=div]'); await H.t(40); await H.shot('b');
});
sc('nogl-demo-gauss', { hash: 'rotation-z', noGL: true }, DEMO(2, '3d', playThrough));
sc('nogl-demo-green', { hash: 'rotation', noGL: true }, DEMO(1, '2d', playThrough));
// 手机宽度
for (const h of ['dipole', 'lorenz']) sc('narrow-' + h, { hash: h, w: 390, h: 844 }, async (H) => { await H.t(45); await H.shot('a'); });

(async () => {
  const want = S.filter((s) => !ONLY || ONLY.split('|').some((o) => s.name.includes(o)));
  const browser = await launch();
  const errs = {}, COVM = {};
  for (const s of want) {
    const { ctx, p, errs: e } = await page(browser, HTML, { noGL: s.o.noGL, w: s.o.w || 1440, h: s.o.h || 900 });
    let cdp = null;
    if (process.env.COV) { cdp = await ctx.newCDPSession(p); await cdp.send('Profiler.enable'); await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: false }); }
    await ctx.addInitScript(FREEZE);
    await p.goto('http://vf.local/#' + s.o.hash);
    await p.waitForFunction(() => window.katex && window.__tick, null, { timeout: 20000 }).catch(() => {});
    /* 悬停说明只在 ui-tooltip 里看：别的场景里鼠标停在按钮上的时间受机器快慢影响 */
    await p.addStyleTag({ content: NOANIM + (s.name === 'ui-tooltip' ? '' : '#ttip{display:none!important}') });
    /* 先把所有字体都加载完：字体到得早晚会影响画布标签的缓存和按钮宽度 */
    await p.evaluate(async () => { await Promise.all([...document.fonts].map((f) => f.load().catch(() => 0))); await document.fonts.ready; });
    /* 每次往前走之前，先等浏览器真的出两帧：上一步的点击、改尺寸引起的 ResizeObserver 回调都在这时跑完，结果就和机器快慢无关 */
    const settle = () => p.evaluate(() => new Promise((r) => window.__rafN(() => window.__rafN(r))));
    /* 虚拟时钟往前走 n 帧（每帧 1/30 秒） */
    const tick = async (n) => { await settle(); await p.evaluate((n) => { for (let i = 0; i < n; i++) window.__tick(1000 / 30); }, n); };
    const H = {
      t: tick,
      js: (f, a) => p.evaluate(f, a),
      click: async (sel) => { await p.click(sel, { force: true, timeout: 3000 }).catch((x) => e.push('click ' + sel + ': ' + x.message.split('\n')[0])); await tick(2); },
      hover: async (sel) => { await p.hover(sel, { force: true, timeout: 3000 }).catch(() => {}); await tick(2); },
      key: async (k) => { await p.keyboard.press(k); await tick(2); },
      center: async (sel) => { const b = await p.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; },
      mv: async (x, y) => { await p.mouse.move(x, y); await tick(1); },
      tap: async (x, y) => { await p.mouse.move(x, y); await tick(1); await p.mouse.down(); await tick(2); await p.mouse.up(); await tick(2); },
      drag: async (a, b, n) => { await p.mouse.move(a[0], a[1]); await tick(1); await p.mouse.down(); await tick(1); for (let k = 1; k <= n; k++) { await p.mouse.move(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); await tick(1); } await p.mouse.up(); await tick(2); },
      path: async (pts) => { await p.mouse.move(pts[0][0], pts[0][1]); await tick(1); await p.mouse.down(); await tick(1); for (const q of pts.slice(1)) { await p.mouse.move(q[0], q[1]); await tick(1); } await p.mouse.up(); await tick(2); },
      wheel: async (x, y, dy) => { await p.mouse.move(x, y); await tick(1); await p.mouse.wheel(0, dy); await tick(2); },
      fill: async (sel, v) => { await p.evaluate(([sel, v]) => { const el = document.querySelector(sel); el.focus(); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, [sel, v]); await tick(15); },
      shot: async (lab) => { await p.screenshot({ path: path.join(OUT, s.name + '--' + lab + '.png'), animations: 'disabled', caret: 'hide' }); },
    };
    try { await s.fn(H); } catch (x) { e.push('scenario: ' + x.message.split('\n')[0]); }
    if (e.length) errs[s.name] = e;
    if (cdp) {
      const { result } = await cdp.send('Profiler.takePreciseCoverage');
      for (const sc of result) { if (!sc.url.includes('vf.local')) continue; for (const f of sc.functions) { const k = f.functionName || '(anon)@' + f.ranges[0].startOffset; COVM[k] = (COVM[k] || 0) + f.ranges[0].count; } }
    }
    await ctx.close();
    process.stdout.write('.');
  }
  if (process.env.COV) fs.writeFileSync(path.join(OUT, 'cov.json'), JSON.stringify(COVM, null, 1));
  fs.writeFileSync(path.join(OUT, 'errors.json'), JSON.stringify(errs, null, 1));
  console.log('\n' + want.length + ' 个场景；页面报错：' + (Object.keys(errs).length ? JSON.stringify(errs) : '无'));
  await browser.close();
})();
