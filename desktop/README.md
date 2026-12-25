# flyingsword 桌面版（Windows）

桌面版由两部分组成：

- **前端外壳**：Electron 窗口加载内置页面，保留摄像头、MediaPipe、Three.js 渲染。
- **本机后端**：PyInstaller 打包的 `flyingsword-backend.exe`，包含 FastAPI 推理服务和
  MLP / RBF-SVM / 1D-CNN 三个模型及前端静态页面。

启动 `flyingsword.exe` 后，Electron 会自动启动后端并等待 `/health` 就绪，然后在窗口中打开游戏；关闭窗口时自动结束后端进程，不需要手动开浏览器或命令行。

## 构建依赖

- Node.js 20+
- Python 3.13+，已安装 `backend/requirements.txt` 中的依赖
- `python -m pip install pyinstaller`

## 构建步骤

在仓库根目录先构建最新前端：

```powershell
npm --prefix frontend ci
npm --prefix frontend run build
```

然后在 `desktop/` 目录：

```powershell
cd desktop
npm install
npm run build:backend
npm run build          # 生成 NSIS 安装包：desktop/dist/*.exe
# 或仅生成免安装目录：npm run build:dir -> desktop/dist/win-unpacked/flyingsword.exe
```

`build:backend` 会生成 `desktop/backend-dist/flyingsword-backend/`；`npm run build` 会把它打包进 Electron 的 `resources/backend/`。

## 开发模式运行

不打包时可以直接用本机 Python 运行后端：

```powershell
cd desktop
npm start
```

此时 Electron 会调用 `python backend_entry.py` 启动后端。如果系统 Python 命令不是 `python`，可以设置环境变量 `FLYINGSWORD_PYTHON` 指向 Python 可执行文件。

## 输出位置

- 免安装目录：`desktop/dist/win-unpacked/flyingsword.exe`
- 安装包：`desktop/dist/flyingsword Setup 1.0.0.exe`（NSIS 生成后）
- 后端打包目录：`desktop/backend-dist/flyingsword-backend/`
