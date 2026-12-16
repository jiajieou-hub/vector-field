// 一条命令做完回归：把某个 git 版本（默认 HEAD）的 index.html 当基线截几遍，再截工作区里的 index.html，最后逐像素比较。
// 用法：node tools/regress/check.cjs [git 版本，默认 HEAD] [基线截几遍，默认 3] [场景名过滤，多个用 | 隔开]
// 结果都在 tools/regress/out/ 里（不进 git）：base1…、cand 是截图，diff/ 是有差异的对照图
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..'), OUT = path.join(__dirname, 'out');
const [REF = 'HEAD', N = '3', ONLY = ''] = process.argv.slice(2);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
// 两个版本都先存一份副本，截图途中改了 index.html 也不受影响
const base = path.join(OUT, 'base.html'), cand = path.join(OUT, 'cand.html');
fs.writeFileSync(base, execFileSync('git', ['show', REF + ':index.html'], { cwd: ROOT, maxBuffer: 64 << 20 }));
fs.copyFileSync(path.join(ROOT, 'index.html'), cand);

const shoot = (html, dir) => {
  console.log('截图 ' + path.relative(ROOT, html) + ' → ' + path.relative(ROOT, dir));
  execFileSync(process.execPath, [path.join(__dirname, 'shoot.cjs'), html, dir, ...(ONLY ? [ONLY] : [])], { stdio: 'inherit' });
};
const dirs = [];
for (let i = 1; i <= +N; i++) { const d = path.join(OUT, 'base' + i); shoot(base, d); dirs.push(d); }
shoot(cand, path.join(OUT, 'cand'));

const py = process.platform === 'win32' ? 'python' : 'python3';
try {
  execFileSync(py, [path.join(__dirname, 'compare.py'), dirs.join(','), path.join(OUT, 'cand')], { stdio: 'inherit' });
} catch (e) {
  process.exitCode = 1;
}
