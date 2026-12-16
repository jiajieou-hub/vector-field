/*
 * 给宣传视频录向量场画板（../../index.html）的画面。
 *
 *   node record/record.cjs                 # 录所有片段
 *   node record/record.cjs hopf loop       # 只录其中几段
 *   STILL=<目录> node record/record.cjs …  # 每段只存一张预览图，不录像
 *
 * 每段写到 public/clips/<名字>.webm（1920 × 1080，30 fps，VP9）。
 *
 * 做法：网页的时钟被换掉了（见 clock.js），脚本一次让它走一帧、每帧截一张图，
 * 所以不管机器渲染得多慢，录出来都是流畅的。磁盘上的网页文件不会被改：几处小补丁只打在
 * 发给这个浏览器的那份上（露出相机、坐标和探针的接口；可以藏起小坐标轴和探针点；
 * 藏起演示卡片时不给它留位置；界面藏起来时三维的盒子放在整个画面的正中）。
 *
 * 需要 Playwright 和 Chromium，PATH 里要有 ffmpeg。
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.resolve(__dirname, '..', 'public', 'clips');
const TMP = path.resolve(__dirname, '.frames');
const FPS = 30;
/* CSS 视口 1440 × 810，设备像素比 4/3，截出来正好 1920 × 1080。
   像素比在浏览器启动时就设好（不是每页模拟的），这样截图快 */
const VW = 1440, VH = 810, DPR = 4 / 3;

/* ---------- 网页：只在内存里打补丁 ---------- */
/* 读出网页，打上补丁；网页改了、找不到锚点时直接报错，免得录出不对的画面 */
function pageSource() {
  let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const patch = (anchor, extra) => {
    if (!html.includes(anchor)) throw new Error('index.html changed; anchor not found: ' + anchor.slice(0, 60));
    html = html.replace(anchor, anchor + extra);
  };
  patch('const cam={yaw:-2.3,pitch:0.45,zoom:1};',
    'window.__vf={S,cam,' +
    'setCam:(y,p,z)=>{cam.yaw=y;cam.pitch=p;if(z)cam.zoom=z;camT=null;camG=null;vel.yaw=0;vel.pitch=0;dirty=true;},' +
    'w2s:(x,y)=>{const r=cv.getBoundingClientRect();return[r.left+sx2(x),r.top+sy2(y)]},' +
    'probe:()=>{const r=cv.getBoundingClientRect(),q=probeScreen();return[r.left+q[0],r.top+q[1]]},' +
    'center2:()=>{const r=cv.getBoundingClientRect(),o=[r.left+sx2(0),r.top+sy2(0)];panBy(r.left+r.width/2-o[0],r.top+r.height/2-o[1])}};');
  patch('function drawGizmo(c){', 'if(window.__noGizmo)return;');
  patch('function probeDot(c,x,y,s){', 'if(window.__noGizmo)return;');
  /* 藏起卡片的演示镜头：不给卡片留位置 */
  patch('function demoPad(){', 'if(window.__noCard)return 0;');
  /* 界面藏起来时，三维的盒子不再给（看不见的）底部工具栏让位置，放在整个画面的正中 */
  html = html.replace('const av=Math.max(80,H-TBH);\n  PJ.sc=Math.min(av*(TBH?0.29:0.26),',
    'const TBH_=window.__noGizmo?0:TBH,av=Math.max(80,H-TBH_);\n  PJ.sc=Math.min(av*(TBH_?0.29:0.26),');
  if (!html.includes('TBH_')) throw new Error('index.html changed; 3D layout anchor not found');
  return html;
}
const KATEX = require.resolve('katex/dist/katex.min.js', { paths: [path.resolve(__dirname, '..')] });
const CLOCK = fs.readFileSync(path.join(__dirname, 'clock.js'), 'utf8');

/* 画在网页里的假光标（无头浏览器的截图里没有真光标）；按下时缩一点，外面亮一圈 */
const CURSOR = `
window.__cursor = (x, y, down) => {
  let c = document.getElementById('__cur');
  if (!c) {
    c = document.createElement('div'); c.id = '__cur';
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 26 26"><path d="M3 2.5 L3 20.5 L7.6 16.4 L10.8 23.4 L14 22 L10.9 15.1 L17.2 15.1 Z" fill="#fff" stroke="#111" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    c.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45));transform-origin:3px 2px';
    const ring = document.createElement('div'); ring.id = '__ring';
    ring.style.cssText = 'position:fixed;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:2px solid rgba(255,255,255,.75);background:rgba(255,255,255,.12);z-index:2147483646;pointer-events:none;opacity:0';
    document.body.append(ring, c);
  }
  c.style.translate = (x - 3) + 'px ' + (y - 2) + 'px';
  c.style.scale = down ? '0.86' : '1';
  const r = document.getElementById('__ring');
  r.style.translate = x + 'px ' + y + 'px';
  r.style.opacity = down ? '1' : '0';
};`;

