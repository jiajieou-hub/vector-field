import BEATS from "./beats.json";

/* 视频里的一切都卡在配乐上。时间都是曲子里的秒数（见 beats.json），f() 把秒换成帧 */
export const FPS = 30;
export const f = (sec: number) => Math.round(sec * FPS);
export const BAR = BEATS.bar;
/* Q：一拍的长度（一小节四拍） */
export const Q = BAR / 4;
/* 第 n 小节第 beat 拍（1–4，可以带小数）的时刻 */
export const bar = (n: number, beat = 1) => BEATS.bar0 + (n - 1) * BAR + (beat - 1) * Q;
/* 结尾那一下鼓的时刻，片尾卡片在这里出现 */
export const HIT = BEATS.hit;
export const DURATION = f(BEATS.duration);

/* 镜头的种类：开场、窗口里的录屏（带标题，可以推近）、洛伦兹、快切、片尾 */
export type Shot =
  | { kind: "intro" }
  | { kind: "window"; clip: string; kicker: string; title: string; zoom?: "type" | "loop" }
  | { kind: "lorenz" }
  | { kind: "flash"; clip: string; label: string; scale?: number; punch?: "A" | "B"; light?: boolean }
  | { kind: "final" };

/* 一段剪辑：from、to 是起止帧。tail：转场时这个镜头在下一个镜头上面多播几帧、慢慢淡出；
   enter：镜头进来时从稍小一点落定 */
export type Cut = { from: number; to: number; name: string; shot: Shot; tail?: number; enter?: boolean };

/* 六次旋律，每次四个音的时刻 */
const M = BEATS.motifs;

/* 每次旋律的四个音：前三个音各切一个快切镜头，最后那个长音落在这一章的镜头和标题上。
   第 1、3 次旋律提前从它前面那一下鼓开始 */
const motif = (
  i: number,
  flashes: [string, string, number?][],
  chapter: Shot,
  chapterName: string,
  end: number,
): [number, number, string, Shot][] => {
  const t = M[i];
  const start = i === 0 ? BEATS.pickups[0] : i === 2 ? BEATS.pickups[1] : t[0];
  const bounds = [start, t[1], t[2], t[3]];
  return [
    ...flashes.map(([clip, label, scale], k): [number, number, string, Shot] => [
      bounds[k],
      bounds[k + 1],
      clip,
      { kind: "flash", clip, label, scale, punch: k === 0 ? "A" : "B" },
    ]),
    [t[3], end, chapterName, chapter],
  ];
};

/* 第 27–28 小节那句回应的旋律（F#、E、D#、E、C#）：再切五个吸引子，最后一个一直留到第六次旋律 */
const P = BEATS.phrase;
const phrase: [number, number, string, Shot][] = (
  [
    ["a-aizawa", "Aizawa attractor"],
    ["a-thomas", "Thomas attractor"],
    ["a-rossler", "Rössler attractor"],
    ["a-lorenz-top", "Lorenz, from above"],
    ["g-halvorsen", "Halvorsen attractor"],
  ] as [string, string][]
).map(([clip, label], k) => [P[k], k < 4 ? P[k + 1] : M[5][0], clip, { kind: "flash", clip, label, punch: k === 0 ? "A" : "B" }]);

/* 渐强段：第 31–32 小节每拍切一个三维的例子，一直到加花前那一下重音；
   再在加花的七下快鼓上各切一个，直到最后那一下鼓 */
const gallery: [string, string][] = [
  ["g-dipole3d", "Magnetic dipole"],
  ["g-wire", "Current in a straight wire"],
  ["g-helix", "Rising helix"],
  ["g-sink", "Sink"],
  ["g-rotz", "Rotation about z · curl"],
  ["g-lorenz", "Lorenz attractor"],
];
const fill: [string, string][] = [
  ["f-charge", "Point charge"],
  ["f-wave", "F = (cos(x + y), sin(x − y))"],
  ["f-cells", "F = (sin y, sin x)"],
  ["f-predator", "Predator–prey · div F"],
  ["f-circ", "Circulation, 16 × 16"],
  ["f-dome", "Hemisphere"],
  ["f-vdp", "Van der Pol · div F"],
  ["f-dipole", "Dipole"],
];
const F = BEATS.fill;
const B31 = bar(31);
const buildup: [number, number, string, Shot][] = [
  ...gallery.map(([clip, label], k): [number, number, string, Shot] => [
    k === 0 ? BEATS.buildup : B31 + k * Q,
    B31 + (k + 1) * Q,
    clip,
    { kind: "flash", clip, label, punch: "B" },
  ]),
  /* 加花前那一下重音，然后是七下快鼓 */
  ...fill.map(([clip, label], k): [number, number, string, Shot] => [
    k === 0 ? BEATS.fillStart : F[k - 1],
    k === fill.length - 1 ? HIT : F[k],
    clip,
    { kind: "flash", clip, label, punch: "B" },
  ]),
];
/* 三维例子的最后一个镜头一直放到那一下重音 */
buildup[gallery.length - 1][1] = BEATS.fillStart;

