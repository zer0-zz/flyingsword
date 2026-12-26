# 第三方代码、数据与许可证

本项目代码以 MIT License 发布（见仓库根目录 `LICENSE`）。下列第三方内容分别遵循各自的许可；其中数据目录 `data/hagridv2_gestures/` 按 HaGRID Public License 发布，不适用代码的 MIT 许可。

## 1. TheSwordArray（MIT License）

- 项目：青竹蜂云剑阵（The Sword Array）
- 项目地址：https://github.com/NicoleZ-code/TheSwordArray
- 参考仓库：https://github.com/65636/TheSwordArray
- 许可：MIT License
- 版权：Copyright (c) 2026 The Sword Array contributors

本项目的剑阵算法与视觉有参考上述项目，涉及：

- 游龙 / 护盾 / 莲花 / 大庚四种阵型的目标位置公式；
- 速度、到达行为、转向力限幅、分离力，以及相机自动缩放与剑阵中心跟随；
- `SwordAppearance`：青金剑体几何、绿色 / 金色 Shader、剑格与剑柄细节；
- `LotusFormation` / `LotusBlades` / `LotusHalo`：三层莲花剑轮、程序化金 / 玉法阵光晕与屏幕空间展开；
- 护盾阵型 1.5 倍尺寸与相机取景修正；
- 初始螺旋剑群、莲花展开动画，以及法阵 Shader、雷电线段与 Bloom 参数；
- `frontend/src/game/components/` 中的 R3F 组件结构参考。

当前仓库已将剑阵组件重构为 `frontend/src/game/components/` 下的 React Three Fiber 写法，并在参考基础上增加了本项目自己的手势交互与防抖、青竹剑 / 白玉剑双剑种、白蓝 Shader 与同心剑环、四类手势模型切换、关键点采集面板、FastAPI 推理服务和 Windows 桌面版等功能。

### MIT License 全文

MIT License

Copyright (c) 2026 The Sword Array contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## 2. MediaPipe（手部关键点）

- **MediaPipe Tasks Vision**（`@mediapipe/tasks-vision`，前端依赖 `^1.3.0`）：Apache-2.0
- **Hand Landmarker 模型文件**（`frontend/public/models/hand_landmarker.task`）：Apache-2.0
- 模型来源：MediaPipe 官方模型
  `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`
- 当前仓库中的模型文件通过 npm 包 `expo-vision-camera-v4-mediapipe@1.4.0` 的静态资源获取；
  该包装声明 MIT，模型本身为 Google MediaPipe 官方资产。
- 手部关键点由 MediaPipe 在浏览器本地提取，视频帧不会上传到服务端。

## 3. HaGRIDv2 手势数据集

- 数据集：HaGRIDv2 — HAnd Gesture Recognition Image Dataset
- 项目地址：https://github.com/hukenovs/hagrid
- 论文：
  - A. Nuzhdin, A. Nagaev, A. Sautin, A. Kapitanov, K. Kvanchiani.
    *HaGRIDv2: 1M Images for Static and Dynamic Hand Gesture Recognition*,
    arXiv:2412.01508, 2024.
  - A. Kapitanov, K. Kvanchiani, A. Nagaev, R. Kraynov, A. Makhliarchuk.
    *HaGRID — HAnd Gesture Recognition Image Dataset*. WACV 2024.
- 许可：**HaGRID Public License**（Public license with attribution and conditions
  reserved，一种 CC BY-SA 4.0 的变体）
- 许可全文：https://github.com/hukenovs/hagrid/blob/master/license/en_us.pdf
  （本仓库副本：`data/hagridv2_gestures/LICENSE_HaGRIDv2_en.pdf`）

本仓库的 `data/hagridv2_gestures/` 是 HaGRIDv2 的衍生数据集（Adapted Material）：
从官方 `annotations_with_landmarks` 标注中抽取四类手势的 21 点手部关键点，
并按官方 `user_id` 划分进行平衡抽样。修改内容、抽样参数与完整署名见
`data/hagridv2_gestures/NOTICE.md` 和 `data/hagridv2_gestures/manifest.json`。
本仓库不包含 HaGRIDv2 的原始图片、人脸或人口学元数据。该目录的数据按其自身
许可发布，不适用仓库代码的 MIT 许可。

`artifacts/` 中的 MLP、RBF-SVM 与 1D-CNN 模型文件由本项目脚本在上述子集上训练
生成，随仓库提供用于本地推理与复现实验。

## 4. 其他开源依赖

### 4.1 前端与桌面端

| 组件 | 用途 | 许可 |
|---|---|---|
| React / React DOM 19 | 前端界面 | MIT |
| Three.js 0.187 | 3D 渲染 | MIT |
| @react-three/fiber 9.5 | React 的 Three.js 绑定 | MIT |
| @react-three/postprocessing 3 | 后处理 React 封装 | MIT |
| postprocessing 6 | Bloom 等后处理效果 | MIT |
| Zustand 5 | 前端状态管理 | MIT |
| Vite 8 | 前端构建与开发服务器 | MIT |
| TypeScript | 类型检查 | Apache-2.0 |
| Electron 37 | Windows 桌面壳 | MIT |
| electron-builder 26 | NSIS 安装包构建 | MIT |
| PyInstaller 6 | 将 Python 后端打包为桌面资源；含 bootloader 例外 | GPL-2.0（含 bootloader 例外） |

### 4.2 后端与训练

| 组件 | 用途 | 许可 |
|---|---|---|
| FastAPI | 本地 HTTP / WebSocket 推理服务 | MIT |
| Uvicorn | ASGI 服务运行 | BSD-3-Clause |
| Pydantic | 请求数据校验 | MIT |
| websockets | WebSocket 协议实现 | BSD-3-Clause |
| PyTorch 2.x | MLP / 1D-CNN 训练与 TorchScript 推理 | BSD-3-Clause |
| scikit-learn 1.x | RBF-SVM 训练、评估与概率校准 | BSD-3-Clause |
| joblib | SVM 模型序列化 | BSD-3-Clause |

具体版本以 `frontend/package.json`、`frontend/package-lock.json`、
`desktop/package.json`、`desktop/package-lock.json` 和 `backend/requirements.txt` 为准；
各依赖的完整许可文本见其各自仓库或发布包。

## 5. 说明

- 本文件用于列明项目使用的第三方代码、模型与数据来源及许可，不修改各第三方内容
  自身的许可条款。
- 若后续新增依赖、模型或数据，请同步更新本文件及 README 中的“说明”部分。
