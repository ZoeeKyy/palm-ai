from pathlib import Path
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image
from torchvision import models, transforms

# Urutan harus sama persis dengan training di PalmAI_4Kelas_BukanSawit.ipynb:
# ['Belum_Masak', 'Masak', 'Terlalu_Masak', 'bukan_sawit']
CLASS_NAMES = ["Belum Masak", "Masak", "Terlalu Masak", "Bukan Sawit"]
PALM_CLASS_NAMES = CLASS_NAMES[:3]
INVALID_CLASS_NAME = "Bukan Sawit"
MIN_CONFIDENCE = 0.55  # ambang minimum keyakinan (55%)

MEAN = [0.485, 0.456, 0.406]
STD = [0.229, 0.224, 0.225]


class InvalidPalmImageError(ValueError):
    """Dilempar saat gambar bukan kelapa sawit atau keyakinan model terlalu rendah."""


class HaarDWT(nn.Module):
    def __init__(self):
        super().__init__()
        ll = torch.tensor([[1., 1.], [1., 1.]]) / 2
        lh = torch.tensor([[1., 1.], [-1., -1.]]) / 2
        hl = torch.tensor([[1., -1.], [1., -1.]]) / 2
        hh = torch.tensor([[1., -1.], [-1., 1.]]) / 2
        self.register_buffer("filt", torch.stack([ll, lh, hl, hh]).unsqueeze(1))

    def forward(self, x):
        b, c, h, w = x.shape
        y = F.conv2d(x.reshape(b * c, 1, h, w), self.filt.to(dtype=x.dtype), stride=2)
        return y.reshape(b, c * 4, h // 2, w // 2)


class DWT_EfficientNetB0(nn.Module):
    def __init__(self, n_out=4):
        super().__init__()
        backbone = models.efficientnet_b0(weights=None)
        self.features = backbone.features
        self.avgpool = backbone.avgpool
        self.dwt = HaarDWT()
        self.dwt_branch = nn.Sequential(
            nn.Conv2d(12, 32, 3, 2, 1, bias=False), nn.BatchNorm2d(32), nn.SiLU(inplace=True),
            nn.Conv2d(32, 64, 3, 2, 1, bias=False), nn.BatchNorm2d(64), nn.SiLU(inplace=True),
            nn.Conv2d(64, 128, 3, 2, 1, bias=False), nn.BatchNorm2d(128), nn.SiLU(inplace=True),
            nn.AdaptiveAvgPool2d(1), nn.Flatten()
        )
        self.rgb_pool = nn.AdaptiveAvgPool2d(1)
        self.classifier = nn.Sequential(nn.Dropout(0.3), nn.Linear(1280 + 128, n_out))
        self.register_buffer("rgb_mean", torch.tensor(MEAN).view(1, 3, 1, 1))
        self.register_buffer("rgb_std", torch.tensor(STD).view(1, 3, 1, 1))

    def forward(self, x):
        rgb = (x * self.rgb_std + self.rgb_mean).clamp(0, 1)
        rgb_features = self.rgb_pool(self.features(x)).flatten(1)
        dwt_features = self.dwt_branch(self.dwt(rgb))
        return self.classifier(torch.cat([rgb_features, dwt_features], dim=1))


transform = transforms.Compose([
    transforms.Resize((224, 224)),
    transforms.ToTensor(),
    transforms.Normalize(MEAN, STD)
])


def load_model(path: Path):
    if not path.exists():
        return None, f"Checkpoint tidak ditemukan: {path}"
    model = DWT_EfficientNetB0(n_out=len(CLASS_NAMES))
    try:
        state = torch.load(path, map_location="cpu", weights_only=True)
        model.load_state_dict(state, strict=True)
        model.eval()
        return model, None
    except Exception as exc:
        return None, f"Checkpoint gagal dimuat: {exc}"


def predict_image(model, image: Image.Image):
    tensor = transform(image).unsqueeze(0)
    with torch.inference_mode():
        probs = torch.softmax(model(tensor), dim=1)[0].cpu().tolist()

    best = max(range(len(probs)), key=probs.__getitem__)
    best_name = CLASS_NAMES[best]
    best_conf = probs[best]

    # Tolak jika terdeteksi bukan_sawit atau keyakinan model terlalu rendah
    if best_name == INVALID_CLASS_NAME:
        raise InvalidPalmImageError(
            "Gambar tidak valid. Objek tidak terdeteksi sebagai tandan buah kelapa sawit (TBS)."
        )
    if best_conf < MIN_CONFIDENCE:
        raise InvalidPalmImageError(
            f"Gambar tidak valid atau kurang jelas (keyakinan hanya {best_conf * 100:.1f}%). "
            "Pastikan foto menampilkan tandan buah kelapa sawit (TBS) dengan jelas."
        )

    # Kembalikan hanya 3 kelas kematangan sawit agar tampilan frontend tetap rapi
    return {
        "prediction": best_name,
        "confidence": round(best_conf * 100, 2),
        "probabilities": [
            {"class_name": n, "percentage": round(p * 100, 2)}
            for n, p in zip(PALM_CLASS_NAMES, probs[:3])
        ],
    }