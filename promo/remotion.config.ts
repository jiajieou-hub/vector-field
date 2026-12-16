/**
 * 注意：用 Node.js 的接口渲染时不读这个文件，选项要直接传给接口。
 *
 * 所有配置项：https://remotion.dev/docs/config
 */

import { Config } from "@remotion/cli/config";

Config.setRspack(true);
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
Config.setDefaultPremountInSeconds(2);
// 给 YouTube 用的高画质（数值越小越好；对这些画面 18 已经看不出损失）
Config.setCrf(18);
