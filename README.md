# flyingsword · 手势飞剑

《人工智能导论》课程大作业：用手势控制的 3D 飞剑小游戏。

摄像头画面在浏览器本地提取手部关键点，手势识别由后端模型完成，驱动剑阵、发射和战斗。项目目标是一个可演示的完整 AI 应用（前端 + 后端 + 自己训练和评估的模型）。

## 当前进度

- [x] 前端工程（Vite + React + TypeScript）
- [x] 摄像头预览 + MediaPipe 21 点手部关键点实时叠加
- [x] 3D 飞剑跟随食指指尖、法阵圆环、发光拖尾（规则版 MVP）
- [ ] 数据采集模式与手势数据集
- [ ] 手势分类模型训练（MLP / 1D-CNN / GRU）
- [ ] 后端推理服务与前后端联调
- [ ] 对比实验、失败案例分析、报告与演示视频

## 目录结构

```
flyingsword/
├── frontend/                 # Vite + React + TypeScript
│   ├── public/models/        # MediaPipe 手部模型（本地）
│   ├── scripts/copy-wasm.mjs # 安装时复制 MediaPipe wasm
│   └── src/App.tsx           # 摄像头 + 关键点叠加
├── backend/                  # 待建：FastAPI 推理服务与训练脚本
├── docs/                     # 待建：报告、图表
└── README.md
```

## 快速开始（前端）

```bash
cd frontend
npm install
npm run dev
```

打开终端提示的地址（默认 http://localhost:5173），点击"启动摄像头"并允许摄像头权限。

> 摄像头 API 要求 `localhost` 或 HTTPS；直接双击 `index.html` 不行。

## 技术栈

| 层 | 选型 |
|---|---|
| 前端 | Vite + React + TypeScript |
| 3D 渲染 | Three.js（程序化飞剑、法阵、拖尾） |
| 手部关键点 | MediaPipe Tasks Vision（HandLandmarker，本地 wasm + 模型） |
| 后端（计划） | FastAPI + WebSocket |
| 模型（计划） | PyTorch：MLP / 1D-CNN / GRU 对比 |

## 说明

- 摄像头画面只在浏览器本地处理，不上传；当前阶段只做关键点可视化。
- `hand_landmarker.task` 为 MediaPipe 官方模型（Apache-2.0），来源见 `frontend/README.md`。
- 课程要求的 AI 工具使用说明、成员贡献与数据许可信息将在最终报告附录中补全。
