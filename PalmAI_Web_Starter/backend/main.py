from pathlib import Path
import io
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, UnidentifiedImageError
from model import InvalidPalmImageError, load_model, predict_image

MODEL_PATH = Path(__file__).parent / "models" / "dwt_efficientnetb0_best.pth"
app = FastAPI(title="PalmAI API", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
model, model_error = load_model(MODEL_PATH)


@app.get("/api/health")
def health():
    return {
        "status": "ok" if model else "model_unavailable",
        "model_loaded": model is not None,
        "num_classes": 4,
        "device": "cpu",
        "error": model_error,
    }


@app.post("/api/predict")
async def predict(file: UploadFile = File(...)):
    if model is None:
        raise HTTPException(503, model_error or "Model belum tersedia")
    if file.content_type not in {"image/jpeg", "image/png", "image/jpg"}:
        raise HTTPException(415, "Gunakan gambar JPG, JPEG, atau PNG.")
    raw = await file.read()
    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(413, "Ukuran gambar maksimal 10 MB.")
    try:
        image = Image.open(io.BytesIO(raw)).convert("RGB")
    except (UnidentifiedImageError, OSError):
        raise HTTPException(400, "File tidak dapat dibaca sebagai gambar.")

    try:
        return predict_image(model, image)
    except InvalidPalmImageError as exc:
        raise HTTPException(400, str(exc))