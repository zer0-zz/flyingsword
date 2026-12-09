// 把 @mediapipe/tasks-vision 自带的 wasm 复制到 public/wasm，
// 让浏览器从本地加载，不依赖 CDN。
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const src = join(
  projectRoot,
  "node_modules",
  "@mediapipe",
  "tasks-vision",
  "wasm",
);
const dest = join(projectRoot, "public", "wasm");

if (!existsSync(src)) {
  console.warn("[copy-wasm] 找不到 MediaPipe wasm 目录，跳过：", src);
  process.exit(0);
}

mkdirSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true, force: true });
console.log("[copy-wasm] 已复制 wasm 到 public/wasm");
