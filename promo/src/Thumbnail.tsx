import { Video } from "@remotion/media";
import { useMemo } from "react";
import { AbsoluteFill, Interactive, staticFile } from "remotion";
import { sans, serif } from "./theme";

/* YouTube 封面，1280 × 720。渲染：npx remotion still Thumbnail out/thumbnail.png */

const W = 1280;
const H = 720;
/* SHIFT：整体往右挪；PIC：图再单独往右挪一点（图的右边离画面右边还有约 110 px） */
const SHIFT = 30;
const PIC = 45;
/* 洛伦兹那个立方体的中心落在哪：中线偏右，比水平中线略低 */
const FOCUS = { x: 905 + SHIFT + PIC, y: 378 };
const TEXT_X = 72 + SHIFT;
/* 把像素横坐标换成渐变的 offset（下面的色标按像素给） */
const at = (x: number) => (x / W).toFixed(4);

/* 均匀流绕过一个圆柱（圆心在 FOCUS）的流线：线从图的两边分开绕过去，把视线引到图上。
   每条线从很远的上游出发，那里的高度是 FOCUS.y + c */
const R = 250;
function streamline(c: number): string {
  const vel = (x: number, y: number) => {
    const dx = x - FOCUS.x;
    const dy = y - FOCUS.y;
    const r2 = dx * dx + dy * dy;
    const k = (R * R) / (r2 * r2);
    return [1 - k * (dx * dx - dy * dy), -2 * k * dx * dy];
  };
  const dir = (px: number, py: number) => {
    const [u, v] = vel(px, py);
    const s = Math.hypot(u, v) || 1;
    return [u / s, v / s];
  };
  let x = -60;
  /* 起点的高度要算准：流函数 ψ = y(1 - R²/r²) 沿流线不变 */
  const dx0 = x - FOCUS.x;
  let y = FOCUS.y + c;
  for (let i = 0; i < 30; i++) {
    const dy = y - FOCUS.y;
    y = FOCUS.y + c / (1 - (R * R) / (dx0 * dx0 + dy * dy));
  }
  const pts: string[] = [`M${x.toFixed(1)} ${y.toFixed(1)}`];
  const h = 4;
  for (let i = 0; i < 4000 && x < W + 60; i++) {
    const [k1x, k1y] = dir(x, y);
    const [k2x, k2y] = dir(x + (h / 2) * k1x, y + (h / 2) * k1y);
    const [k3x, k3y] = dir(x + (h / 2) * k2x, y + (h / 2) * k2y);
    const [k4x, k4y] = dir(x + h * k3x, y + h * k3y);
    x += (h / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
    y += (h / 6) * (k1y + 2 * k2y + 2 * k3y + k4y);
    if (i % 3 === 0) pts.push(`L${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join("");
}
/* 背景里的一组流线，上下等距排开 */
function flowLines(): string[] {
  const lines: string[] = [];
  for (let c = -18 - 36 * 14; c <= 400; c += 36) lines.push(streamline(c));
  return lines;
}
/* 金色的那条线：先从标题下面经过，当作一条分隔线，再贴着图的下沿走 */
const GOLD_C = 53;

export const Thumbnail: React.FC = () => {
  const lines = useMemo(flowLines, []);
  const gold = useMemo(() => streamline(GOLD_C), []);
  return (
    <AbsoluteFill name="Thumbnail" style={{ backgroundColor: "#090c12" }}>
      <Video
        name="Lorenz attractor"
        src={staticFile("clips/lorenz.webm")}
        trimBefore={150}
        muted
        style={{
          position: "absolute",
          left: 430 + SHIFT + PIC,
          top: 113,
          width: 960,
          height: 540,
          scale: 1.3,
          /* 四周羽化，看不出画面的边 */
          maskImage: "radial-gradient(ellipse 34% 42% at 50% 50%, #000 62%, transparent 100%)",
          WebkitMaskImage: "radial-gradient(ellipse 34% 42% at 50% 50%, #000 62%, transparent 100%)",
        }}
      />
      <AbsoluteFill
        name="Fade to the left"
        style={{
          /* 跟着图一起挪，图的左边淡出的方式不变 */
          background: `linear-gradient(90deg, #090c12 0px, #090c12 ${512 + SHIFT + PIC}px, rgba(9,12,18,0.5) ${691 + SHIFT + PIC}px, rgba(9,12,18,0) ${845 + SHIFT + PIC}px)`,
        }}
      />
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        style={{ position: "absolute", inset: 0 }}
      >
        <defs>
          {/* 流线在标题后面和快到图的地方变淡 */}
          <linearGradient id="flowFade" x1="0" y1="0" x2={W} y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#ece6d8" stopOpacity="0.10" />
            <stop offset={at(384 + SHIFT)} stopColor="#ece6d8" stopOpacity="0.045" />
            <stop offset={at(704 + SHIFT + PIC)} stopColor="#ece6d8" stopOpacity="0.075" />
            <stop offset={at(922 + SHIFT + PIC)} stopColor="#ece6d8" stopOpacity="0.03" />
            <stop offset="1" stopColor="#ece6d8" stopOpacity="0.06" />
          </linearGradient>
          {/* 图本身的范围里不画流线 */}
          <radialGradient id="holeG" cx={FOCUS.x} cy={FOCUS.y} r={330} gradientUnits="userSpaceOnUse">
            <stop offset="0.72" stopColor="#000" />
            <stop offset="1" stopColor="#fff" />
          </radialGradient>
          <mask id="hole" maskUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
            <rect width={W} height={H} fill="url(#holeG)" />
          </mask>
          <linearGradient id="goldFade" x1="0" y1="0" x2={W} y2="0" gradientUnits="userSpaceOnUse">
            {/* 从标题的左边开始，到图下面再亮起来 */}
            <stop offset={at(TEXT_X + 0)} stopColor="#f3c96f" stopOpacity="0" />
            <stop offset={at(TEXT_X + 5)} stopColor="#f3c96f" stopOpacity="0.95" />
            <stop offset={at(TEXT_X + 133)} stopColor="#f3c96f" stopOpacity="0.5" />
            <stop offset={at(TEXT_X + 389)} stopColor="#f3c96f" stopOpacity="0.1" />
            <stop offset={at(794 + SHIFT + PIC)} stopColor="#f3c96f" stopOpacity="0.1" />
            <stop offset={at(947 + SHIFT + PIC)} stopColor="#f3c96f" stopOpacity="0.42" />
            <stop offset={at(1152 + SHIFT + PIC)} stopColor="#f3c96f" stopOpacity="0.2" />
            <stop offset="1" stopColor="#f3c96f" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g name="Flow lines" fill="none" stroke="url(#flowFade)" strokeWidth={1} mask="url(#hole)">
          {lines.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>
        <path name="Gold line" d={gold} fill="none" stroke="url(#goldFade)" strokeWidth={1.6} />
      </svg>
      <Interactive.Div
        name="Title"
        style={{
          position: "absolute",
          left: TEXT_X,
          top: 196,
          width: 640,
          fontFamily: serif,
          fontWeight: 600,
          fontSize: 104,
          lineHeight: 1.0,
          color: "#ece6d8",
        }}
      >
        Vector Field Sketchpad
      </Interactive.Div>
      <Interactive.Div
        name="Tagline"
        style={{
          position: "absolute",
          left: TEXT_X,
          top: 470,
          padding: "10px 22px",
          borderRadius: 999,
          backgroundColor: "rgba(243,201,111,0.14)",
          border: "2px solid rgba(243,201,111,0.6)",
          fontFamily: sans,
          fontWeight: 600,
          fontSize: 36,
          color: "#f3c96f",
        }}
      >
        Free · in your browser
      </Interactive.Div>
    </AbsoluteFill>
  );
};