/* NO_ANIM：关掉 CSS 过渡和动画（它们按真实时间走，不跟虚拟时钟），也不显示悬停说明；
   HIDE_UI：不要界面的镜头里藏起的东西 */
const NO_ANIM = '*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}#ttip{display:none!important}';
const HIDE_UI = '.tl,.lgcard,.tbar,.vbtns,#drL,.toast,.tip,.ptcard,.tt{display:none!important}';

/* STILL 模式下存完预览图就用它跳出这一段 */
class StillDone extends Error {}

/* ---------- 录像机 ---------- */
/* mx、my：光标现在的位置；down：是否按着；clip：正在录的那一段 */
class Rec {
  constructor(browser) { this.browser = browser; this.mx = VW / 2; this.my = VH + 40; this.down = false; this.clip = null; }

  /* 打开一个例子（hash 是例子的名字）。fullscreen：全屏；hideUI：不要界面；warm：先空跑几秒，让粒子铺开 */
  async open(hash, { fullscreen = false, hideUI = false, warm = 2 } = {}) {
    this.ctx = await this.browser.newContext({ viewport: null });
    await this.ctx.addInitScript(() => { localStorage.setItem('vf-tip', '1'); localStorage.setItem('vf-lang', 'en'); });
    await this.ctx.addInitScript({ content: CLOCK });
    /* 去掉真正的全屏接口：网页就退回到铺满窗口的做法，视口保持 1440 × 810
       （无头浏览器真全屏会把视口改成虚拟屏幕的大小） */
    await this.ctx.addInitScript(() => {
      for (const k of ['requestFullscreen', 'webkitRequestFullscreen']) Object.defineProperty(Element.prototype, k, { value: undefined, configurable: true });
    });
    if (hideUI) await this.ctx.addInitScript(() => { window.__noGizmo = true; });
    const p = this.page = await this.ctx.newPage();
    p.on('pageerror', (e) => console.error('  page error:', e.message));
    /* 网页用打过补丁的那份；KaTeX 用本地的（云端容器连不上 jsDelivr）；其余请求照常 */
    const html = pageSource(), kx = fs.readFileSync(KATEX);
    await p.route('**/*', (r) => {
      const u = r.request().url();
      if (u.startsWith('http://vf.local/')) return r.fulfill({ body: html, contentType: 'text/html; charset=utf-8' });
      if (u.includes('katex.min.js')) return r.fulfill({ body: kx, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' } });
      return r.continue();
    });
    await p.goto('http://vf.local/#' + hash, { waitUntil: 'networkidle' });
    await p.waitForFunction(() => window.katex && window.__vf, null, { timeout: 30000 });
    await p.evaluate(() => document.fonts.ready);
    await p.addStyleTag({ content: NO_ANIM + (hideUI ? HIDE_UI : '') });
    await p.evaluate(CURSOR);
    this.cdp = await this.ctx.newCDPSession(p);
    if (fullscreen) {
      await this.tick(10); await p.mouse.move(VW / 2, VH / 2); await p.keyboard.press('f'); await this.tick(20);
      /* 工具栏藏起来以后，把二维的原点挪回画面正中（三维的例子不用） */
      if (!hash.match(/^(lorenz|aizawa|thomas|halvorsen|rossler|rotation-z|helix|radial|sink|grad-xyz|charge-3d|magnetic-dipole|wire|abc)$/)) await p.evaluate(() => window.__vf.center2());
    }
    await this.tick(Math.round(warm * FPS));
    /* 探针卡片打开网页时会自己弹出来，鼠标第一次在画布上移动时收起 */
    if (!hideUI) { await p.mouse.move(VW / 2, VH / 2); await this.tick(4); await this.cursor(); }
  }

  async close() { await this.ctx.close(); }
  /* 按画布的全屏键（右下角），这一下不录；界面留着 */
  async fullscreenUI() {
    await this.eval(() => document.querySelector('#fs').click());
    await this.tick(30);
    await this.page.mouse.move(VW / 2, VH / 2); await this.tick(4);
  }
  /* 虚拟时钟走 n 帧（不截图） */
  async tick(n = 1) { for (let i = 0; i < n; i++) await this.page.evaluate((dt) => window.__tick(dt), 1000 / FPS); }
  /* 把假光标画到现在的位置 */
  async cursor() { await this.page.evaluate(([x, y, d]) => window.__cursor(x, y, d), [this.mx, this.my, this.down]); }

  /* 片段：截下来的每一帧都归最后开始的那一段 */
  start(name) {
    this.clip = { name, dir: path.join(TMP, name), n: 0 };
    fs.rmSync(this.clip.dir, { recursive: true, force: true });
    fs.mkdirSync(this.clip.dir, { recursive: true });
    console.log('  recording', name);
  }
  /* 走一帧、截一张，共 n 帧 */
  async frame(n = 1) {
    for (let i = 0; i < n; i++) {
      await this.tick();
      if (!this.clip) continue;
      /* STILL=<目录>：只把每段的第一帧存成一张小预览图，后面的不录 */
      if (process.env.STILL) {
        fs.mkdirSync(process.env.STILL, { recursive: true });
        await this.page.screenshot({ path: path.join(process.env.STILL, this.clip.name + '.jpg'), type: 'jpeg', quality: 70, scale: 'css' });
        console.log('  still', this.clip.name); this.clip = null; throw new StillDone();
      }
      const r = await this.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 95, optimizeForSpeed: true });
      fs.writeFileSync(path.join(this.clip.dir, String(this.clip.n++).padStart(5, '0') + '.jpg'), Buffer.from(r.data, 'base64'));
    }
  }
  /* 什么都不做，录 sec 秒 */
  async hold(sec) { await this.frame(Math.round(sec * FPS)); }
  /* 这一段录完：用 ffmpeg 把帧编码成 webm，删掉帧 */
  finish() {
    const c = this.clip; if (!c) return; this.clip = null;
    fs.mkdirSync(OUT, { recursive: true });
    const out = path.join(OUT, c.name + '.webm');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(c.dir, '%05d.jpg'),
      '-c:v', 'libvpx-vp9', '-crf', '18', '-b:v', '0', '-pix_fmt', 'yuv420p', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '3', out]);
    fs.rmSync(c.dir, { recursive: true, force: true });
    console.log('  wrote', path.relative(process.cwd(), out), (c.n / FPS).toFixed(1) + 's');
  }

  /* 录 sec 秒，每帧先调一次 fn(t)，t 从 0 走到 1 */
  async during(sec, fn) {
    const n = Math.max(1, Math.round(sec * FPS));
    for (let i = 1; i <= n; i++) { await fn(i / n); await this.frame(); }
  }
  /* 光标用 sec 秒移到 (x, y)，两头缓 */
  async moveTo(x, y, sec = 0.45) {
    const x0 = this.mx, y0 = this.my;
    await this.during(sec, async (t) => {
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.mx = x0 + (x - x0) * e; this.my = y0 + (y - y0) * e;
      await this.page.mouse.move(this.mx, this.my); await this.cursor();
    });
  }
  /* 按下、松开鼠标 */
  async press() { this.down = true; await this.page.mouse.down(); await this.cursor(); }
  async release() { this.down = false; await this.page.mouse.up(); await this.cursor(); }
  /* 按住拖过一串点，匀速依次经过每个点 */
  async drag(pts, sec) {
    await this.moveTo(pts[0][0], pts[0][1], 0.45); await this.frame(2); await this.press(); await this.frame(2);
    const seg = []; let L = 0;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); L += l; }
    await this.during(sec, async (t) => {
      let d = t * L, i = 0; while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++; }
      const f = seg[i] ? Math.min(1, d / seg[i]) : 1;
      this.mx = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f; this.my = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f;
      await this.page.mouse.move(this.mx, this.my); await this.cursor();
    });
    await this.frame(2); await this.release(); await this.frame(2);
  }
  /* 按一个键 */
  async key(k) { await this.page.keyboard.press(k); await this.frame(1); }

  /* ---- 卡时间的输入：时间是这一段里的秒数，动作可以正好落在拍子上 ---- */
  /* now：这一段录到了第几秒；until：一直录到第 sec 秒 */
  now() { return this.clip ? this.clip.n / FPS : 0; }
  async until(sec) { while (this.clip && this.clip.n < Math.round(sec * FPS)) await this.frame(); }
  /* 移到 (x, y)，正好在 at 这一刻到达（之后由调用的地方按下） */
  async reach(x, y, at, maxMove = 0.45) {
    const mv = Math.max(1 / FPS, Math.min(maxMove, at - this.now() - 2 / FPS));
    await this.until(at - 2 / FPS - mv);
    await this.moveTo(x, y, mv); await this.until(at);
  }
  /* 在 at 这一刻点一下元素 sel */
  async clickAt(sel, at) {
    const [x, y] = await this.center(sel);
    await this.reach(x, y, at); await this.press(); await this.frame(3); await this.release();
  }
  /* 在给的每个时刻各打一个字 */
  async typeAt(text, times) {
    for (let i = 0; i < text.length; i++) { await this.until(times[i]); await this.page.keyboard.type(text[i]); }
  }
  /* 光标（按着或不按）经过 pts，正好在 tEnd 到达，动起来像手：走平滑的曲线，起步和停下都慢，
     转弯处放慢，速度也不完全均匀。profile 'bell'：快速的一笔；'plateau'：中间速度稳一些，
     像在画画 */
  async stroke(pts, tEnd, { profile = 'bell', seed = 1 } = {}) {
    /* 先用 Catmull-Rom 样条把各点连成平滑曲线（每段 20 个点） */
    const P = [[this.mx, this.my], ...pts], S = [];
    for (let i = 0; i < P.length - 1; i++) {
      const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
      for (let k = 0; k < 20; k++) {
        const u = k / 20, u2 = u * u, u3 = u2 * u;
        S.push([0, 1].map((d) => 0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * u + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * u2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * u3)));
      }
    }
    S.push(P[P.length - 1]);
    const n = S.length, len = [0];
    for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]));
    const L = len[n - 1] || 1;
    /* 每个点有多“慢”：弯越急越慢，再加一点轻微的、不均匀的起伏 */
    const w = S.map((_, i) => {
      let bend = 0;
      if (i > 0 && i < n - 1) {
        const a1 = Math.atan2(S[i][1] - S[i - 1][1], S[i][0] - S[i - 1][0]), a2 = Math.atan2(S[i + 1][1] - S[i][1], S[i + 1][0] - S[i][0]);
        let da = Math.abs(a2 - a1); if (da > Math.PI) da = 2 * Math.PI - da;
        bend = da / Math.max(0.5, (len[i + 1] - len[i - 1]) / 2);
      }
      return (1 + 18 * bend) * (1 + 0.14 * Math.sin(2 * Math.PI * (1.6 * len[i] / L) + seed) + 0.06 * Math.sin(2 * Math.PI * (4.3 * len[i] / L) + 2 * seed));
    });
    /* 把慢的程度抹平一些，再按它累加成每个点到达的时刻（0 → 1） */
    for (let pass = 0; pass < 6; pass++) for (let i = 1; i < n - 1; i++) w[i] = (w[i - 1] + 2 * w[i] + w[i + 1]) / 4;
    const T = [0];
    for (let i = 1; i < n; i++) T.push(T[i - 1] + (len[i] - len[i - 1]) * (w[i] + w[i - 1]) / 2);
    for (let i = 0; i < n; i++) T[i] /= T[n - 1] || 1;
    const bell = (u) => u * u * u * (10 - 15 * u + 6 * u * u);
    const ease = profile === 'bell' ? bell : (u) => {
      /* 前 18 % 加速，后 22 % 减速，中间匀速 */
      const a = 0.18, b = 0.22, v = 1 / (1 - a / 2 - b / 2);
      if (u < a) return v * u * u / (2 * a);
      if (u > 1 - b) return 1 - v * (1 - u) * (1 - u) / (2 * b);
      return v * (u - a / 2);
    };
    /* 一帧一帧走到 tEnd */
    const N = Math.max(1, Math.round((tEnd - this.now()) * FPS));
    let j = 0;
    for (let k = 1; k <= N; k++) {
      const e = ease(k / N);
      while (j < n - 2 && T[j + 1] < e) j++;
      const f = T[j + 1] > T[j] ? Math.min(1, Math.max(0, (e - T[j]) / (T[j + 1] - T[j]))) : 1;
      this.mx = S[j][0] + (S[j + 1][0] - S[j][0]) * f; this.my = S[j][1] + (S[j + 1][1] - S[j][1]) * f;
      await this.page.mouse.move(this.mx, this.my); await this.cursor(); await this.frame();
    }
  }
  /* t0 在 pts[0] 按下，匀速经过各点，t1 松开 */
  async dragAt(pts, t0, t1) {
    await this.reach(pts[0][0], pts[0][1], t0); await this.press();
    const seg = []; let L = 0;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); L += l; }
    const n = Math.max(1, Math.round((t1 - t0) * FPS));
    for (let k = 1; k <= n; k++) {
      let d = (k / n) * L, i = 0; while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++; }
      const f = seg[i] ? Math.min(1, d / seg[i]) : 1;
      this.mx = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f; this.my = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f;
      await this.page.mouse.move(this.mx, this.my); await this.cursor(); await this.frame();
    }
    await this.release();
  }
  /* 元素 sel 的中心（看不见时报错） */
  async center(sel) {
    const b = await this.page.locator(sel).first().boundingBox();
    if (!b) throw new Error('not visible: ' + sel);
    return [b.x + b.width / 2, b.y + b.height / 2];
  }
  /* 滑块取某个值时滑钮的横坐标（标准的 15px 滑钮）；.y 是滑轨中线的纵坐标 */
  async slider(sel) {
    const el = this.page.locator(sel).first(), b = await el.boundingBox();
    const [mn, mx] = await el.evaluate((s) => [+s.min, +s.max]);
    const f = (v) => b.x + 7.5 + ((v - mn) / (mx - mn)) * (b.width - 15);
    f.y = b.y + b.height / 2;
    return f;
  }
  /* 二维的世界坐标 → 屏幕坐标；在网页里执行一段代码 */
  async w2s(x, y) { return this.page.evaluate(([x, y]) => window.__vf.w2s(x, y), [x, y]); }
  async eval(fn, arg) { return this.page.evaluate(fn, arg); }
}

