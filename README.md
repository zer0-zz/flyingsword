# flyingsword · 手势飞剑

《人工智能导论》课程大作业：用手势控制的 3D 飞剑小游戏。

摄像头画面在浏览器本地提取手部关键点，手势识别驱动四象剑阵。项目目标是一个可演示的完整 AI 应用（前端 + 后端 + 自己训练和评估的模型）。

## 当前进度

- [x] 前端工程（Vite + React + TypeScript）
- [x] 摄像头预览 + MediaPipe 21 点手部关键点实时叠加
- [x] 500 柄飞剑（桌面）/ 300（移动端），双剑种（青竹剑 / 白玉剑），四象剑阵：游龙 / 护盾 / 莲花 / 大庚
- [x] 莲花剑轮 / 白玉放射剑阵 + 程序化法阵光晕；护盾 1.5 倍；速度/转向/分离力物理；相机自动缩放
- [x] 星空/灵气粒子、大庚法阵与雷电、Bloom 泛光
- [x] 手势 0.25 秒防抖切换剑阵（剑指 / 握拳 / 张掌 / 结印），也可点击左上角手动切换
- [x] 全屏沉浸式界面、手势示例面板、可折叠数据采集面板
- [x] 数据采集模式（CapturePanel：录制 21 点关键点片段并按标签导出 JSON）
- [x] 手势数据集：HaGRIDv2 四类 21 点关键点子集（11200 条，按受试者划分，见 `data/hagridv2_gestures/`）
- [x] 四类手势模型训练：MLP、RBF-SVM、1D-CNN
- [x] 对比实验：MLP / RBF-SVM / 1D-CNN 与规则基线统一测试（`artifacts/gesture_comparison/metrics.json`）
- [x] FastAPI 推理服务与前后端联调
- [x] Windows 桌面版（Electron + PyInstaller，版本 1.1.0）
- [x] 失败案例分析与报告图表整理（`docs/failure_analysis.md`、`docs/figures/`、`docs/data/analysis_summary.json`）
- [x] 项目报告 PDF（`docs/flyingsword_report.pdf`，正文 5 页 + 附录 2 页，含封面）
- [x] 项目报告和讲解视频在在线教学平台提交

## 手势数据集

训练数据位于 [`data/hagridv2_gestures/`](data/hagridv2_gestures/README.md)，是从
**HaGRIDv2** 官方 `annotations_with_landmarks` 中抽取的四类平衡子集：

| 项目标签 | 中文 | 使用的 HaGRIDv2 源标签 |
|---|---|---|
| `sword` | 剑指 | `peace`、`peace_inverted`、`two_up`、`two_up_inverted` |
| `fist` | 握拳 | `fist` |
| `palm` | 张掌 | `palm`、`stop`、`stop_inverted` |
| `rock` | 结印 | `rock` |

- **11200 条**：train 8000 / val 1600 / test 1600，每类在每个 split 内严格平衡；
  使用 HaGRIDv2 官方的按受试者（`user_id`）划分，三个 split 无人员重叠。
- 每条样本只有一帧 21×2 的 MediaPipe 关键点、标签、来源图片 ID 和匿名 `user_id`；
  **不含原图、人脸或人口学元数据**。
- 这是公开数据集的静态图像标注，**不是连续视频序列**；帧级训练、滑窗防抖和
  序列增强建议见[数据卡片](data/hagridv2_gestures/README.md)。
- 需要真实连续帧时，前端已提供 [CapturePanel](frontend/src/CapturePanel.tsx) 采集模式：
  录制 21 点（x/y/z）关键点片段并导出 JSON；本数据集本身仍是 HaGRIDv2 静态帧。
- 许可：HaGRID Public License（CC BY-SA 4.0 的变体），署名与引用见
  [`NOTICE.md`](data/hagridv2_gestures/NOTICE.md)。本仓库不包含 HaGRIDv2 原始图片。
- 重新生成：`python scripts/build_hagrid_gesture_dataset.py`（脚本会通过 HTTP Range
  只读取需要的类别标注，不下载图片）。

## 目录结构

```
flyingsword/
├── frontend/                 # Vite + React + TypeScript
│   ├── public/models/        # MediaPipe 手部模型（本地）
│   ├── scripts/copy-wasm.mjs # 安装时复制 MediaPipe wasm
│   ├── src/App.tsx           # 摄像头 + 关键点 + 界面
│   ├── src/CapturePanel.tsx  # 数据采集模式：录制/导出关键点片段
│   └── src/game/components/  # TheSwordArray 四象剑阵组件（Scene / SwordSwarm / LotusFormation 等）
├── data/
│   └── hagridv2_gestures/    # HaGRIDv2 四类手势关键点子集、许可与数据卡片
├── scripts/                  # 数据集构建、训练与评估
├── artifacts/gesture_mlp/    # TorchScript 模型与评估结果
├── artifacts/gesture_comparison/ # MLP、SVM、CNN 和规则基线统一测试结果
├── backend/                  # FastAPI 本地推理服务
├── desktop/                  # Electron 桌面版与 PyInstaller 后端打包脚本
├── docs/                     # 项目报告 PDF、失败案例分析、图表、演示视频稿与生成脚本
└── README.md
```

