import { Easing, Interactive, interpolate, useCurrentFrame } from "remotion";

/* 推近、拉回用的缓动 */
const ease = Easing.bezier(0.65, 0, 0.35, 1);

/* 打式子的时候推近分量输入框；第二个式子在小节线上（第 111 帧）生效时拉回来，露出新的场 */
export const TypeZoom: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const frame = useCurrentFrame();
  return (
    <Interactive.Div
      name="Push in"
      style={{
        width: 1440,
        height: 810,
        transformOrigin: "97% 20%",
        scale: interpolate(frame, [6, 20, 99, 113], [1, 1.6, 1.6, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: ease,
          output: "perceptual-scale",
        }),
      }}
    >
      {children}
    </Interactive.Div>
  );
};

/* Push in on the result card once the loop closes on the bar line (frame 117) */
/* 环路在第 20 小节合上（约第 117 帧）之后，推近右上角的路径结果卡片（环量、通量） */
export const LoopZoom: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const frame = useCurrentFrame();
  return (
    <Interactive.Div
      name="Push in"
      style={{
        width: 1440,
        height: 810,
        transformOrigin: "98% 3%",
        scale: interpolate(frame, [119, 137], [1, 1.4], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: ease,
          output: "perceptual-scale",
        }),
      }}
    >
      {children}
    </Interactive.Div>
  );
};
