$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Python = if ($env:FLYINGSWORD_PYTHON) { $env:FLYINGSWORD_PYTHON } else { "python" }

& $Python -m PyInstaller `
  --noconfirm `
  --clean `
  --onedir `
  --name flyingsword-backend `
  --icon build/icon.ico `
  --distpath backend-dist `
  --workpath backend-build `
  --specpath . `
  --paths .. `
  --hidden-import scripts.train_gesture_mlp `
  --hidden-import joblib `
  --hidden-import sklearn.svm `
  --copy-metadata scikit-learn `
  --add-data "../frontend/dist;frontend/dist" `
  --add-data "../artifacts;artifacts" `
  backend_entry.py