## 本地运行（Windows PowerShell）

在仓库根目录使用 Python 3.13 和 Node.js 24。首次安装和构建运行以下命令。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
```

训练并比较 MLP、RBF-SVM 和 1D-CNN。

```powershell
.\.venv\Scripts\python.exe scripts/train_gesture_comparison.py
```

SVM 参数和 CNN 轮次根据验证集宏平均 F1 选择。评估报告及可复用模型保存在
`artifacts/gesture_comparison/`，最终测试集仅用于报告，不参与选参。

如果缺少 `artifacts/gesture_mlp/gesture_mlp.pt`，先运行
`.\.venv\Scripts\python.exe scripts/train_gesture_mlp.py`。
用 `.\.venv\Scripts\python.exe scripts/evaluate_gesture_mlp.py` 复核测试集。

启动游戏和推理服务。

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

打开 http://127.0.0.1:8000/ 后，可从识别模式菜单选择 MLP、RBF-SVM、1D-CNN
或本地规则。前三种模型由 FastAPI 提供。保持双指剑指、握拳、张掌或结印
0.25 秒即可切阵。模型置信度低于 80% 时保持当前剑阵。模型只训练了这四类，
其他动作可能被高置信度误判。
服务断线时自动使用规则并每 2 秒重连。按 Ctrl+C 停止服务。

`GET /health` 检查服务状态。`/ws/gesture?model=mlp` 接收包含 `landmarks` 的 JSON，
将 `model` 设为 `mlp`、`svm` 或 `cnn` 即可指定模型。
坐标值为未镜像的 21 对图像坐标 `[x,y]`，返回 `gesture` 和 `confidence`。
归一化已包含在模型中。重新训练后重启服务，修改前端后重新构建。

## 前端开发

```bash
cd frontend
npm install
npm run dev
```

打开终端提示的地址（默认 http://localhost:5173），点击"启动摄像头"并允许摄像头权限。

> 摄像头 API 要求 `localhost` 或 HTTPS；直接双击 `index.html` 不行。

启动后可在页面下方的手势采集面板填写匿名编号、选择标签，录制并导出 21 点关键点片段。

## 桌面版（Windows）

仓库还提供基于 Electron + PyInstaller 的 Windows 桌面版，打包后的 `.exe` 会内置 FastAPI 后端、三个模型和前端页面，不需要手动启动浏览器或命令行服务。

```powershell
cd desktop
npm install
npm run build:backend   # PyInstaller 打包 backend/ 与模型、前端静态文件
npm run build           # electron-builder 生成 NSIS 安装包
```

输出：

- 免安装目录：`desktop/dist/win-unpacked/flyingsword.exe`
- 安装包：`desktop/dist/flyingsword Setup 1.1.0.exe`

详细说明见 [`desktop/README.md`](desktop/README.md)。

## 技术栈

| 层 | 选型 |
|---|---|
| 前端 | Vite + React + TypeScript |
| 3D 渲染 | Three.js + React Three Fiber + 后处理（postprocessing Bloom） |
| 手部关键点 | MediaPipe Tasks Vision（HandLandmarker，本地 wasm + 模型） |
| 手势数据 | HaGRIDv2 官方 21 点手部关键点标注（四类子集，见 `data/`） |
| 后端 | FastAPI + WebSocket |
| 模型 | MLP、1D-CNN（PyTorch，导出为 TorchScript）+ RBF-SVM（scikit-learn） |

## 说明

- 摄像头画面只在浏览器本地处理，不上传；剑阵渲染也在浏览器本地完成。
- `hand_landmarker.task` 为 MediaPipe 官方模型（Apache-2.0），来源见 `frontend/README.md`。
- 剑阵算法与视觉有参考 **TheSwordArray**（MIT License），详见 `THIRD_PARTY_NOTICES.md`。
- `data/hagridv2_gestures/` 是 HaGRIDv2 的衍生关键点子集，按 HaGRID Public License 发布，详见其 [数据卡片](data/hagridv2_gestures/README.md)、[NOTICE.md](data/hagridv2_gestures/NOTICE.md) 和 [许可原文](data/hagridv2_gestures/LICENSE_HaGRIDv2_en.pdf)。
- 课程要求的 AI 工具使用说明、成员贡献与数据许可信息已整理在项目报告附录中。