/* ---------- 各个片段 ---------- */
/* 音乐：下面每一段都按 src/beats.json 卡时间。一段的第 0 秒就是它在视频里出现的那一刻
   （T0，曲子里的秒数），m(t) 把曲子里的时刻换成这一段里的时刻 */
const BEATS = require('../src/beats.json');
const BAR = BEATS.bar, Q = BAR / 4;
const bar = (n, beat = 1) => BEATS.bar0 + (n - 1) * BAR + (beat - 1) * Q;
const at = (T0) => (t) => t - T0;

/* 在网页里设好显示：几个开关、背景、式子 */
const SET = (o) => {
  const t = (k) => document.querySelector('.mid .tg[data-k=' + k + ']');
  for (const k of ['arrows', 'stream', 'particles']) if (k in o) { const on = t(k).getAttribute('aria-pressed') === 'true'; if (on !== o[k]) t(k).click(); }
  if (o.bg) document.querySelector('#bgSeg button[data-bg=' + o.bg + ']').click();
  if (o.f) {
    const ids = ['#fP', '#fQ', '#fR'];
    o.f.forEach((v, i) => { const e = document.querySelector(ids[i]); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); });
  }
};
/* 开一个演示（0 路径无关，1 格林，2 高斯，3 斯托克斯），再选好它的选项 */
const DEMO = async (r, o) => {
  await r.eval(() => { document.querySelector('details[data-k=demo]').open = true; });
  await r.tick(5);
  await r.eval((i) => document.querySelectorAll('#demos .demo-b')[i].click(), o.demo);
  await r.tick(40);
  await r.eval((o) => {
    if (o.field != null) document.querySelectorAll('#dmO .chip-s')[o.field].click();
    if (o.seg != null) document.querySelectorAll('#dm .seg.dm-seg button')[o.seg].click();
    if (o.level != null) { const s = document.querySelector('#dm input[type=range]'); s.value = o.level; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); }
  }, o);
};
/* 藏起演示卡片 */
const HIDE_CARD = '#dm{display:none!important}';

