# flyingsword 前端

Vite + React + TypeScript 前端，当前实现摄像头预览和 MediaPipe 手部关键点实时叠加。

## 环境要求

- Node.js 20+（本项目在 Node 24 下开发）
- Chrome / Edge（摄像头和 WASM/GPU 支持较好）

## 安装与运行

```bash
npm install
npm run dev
```

打开 http://localhost:5173，点击"启动摄像头"，允许浏览器访问摄像头。

首次 `npm install` 会自动执行 `scripts/copy-wasm.mjs`，把 `@mediapipe/tasks-vision` 的 wasm 复制到 `public/wasm/`。

## MediaPipe 资源

- `public/models/hand_landmarker.task`：MediaPipe 官方 Hand Landmarker 模型（Apache-2.0）。
  - 官方地址：https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
  - 当前文件通过 npm 包 `expo-vision-camera-v4-mediapipe@1.4.0` 的静态资源获取（该包声明 MIT，模型本身为 Google MediaPipe 官方资产）。
- `public/wasm/`：由 `npm install` 自动生成，已在 `.gitignore` 中忽略，不要手动提交。

## 当前功能

- 摄像头预览（镜像显示）
- MediaPipe HandLandmarker 实时推理
- 21 个手部关键点 + 连接线绘制
- Three.js 3D 飞剑跟随食指指尖（平滑跟随、朝向运动方向）
- 旋转法阵、发光拖尾、捏合增亮、握拳收剑
- 规则手势提示（剑指 / 握拳 / 张掌 / 捏合，后续替换为训练模型）
- FPS、手部检测状态显示
- GPU 初始化失败时自动回退 CPU

## 调试钩子

浏览器控制台里可以检查 3D 场景状态，或注入一只假手做测试：

```js
window.__flyingsword.getState();

window.__flyingsword.setHand({
  present: true,
  tipX: 0.3,
  tipY: 0.4,
  centerX: 0.5,
  centerY: 0.5,
  gesture: "sword",
});

window.__flyingsword.setHand(null);
```

## 常见问题

| 现象 | 处理 |
|---|---|
| 提示无法访问摄像头 | 确认通过 localhost 访问；浏览器地址栏权限设为"允许" |
| 启动失败，提示模型 404 | 确认 `public/models/hand_landmarker.task` 存在（约 7.5MB） |
| 页面能开但没画面 | 换 Chrome/Edge；检查是否有其他程序占用摄像头 |
| `npm install` 很慢 | 可临时使用 `npm config set registry https://registry.npmmirror.com` |
| 公司/校园网无法访问 GitHub | 开启代理；Git 已配置 `http.sslBackend openssl` |

## 构建

```bash
npm run build
npm run preview
```
