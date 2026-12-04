import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

/* 和网页本身同样的字体。字体文件放在 public/fonts 里，渲染时不用联网 */
const faces: [string, string, string][] = [
  ["Source Serif 4", "SourceSerif4-500.woff2", "500"],
  ["Source Serif 4", "SourceSerif4-600.woff2", "600"],
  ["IBM Plex Sans", "IBMPlexSans-400.woff2", "400"],
  ["IBM Plex Sans", "IBMPlexSans-600.woff2", "600"],
  ["JetBrains Mono", "JetBrainsMono-400.woff2", "400"],
];
for (const [family, file, weight] of faces) {
  loadFont({ family, url: staticFile(`fonts/${file}`), weight, display: "block" });
}

/* CSS 的 font-family 值。字体名加了引号："Source Serif 4" 以数字结尾，不加引号不是合法的 CSS */
export const serif = '"Source Serif 4", Georgia, serif';
export const sans = '"IBM Plex Sans", system-ui, sans-serif';
export const mono = '"JetBrains Mono", ui-monospace, monospace';
