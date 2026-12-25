$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $MyInvocation.MyCommand.Path)

python -m PyInstaller `
  --noconfirm `
  --clean `
  --onedir `
  --name flyingsword-backend `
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
