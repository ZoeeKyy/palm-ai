# PalmAI Web Starter

Website dark-green untuk klasifikasi kematangan sawit menggunakan HTML/CSS/JavaScript, FastAPI, dan PyTorch.

## 1. Letakkan checkpoint
Salin `dwt_efficientnetb0_best.pth` yang sudah dimiliki ke `backend/models/dwt_efficientnetb0_best.pth`.

## 2. Jalankan backend (PowerShell)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn main:app --reload
```
API: `http://127.0.0.1:8000` | Dokumentasi: `http://127.0.0.1:8000/docs`

## 3. Jalankan frontend
Buka terminal baru:
```powershell
cd frontend
python -m http.server 5500
```
Buka `http://127.0.0.1:5500`.

Arsitektur model dan normalisasi di `backend/model.py` mengikuti kode inferensi PalmAI yang sebelumnya digunakan. Checkpoint dimuat dengan `strict=True` agar ketidakcocokan terdeteksi.