/* 整支视频的剪辑表：[开始秒数, 结束秒数, 名字, 镜头] */
const raw: [number, number, string, Shot][] = [
  [0, bar(3), "Intro", { kind: "intro" }],
  [bar(3), bar(6), "Type a field", { kind: "window", clip: "type", kicker: "01 · ANY FIELD", title: "Type a formula, in plain math or LaTeX", zoom: "type" }],
  [bar(6), BEATS.pickups[0], "Display styles", { kind: "window", clip: "styles", kicker: "02 · SEE IT YOUR WAY", title: "Arrows, streamlines, particles and heat-maps" }],
  ...motif(0, [["f-dipole", "Dipole"], ["f-wave", "F = (cos(x + y), sin(x − y))"], ["f-cells", "F = (sin y, sin x)"]],
    { kind: "window", clip: "probe", kicker: "03 · PROBE ANY POINT", title: "Read F, div F and curl F as you drag" }, "Probe", M[1][0]),
  ...motif(1, [["f-vdp", "Van der Pol · div F"], ["f-pendulum", "Pendulum"], ["f-predator", "Predator–prey · div F"]],
    { kind: "window", clip: "hopf", kicker: "04 · DYNAMICAL SYSTEMS", title: "Drag a parameter, watch a limit cycle appear" }, "Hopf", BEATS.pickups[1]),
  ...motif(2, [["f-cylinder", "Flow past a cylinder"], ["f-saddle", "F = (x + 0.4 sin 2y, −y + 0.4 sin 2x)"], ["f-spiral", "Spiral sink"]],
    { kind: "window", clip: "loop", kicker: "05 · LINE INTEGRALS", title: "Draw a loop to get circulation and flux", zoom: "loop" }, "Loop", M[3][0]),
  ...motif(3, [["f-path", "Path independence", 1.3], ["f-flux", "Flux, cell by cell", 1.3], ["f-circ", "Circulation, 16 × 16", 1.3]],
    { kind: "window", clip: "green", kicker: "06 · THEOREMS, STEP BY STEP", title: "See why Green's theorem works" }, "Green", M[4][0]),
  ...motif(4, [["f-charge", "Point charge"], ["f-gradxyz", "∇(xyz)"], ["f-radial", "Radial field · div F"]],
    { kind: "lorenz" }, "Lorenz", P[0]),
  ...phrase,
  ...motif(5, [["f-disk", "Flat disk"], ["f-dome", "Hemisphere"], ["f-tall", "Tall dome"]],
    { kind: "window", clip: "gauss", kicker: "08 · AND IN 3D", title: "The divergence and Stokes' theorems" }, "Gauss", BEATS.buildup),
  ...buildup,
  [HIT, BEATS.duration, "Final", { kind: "final" }],
];

export const CUTS: Cut[] = raw.map(([a, b, name, shot]) => ({ from: f(a), to: f(b), name, shot }));

/* 从第五次旋律到加花之前，每次旋律只有第一刀（切到点电荷、切到平圆盘）带闪光，其余都是直切 */
for (const c of CUTS) {
  if (c.shot.kind !== "flash" || c.from < f(M[4][0]) || c.from >= f(BEATS.fillStart)) continue;
  if (c.from === f(M[4][0]) || c.from === f(M[5][0])) continue;
  c.shot.light = false;
}

/* 从打字切到画法（第 6 小节）有一个短转场：打字那场往前推、在三分之一秒里淡出，下一场同时落定 */
CUTS.find((c) => c.name === "Type a field")!.tail = 9;
CUTS.find((c) => c.name === "Display styles")!.enter = true;