const CLIPS = {
  /* 开场、片尾的背景：只有粒子，没有界面 */
  async bg(r) {
    await r.open('dipole', { fullscreen: true, hideUI: true, warm: 3 });
    await r.eval(() => {
      document.querySelector('.mid .tg[data-k=arrows]').click();
      window.__vf.S.hover = { x: 1e3, y: 1e3 };
    });
    await r.tick(45);
    r.start('bg'); await r.hold(9); r.finish();
  },

  /* 第 3–5 小节：打 P = sin(y)、Q = sin(x)，每个十六分音符一个字母，这样每个式子
     （网页等 350 ms 再生效）正好在小节线上生效。
     然后第 6–8 小节全屏：每次换画法都点在拍子上 */
  async type(r) {
    await r.open('rotation');
    r.mx = VW * 0.78; r.my = VH * 0.5; await r.cursor();
    let m = at(bar(3));
    r.start('type');
    const six = (t) => [0, 1, 2, 3, 4, 5].map((i) => m(t) + i * Q / 4);
    await r.clickAt('#fP', m(bar(3, 2)));
    await r.key('Control+A');
    await r.typeAt('sin(y)', six(bar(3, 3)));
    await r.clickAt('#fQ', m(bar(4, 2)));
    await r.key('Control+A');
    await r.typeAt('sin(x)', six(bar(4, 3)));
    await r.reach(VW * 0.42, VH * 0.62, m(bar(5, 2)), 0.6);
    await r.until(m(bar(6)) + 0.3);
    r.finish();

    await r.fullscreenUI();
    r.mx = VW * 0.62; r.my = VH * 0.55; await r.cursor();
    m = at(bar(6));
    r.start('styles');
    await r.clickAt('.mid .tg[data-k=stream]', m(bar(6, 3)));
    await r.clickAt('.mid .tg[data-k=arrows]', m(bar(7)));
    await r.clickAt('#bDrL', m(bar(7, 3)));
    await r.clickAt('#bgSeg button[data-bg=curl]', m(bar(8)));
    await r.clickAt('#bDrL', m(bar(8, 2)));
    await r.reach(VW * 0.7, VH * 0.4, m(bar(8, 3)), 0.5);
    await r.until(m(BEATS.pickups[0]) + 0.3);
    r.finish();
  },

  /* 剪切流，全屏，不加背景，开着旋度小风车：从第 10 小节起匀速拖探针，到下一次旋律前约半秒。
     路线一直在画面下半部分，探针卡片不用翻到探针下面去 */
  async probe(r) {
    await r.open('shear');
    await r.eval(() => document.querySelectorAll('#acts2 button')[1].click()); // 旋度小风车
    await r.fullscreenUI();
    await r.tick(20);
    const T0 = BEATS.motifs[0][3], m = at(T0);
    const path = [[1010, 430], [1180, 560], [880, 680], [480, 610], [330, 440], [560, 340], [790, 400]];
    /* 先把探针挪到路线的起点，这一下不录 */
    await r.drag([await r.eval(() => window.__vf.probe()), path[0]], 0.5);
    r.mx = path[0][0] + 70; r.my = path[0][1] + 50; await r.cursor();
    await r.tick(20);
    r.start('probe');
    await r.dragAt(path, m(bar(10)), m(25.3));
    await r.until(m(BEATS.motifs[1][0]) + 0.3);
    r.finish();
  },

  /* 霍普夫分岔（窗口里）：两小节里把 a 从 -0.6 拖到 0.9 */
  async hopf(r) {
    await r.open('hopf');
    await r.eval(() => {
      document.querySelector('#acts2 button').click(); // 零等倾线
      const s = document.querySelector('#params input[type=range]');
      s.value = -0.6; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('.mid .tg[data-k=sl]').click(); // 过探针的流线
    });
    await r.tick(20);
    await r.drag([await r.eval(() => window.__vf.probe()), await r.w2s(0.18, 0.12)], 0.6);
    await r.moveTo(VW - 380, VH - 200, 0.4);
    await r.tick(40);
    const m = at(BEATS.motifs[1][3]);
    r.start('hopf');
    const xAt = await r.slider('#params input[type=range]'), y = xAt.y;
    /* 第 14 小节抓住滑钮，慢慢拖到分岔点，停一下，再拖到 0.9，在下一次旋律前约半秒松手 */
    await r.reach(xAt(-0.6), y, m(bar(14))); await r.press();
    await r.stroke([[xAt(0), y]], m(30.1), { seed: 3 });
    await r.until(m(30.5));
    await r.stroke([[xAt(0.9), y]], m(32.5), { seed: 4 });
    await r.release();
    await r.until(m(BEATS.pickups[1]) + 0.3);
    r.finish();
  },

  /* 点涡，全屏：在小节线上拿起画笔，正好用一小节画完环路 */
  async loop(r) {
    await r.open('vortex');
    await r.fullscreenUI();
    r.mx = VW * 0.5; r.my = VH * 0.7; await r.cursor();
    const m = at(BEATS.motifs[2][3]);
    r.start('loop');
    await r.clickAt('#bPen', m(bar(18)));
    /* 环路：绕原点附近一圈，半径略有起伏，看着像手画的 */
    const pts = [];
    for (let k = 0; k <= 64; k++) {
      const a = -0.6 + (k / 64) * 2 * Math.PI, rr = 1.45 + 0.12 * Math.sin(3 * a + 0.4);
      pts.push(await r.w2s(0.1 + rr * Math.cos(a), 0.05 + rr * Math.sin(a)));
    }
    pts.push(pts[0]);
    /* 第 18 小节第三拍开始画，第 20 小节合上 */
    await r.reach(pts[0][0], pts[0][1], m(bar(18, 3))); await r.press();
    await r.stroke(pts.slice(1), m(bar(20)), { profile: 'plateau', seed: 5 });
    await r.release();
    await r.until(m(bar(20, 2)));
    await r.key('p'); // 退出画路径，顶上的提示条跟着收起
    await r.until(m(BEATS.motifs[3][0]) + 0.3);
    r.finish();
  },

  /* 格林公式，全屏：每半小节把格子从 1 加细一档，直到 16 × 16；每换一档动画重新开始，
     最后一档（2.8 秒）正好在下一次旋律开始时放完 */
  async green(r) {
    await r.open('rotation');
    await DEMO(r, { demo: 1, level: 0 });
    await r.fullscreenUI();
    await r.tick(30);
    r.mx = VW * 0.55; r.my = VH * 0.75; await r.cursor();
    const m = at(BEATS.motifs[3][3]);
    r.start('green');
    const xAt = await r.slider('#dm input[type=range]'), y = xAt.y;
    await r.reach(xAt(0), y, 0.12); await r.press();
    for (let v = 1; v <= 4; v++) {
      const tv = m(bar(22 + Math.floor((v - 1) / 2), (v - 1) % 2 ? 3 : 1));
      /* 滑钮走过一半时档位才变，所以这一下拖动以拍子为中心 */
      await r.until(tv - 4 / FPS);
      await r.stroke([[xAt(v), y]], tv + 3 / FPS, { seed: v });
    }
    await r.frame(3); await r.release();
    await r.until(m(BEATS.motifs[4][0]) + 0.3);
    r.finish();
  },

  /* 散度定理，全屏：2 × 2 × 2 个小方块，录的时候让里面的面正好在上镜的两秒里抵消 */
  async gauss(r) {
    await r.open('rotation-z');
    await DEMO(r, { demo: 2 });
    await r.fullscreenUI();
    await r.eval(() => window.__vf.setCam(-2.3, 0.42, 1.0));
    r.mx = VW * 0.4; r.my = VH * 0.85; await r.cursor();
    await r.tick(60);
    /* 演示一打开就是 2 × 2 × 2，已经放过一遍；重放一次，让里面的面（从 3.2 秒的 66 % 起）
       在镜头开始约半秒后抵消 */
    await r.eval(() => document.querySelector('#dmC .pb-play').click());
    await r.tick(Math.round(1.6 * FPS));
    r.start('gauss');
    await r.during(2.4, (t) => r.eval((t) => window.__vf.setCam(-2.3 + 0.25 * t, 0.42, 1.0), t));
    r.finish();
  },

  /* 三维：洛伦兹吸引子，镜头慢慢绕着转，没有界面 */
  async lorenz(r) {
    await r.open('lorenz', { fullscreen: true, hideUI: true, warm: 4 });
    await r.eval(() => window.__vf.setCam(-0.95, 0.3, 0.92));
    await r.tick(30);
    r.start('lorenz');
    await r.during(9, (t) => r.eval((t) => window.__vf.setCam(-0.95 + 0.85 * t, 0.3 + 0.25 * Math.sin(Math.PI * t), 0.92), t));
    r.finish();
  },
};

