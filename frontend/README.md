# flyingsword 前端

Vite + React + TypeScript 前端：MediaPipe 手势识别 + Three.js 四象剑阵。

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

- 深色星域场景：2000 颗星空点、200 个灵气粒子、线性雾
- **500 柄飞剑（桌面）/ 300 柄（移动端）**
- **青金飞剑 Shader**（来自修改版 TheSwordArray）：
  - 程序化剑体几何：剑刃截面、剑格、剑柄、剑首、上翘护手
  - 玉绿色剑刃 + 金色刃缘 + 随时间闪动的金色灵光
  - 单个 `InstancedMesh` 渲染剑群
- **四种剑阵**，左上角按钮或手势切换：
  - 游龙：轨迹历史 + 正弦扰动 + 分离力
  - 护盾：斐波那契球壳，1.5 倍尺寸
  - 莲花：三层剑轮 + 程序化金/玉法阵光晕 + 屏幕空间展开（简化版过渡）
  - 大庚：主剑 + 十层反向旋转圆柱剑阵 + 金色法阵 + 雷电
- 速度/转向/分离力物理：到达行为、转向力限幅、与前一把剑的分离
- 相机自动缩放并跟随剑阵中心；莲花模式固定取景
- 手势 0.25 秒防抖切换：剑指→游龙，握拳→护盾，张掌→莲花，结印→大庚
- 底部居中显示当前剑阵名
- UnrealBloom 泛光（为当前渲染管线调校为强度 0.5 / 半径 0.4 / 阈值 0.2）
- 摄像头缩成右下角小窗，可拖动（拖动标题栏）
- 摄像头预览（镜像显示）+ 21 个关键点叠加
- MediaPipe HandLandmarker 实时推理
- MLP 实时识别与置信度显示，支持切换本地规则。开发服务器将 `/ws/gesture` 转发至本机 8000 端口，后端启动方法见[项目说明](../README.md)。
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

`getState()` 会返回 `formation`（`dragon` / `shield` / `lotus` / `dageng`）、`swords`（桌面 500 / 移动 300）、`frames`、`elapsed`、`center`、`first`、`last` 等。

后台标签页里动画可能被浏览器暂停，可以手动推进帧来测试：

```js
window.__flyingsword.advance(180); // 批量推进 180 帧，只渲染一次
window.__flyingsword.step(1 / 60); // 推进一帧并渲染
window.__flyingsword.project(1.5, 0.3, 0); // 世界坐标 → NDC
```

## 常见问题

| 现象 | 处理 |
|---|---|
| 提示无法访问摄像头 | 确认通过 localhost 访问；浏览器地址栏权限设为"允许" |
| 启动失败，提示模型 404 | 确认 `public/models/hand_landmarker.task` 存在（约 7.5MB） |
| 页面能开但没画面 | 换 Chrome/Edge；检查是否有其他程序占用摄像头 |
| `npm install` 很慢 | 可临时使用 `npm config set registry https://registry.npmmirror.com` |
| 公司/校园网无法访问 GitHub | 开启代理；Git 已配置 `http.sslBackend openssl` |

## 第三方代码

剑阵算法与视觉实现参考/移植自：

- **TheSwordArray（原版）** — https://github.com/NicoleZ-code/TheSwordArray
- **TheSwordArray（修改版）** — https://github.com/65636/TheSwordArray

两者均为 MIT License, Copyright (c) 2026 The Sword Array contributors。
许可证全文见仓库根目录 `THIRD_PARTY_NOTICES.md`。

## 构建

```bash
npm run build
npm run preview
```
