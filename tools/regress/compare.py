# 比较截图：候选版本的截图和基线逐像素比。
# 基线可以截几遍（逗号隔开）：几遍之间本来就不一样的像素（界面圆角上偶尔一两个像素的抖动）往外扩 3 像素，记为噪声区，
# 只报噪声区以外的差异。只给一遍基线时就是严格比较。
# 用法：python3 tools/regress/compare.py <基线目录[,基线目录...]> <候选目录>
# 有差异的图，在候选目录旁边的 diff/ 里各存一张对照图（基线 | 候选 | 差异放大 10 倍），只截差异附近那一块。
# 需要 Pillow 和 numpy。全部一致、候选页面也没有报错时退出码为 0。
import json, os, sys
import numpy as np
from PIL import Image

if len(sys.argv) != 3:
    sys.exit('用法：python3 tools/regress/compare.py <基线目录[,基线目录...]> <候选目录>')
bases = sys.argv[1].split(',')
cand = sys.argv[2].rstrip('/\\')


def load(d, f):
    return np.asarray(Image.open(os.path.join(d, f)).convert('RGB'), dtype=np.int16)


def dilate(m, n):
    for _ in range(n):
        o = m.copy()
        o[1:] |= m[:-1]; o[:-1] |= m[1:]; o[:, 1:] |= m[:, :-1]; o[:, :-1] |= m[:, 1:]
        m = o
    return m


files = sorted(f for f in os.listdir(bases[0]) if f.endswith('.png'))

# 噪声区：同样大小的截图共用一张（按窗口大小分开），几遍基线两两比较的并集
noise = {}
nmax = 0
for f in files:
    imgs = [load(d, f) for d in bases if os.path.exists(os.path.join(d, f))]
    for i in range(len(imgs)):
        for j in range(i + 1, len(imgs)):
            if imgs[i].shape != imgs[j].shape:
                continue
            d = np.abs(imgs[i] - imgs[j]).max(2)
            nmax = max(nmax, int(d.max()))
            k = d.shape
            noise[k] = noise.get(k, np.zeros(k, bool)) | (d > 0)
noise = {k: dilate(m, 3) for k, m in noise.items()}
if len(bases) > 1:
    print('基线 %d 遍之间的噪声：%d 个像素，最大差 %d' % (len(bases), sum(int(m.sum()) for m in noise.values()), nmax))

bad = ok = miss = 0
diff_dir = os.path.join(os.path.dirname(os.path.abspath(cand)), 'diff')
for f in files:
    p = os.path.join(cand, f)
    if not os.path.exists(p):
        miss += 1
        print('缺少 %s' % f)
        continue
    a, b = load(bases[0], f), load(cand, f)
    if a.shape != b.shape:
        bad += 1
        print('尺寸不同 %s' % f)
        continue
    d = np.abs(a - b).max(2)
    out = (d > 0) & ~noise.get(d.shape, np.zeros(d.shape, bool))
    if not out.any():
        ok += 1
        continue
    bad += 1
    ys, xs = np.nonzero(out)
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max(), ys.max()
    print('不同 %-40s %6d 像素  范围 (%d,%d)-(%d,%d)  最大差 %d' % (f, out.sum(), x0, y0, x1, y1, d[out].max()))
    # 对照图：差异范围外扩 40 像素
    H, W = d.shape
    X0, Y0, X1, Y1 = max(0, x0 - 40), max(0, y0 - 40), min(W, x1 + 41), min(H, y1 + 41)
    amp = np.clip(np.abs(a - b) * 10, 0, 255)
    row = np.concatenate([a[Y0:Y1, X0:X1], b[Y0:Y1, X0:X1], amp[Y0:Y1, X0:X1]], axis=1).astype(np.uint8)
    os.makedirs(diff_dir, exist_ok=True)
    Image.fromarray(row).save(os.path.join(diff_dir, f))

print('一致 %d，不同 %d，缺少 %d' % (ok, bad, miss))
if bad:
    print('对照图在 %s' % diff_dir)

# 候选页面的报错（shoot.cjs 写的 errors.json）
errs = {}
ep = os.path.join(cand, 'errors.json')
if os.path.exists(ep):
    errs = json.load(open(ep, encoding='utf-8'))
    if errs:
        print('候选页面报错：')
        for k, v in errs.items():
            for m in v:
                print('  %s: %s' % (k, m))
sys.exit(1 if bad or miss or errs else 0)