/* 快切用的镜头：全屏，没有界面，每段 1.3 秒。
   [片段名, 例子, 显示设置, 选项]
   选项：三维用 cam [偏航, 俯仰, 缩放] 和 spin（整段镜头里偏航转多少弧度）；
   demo {...}：开一个演示，卡片藏起来 */
const FLASH = [
  /* 第 1 次旋律：各种画法 */
  ['f-dipole', 'dipole', { arrows: false, stream: true, particles: true }],
  ['f-wave', 'rotation', { arrows: false, stream: true, particles: true, bg: 'curl', f: ['cos(x + y)', 'sin(x - y)'] }],
  ['f-cells', 'rotation', { arrows: true, stream: false, particles: true, bg: 'curl', f: ['sin(y)', 'sin(x)'] }],
  /* 第 2 次旋律：动力系统 */
  ['f-vdp', 'van-der-pol', { arrows: false, stream: true, particles: true, bg: 'div' }],
  ['f-pendulum', 'pendulum', { arrows: false, stream: true, particles: true }],
  ['f-predator', 'predator-prey', { arrows: false, stream: true, particles: true, bg: 'div' }],
  /* 第 3 次旋律：流动 */
  ['f-cylinder', 'cylinder', { arrows: false, stream: true, particles: true }],
  ['f-saddle', 'saddle', { arrows: false, stream: true, particles: true, bg: 'div', f: ['x + 0.4 sin(2y)', '-y + 0.4 sin(2x)'] }],
  ['f-spiral', 'spiral-sink', { arrows: false, stream: true, particles: true }],
  /* 第 4 次旋律：二维的几个定理 */
  ['f-path', 'rotation', {}, { demo: { demo: 0 } }],
  ['f-flux', 'rotation', {}, { demo: { demo: 1, field: 2, seg: 1, level: 3 } }],
  ['f-circ', 'rotation', {}, { demo: { demo: 1, level: 4 } }],
  /* 第 5 次旋律：进入三维 */
  ['f-charge', 'charge-3d', { arrows: false, stream: true }, { cam: [-2.3, 0.35, 1.35], spin: 0.35 }],
  ['f-gradxyz', 'grad-xyz', { arrows: false, stream: true }, { cam: [-2.0, 0.4, 1.35], spin: 0.35 }],
  ['f-radial', 'radial', { bg: 'div' }, { cam: [-2.5, 0.3, 1.35], spin: 0.35 }],
  /* 第 6 次旋律：斯托克斯定理，边界相同的三个曲面 */
  ['f-disk', 'rotation-z', {}, { demo: { demo: 3, seg: 0, level: 2 }, cam: [-2.3, 0.5, 1.3], spin: 0.3 }],
  ['f-dome', 'rotation-z', {}, { demo: { demo: 3, seg: 1, level: 2 }, cam: [-2.2, 0.45, 1.3], spin: 0.3 }],
  ['f-tall', 'rotation-z', {}, { demo: { demo: 3, seg: 2, level: 2 }, cam: [-2.1, 0.4, 1.3], spin: 0.3 }],
  /* 渐强段：一组三维的场 */
  ['g-halvorsen', 'halvorsen', {}, { cam: [-2.1, 0.35, 1.3], spin: 0.4 }],
  ['g-dipole3d', 'magnetic-dipole', { arrows: false, stream: true }, { cam: [-2.3, 0.35, 1.35], spin: 0.4 }],
  ['g-wire', 'wire', { arrows: false, stream: true }, { cam: [-2.3, 0.35, 1.35], spin: 0.4 }],
  ['g-helix', 'helix', { arrows: false, stream: true }, { cam: [-2.3, 0.35, 1.35], spin: 0.4 }],
  ['g-sink', 'sink', { arrows: false, particles: true }, { cam: [-2.3, 0.35, 1.35], spin: 0.4 }],
  ['g-rotz', 'rotation-z', { bg: 'curl' }, { cam: [-2.3, 0.35, 1.35], spin: 0.4 }],
  ['g-lorenz', 'lorenz', {}, { cam: [-0.6, 0.25, 1.3], spin: 0.4 }],
  /* 三维那一章的第二段旋律：再来几个奇怪吸引子 */
  ['a-aizawa', 'aizawa', { arrows: false, stream: true }, { cam: [-2.3, 0.3, 1.3], spin: 0.4 }],
  ['a-thomas', 'thomas', { arrows: false, stream: true }, { cam: [-2.0, 0.45, 1.3], spin: 0.4 }],
  ['a-rossler', 'rossler', { arrows: false, stream: true }, { cam: [-2.4, 0.5, 1.3], spin: 0.4 }],
  ['a-lorenz-top', 'lorenz', { arrows: false, stream: true }, { cam: [-1.2, 1.15, 1.25], spin: 0.5 }],
];
/* 每个快切镜头都按同样的步骤录：打开例子、（开演示）、设显示、摆相机、空跑一会儿，再录 1.3 秒 */
for (const [name, hash, set, o = {}] of FLASH) {
  CLIPS[name] = async (r) => {
    await r.open(hash, { fullscreen: true, hideUI: true, warm: 1 });
    if (o.demo) {
      await r.page.addStyleTag({ content: HIDE_CARD });
      await r.eval(() => { window.__noCard = true; });
      await DEMO(r, o.demo);
      await r.tick(20);
      if (!o.cam) await r.eval(() => window.__vf.center2());
    }
    await r.eval(SET, set);
    await r.eval(() => { window.__vf.S.hover = { x: 1e3, y: 1e3 }; });
    if (o.cam) await r.eval((c) => window.__vf.setCam(c[0], c[1], c[2]), o.cam);
    await r.tick(o.demo ? 110 : 75);
    r.start(name);
    if (o.cam) await r.during(1.3, (t) => r.eval(([c, s, t]) => window.__vf.setCam(c[0] + s * t, c[1], c[2]), [o.cam, o.spin || 0, t]));
    else await r.hold(1.3);
    r.finish();
  };
}

module.exports = { Rec, CLIPS, VW, VH, FPS, DPR, launch };

/* 启动浏览器：WebGL 用 SwiftShader（软件渲染，无头环境也能用），像素比按上面的 DPR */
async function launch() {
  return chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--force-device-scale-factor=' + DPR, `--window-size=${VW},${VH}`] });
}

/* 直接运行时：按命令行给的名字（不给就是全部）一段一段录 */
if (require.main === module) (async () => {
  const want = process.argv.slice(2);
  const names = want.length ? want : Object.keys(CLIPS);
  for (const n of names) if (!CLIPS[n]) throw new Error('unknown clip: ' + n + ' (have: ' + Object.keys(CLIPS).join(', ') + ')');
  const browser = await launch();
  try {
    for (const n of names) {
      const t0 = Date.now();
      console.log(n);
      const r = new Rec(browser);
      try { await CLIPS[n](r); } catch (e) { if (!(e instanceof StillDone)) throw e; } finally { await r.close(); }
      console.log('  done in', Math.round((Date.now() - t0) / 1000) + 's');
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
