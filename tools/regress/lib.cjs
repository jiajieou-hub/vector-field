// 共用：启动浏览器；把给定的 HTML 当成 http://vf.local/ 发给页面；KaTeX 用 promo 里装好的本地副本，其他网络请求一律拦掉
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const KX = path.join(ROOT, 'promo/node_modules/katex/dist/');
const CLOCK_JS = path.join(ROOT, 'promo/record/clock.js');
if (!fs.existsSync(KX + 'katex.min.js')) {
  console.error('找不到本地 KaTeX：先在 promo 目录里运行 npm ci');
  process.exit(1);
}
const CLOCK = fs.readFileSync(CLOCK_JS, 'utf8');
// 固定的随机数（mulberry32），每次打开页面都从同一个种子开始
const SEED = `(()=>{let a=12345;Math.random=()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}})();`;

// 软件渲染的 WebGL（SwiftShader）：不依赖显卡，同一台机器上每次结果一样
function launch() {
  return chromium.launch({ args: ['--force-device-scale-factor=1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
}

// 开一个新页面。html：页面内容（Buffer）；det：换上虚拟时钟和固定随机数；noGL：假装没有 WebGL（测画布画法）
async function page(browser, html, { det = true, noGL = false, lang = 'en', w = 1440, h = 900 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  // 不弹开场提示，界面语言固定
  await ctx.addInitScript((l) => { try { localStorage.setItem('vf-tip', '1'); localStorage.setItem('vf-lang', l); } catch (e) {} }, lang);
  if (det) {
    // 先留一份真正的 requestAnimationFrame：用来等浏览器真的排一次版（ResizeObserver 之类的回调在那时触发）
    await ctx.addInitScript(() => { window.__rafN = window.requestAnimationFrame.bind(window); });
    await ctx.addInitScript({ content: CLOCK });
    await ctx.addInitScript({ content: SEED });
  }
  if (noGL) await ctx.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { return /webgl/.test(t) ? null : g.call(this, t, o); }; });
  // 不用真正的全屏 API：页面改用铺满窗口的方式
  await ctx.addInitScript(() => { for (const k of ['requestFullscreen', 'webkitRequestFullscreen']) Object.defineProperty(Element.prototype, k, { value: undefined, configurable: true }); });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  await p.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith('http://vf.local/')) return r.fulfill({ body: html, contentType: 'text/html; charset=utf-8' });
    if (u.includes('katex.min.js')) return r.fulfill({ body: fs.readFileSync(KX + 'katex.min.js'), contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' } });
    if (u.includes('katex') && u.includes('/fonts/')) {
      const f = KX + 'fonts/' + u.split('/fonts/')[1].split('?')[0];
      if (fs.existsSync(f)) return r.fulfill({ body: fs.readFileSync(f), headers: { 'access-control-allow-origin': '*' } });
    }
    return r.abort();
  });
  return { ctx, p, errs };
}

module.exports = { ROOT, launch, page };
