# 像素回归测试

改 `index.html` 的代码但不想改变画面时（整理、精简、优化），用这里的脚本确认改动前后每一帧都一样：
同一套操作在改动前、后的页面上各做一遍并截图，逐像素比较。

## 用法

```bash
node tools/regress/check.cjs
```

它会把 `HEAD` 里的 `index.html` 当基线截 3 遍，再截工作区里的 `index.html`，然后比较。在云端容器里截一遍约 2 分钟，整个流程约 8 分钟。

- `node tools/regress/check.cjs main`：和 `main` 分支比；第二个参数是基线截几遍，第三个参数只跑名字里含这些字的场景，多个用 `|` 隔开，比如 `node tools/regress/check.cjs HEAD 2 "demo|p3-"`。
- 结果在 `tools/regress/out/`（不进 git）：`base1`…是基线截图，`cand` 是改动后的截图，`diff/` 里是有差异的对照图（基线 | 改动后 | 差异放大 10 倍）。
- 全部一致、页面也没有报错时退出码是 0。

也可以分开跑：

```bash
node tools/regress/shoot.cjs index.html /tmp/a          # 截图
python3 tools/regress/compare.py /tmp/b1,/tmp/b2 /tmp/a  # 比较（逗号隔开的是几遍基线）
node tools/regress/profile.cjs index.html               # CPU 热点（每个场景几秒，按函数统计）
```

`COV=1 node tools/regress/shoot.cjs …` 会另外在输出目录里写 `cov.json`：每个函数被调用了多少次，用来确认改过的函数确实测到了。

## 需要

- Playwright 和它的 Chromium（云端容器里已经装好，和 `promo` 的录像脚本用的是同一个）。
- `promo` 里装好依赖（`cd promo && npm ci`）：KaTeX 用那里的本地副本，虚拟时钟用 `promo/record/clock.js`。
- Python 3，带 Pillow 和 numpy（`pip install pillow numpy`）。

## 怎么做到每次截出来都一样

- 时钟换成虚拟的（录宣传片用的同一个 `clock.js`）：`performance.now`、`requestAnimationFrame`、定时器都只在脚本让它走时才走，每次走 1/30 秒；事件的时间戳也改用它。
- `Math.random` 换成固定种子；CSS 过渡、动画、按钮光晕都关掉；悬停说明只在 `ui-tooltip` 场景里显示。
- 先把字体全部加载完再开始；每次让时钟往前走之前，先等浏览器真的出两帧，点击、改尺寸引起的 `ResizeObserver` 回调都在这时跑完。
- WebGL 用软件渲染（SwiftShader），不依赖显卡；外部网络请求全部拦掉。

剩下的只有界面上极少的抖动：面板圆角、按钮边缘偶尔有几个像素差一两级亮度，原版自己重跑也会出现。
所以基线截几遍，几遍之间本来就不一样的像素（再往外扩 3 像素）不算差异。画布里的内容应该完全一致。

## 场景（`shoot.cjs`）

53 个场景、约 190 张图：

- 全部 28 个例子（二维、三维各 14 个）；
- 二维的显示选项、平衡点、平移缩放、探针、画笔、公式输入、例子切换；
- 四个演示（路径无关、格林公式、高斯公式、斯托克斯公式）；
- 三维的显示选项和镜头（拖动、翻转、缩放、预设视角）；
- 设置、语言、全屏、抽屉、悬停说明、二维三维切换；
- 没有 WebGL 时的画布画法；手机宽度。

页面加了新功能、新按钮时，在 `shoot.cjs` 里照着已有的场景加一个。
