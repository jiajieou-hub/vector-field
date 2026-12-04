import { Video } from "@remotion/media";
import { AbsoluteFill, staticFile } from "remotion";
import { AppWindow, Backdrop } from "../components/AppWindow";
import { Caption } from "../components/Caption";

/* 窗口里放一段录屏，上面是标题。
   zoom：让这一场推近画面的某一部分；录屏作为 children 交给它 */
export const WindowScene: React.FC<{
  clip: string;
  kicker: string;
  title: string;
  zoom?: React.FC<{ children: React.ReactNode }>;
}> = ({ clip, kicker, title, zoom: Zoom }) => {
  const footage = (
    <Video
      name="Screen recording"
      src={staticFile(`clips/${clip}.webm`)}
      muted
      style={{ width: 1440, height: 810 }}
    />
  );
  return (
    <AbsoluteFill name="Scene">
      <Backdrop />
      <Caption kicker={kicker} title={title} />
      <AppWindow>{Zoom ? <Zoom>{footage}</Zoom> : footage}</AppWindow>
    </AbsoluteFill>
  );
};
