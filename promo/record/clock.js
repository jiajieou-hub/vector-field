/* 在网页自己的脚本之前注入。把网页的时钟换掉，让录像脚本一次往前走一帧：
   performance.now()、requestAnimationFrame、setTimeout / setInterval 全都按虚拟时间走，
   所以不管机器渲染得多慢，录出来都是流畅的 */
(() => {
  /* now：虚拟时间（毫秒）；raf、timers：排着队的动画帧回调和定时器 */
  let now = 1000, seq = 0;
  const raf = new Map(), timers = new Map();
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => { raf.set(++seq, cb); return seq; };
  window.cancelAnimationFrame = (id) => { raf.delete(id); };
  const add = (fn, ms, args, every) => {
    const id = ++seq;
    timers.set(id, { due: now + Math.max(0, +ms || 0), fn, args, every: every ? Math.max(1, +ms || 0) : 0 });
    return id;
  };
  window.setTimeout = (fn, ms, ...args) => add(fn, ms, args, false);
  window.setInterval = (fn, ms, ...args) => add(fn, ms, args, true);
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  /* 执行一个回调；出错只打日志，不打断时钟 */
  const run = (fn, args) => { try { typeof fn === 'function' ? fn(...args) : (0, eval)(String(fn)); } catch (e) { console.error(e); } };
  /* 时钟往前走 dt 毫秒：按到期的先后执行定时器，最后跑一次动画帧 */
  window.__tick = (dt) => {
    const end = now + dt;
    for (let guard = 0; guard < 10000; guard++) {
      let next = null;
      for (const [id, t] of timers) if (t.due <= end && (!next || t.due < next[1].due)) next = [id, t];
      if (!next) break;
      const [id, t] = next;
      now = Math.max(now, t.due);
      if (t.every) t.due += t.every; else timers.delete(id);
      run(t.fn, t.args);
    }
    now = end;
    const cbs = [...raf.values()];
    raf.clear();
    for (const cb of cbs) run(cb, [now]);
  };
})();
