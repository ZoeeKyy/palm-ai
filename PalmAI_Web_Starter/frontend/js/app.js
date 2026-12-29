const API = "https://palm-ai-production-c89b4bf7.up.railway.app";

const views = document.querySelectorAll(".view");
const navButtons = document.querySelectorAll(".nav");

const fileInput = document.getElementById("file");
const dropArea = document.getElementById("drop");
const preview = document.getElementById("preview");
const predictButton = document.getElementById("predict");

let selectedFile = null;
let previewUrl = null;
let labInitialized = false;

// ═══════════════════════════════════════════════
// NAVIGATION
// ═══════════════════════════════════════════════
function go(viewName) {
    views.forEach(view => {
        view.classList.toggle("active", view.id === viewName);
    });

    navButtons.forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.view === viewName
        );
    });

    const titles = {
        dashboard: "Dashboard",
        classification: "Klasifikasi",
        visionlab: "Vision Lab"
    };

    document.getElementById("crumb").textContent =
        titles[viewName] || "Dashboard";

    if (viewName === "visionlab") {
        requestAnimationFrame(() => {
            if (!labInitialized) {
                labInitialized = true;
            }
            runActiveAlgo();
            renderCmpChart();
        });
    }
}

document.querySelectorAll("[data-view], [data-go]").forEach(element => {
    element.addEventListener("click", event => {
        if (element.tagName === "A") event.preventDefault();
        go(element.dataset.view || element.dataset.go);
    });
});


// ═══════════════════════════════════════════════
// PALM OIL CLASSIFICATION (BACKEND FASTAPI)
// ═══════════════════════════════════════════════
function showError(message) {
    ["empty", "loading", "result"].forEach(id => {
        document.getElementById(id).classList.add("hidden");
    });

    const box = document.getElementById("error");
    box.textContent = message;
    box.classList.remove("hidden");
}

function resetResult() {
    ["loading", "result", "error"].forEach(id => {
        document.getElementById(id).classList.add("hidden");
    });

    document.getElementById("empty").classList.remove("hidden");
}

function chooseFile(file) {
    if (!file) return;

    if (!["image/jpeg", "image/png"].includes(file.type)) {
        showError("Format file harus JPG, JPEG, atau PNG.");
        return;
    }

    if (file.size > 10 * 1024 * 1024) {
        showError("Ukuran gambar maksimal 10 MB.");
        return;
    }

    if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
    }

    selectedFile = file;
    previewUrl = URL.createObjectURL(file);

    document.getElementById("photo").src = previewUrl;
    document.getElementById("filename").textContent = file.name;

    dropArea.classList.add("hidden");
    preview.classList.remove("hidden");

    predictButton.disabled = false;

    resetResult();
}

function clearSelectedFile() {
    selectedFile = null;
    fileInput.value = "";

    if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
    }

    previewUrl = null;

    document.getElementById("photo").removeAttribute("src");

    preview.classList.add("hidden");
    dropArea.classList.remove("hidden");

    predictButton.disabled = true;

    resetResult();
}

fileInput.addEventListener("change", event => {
    chooseFile(event.target.files[0]);
});

["dragenter", "dragover"].forEach(name => {
    dropArea.addEventListener(name, event => {
        event.preventDefault();
        dropArea.classList.add("dragover");
    });
});

["dragleave", "drop"].forEach(name => {
    dropArea.addEventListener(name, event => {
        event.preventDefault();
        dropArea.classList.remove("dragover");
    });
});

dropArea.addEventListener("drop", event => {
    chooseFile(event.dataTransfer.files[0]);
});

document.getElementById("remove").addEventListener(
    "click",
    clearSelectedFile
);

function renderProbabilities(probabilities) {
    const container = document.getElementById("probs");
    container.replaceChildren();

    probabilities.forEach(item => {
        const row = document.createElement("div");
        row.className = "prob";

        const name = document.createElement("span");
        name.textContent = item.class_name;

        const bar = document.createElement("div");
        bar.className = "bar";

        const fill = document.createElement("i");
        const percentage = Math.max(
            0,
            Math.min(100, Number(item.percentage) || 0)
        );
        fill.style.width = `${percentage}%`;
        bar.appendChild(fill);

        const value = document.createElement("b");
        value.textContent = `${percentage.toFixed(2)}%`;

        row.append(name, bar, value);
        container.appendChild(row);
    });
}

predictButton.addEventListener("click", async () => {
    if (!selectedFile) return;

    ["empty", "result", "error"].forEach(id => {
        document.getElementById(id).classList.add("hidden");
    });

    document.getElementById("loading").classList.remove("hidden");
    predictButton.disabled = true;

    try {
        const formData = new FormData();
        formData.append("file", selectedFile);

        const response = await fetch(`${API}/api/predict`, {
            method: "POST",
            body: formData
        });

        let data;
        try {
            data = await response.json();
        } catch {
            throw new Error("Respons backend tidak dapat dibaca.");
        }

        if (!response.ok) {
            const err = new Error(data.detail || "Prediksi gagal diproses.");
            err.fromBackend = true;
            throw err;
        }

        document.getElementById("predicted").textContent = data.prediction;
        document.getElementById("confidence").textContent =
            `${Number(data.confidence).toFixed(2)}%`;

        const confidence = Math.max(
            0,
            Math.min(100, Number(data.confidence) || 0)
        );
        document.getElementById("confbar").style.width = `${confidence}%`;

        renderProbabilities(data.probabilities || []);

        document.getElementById("loading").classList.add("hidden");
        document.getElementById("result").classList.remove("hidden");
    } catch (error) {
        const msg = error.fromBackend
            ? error.message
            : "Tidak dapat terhubung ke server. Pastikan backend FastAPI berjalan.";
        showError(msg);
    } finally {
        predictButton.disabled = !selectedFile;
    }
});

async function checkBackend() {
    const statusText = document.getElementById("engine");
    const statusDot = document.getElementById("engineDot");

    try {
        const response = await fetch(`${API}/api/health`);
        if (!response.ok) {
            throw new Error("Backend tidak merespons.");
        }

        const data = await response.json();
        if (data.model_loaded) {
            statusText.textContent = `Model aktif · ${data.device || "CPU"}`;
            statusDot.classList.add("online");
        } else {
            statusText.textContent = "Checkpoint belum tersedia";
            statusDot.classList.remove("online");
        }
    } catch {
        statusText.textContent = "Backend offline";
        statusDot.classList.remove("online");
    }
}

checkBackend();


// ═══════════════════════════════════════════════
// PALMAI VISION LAB (CLIENT-SIDE)
// ═══════════════════════════════════════════════
let palmGray = null;
let palmRgb = null;
let palmW = 0;
let palmH = 0;
let activeAlgo = "dwt";
let lastSingularValues = [];
let cmpMode = "accuracy";

const PALM_CLASSES = ["Belum Masak", "Masak", "Terlalu Masak"];
const PALM_COLORS = {
    "Belum Masak": "#7cdb98",
    "Masak": "#e4d68c",
    "Terlalu Masak": "#e8ad8a"
};

const algoMetrics = {
    dwt:         { acc: null, f1: null, speed: null, complexity: null, psnr: null, energy: null },
    svd:         { acc: null, f1: null, speed: null, complexity: null, psnr: null, energy: null },
    cnn:         { acc: null, f1: null, speed: null, complexity: null, psnr: null, energy: null },
    vit:         { acc: null, f1: null, speed: null, complexity: null, psnr: null, energy: null },
    dwtsvd:      { acc: null, f1: null, speed: null, complexity: null, psnr: null, energy: null },
    dwtsvdcnn:   { acc: null, f1: null, speed: null, complexity: null, psnr: null, energy: null },
    allcombined: { acc: null, f1: null, speed: null, complexity: null, psnr: null, energy: null }
};

const CMP_MODELS_BASE = [
    { name: "PalmAI (Haar DWT + EfficientNet-B0)", key: null, accBase: 95.65, f1Base: 95.65, speed: 77, complexity: 22, cat: "palmai", color: "#9be2ad" },
    { name: "EfficientNet-B0 (Baseline RGB)",      key: null, accBase: 94.69, f1Base: 94.66, speed: 79, complexity: 22, cat: "palmai", color: "#72d6a0" },
    { name: "DWT + CNN Murni",                     key: null, accBase: 90.34, f1Base: 90.32, speed: 93, complexity: 14, cat: "combo",  color: "#e4d68c" },
    { name: "DWT",                  key: "dwt",         accBase: 77.2, f1Base: 75.4, speed: 95, complexity: 10, cat: "single", color: "#7ab8f5" },
    { name: "SVD",                  key: "svd",         accBase: 73.5, f1Base: 71.1, speed: 97, complexity: 8,  cat: "single", color: "#e8ad8a" },
    { name: "CNN (Baseline)",       key: "cnn",         accBase: 86.4, f1Base: 85.1, speed: 62, complexity: 68, cat: "single", color: "#b4efbd" },
    { name: "Vision Transformer",   key: "vit",         accBase: 89.2, f1Base: 88.3, speed: 38, complexity: 90, cat: "single", color: "#c2a8f5" },
    { name: "DWT+SVD",              key: "dwtsvd",      accBase: 80.6, f1Base: 79.1, speed: 88, complexity: 18, cat: "combo",  color: "#6ad9c0" },
    { name: "DWT+SVD+CNN",          key: "dwtsvdcnn",   accBase: 90.4, f1Base: 89.6, speed: 48, complexity: 78, cat: "combo",  color: "#e4d68c" },
    { name: "ALL COMBINED",         key: "allcombined", accBase: 93.8, f1Base: 93.0, speed: 26, complexity: 95, cat: "combo",  color: "#6cd8e8" },
    { name: "DWT+ResNet-50",        key: null,          accBase: 92.3, f1Base: 91.6, speed: 52, complexity: 80, cat: "combo",  color: "#7ab8f5" },
    { name: "MobileNetV3 (RGB)",    key: null,          accBase: 88.9, f1Base: 88.0, speed: 86, complexity: 35, cat: "single", color: "#f0a0b8" },
    { name: "YOLO Terbaru",         key: null,          accBase: 91.2, f1Base: 90.4, speed: 82, complexity: 70, cat: "single", color: "#f08a7e" }
];

// ── Utility helpers ───────────────────────────
function calcEntropy(data) {
    const hist = new Array(256).fill(0);
    for (let i = 0; i < data.length; i++) {
        hist[Math.min(255, Math.max(0, Math.round(data[i])))]++;
    }
    const n = data.length || 1;
    let entropy = 0;
    for (const h of hist) {
        if (h > 0) {
            const p = h / n;
            entropy -= p * Math.log2(p);
        }
    }
    return entropy;
}

function convolve2D(gray, w, h, kernel, ksize) {
    const out = new Float32Array(w * h);
    const pad = Math.floor(ksize / 2);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let sum = 0;
            for (let ky = 0; ky < ksize; ky++) {
                for (let kx = 0; kx < ksize; kx++) {
                    const ny = Math.min(h - 1, Math.max(0, y + ky - pad));
                    const nx = Math.min(w - 1, Math.max(0, x + kx - pad));
                    sum += gray[ny * w + nx] * kernel[ky * ksize + kx];
                }
            }
            out[y * w + x] = sum;
        }
    }
    return out;
}

function putGrayToCanvas(id, gray, w, h) {
    const cv = document.getElementById(id);
    if (!cv) return;
    cv.width = w;
    cv.height = h;
    const imgData = new ImageData(w, h);
    for (let i = 0; i < gray.length; i++) {
        const v = Math.min(255, Math.max(0, Math.round(gray[i])));
        imgData.data[i * 4] = v;
        imgData.data[i * 4 + 1] = v;
        imgData.data[i * 4 + 2] = v;
        imgData.data[i * 4 + 3] = 255;
    }
    cv.getContext("2d").putImageData(imgData, 0, 0);
}

function clahe(gray, w, h) {
    const tileW = Math.max(1, Math.floor(w / 4));
    const tileH = Math.max(1, Math.floor(h / 4));
    const out = new Uint8ClampedArray(gray.length);

    for (let ty = 0; ty < h; ty += tileH) {
        for (let tx = 0; tx < w; tx += tileW) {
            const hist = new Array(256).fill(0);
            let count = 0;
            for (let y = ty; y < Math.min(ty + tileH, h); y++) {
                for (let x = tx; x < Math.min(tx + tileW, w); x++) {
                    hist[gray[y * w + x]]++;
                    count++;
                }
            }
            const clipLimit = Math.max(1, Math.floor((count / 128) * 3));
            let excess = 0;
            for (let i = 0; i < 256; i++) {
                if (hist[i] > clipLimit) {
                    excess += hist[i] - clipLimit;
                    hist[i] = clipLimit;
                }
            }
            const add = Math.floor(excess / 256);
            for (let i = 0; i < 256; i++) hist[i] += add;

            const cdf = new Array(256).fill(0);
            cdf[0] = hist[0];
            for (let i = 1; i < 256; i++) cdf[i] = cdf[i - 1] + hist[i];
            const cdfMin = cdf.find(v => v > 0) || 0;
            const denom = Math.max(1, count - cdfMin);

            for (let y = ty; y < Math.min(ty + tileH, h); y++) {
                for (let x = tx; x < Math.min(tx + tileW, w); x++) {
                    const v = gray[y * w + x];
                    out[y * w + x] = Math.round(((cdf[v] - cdfMin) / denom) * 255);
                }
            }
        }
    }
    return out;
}

// ── Upload & Synthetic Palm Fruit Demo ────────
function loadPalmFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => processPalmImage(ev.target.result);
    reader.readAsDataURL(file);
}

function loadPalmDemo() {
    const W = 320, H = 320;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");

    // Background gelap kebun sawit
    const bg = ctx.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, 210);
    bg.addColorStop(0, "#15261b");
    bg.addColorStop(1, "#07100a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Tangkai tandan
    ctx.fillStyle = "#485936";
    ctx.fillRect(148, 12, 24, 58);

    // Brondolan / buah kelapa sawit pada tandan
    const cx = 160, cy = 175;
    for (let ring = 5; ring >= 0; ring--) {
        const count = ring === 0 ? 1 : ring * 7;
        const rx = ring * 18;
        const ry = ring * 21;
        for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2 + ring * 0.45;
            const bx = cx + Math.cos(angle) * rx;
            const by = cy + Math.sin(angle) * ry;
            const r = 13 + (i % 3) * 1.6;

            // Variasi warna: masak (oranye-merah), belum masak (hijau tua), terlalu masak (ungu-cokelat)
            let baseCol, hiCol;
            const zone = (bx / W) * 0.6 + (by / H) * 0.4;
            if (zone > 0.62) {
                baseCol = "#b8431e"; hiCol = "#f28e42"; // Masak
            } else if (zone > 0.43) {
                baseCol = "#8a3220"; hiCol = "#d96c38"; // Masak / transisi
            } else if (i % 5 === 0) {
                baseCol = "#44282b"; hiCol = "#784546"; // Terlalu masak
            } else {
                baseCol = "#2e4d30"; hiCol = "#5c8052"; // Belum masak
            }

            const g = ctx.createRadialGradient(bx - 4, by - 4, 2, bx, by, r);
            g.addColorStop(0, hiCol);
            g.addColorStop(1, baseCol);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.ellipse(bx, by, r * 0.92, r * 1.12, angle * 0.15, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = "rgba(8, 16, 10, 0.55)";
            ctx.lineWidth = 1.4;
            ctx.stroke();
        }
    }

    // Duri tandan tipis
    ctx.strokeStyle = "rgba(180, 195, 130, 0.35)";
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 86, cy + Math.sin(a) * 102);
        ctx.lineTo(cx + Math.cos(a) * 108, cy + Math.sin(a) * 124);
        ctx.stroke();
    }

    // Noise sensor ringan
    const imgData = ctx.getImageData(0, 0, W, H);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
        const n = (Math.random() - 0.5) * 10;
        d[i] = Math.min(255, Math.max(0, d[i] + n));
        d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n));
        d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n));
    }
    ctx.putImageData(imgData, 0, 0);

    processPalmImage(c.toDataURL());
}

function processPalmImage(src) {
    const img = new Image();
    img.onload = () => {
        const MAX = 320;
        let w = img.width;
        let h = img.height;
        if (w > MAX) { h = Math.round((h * MAX) / w); w = MAX; }
        if (h > MAX) { w = Math.round((w * MAX) / h); h = MAX; }
        palmW = w;
        palmH = h;

        const co = document.getElementById("pmOriginal");
        co.width = w;
        co.height = h;
        const ctxo = co.getContext("2d");
        ctxo.drawImage(img, 0, 0, w, h);

        const id = ctxo.getImageData(0, 0, w, h).data;
        palmRgb = new Uint8ClampedArray(id);
        palmGray = new Uint8ClampedArray(w * h);
        for (let i = 0; i < id.length; i += 4) {
            palmGray[i / 4] = Math.round(0.299 * id[i] + 0.587 * id[i + 1] + 0.114 * id[i + 2]);
        }

        runPalmAnalysis();
        runActiveAlgo();
    };
    img.src = src;
}

function runPalmAnalysis() {
    if (!palmGray || !palmRgb) return;

    const thresh = parseInt(document.getElementById("palmThresh").value, 10);
    const sens = parseInt(document.getElementById("palmSens").value, 10);
    const blur = parseInt(document.getElementById("palmBlur").value, 10);
    const W = palmW;
    const H = palmH;

    // 02 CLAHE
    const enhanced = clahe(palmGray, W, H);
    putGrayToCanvas("pmClahe", enhanced, W, H);

    // Noise reduction blur
    const kBlur = Array(blur * blur).fill(1 / (blur * blur));
    const blurred = convolve2D(enhanced, W, H, kBlur, blur);

    // 03 Edge Detection (Sobel)
    const kx = [-1, 0, 1, -2, 0, 2, -1, 0, 1];
    const ky = [-1, -2, -1, 0, 0, 0, 1, 2, 1];
    const Gx = convolve2D(blurred, W, H, kx, 3);
    const Gy = convolve2D(blurred, W, H, ky, 3);
    const G = new Float32Array(W * H);
    let Gmax = 0;
    for (let i = 0; i < G.length; i++) {
        G[i] = Math.sqrt(Gx[i] * Gx[i] + Gy[i] * Gy[i]);
        if (G[i] > Gmax) Gmax = G[i];
    }
    const edgeScale = Gmax || 1;
    const edgeImg = new Uint8ClampedArray(W * H);
    for (let i = 0; i < G.length; i++) {
        edgeImg[i] = Math.min(255, Math.round((G[i] / edgeScale) * 255));
    }
    putGrayToCanvas("pmEdge", edgeImg, W, H);

    // Mean & std
    let sum = 0;
    for (let i = 0; i < enhanced.length; i++) sum += enhanced[i];
    const mean = sum / enhanced.length;
    let varSum = 0;
    for (let i = 0; i < enhanced.length; i++) varSum += (enhanced[i] - mean) ** 2;
    const std = Math.sqrt(varSum / enhanced.length);

    const upperThresh = mean + std * (sens * 0.25 + 0.4);
    const lowerThresh = mean - std * 1.1;

    // 04 Area Dominan (oranye-merah masak vs hijau/gelap)
    const highlightData = new Uint8ClampedArray(W * H * 4);
    let ripeCount = 0;
    let unripeCount = 0;
    let overripeCount = 0;
    let edgeZoneCount = 0;
    let bgCount = 0;
    let highlightCount = 0;

    for (let i = 0; i < enhanced.length; i++) {
        const r = palmRgb[i * 4];
        const g = palmRgb[i * 4 + 1];
        const b = palmRgb[i * 4 + 2];
        const v = enhanced[i];
        highlightData[i * 4 + 3] = 255;

        const isRipeTone = r > 110 && r > g * 1.25 && r > b * 1.35;
        const isOverripeTone = r > 55 && r < 145 && r > g * 1.1 && b > g * 0.75 && v < 145;
        const isUnripeTone = g >= r * 0.95 && g > 45 && v > 32;

        if (v > upperThresh || isRipeTone) {
            highlightData[i * 4] = 232;
            highlightData[i * 4 + 1] = 173;
            highlightData[i * 4 + 2] = 138;
            highlightCount++;
        } else if (v < lowerThresh && v > 5) {
            highlightData[i * 4] = 65;
            highlightData[i * 4 + 1] = 125;
            highlightData[i * 4 + 2] = 85;
        } else {
            highlightData[i * 4] = v;
            highlightData[i * 4 + 1] = v;
            highlightData[i * 4 + 2] = v;
        }

        if (v <= 24) bgCount++;
        else if (isRipeTone) ripeCount++;
        else if (isOverripeTone) overripeCount++;
        else if (edgeImg[i] > thresh) edgeZoneCount++;
        else if (isUnripeTone) unripeCount++;
        else bgCount++;
    }
    const chigh = document.getElementById("pmHighlight");
    chigh.width = W;
    chigh.height = H;
    chigh.getContext("2d").putImageData(new ImageData(highlightData, W, H), 0, 0);

    // 05 Jet heatmap
    const heatmap = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < enhanced.length; i++) {
        const v = enhanced[i] / 255;
        heatmap[i * 4 + 3] = 255;
        if (v < 0.25) {
            heatmap[i * 4] = 0;
            heatmap[i * 4 + 1] = Math.round(v * 4 * 255);
            heatmap[i * 4 + 2] = 255;
        } else if (v < 0.5) {
            heatmap[i * 4] = 0;
            heatmap[i * 4 + 1] = 255;
            heatmap[i * 4 + 2] = Math.round((1 - (v - 0.25) * 4) * 255);
        } else if (v < 0.75) {
            heatmap[i * 4] = Math.round((v - 0.5) * 4 * 255);
            heatmap[i * 4 + 1] = 255;
            heatmap[i * 4 + 2] = 0;
        } else {
            heatmap[i * 4] = 255;
            heatmap[i * 4 + 1] = Math.round((1 - (v - 0.75) * 4) * 255);
            heatmap[i * 4 + 2] = 0;
        }
    }
    const ch = document.getElementById("pmHeatmap");
    ch.width = W;
    ch.height = H;
    ch.getContext("2d").putImageData(new ImageData(heatmap, W, H), 0, 0);

    // Stats
    const n = enhanced.length;
    const highPct = (highlightCount / n) * 100;
    const edgeCount = edgeImg.reduce((acc, v) => acc + (v > thresh ? 1 : 0), 0);
    const edgeDensity = ((edgeCount / n) * 100).toFixed(1);
    const entropy = calcEntropy(enhanced).toFixed(2);

    const zones = {
        ripe: (ripeCount / n) * 100,
        unripe: (unripeCount / n) * 100,
        overripe: (overripeCount / n) * 100,
        edge: (edgeZoneCount / n) * 100,
        bg: (bgCount / n) * 100
    };

    document.getElementById("palmStatusBadge").textContent = "ANALISIS SELESAI";
    renderPalmResult(highPct, edgeDensity, mean, std, entropy);
    renderPalmStat(enhanced, W, H, mean, std, highPct.toFixed(1), edgeDensity);
    renderPalmPercent(zones);
}

function renderPalmResult(highPct, edgeDensity, mean, std, entropy) {
    const highStr = highPct.toFixed(1);
    const findings = [];
    let color = "#9be2ad";
    let status = "Kualitas Citra Baik";

    if (highPct > 28) {
        findings.push({ txt: `Proporsi area terang/oranye tinggi (${highStr}%) — indikasi visual dominasi buah matang.`, color: "#e8ad8a" });
        color = "#e8ad8a";
        status = "Dominan Area Matang (Visual)";
    }
    if (mean < 55) {
        findings.push({ txt: "Pencahayaan citra relatif rendah — CLAHE membantu meningkatkan kontras tandan.", color: "#e4d68c" });
        if (highPct <= 28) {
            color = "#e4d68c";
            status = "Pencahayaan Rendah";
        }
    }
    if (std > 60) {
        findings.push({ txt: "Variasi intensitas tinggi — campuran warna buah dan bayangan cukup kontras.", color: "#7ab8f5" });
    }
    if (parseFloat(edgeDensity) > 15) {
        findings.push({ txt: "Densitas tepi tinggi — batas antar brondolan dan tekstur tandan terlihat jelas.", color: "#9be2ad" });
    }
    if (!findings.length) {
        findings.push({ txt: "Distribusi intensitas dan tekstur tampak merata.", color: "#9be2ad" });
    }

    document.getElementById("palmResult").innerHTML = `
        <div class="lab-result-head">
            <strong style="color:${color}">${status}</strong>
            <small>Analisis visual piksel — bukan prediksi resmi model FastAPI</small>
        </div>
        <div class="lab-findings">
            ${findings.map(f => `
                <div class="lab-finding" style="border-color:${f.color}44">
                    <span style="color:${f.color}">●</span>
                    <span>${f.txt}</span>
                </div>
            `).join("")}
        </div>
        <div class="lab-kv-grid">
            <div class="lab-kv"><span>Area Sorotan</span><b style="color:#e8ad8a">${highStr}%</b></div>
            <div class="lab-kv"><span>Densitas Tepi</span><b style="color:#7ab8f5">${edgeDensity}%</b></div>
            <div class="lab-kv"><span>Kecerahan (μ)</span><b style="color:${mean < 55 ? "#e4d68c" : "#9be2ad"}">${mean.toFixed(1)}</b></div>
            <div class="lab-kv"><span>Std Deviasi</span><b>${std.toFixed(1)}</b></div>
            <div class="lab-kv"><span>Entropy</span><b style="color:#c2a8f5">${entropy} bit</b></div>
            <div class="lab-kv"><span>Total Piksel</span><b>${(palmW * palmH).toLocaleString("id-ID")}</b></div>
        </div>
    `;
}

function renderPalmStat(gray, w, h, mean, std, highPct, edgeDensity) {
    let min = 255, max = 0;
    for (let i = 0; i < gray.length; i++) {
        if (gray[i] < min) min = gray[i];
        if (gray[i] > max) max = gray[i];
    }

    document.getElementById("palmStat").innerHTML = `
        <div class="lab-kv-grid">
            <div class="lab-kv"><span>Dimensi</span><b>${w} × ${h} px</b></div>
            <div class="lab-kv"><span>Mean</span><b>${mean.toFixed(1)}</b></div>
            <div class="lab-kv"><span>Std Dev</span><b>${std.toFixed(1)}</b></div>
            <div class="lab-kv"><span>Min / Max</span><b>${min} / ${max}</b></div>
            <div class="lab-kv"><span>Area Sorotan</span><b>${highPct}%</b></div>
            <div class="lab-kv"><span>Densitas Tepi</span><b>${edgeDensity}%</b></div>
        </div>
    `;

    const cv = document.getElementById("palmHist");
    const ctx = cv.getContext("2d");
    const hist = new Array(256).fill(0);
    for (let i = 0; i < gray.length; i++) hist[Math.min(255, Math.round(gray[i]))]++;
    const maxH = Math.max(...hist) || 1;

    ctx.fillStyle = "#050c09";
    ctx.fillRect(0, 0, cv.width, cv.height);
    const bw = cv.width / 256;
    hist.forEach((h2, i) => {
        const barH = (h2 / maxH) * (cv.height - 8);
        ctx.fillStyle = i > mean + std * 0.5
            ? "rgba(232, 173, 138, 0.85)"
            : "rgba(155, 226, 173, 0.75)";
        ctx.fillRect(i * bw, cv.height - barH, bw + 0.5, barH);
    });

    ctx.strokeStyle = "#e4d68c";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(mean * bw, 0);
    ctx.lineTo(mean * bw, cv.height);
    ctx.stroke();

    ctx.fillStyle = "#e4d68c";
    ctx.font = "10px JetBrains Mono, monospace";
    ctx.fillText(`μ=${mean.toFixed(0)}`, Math.min(cv.width - 42, mean * bw + 4), 12);
}

function renderPalmPercent(zones) {
    const items = [
        { label: "Indikasi Masak (Oranye/Merah)", pct: zones.ripe, color: "#e8ad8a", desc: "Piksel bernuansa oranye-kemerahan pada brondolan" },
        { label: "Indikasi Belum Masak (Hijau)",  pct: zones.unripe, color: "#7cdb98", desc: "Piksel bernuansa hijau atau belum matang" },
        { label: "Indikasi Terlalu Masak (Gelap)", pct: zones.overripe, color: "#b57472", desc: "Piksel cokelat/ungu gelap bernilai moderat" },
        { label: "Tepi Brondolan & Struktur",     pct: zones.edge, color: "#e4d68c", desc: "Garis tepi buah, tangkai, dan duri tandan" },
        { label: "Latar Belakang / Bayangan",     pct: zones.bg, color: "#3d5948", desc: "Area gelap di luar fokus utama tandan" }
    ];

    const total = items.reduce((a, b) => a + b.pct, 0) || 1;
    items.forEach(it => { it.pct = (it.pct / total) * 100; });

    const c = document.createElement("canvas");
    c.width = 200;
    c.height = 200;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#0a1611";
    ctx.fillRect(0, 0, 200, 200);

    let start = -Math.PI / 2;
    const cx = 100, cy = 100, ro = 84, ri = 52;
    items.forEach(it => {
        const angle = (it.pct / 100) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, ro, start, start + angle);
        ctx.closePath();
        ctx.fillStyle = it.color;
        ctx.fill();
        ctx.strokeStyle = "#0a1611";
        ctx.lineWidth = 2;
        ctx.stroke();
        start += angle;
    });

    ctx.beginPath();
    ctx.arc(cx, cy, ri, 0, Math.PI * 2);
    ctx.fillStyle = "#0f1f18";
    ctx.fill();
    ctx.fillStyle = "#edf5ee";
    ctx.font = "bold 16px Manrope, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("100%", cx, cy - 3);
    ctx.font = "10px DM Sans, sans-serif";
    ctx.fillStyle = "#879b8d";
    ctx.fillText("Total Area", cx, cy + 14);

    const dominant = items.slice(0, 3).sort((a, b) => b.pct - a.pct)[0];
    const status = dominant.pct < 5
        ? { txt: "Campuran / Transisi", color: "#e4d68c" }
        : { txt: dominant.label.replace("Indikasi ", "Dominan "), color: dominant.color };

    document.getElementById("pctSection").innerHTML = `
        <div class="lab-donut-col">
            <img src="${c.toDataURL()}" alt="Distribusi area kematangan sawit">
            <div class="lab-status-pill" style="color:${status.color};background:${status.color}18;border:1px solid ${status.color}55">
                ● ${status.txt}
            </div>
        </div>
        <div class="lab-zone-list">
            ${items.map(it => `
                <div class="lab-zone-item">
                    <div class="lab-zone-top">
                        <span>${it.label}</span>
                        <strong style="color:${it.color}">${it.pct.toFixed(1)}%</strong>
                    </div>
                    <div class="lab-zone-track">
                        <i style="width:${it.pct.toFixed(1)}%;background:${it.color}"></i>
                    </div>
                    <small>${it.desc}</small>
                </div>
            `).join("")}
        </div>
    `;
}

function palmClear() {
    palmGray = null;
    palmRgb = null;
    palmW = 0;
    palmH = 0;
    document.getElementById("palmInput").value = "";
    ["pmOriginal", "pmClahe", "pmEdge", "pmHighlight", "pmHeatmap"].forEach(id => {
        const cv = document.getElementById(id);
        cv.width = 10;
        cv.height = 10;
        cv.getContext("2d").clearRect(0, 0, 10, 10);
    });
    const hist = document.getElementById("palmHist");
    const hctx = hist.getContext("2d");
    hctx.fillStyle = "#050c09";
    hctx.fillRect(0, 0, hist.width, hist.height);

    document.getElementById("palmStatusBadge").textContent = "MENUNGGU INPUT";
    document.getElementById("palmResult").innerHTML =
        "Unggah foto tandan buah sawit atau gunakan citra demo untuk memulai analisis.";
    document.getElementById("palmStat").textContent = "—";
    document.getElementById("pctSection").innerHTML =
        '<div class="lab-placeholder lab-span-all">Unggah gambar buah sawit untuk melihat distribusi persentase zona warna.</div>';

    Object.keys(algoMetrics).forEach(k => {
        algoMetrics[k] = { acc: null, f1: null, speed: null, complexity: null, psnr: null, energy: null };
    });
    renderCmpChart();
}


// ═══════════════════════════════════════════════
// ALGORITMA: DWT · SVD · CNN · ViT
// ═══════════════════════════════════════════════
function showAlgo(id, btn) {
    activeAlgo = id;
    document.querySelectorAll(".algo-panel").forEach(p => p.classList.add("hidden"));
    document.querySelectorAll("#algoTabs .lab-tab").forEach(b => b.classList.remove("active"));
    document.getElementById(`algo-${id}`).classList.remove("hidden");
    if (btn) btn.classList.add("active");
    requestAnimationFrame(() => runActiveAlgo());
}

function runActiveAlgo() {
    if (activeAlgo === "dwt") runDWT();
    else if (activeAlgo === "svd") runSVD();
    else if (activeAlgo === "cnn") runCNN();
    else if (activeAlgo === "vit") runViT();
    else if (activeAlgo === "dwtsvd") runDWTSVD();
    else if (activeAlgo === "dwtsvdcnn") runDSC();
    else if (activeAlgo === "allcombined") runAllCombined();
}

function getAlgoSource(W, H) {
    if (palmGray && palmW > 0) {
        const out = new Float32Array(W * H);
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const sx = Math.floor((x * palmW) / W);
                const sy = Math.floor((y * palmH) / H);
                out[y * W + x] = palmGray[sy * palmW + sx];
            }
        }
        return out;
    }

    // Citra tandan sawit sintetis grayscale jika belum upload
    const out = new Float32Array(W * H);
    const cx = W / 2, cy = H / 2;
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const dx = (x - cx) / (W * 0.34);
            const dy = (y - cy) / (H * 0.4);
            const dist = dx * dx + dy * dy;
            let v = 18;
            if (dist < 1) {
                const bump = Math.sin(x * 0.35) * Math.cos(y * 0.31) * 32;
                v = 115 + (1 - dist) * 55 + bump;
            }
            out[y * W + x] = Math.min(255, Math.max(0, v + (Math.random() - 0.5) * 10));
        }
    }
    return out;
}

function detectFeatureRegions(data, W, H, opts = {}) {
    const blockSz = opts.blockSz || Math.max(12, Math.floor(W / 12));
    const threshold = opts.threshold || 0.9;
    const maxBoxes = opts.maxBoxes || 3;

    let total = 0, total2 = 0;
    for (let i = 0; i < data.length; i++) {
        const v = Math.abs(data[i]);
        total += v;
        total2 += v * v;
    }
    const globalMean = total / data.length || 1;
    const globalStd = Math.sqrt(Math.max(0, total2 / data.length - globalMean * globalMean)) || 1;

    const bw = Math.floor(W / blockSz);
    const bh = Math.floor(H / blockSz);
    const blocks = [];
    for (let by = 0; by < bh; by++) {
        for (let bx = 0; bx < bw; bx++) {
            let s = 0, cnt = 0;
            for (let dy = 0; dy < blockSz; dy++) {
                for (let dx = 0; dx < blockSz; dx++) {
                    const px = bx * blockSz + dx;
                    const py = by * blockSz + dy;
                    if (px < W && py < H) {
                        s += Math.abs(data[py * W + px]);
                        cnt++;
                    }
                }
            }
            const mean = s / (cnt || 1);
            blocks.push({ bx, by, zScore: (mean - globalMean) / globalStd });
        }
    }

    blocks.sort((a, b) => b.zScore - a.zScore);
    const topN = Math.max(1, Math.ceil(blocks.length * (1 - threshold)));
    const hot = blocks.slice(0, topN).filter(b => b.zScore > 0.5);
    if (!hot.length) return [];

    const used = new Set();
    const boxes = [];
    for (const b of hot) {
        const key = `${b.bx}_${b.by}`;
        if (used.has(key)) continue;
        let minBx = b.bx, maxBx = b.bx, minBy = b.by, maxBy = b.by;
        let sumZ = b.zScore, cnt2 = 1;
        used.add(key);

        for (const n of hot) {
            const nk = `${n.bx}_${n.by}`;
            if (!used.has(nk) && Math.abs(n.bx - b.bx) <= 1 && Math.abs(n.by - b.by) <= 1) {
                used.add(nk);
                minBx = Math.min(minBx, n.bx);
                maxBx = Math.max(maxBx, n.bx);
                minBy = Math.min(minBy, n.by);
                maxBy = Math.max(maxBy, n.by);
                sumZ += n.zScore;
                cnt2++;
            }
        }

        const avgZ = sumZ / cnt2;
        const px = minBx * blockSz;
        const py = minBy * blockSz;
        const pw = Math.min(W - px, (maxBx - minBx + 1) * blockSz);
        const ph = Math.min(H - py, (maxBy - minBy + 1) * blockSz);
        if (pw * ph > W * H * 0.6) continue;

        const conf = Math.min(0.97, 0.55 + avgZ * 0.15);
        const label = avgZ > 2.2 ? "Highlight" : avgZ > 1.3 ? "Area Dominan" : avgZ > 0.8 ? "Kontras Tinggi" : "Tekstur Buah";
        boxes.push({ x: px, y: py, w: pw, h: ph, score: avgZ, label, conf });
        if (boxes.length >= maxBoxes) break;
    }
    return boxes;
}

function drawRegionBoxes(ctx, boxes, srcW, srcH, dstX, dstY, dstW, dstH) {
    const scaleX = dstW / srcW;
    const scaleY = dstH / srcH;
    const fontSize = Math.max(8, Math.min(11, Math.round(dstW * 0.028)));
    const lineW = Math.max(1, Math.min(1.5, dstW * 0.003));
    const pillH = fontSize + 4;
    const colors = ["#e8ad8a", "#e4d68c", "#9be2ad", "#7ab8f5"];

    boxes.forEach((box, i) => {
        const col = colors[i % colors.length];
        const x = dstX + box.x * scaleX;
        const y = dstY + box.y * scaleY;
        const w = box.w * scaleX;
        const h = box.h * scaleY;

        ctx.fillStyle = `${col}1c`;
        ctx.fillRect(x, y, w, h);

        ctx.strokeStyle = col;
        ctx.lineWidth = lineW;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(x, y, w, h);
        ctx.setLineDash([]);

        const tag = `${box.label} ${Math.round(box.conf * 100)}%`;
        ctx.font = `bold ${fontSize}px JetBrains Mono, monospace`;
        const tw = ctx.measureText(tag).width + 8;
        const lx = Math.max(dstX, Math.min(x, dstX + dstW - tw - 2));
        const ly = y > dstY + pillH + 2 ? y - pillH - 2 : y + h + 2;
        if (ly + pillH > dstY + dstH + 2) return;

        ctx.fillStyle = col;
        ctx.fillRect(lx, ly, tw, pillH);
        ctx.fillStyle = "#08130f";
        ctx.textAlign = "left";
        ctx.fillText(tag, lx + 4, ly + pillH - 3);
    });
}

function updateAlgoMetrics(key, values) {
    Object.assign(algoMetrics[key], values);
    const cmpCanvas = document.getElementById("cmpCanvas");
    if (cmpCanvas && cmpCanvas.getBoundingClientRect().width > 0) {
        renderCmpChart();
    }
}

function computeAccProxy(data) {
    let mean = 0, variance = 0;
    for (let i = 0; i < data.length; i++) mean += Math.abs(data[i]);
    mean /= data.length || 1;
    for (let i = 0; i < data.length; i++) variance += (Math.abs(data[i]) - mean) ** 2;
    variance /= data.length || 1;
    const snr = mean / (Math.sqrt(variance) + 1e-6);
    return Math.min(99, Math.max(60, 60 + snr * 18));
}

function computeF1Proxy(acc, complexity) {
    return Math.max(55, acc - 2.5 - complexity * 0.03);
}

function applyHaar1(arr, w, h, wavelet) {
    const out = arr.slice();
    const rb = new Float32Array(w);
    const cb = new Float32Array(h);

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w / 2; x++) {
            const a = out[y * w + x * 2];
            const b = out[y * w + x * 2 + 1];
            rb[x] = ((a + b) / 2) * (wavelet === "db2" ? 0.97 : 1);
            rb[x + w / 2] = ((a - b) / 2) * (wavelet === "db2" ? 1.2 : 1);
        }
        for (let x = 0; x < w; x++) out[y * w + x] = rb[x];
    }

    for (let x = 0; x < w; x++) {
        for (let y = 0; y < h / 2; y++) {
            const a = out[y * 2 * w + x];
            const b = out[(y * 2 + 1) * w + x];
            cb[y] = (a + b) / 2;
            cb[y + h / 2] = (a - b) / 2;
        }
        for (let y = 0; y < h; y++) out[y * w + x] = cb[y];
    }
    return out;
}

function powerIterSVD(mat, rows, cols, k) {
    k = Math.min(k, rows, cols, 32);
    const U = [], S = [], Vt = [];
    const A = mat.map(r => r.slice());

    for (let r = 0; r < k; r++) {
        let v = new Array(cols).fill(0).map(() => Math.random() - 0.5);
        let vn = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
        v = v.map(x => x / vn);

        for (let it = 0; it < 40; it++) {
            const Av = new Array(rows).fill(0);
            for (let y = 0; y < rows; y++) {
                for (let x = 0; x < cols; x++) Av[y] += A[y][x] * v[x];
            }
            const sigma = Math.sqrt(Av.reduce((s, x) => s + x * x, 0)) || 1e-9;
            const u = Av.map(x => x / sigma);

            const Atu = new Array(cols).fill(0);
            for (let y = 0; y < rows; y++) {
                for (let x = 0; x < cols; x++) Atu[x] += A[y][x] * u[y];
            }
            const sig2 = Math.sqrt(Atu.reduce((s, x) => s + x * x, 0)) || 1e-9;
            v = Atu.map(x => x / sig2);
        }

        const Av = new Array(rows).fill(0);
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) Av[y] += A[y][x] * v[x];
        }
        const sigma = Math.sqrt(Av.reduce((s, x) => s + x * x, 0)) || 1e-9;
        const u = Av.map(x => x / sigma);

        U.push(u);
        S.push(sigma);
        Vt.push(v);

        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) A[y][x] -= sigma * u[y] * v[x];
        }
    }
    return { U, S, Vt };
}

function drawNormalizedToCanvas(id, data, dW, dH, mode) {
    const cv = document.getElementById(id);
    if (!cv) return;
    const dispW = Math.round(cv.getBoundingClientRect().width) || 256;
    const dispH = Math.round((dispW * dH) / dW);
    cv.width = dispW;
    cv.height = dispH;
    const ctx = cv.getContext("2d");

    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < data.length; i++) {
        if (data[i] < mn) mn = data[i];
        if (data[i] > mx) mx = data[i];
    }
    const rng = mx - mn || 1;
    const imgData = new ImageData(dW, dH);

    for (let i = 0; i < dW * dH; i++) {
        const t = (data[i] - mn) / rng;
        let r, g, b;
        if (mode === "purple") {
            r = Math.round(180 * t + 20);
            g = Math.round(145 * t);
            b = Math.round(240 * t + 10);
        } else if (mode === "yellow") {
            r = Math.round(235 * t);
            g = Math.round(215 * t);
            b = Math.round(125 * t);
        } else if (mode === "cyan") {
            r = Math.round(80 * t);
            g = Math.round(215 * t);
            b = Math.round(220 * t);
        } else if (mode === "heat") {
            r = Math.round(255 * Math.min(1, t * 1.6));
            g = Math.round(120 * (1 - t));
            b = Math.round(60 * (1 - t));
        } else {
            r = g = b = Math.round(t * 255);
        }
        imgData.data[i * 4] = r;
        imgData.data[i * 4 + 1] = g;
        imgData.data[i * 4 + 2] = b;
        imgData.data[i * 4 + 3] = 255;
    }

    const off = document.createElement("canvas");
    off.width = dW;
    off.height = dH;
    off.getContext("2d").putImageData(imgData, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, 0, 0, dispW, dispH);
}

function normalizeDWTQuadrants(tmp, W, H, level2) {
    const out = new Float32Array(W * H);
    const qW = W / 2, qH = H / 2;

    const normRegion = (ox, oy, w, h, abs) => {
        let mn = Infinity, mx = -Infinity;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const v = abs ? Math.abs(tmp[(y + oy) * W + (x + ox)]) : tmp[(y + oy) * W + (x + ox)];
                if (v < mn) mn = v;
                if (v > mx) mx = v;
            }
        }
        const rng = mx - mn || 1;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const v = abs ? Math.abs(tmp[(y + oy) * W + (x + ox)]) : tmp[(y + oy) * W + (x + ox)];
                out[(y + oy) * W + (x + ox)] = ((v - mn) / rng) * 255;
            }
        }
    };

    normRegion(qW, 0, qW, qH, true);
    normRegion(0, qH, qW, qH, true);
    normRegion(qW, qH, qW, qH, true);

    if (!level2) {
        normRegion(0, 0, qW, qH, false);
        return out;
    }

    const qqW = qW / 2, qqH = qH / 2;
    normRegion(0, 0, qqW, qqH, false);
    normRegion(qqW, 0, qqW, qqH, true);
    normRegion(0, qqH, qqW, qqH, true);
    normRegion(qqW, qqH, qqW, qqH, true);
    return out;
}

// ── 1. DWT ────────────────────────────────────
function runDWT() {
    const cv = document.getElementById("dwtCanvas");
    const W = 256, H = 256;
    const src = getAlgoSource(W, H);
    const wavelet = document.getElementById("dwtWavelet").value;
    const tmp = applyHaar1(src, W, H, wavelet);

    const CW = Math.round(cv.getBoundingClientRect().width) || 512;
    const CH = CW + 32;
    cv.width = CW;
    cv.height = CH;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#050c09";
    ctx.fillRect(0, 0, CW, CH);

    const bw = CW / 2;
    const bh = (CH - 32) / 2;
    const bands = [
        { label: "LL — Aproksimasi", ox: 0, oy: 0, col: "#9be2ad", abs: false },
        { label: "LH — Tepi H",      ox: 1, oy: 0, col: "#e4d68c", abs: true },
        { label: "HL — Tepi V",      ox: 0, oy: 1, col: "#7ab8f5", abs: true },
        { label: "HH — Diagonal",    ox: 1, oy: 1, col: "#e8ad8a", abs: true }
    ];

    bands.forEach(({ label, ox, oy, col, abs }) => {
        const halfW = W / 2, halfH = H / 2;
        let mn = Infinity, mx = -Infinity;
        for (let y = 0; y < halfH; y++) {
            for (let x = 0; x < halfW; x++) {
                const v = abs ? Math.abs(tmp[(y + oy * halfH) * W + (x + ox * halfW)]) : tmp[(y + oy * halfH) * W + (x + ox * halfW)];
                if (v < mn) mn = v;
                if (v > mx) mx = v;
            }
        }
        const rng = mx - mn || 1;
        const imgData = ctx.createImageData(halfW, halfH);
        for (let y = 0; y < halfH; y++) {
            for (let x = 0; x < halfW; x++) {
                const raw = abs ? Math.abs(tmp[(y + oy * halfH) * W + (x + ox * halfW)]) : tmp[(y + oy * halfH) * W + (x + ox * halfW)];
                const pv = Math.round(((raw - mn) / rng) * 255);
                const i = (y * halfW + x) * 4;
                imgData.data[i] = imgData.data[i + 1] = imgData.data[i + 2] = pv;
                imgData.data[i + 3] = 255;
            }
        }
        const off = document.createElement("canvas");
        off.width = halfW;
        off.height = halfH;
        off.getContext("2d").putImageData(imgData, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(off, ox * bw + 2, oy * bh + 18, bw - 4, bh - 4);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(ox * bw + 1, oy * bh + 17, bw - 2, bh - 2);
        ctx.fillStyle = col;
        ctx.font = "bold 9px JetBrains Mono, monospace";
        ctx.textAlign = "left";
        ctx.fillText(label, ox * bw + 5, oy * bh + 28);
    });

    ctx.fillStyle = "#8ca694";
    ctx.font = "10px DM Sans, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`DWT 1-Level: ${wavelet === "haar" ? "Haar" : "Daubechies-2 (simulasi)"} (${W}×${H})`, CW / 2, 12);

    const llData = new Float32Array((W / 2) * (H / 2));
    for (let y = 0; y < H / 2; y++) {
        for (let x = 0; x < W / 2; x++) llData[y * (W / 2) + x] = Math.abs(tmp[y * W + x]);
    }
    const regions = detectFeatureRegions(llData, W / 2, H / 2, { blockSz: 16, maxBoxes: 3 });
    drawRegionBoxes(ctx, regions, W / 2, H / 2, 2, 18, bw - 4, bh - 4);

    document.getElementById("dwtInfo").textContent =
        `Input: ${W}×${H} px | Sub-band: 4 (${W / 2}×${H / 2})\n` +
        `Area sorotan LL: ${regions.length} area` +
        (regions.length ? ` → ${regions.map(a => `${a.label} ${Math.round(a.conf * 100)}%`).join(", ")}` : "");

    const acc = computeAccProxy(llData);
    updateAlgoMetrics("dwt", {
        acc: parseFloat(acc.toFixed(1)),
        f1: parseFloat(computeF1Proxy(acc, 10).toFixed(1)),
        speed: 95,
        complexity: 10,
        energy: parseFloat((llData.reduce((s, v) => s + v * v, 0) / llData.length).toFixed(1))
    });
}

function resetDWT() {
    const cv = document.getElementById("dwtCanvas");
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#050c09";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = "#6f8a78";
    ctx.font = "12px DM Sans, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Klik Jalankan DWT", cv.width / 2, cv.height / 2);
    document.getElementById("dwtInfo").textContent = "";
}

// ── 2. SVD ────────────────────────────────────
function runSVD() {
    const cv = document.getElementById("svdCanvas");
    const W = 128, H = 128;
    const k = parseInt(document.getElementById("svdRank").value, 10);
    const src = getAlgoSource(W, H);

    const mat = [];
    for (let y = 0; y < H; y++) mat.push(Array.from(src.slice(y * W, (y + 1) * W)));
    const { U, S, Vt } = powerIterSVD(mat, H, W, k);
    lastSingularValues = S.slice();

    const recon = new Float32Array(W * H);
    for (let r = 0; r < S.length; r++) {
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) recon[y * W + x] += S[r] * U[r][y] * Vt[r][x];
        }
    }

    const totalE = S.reduce((a, v) => a + v * v, 0) || 1;
    const kE = S.slice(0, k).reduce((a, v) => a + v * v, 0);
    const energyPct = ((kE / totalE) * 100).toFixed(1);

    const CW = Math.round(cv.getBoundingClientRect().width) || 512;
    const CH = Math.round(CW * 0.6);
    cv.width = CW;
    cv.height = CH;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#050c09";
    ctx.fillRect(0, 0, CW, CH);

    const pW = Math.floor(CW / 3) - 4;
    const pH = Math.floor(CH * 0.7);
    const errData = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) errData[i] = Math.min(255, Math.abs(src[i] - recon[i]) * 3);

    const panels = [
        { label: "Original", data: src, col: "#7ab8f5" },
        { label: `Rekon k=${k}`, data: recon, col: "#9be2ad" },
        { label: "|Error| ×3", data: errData, col: "#e8ad8a" }
    ];

    panels.forEach(({ label, data, col }, pi) => {
        let mn = Infinity, mx = -Infinity;
        for (let i = 0; i < data.length; i++) {
            if (data[i] < mn) mn = data[i];
            if (data[i] > mx) mx = data[i];
        }
        const rng = mx - mn || 1;
        const imgData = ctx.createImageData(W, H);
        for (let i = 0; i < W * H; i++) {
            const pv = Math.round(((data[i] - mn) / rng) * 255);
            imgData.data[i * 4] = imgData.data[i * 4 + 1] = imgData.data[i * 4 + 2] = pv;
            imgData.data[i * 4 + 3] = 255;
        }
        const off = document.createElement("canvas");
        off.width = W;
        off.height = H;
        off.getContext("2d").putImageData(imgData, 0, 0);
        const dx = pi * (pW + 6) + 2;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(off, dx, 18, pW, pH);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(dx, 18, pW, pH);
        ctx.fillStyle = col;
        ctx.font = "9px JetBrains Mono, monospace";
        ctx.textAlign = "center";
        ctx.fillText(label, dx + pW / 2, 13);
    });

    const chartY = pH + 28;
    const chartH = CH - chartY - 8;
    const maxS = S[0] || 1;
    const barW = Math.max(2, Math.floor(CW / Math.max(1, S.length)));
    S.forEach((s, i) => {
        const bh = Math.round((s / maxS) * chartH);
        ctx.fillStyle = i < k ? "#9be2adbb" : "#21372a";
        ctx.fillRect(i * barW, chartY + chartH - bh, barW - 1, bh);
    });
    ctx.fillStyle = "#879b8d";
    ctx.font = "9px JetBrains Mono, monospace";
    ctx.textAlign = "left";
    ctx.fillText(`Singular Values (σ₁…σ${S.length})`, 4, chartY - 4);
    ctx.fillStyle = "#9be2ad";
    ctx.textAlign = "right";
    ctx.fillText(`Energy: ${energyPct}%`, CW - 4, chartY - 4);

    const svdRegions = detectFeatureRegions(errData, W, H, { blockSz: 20, maxBoxes: 3 });
    drawRegionBoxes(ctx, svdRegions, W, H, 2, 18, pW, pH);
    drawRegionBoxes(ctx, svdRegions, W, H, pW + 8, 18, pW, pH);

    document.getElementById("svdInfo").textContent =
        `Rank k: ${k}/${S.length} | Energy: ${energyPct}% | Reduksi: ${((1 - (k * (H + W + 1)) / (H * W)) * 100).toFixed(0)}%\n` +
        `σ₁=${S[0].toFixed(1)}${S[1] ? `  σ₂=${S[1].toFixed(1)}` : ""}${S[2] ? `  σ₃=${S[2].toFixed(1)}` : ""} | Sorotan: ${svdRegions.length} area`;

    const acc = Math.min(99, 60 + parseFloat(energyPct) * 0.35);
    updateAlgoMetrics("svd", {
        acc: parseFloat(acc.toFixed(1)),
        f1: parseFloat(computeF1Proxy(acc, 8).toFixed(1)),
        speed: 97,
        complexity: 8,
        energy: parseFloat(energyPct)
    });
}

function exportSingularValues() {
    if (!lastSingularValues.length) runSVD();
    const rows = ["index,singular_value"];
    lastSingularValues.forEach((v, i) => rows.push(`${i + 1},${v.toFixed(6)}`));
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "palmai_svd_singular_values.csv";
    a.click();
    URL.revokeObjectURL(url);
}

// ── 3. CNN ────────────────────────────────────
function runCNN() {
    const cv = document.getElementById("cnnCanvas");
    const layer = document.getElementById("cnnLayer").value;
    const W = 256, H = 256;
    const src = getAlgoSource(W, H);

    const CW = Math.round(cv.getBoundingClientRect().width) || 800;
    const CH = Math.round(CW * 0.52);
    cv.width = CW;
    cv.height = CH;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#050c09";
    ctx.fillRect(0, 0, CW, CH);

    const kernels = {
        conv1: [
            [-1, 0, 1, -2, 0, 2, -1, 0, 1],
            [-1, -2, -1, 0, 0, 0, 1, 2, 1],
            [0, -1, 0, -1, 4, -1, 0, -1, 0],
            [1, 1, 1, 1, -8, 1, 1, 1, 1],
            [-1, 1, -1, 1, -1, 1, -1, 1, -1],
            [1, 2, 1, 2, 4, 2, 1, 2, 1].map(v => v / 16)
        ],
        conv2: [
            [1, -1, 0, -1, 0, 1, 0, 1, -1],
            [-2, -1, 0, -1, 0, 1, 0, 1, 2],
            [0, 0, -1, 0, 1, 0, 1, 0, 0],
            [1, 0, -1, 0, 0, 0, -1, 0, 1]
        ]
    };

    const colors = ["#7ab8f5", "#9be2ad", "#e4d68c", "#e8ad8a", "#c2a8f5", "#f0a0b8"];

    if (layer === "feat") {
        const names = ["Edge V", "Edge H", "Blob", "Sharp", "Texture", "Smooth"];
        const feats = kernels.conv1.map(k => {
            let energy = 0;
            for (let y = 1; y < H - 1; y++) {
                for (let x = 1; x < W - 1; x++) {
                    let s = 0;
                    for (let ky = 0; ky < 3; ky++) {
                        for (let kx = 0; kx < 3; kx++) {
                            s += src[(y + ky - 1) * W + (x + kx - 1)] * k[ky * 3 + kx];
                        }
                    }
                    energy += s * s;
                }
            }
            return Math.sqrt(energy / (W * H));
        });

        const maxF = Math.max(...feats) || 1;
        const bw = CW / feats.length;
        feats.forEach((f, i) => {
            const bh = Math.round((f / maxF) * (CH - 54));
            ctx.fillStyle = `${colors[i]}cc`;
            ctx.fillRect(i * bw + 12, CH - 26 - bh, bw - 24, bh);
            ctx.fillStyle = colors[i];
            ctx.font = "11px DM Sans, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(names[i], i * bw + bw / 2, CH - 8);
            ctx.fillText(f.toFixed(0), i * bw + bw / 2, CH - 32 - bh);
        });
        ctx.fillStyle = "#8ca694";
        ctx.font = "11px DM Sans, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("CNN Feature Vector (GlobalAvgPool — 6 aktivasi representatif)", CW / 2, 18);

        document.getElementById("cnnInfo").textContent =
            `Layer: GlobalAvgPool | Aktivasi tertinggi: ${names[feats.indexOf(maxF)]} (${maxF.toFixed(1)})`;
        return;
    }

    const ks = layer === "pool" ? kernels.conv1 : (kernels[layer] || kernels.conv1);
    const cols = Math.min(ks.length, 3);
    const rows = Math.ceil(ks.length / cols);
    const fw = Math.floor(CW / cols) - 6;
    const fh = Math.floor((CH - 22) / rows) - 6;
    const cnnRegions = detectFeatureRegions(src, W, H, { blockSz: 20, maxBoxes: 3 });

    ks.forEach((k, fi) => {
        const cx = fi % cols;
        const cy = Math.floor(fi / cols);
        const fm = convolve2D(src, W, H, k, 3);
        if (layer === "pool") {
            for (let i = 0; i < fm.length; i++) fm[i] = Math.max(0, fm[i]);
        }

        let drawW = W, drawH = H, dispData = fm;
        if (layer === "pool") {
            drawW = W / 2;
            drawH = H / 2;
            dispData = new Float32Array(drawW * drawH);
            for (let y = 0; y < drawH; y++) {
                for (let x = 0; x < drawW; x++) {
                    dispData[y * drawW + x] = Math.max(
                        fm[y * 2 * W + x * 2],
                        fm[y * 2 * W + x * 2 + 1],
                        fm[(y * 2 + 1) * W + x * 2],
                        fm[(y * 2 + 1) * W + x * 2 + 1]
                    );
                }
            }
        }

        let mn = Infinity, mx = -Infinity;
        for (let i = 0; i < dispData.length; i++) {
            if (dispData[i] < mn) mn = dispData[i];
            if (dispData[i] > mx) mx = dispData[i];
        }
        const rng = mx - mn || 1;
        const c = colors[fi % colors.length];
        const cr = parseInt(c.slice(1, 3), 16);
        const cg = parseInt(c.slice(3, 5), 16);
        const cb = parseInt(c.slice(5, 7), 16);

        const imgData = ctx.createImageData(drawW, drawH);
        for (let i = 0; i < drawW * drawH; i++) {
            const pv = (dispData[i] - mn) / rng;
            imgData.data[i * 4] = Math.round(cr * pv);
            imgData.data[i * 4 + 1] = Math.round(cg * pv);
            imgData.data[i * 4 + 2] = Math.round(cb * pv);
            imgData.data[i * 4 + 3] = 255;
        }
        const off = document.createElement("canvas");
        off.width = drawW;
        off.height = drawH;
        off.getContext("2d").putImageData(imgData, 0, 0);

        const dx = cx * (fw + 6) + 3;
        const dy = cy * (fh + 6) + 20;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(off, dx, dy, fw, fh);
        ctx.strokeStyle = `${c}aa`;
        ctx.lineWidth = 1;
        ctx.strokeRect(dx, dy, fw, fh);
        drawRegionBoxes(ctx, cnnRegions, drawW, drawH, dx, dy, fw, fh);
    });

    const layerNames = {
        conv1: "Conv Layer 1 (6 filter 3×3)",
        conv2: "Conv Layer 2 (4 filter 3×3)",
        pool: "After MaxPool 2×2 + ReLU"
    };
    ctx.fillStyle = "#8ca694";
    ctx.font = "10px DM Sans, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(layerNames[layer] || layer, CW / 2, 13);

    document.getElementById("cnnInfo").textContent =
        `Layer: ${layerNames[layer] || layer} | Filter: ${ks.length}× (3×3) | Area sorotan: ${cnnRegions.length}`;

    const cnnAcc = Math.min(99, computeAccProxy(src) + 5);
    updateAlgoMetrics("cnn", {
        acc: parseFloat(cnnAcc.toFixed(1)),
        f1: parseFloat(computeF1Proxy(cnnAcc, 68).toFixed(1)),
        speed: 62,
        complexity: 68,
        energy: parseFloat((src.reduce((s, v) => s + Math.abs(v), 0) / src.length).toFixed(1))
    });
}

// ── 4. ViT ────────────────────────────────────
function runViT() {
    const cv = document.getElementById("vitCanvas");
    const patchSize = parseInt(document.getElementById("vitPatch").value, 10);
    const W = 128, H = 128;
    const src = getAlgoSource(W, H);

    const CW = Math.round(cv.getBoundingClientRect().width) || 512;
    const drawH = Math.floor(CW * 0.72);
    const CH = drawH + 46;
    cv.width = CW;
    cv.height = CH;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#050c09";
    ctx.fillRect(0, 0, CW, CH);

    const nPW = Math.floor(W / patchSize);
    const nPH = Math.floor(H / patchSize);
    const nPatches = nPW * nPH;
    const pScores = new Float32Array(nPatches);

    for (let py = 0; py < nPH; py++) {
        for (let px = 0; px < nPW; px++) {
            let e = 0;
            for (let y = 0; y < patchSize; y++) {
                for (let x = 0; x < patchSize; x++) {
                    e += src[(py * patchSize + y) * W + (px * patchSize + x)];
                }
            }
            pScores[py * nPW + px] = e / (patchSize * patchSize);
        }
    }

    const minS = Math.min(...pScores);
    const maxS = Math.max(...pScores);
    const rngS = maxS - minS || 1;
    const cellW = CW / nPW;
    const cellH = drawH / nPH;

    for (let py = 0; py < nPH; py++) {
        for (let px = 0; px < nPW; px++) {
            const score = (pScores[py * nPW + px] - minS) / rngS;
            const isFruit = score > 0.4 && score < 0.75;
            const isHot = score > 0.75;

            const pImg = new ImageData(patchSize, patchSize);
            for (let dy = 0; dy < patchSize; dy++) {
                for (let dx = 0; dx < patchSize; dx++) {
                    const gv = src[(py * patchSize + dy) * W + (px * patchSize + dx)];
                    const i4 = (dy * patchSize + dx) * 4;
                    let r = gv, g = gv, b = gv;
                    if (isHot) { r = Math.min(255, gv + 70); g = Math.round(gv * 0.75); b = Math.round(gv * 0.45); }
                    else if (isFruit) { r = Math.round(gv * 0.65); g = Math.min(255, gv + 55); b = Math.round(gv * 0.7); }
                    pImg.data[i4] = r;
                    pImg.data[i4 + 1] = g;
                    pImg.data[i4 + 2] = b;
                    pImg.data[i4 + 3] = 255;
                }
            }
            const off = document.createElement("canvas");
            off.width = patchSize;
            off.height = patchSize;
            off.getContext("2d").putImageData(pImg, 0, 0);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(off, px * cellW, py * cellH, cellW - 1, cellH - 1);
            ctx.strokeStyle = isHot ? "#e8ad8aaa" : isFruit ? "#9be2ad55" : "#ffffff10";
            ctx.lineWidth = isHot ? 1 : 0.5;
            ctx.strokeRect(px * cellW, py * cellH, cellW, cellH);
        }
    }

    const ly = drawH + 8;
    const grad = ctx.createLinearGradient(0, 0, CW, 0);
    grad.addColorStop(0, "#102019");
    grad.addColorStop(0.5, "#9be2ad");
    grad.addColorStop(1, "#e8ad8a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, ly, CW, 6);

    ctx.font = "9px DM Sans, sans-serif";
    ctx.fillStyle = "#879b8d";
    ctx.textAlign = "left";
    ctx.fillText("Latar Belakang", 4, ly + 19);
    ctx.fillStyle = "#9be2ad";
    ctx.textAlign = "center";
    ctx.fillText("Area Tandan", CW / 2, ly + 19);
    ctx.fillStyle = "#e8ad8a";
    ctx.textAlign = "right";
    ctx.fillText("Atensi Tinggi", CW - 4, ly + 19);

    ctx.fillStyle = "#6e8a77";
    ctx.font = "9px JetBrains Mono, monospace";
    ctx.textAlign = "left";
    ctx.fillText(`Patches: ${nPatches} (${nPW}×${nPH}) | Seq: ${nPatches}+1([CLS])`, 4, ly + 33);

    const vitSaliency = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const py = Math.floor(y / patchSize);
            const px = Math.floor(x / patchSize);
            vitSaliency[y * W + x] = pScores[Math.min(py * nPW + px, nPatches - 1)];
        }
    }
    const vitRegions = detectFeatureRegions(vitSaliency, W, H, { blockSz: Math.max(patchSize, 16), maxBoxes: 3 });
    drawRegionBoxes(ctx, vitRegions, W, H, 0, 0, CW, drawH);

    document.getElementById("vitInfo").textContent =
        `Patch: ${patchSize}×${patchSize} | Total patch: ${nPatches} | Area atensi: ${vitRegions.length}`;

    const attEntropy = -Array.from(pScores)
        .map(v => {
            const t = (v - minS) / rngS;
            return t > 0 ? t * Math.log2(t + 1e-9) : 0;
        })
        .reduce((a, b) => a + b, 0);
    const vitAcc = Math.min(99, computeAccProxy(src) + 8);
    updateAlgoMetrics("vit", {
        acc: parseFloat(vitAcc.toFixed(1)),
        f1: parseFloat(computeF1Proxy(vitAcc, 90).toFixed(1)),
        speed: 38,
        complexity: 90,
        energy: parseFloat(attEntropy.toFixed(2))
    });
}

// ── 5. DWT + SVD ──────────────────────────────
function runDWTSVD() {
    const W = 128, H = 128;
    const src = getAlgoSource(W, H);
    const wavelet = document.getElementById("comboWavelet").value;
    const k = parseInt(document.getElementById("comboRank").value, 10);

    const tmp = applyHaar1(src, W, H, wavelet);
    const llW = W / 2, llH = H / 2;
    const LL = new Float32Array(llW * llH);
    for (let y = 0; y < llH; y++) {
        for (let x = 0; x < llW; x++) LL[y * llW + x] = tmp[y * W + x];
    }

    const highBands = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            highBands[y * W + x] = y < llH && x < llW ? 0 : Math.abs(tmp[y * W + x]);
        }
    }

    const llMat = [];
    for (let y = 0; y < llH; y++) llMat.push(Array.from(LL.slice(y * llW, (y + 1) * llW)));
    const { U, S, Vt } = powerIterSVD(llMat, llH, llW, Math.min(k, llH, llW));

    const llRecon = new Float32Array(llW * llH);
    for (let r = 0; r < S.length; r++) {
        for (let y = 0; y < llH; y++) {
            for (let x = 0; x < llW; x++) llRecon[y * llW + x] += S[r] * U[r][y] * Vt[r][x];
        }
    }

    const fullRecon = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            fullRecon[y * W + x] = y < llH && x < llW ? llRecon[y * llW + x] : tmp[y * W + x] * 2;
        }
    }

    const totalE = S.reduce((a, v) => a + v * v, 0) || 1;
    const energyPct = ((S.slice(0, k).reduce((a, v) => a + v * v, 0) / totalE) * 100).toFixed(1);
    const compRatio = ((W * H) / (k * (llH + llW + 1) + (W * H - llW * llH))).toFixed(2);

    let mse = 0;
    for (let i = 0; i < W * H; i++) mse += (src[i] - fullRecon[i]) ** 2;
    mse /= W * H;
    const psnr = mse > 0 ? (20 * Math.log10(255 / Math.sqrt(mse))).toFixed(1) : "∞";

    drawNormalizedToCanvas("dsCvOrig", src, W, H, null);
    drawNormalizedToCanvas("dsCvLL", LL, llW, llH, null);
    drawNormalizedToCanvas("dsCvSVD", llRecon, llW, llH, "purple");
    drawNormalizedToCanvas("dsCvHigh", highBands, W, H, "yellow");
    drawNormalizedToCanvas("dsCvFinal", fullRecon, W, H, null);

    const dsRegions = detectFeatureRegions(src, W, H, { blockSz: 20, maxBoxes: 3 });
    const llRegions = detectFeatureRegions(llRecon, llW, llH, { blockSz: 12, maxBoxes: 3 });
    ["dsCvOrig", "dsCvFinal"].forEach(id => {
        const cv = document.getElementById(id);
        drawRegionBoxes(cv.getContext("2d"), dsRegions, W, H, 0, 0, cv.width, cv.height);
    });
    ["dsCvLL", "dsCvSVD"].forEach(id => {
        const cv = document.getElementById(id);
        drawRegionBoxes(cv.getContext("2d"), llRegions, llW, llH, 0, 0, cv.width, cv.height);
    });

    document.getElementById("dwtsvdInfo").textContent =
        `Wavelet: ${wavelet} | LL: ${llW}×${llH} | SVD k=${k}/${S.length}\n` +
        `Energy: ${energyPct}% | PSNR: ${psnr} dB | Kompresi: ${compRatio}×`;

    const acc = Math.min(99, computeAccProxy(fullRecon) + 3);
    updateAlgoMetrics("dwtsvd", {
        acc: parseFloat(acc.toFixed(1)),
        f1: parseFloat(computeF1Proxy(acc, 18).toFixed(1)),
        speed: 88,
        complexity: 18,
        psnr: parseFloat(psnr) || 0,
        energy: parseFloat(energyPct)
    });
}

// ── 6. DWT + SVD + CNN ────────────────────────
function runDSC() {
    const W = 128, H = 128;
    const src = getAlgoSource(W, H);
    const wavelet = document.getElementById("triWavelet").value;
    const k = parseInt(document.getElementById("triRank").value, 10);
    const filterType = document.getElementById("triCnnFilter").value;

    const tmp = applyHaar1(src, W, H, wavelet);
    const llW = W / 2, llH = H / 2;
    const LL = new Float32Array(llW * llH);
    for (let y = 0; y < llH; y++) {
        for (let x = 0; x < llW; x++) LL[y * llW + x] = tmp[y * W + x];
    }

    let dwtE = 0;
    for (const v of LL) dwtE += v * v;
    dwtE = Math.sqrt(dwtE / LL.length);

    const llMat = [];
    for (let y = 0; y < llH; y++) llMat.push(Array.from(LL.slice(y * llW, (y + 1) * llW)));
    const { U, S, Vt } = powerIterSVD(llMat, llH, llW, Math.min(k, llH, llW));

    const llRecon = new Float32Array(llW * llH);
    for (let r = 0; r < S.length; r++) {
        for (let y = 0; y < llH; y++) {
            for (let x = 0; x < llW; x++) llRecon[y * llW + x] += S[r] * U[r][y] * Vt[r][x];
        }
    }

    const totalE = S.reduce((a, v) => a + v * v, 0) || 1;
    const svdEP = ((S.slice(0, k).reduce((a, v) => a + v * v, 0) / totalE) * 100).toFixed(1);

    const kernelSets = {
        edge: [[-1, 0, 1, -2, 0, 2, -1, 0, 1], [-1, -2, -1, 0, 0, 0, 1, 2, 1], [0, -1, 0, -1, 4, -1, 0, -1, 0]],
        texture: [[1, -1, 0, -1, 0, 1, 0, 1, -1], [0, 1, -1, 1, 0, -1, -1, 1, 0], [-1, 0, 1, 1, 0, -1, 0, -1, 0]],
        blob: [[0, -1, 0, -1, 5, -1, 0, -1, 0], [1, 1, 1, 1, -8, 1, 1, 1, 1], [1, 2, 1, 2, 4, 2, 1, 2, 1].map(v => v / 16)]
    };
    const kernels = kernelSets[filterType] || kernelSets.edge;

    const featMaps = kernels.map(ker => {
        const fm = convolve2D(llRecon, llW, llH, ker, 3);
        for (let i = 0; i < fm.length; i++) fm[i] = Math.max(0, fm[i]);
        return fm;
    });
    const featVec = featMaps.map(fm => fm.reduce((s, v) => s + v, 0) / fm.length);

    const rawScores = PALM_CLASSES.map((_, ci) =>
        featVec.reduce((sum, fv, fi) => sum + fv * Math.sin((ci + 1) * (fi + 1) * 0.9), 0)
    );
    const maxRaw = Math.max(...rawScores);
    const exps = rawScores.map(v => Math.exp(v - maxRaw));
    const sumExp = exps.reduce((a, b) => a + b, 0) || 1;
    const probs = exps.map(v => v / sumExp);
    const maxProb = Math.max(...probs);
    const predClass = PALM_CLASSES[probs.indexOf(maxProb)];
    const compRatio = ((W * H) / (k * (llH + llW + 1) + (W * H - llW * llH))).toFixed(2);

    const featCombined = new Float32Array(llW * llH);
    featMaps.forEach(fm => {
        for (let i = 0; i < fm.length; i++) featCombined[i] += fm[i];
    });
    const heatData = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            heatData[y * W + x] = featCombined[Math.floor((y * llH) / H) * llW + Math.floor((x * llW) / W)];
        }
    }

    drawNormalizedToCanvas("dscCvOrig", src, W, H, null);
    drawNormalizedToCanvas("dscCvDWT", normalizeDWTQuadrants(tmp, W, H, false), W, H, null);
    drawNormalizedToCanvas("dscCvSVD", llRecon, llW, llH, "purple");
    drawNormalizedToCanvas("dscCvFeat", featCombined, llW, llH, "yellow");
    drawNormalizedToCanvas("dscCvHeat", heatData, W, H, "heat");
    drawAnnotatedOverlay("dscCvAnno", src, heatData, W, H, predClass, maxProb, PALM_COLORS);

    const dscRegions = detectFeatureRegions(src, W, H, { blockSz: 20, maxBoxes: 3 });
    const llRegions = detectFeatureRegions(llRecon, llW, llH, { blockSz: 12, maxBoxes: 3 });
    ["dscCvOrig", "dscCvDWT", "dscCvAnno"].forEach(id => {
        const cv = document.getElementById(id);
        drawRegionBoxes(cv.getContext("2d"), dscRegions, W, H, 0, 0, cv.width, cv.height);
    });
    ["dscCvSVD", "dscCvFeat"].forEach(id => {
        const cv = document.getElementById(id);
        drawRegionBoxes(cv.getContext("2d"), llRegions, llW, llH, 0, 0, cv.width, cv.height);
    });

    document.getElementById("dscClassOut").innerHTML = renderSimClassification(
        PALM_CLASSES, probs, predClass, maxProb, PALM_COLORS, "Simulasi CNN (bukan model FastAPI)"
    );

    const metricVals = [dwtE.toFixed(1), `${svdEP}%`, `${(maxProb * 100).toFixed(1)}%`, `${compRatio}×`];
    document.querySelectorAll(".dsc-metric-val").forEach((el, i) => {
        el.textContent = metricVals[i];
    });

    document.getElementById("dscPipeInfo").textContent =
        `DWT(${wavelet}) → LL ${llW}×${llH} | SVD k=${k} (${svdEP}%) | CNN filter: ${filterType}\n` +
        `Simulasi kematangan: ${predClass} (${Math.round(maxProb * 100)}%) | Kompresi: ${compRatio}×`;

    const dscAcc = Math.min(99, Math.max(70, computeAccProxy(src) + 7 + (maxProb * 100 - 50) * 0.08));
    updateAlgoMetrics("dwtsvdcnn", {
        acc: parseFloat(dscAcc.toFixed(1)),
        f1: parseFloat(computeF1Proxy(dscAcc, 78).toFixed(1)),
        speed: 48,
        complexity: 78,
        energy: parseFloat(svdEP),
        psnr: parseFloat((maxProb * 100).toFixed(1))
    });
}

// ── 7. ALL COMBINED (DWT + SVD + CNN + ViT) ──
function runAllCombined() {
    const W = 256, H = 256;
    const src = getAlgoSource(W, H);
    const wavelet = document.getElementById("acWavelet").value;
    const dwtLevel = parseInt(document.getElementById("acDwtLevel").value, 10);
    const k = parseInt(document.getElementById("acRank").value, 10);
    const patchSz = parseInt(document.getElementById("acPatch").value, 10);
    const log = [];

    log.push(`[DWT] Wavelet: ${wavelet} | Level: ${dwtLevel} | Input: ${W}×${H}`);
    const dwtOut = applyHaar1(src, W, H, wavelet);
    let llW = W / 2, llH = H / 2;
    let level2Applied = false;

    if (dwtLevel === 2) {
        const ll1 = new Float32Array(llW * llH);
        for (let y = 0; y < llH; y++) {
            for (let x = 0; x < llW; x++) ll1[y * llW + x] = dwtOut[y * W + x];
        }
        const ll2out = applyHaar1(ll1, llW, llH, wavelet);
        for (let y = 0; y < llH; y++) {
            for (let x = 0; x < llW; x++) dwtOut[y * W + x] = ll2out[y * llW + x];
        }
        llW /= 2;
        llH /= 2;
        level2Applied = true;
        log.push(`[DWT] Level 2 diterapkan pada region LL → sub-band ${llW}×${llH}`);
    }

    const LL = new Float32Array(llW * llH);
    for (let y = 0; y < llH; y++) {
        for (let x = 0; x < llW; x++) LL[y * llW + x] = dwtOut[y * W + x];
    }
    const dwtEnergy = Math.sqrt(LL.reduce((s, v) => s + v * v, 0) / LL.length);
    log.push(`[DWT] RMS Energy LL: ${dwtEnergy.toFixed(2)}`);

    const llMat = [];
    for (let y = 0; y < llH; y++) llMat.push(Array.from(LL.slice(y * llW, (y + 1) * llW)));
    const { U, S, Vt } = powerIterSVD(llMat, llH, llW, Math.min(k, llH, llW));
    const llRecon = new Float32Array(llW * llH);
    for (let r = 0; r < S.length; r++) {
        for (let y = 0; y < llH; y++) {
            for (let x = 0; x < llW; x++) llRecon[y * llW + x] += S[r] * U[r][y] * Vt[r][x];
        }
    }
    const totalE = S.reduce((a, v) => a + v * v, 0) || 1;
    const svdEP = ((S.slice(0, k).reduce((a, v) => a + v * v, 0) / totalE) * 100).toFixed(1);
    const compRatio = ((W * H) / (k * (llH + llW + 1) + (W * H - llW * llH))).toFixed(2);
    log.push(`[SVD] Rank k=${k} | Energy retained: ${svdEP}% | Kompresi: ${compRatio}×`);

    const svdUpscaled = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            svdUpscaled[y * W + x] = llRecon[Math.floor((y * llH) / H) * llW + Math.floor((x * llW) / W)];
        }
    }

    const cnnKernels = [
        [-1, 0, 1, -2, 0, 2, -1, 0, 1],
        [-1, -2, -1, 0, 0, 0, 1, 2, 1],
        [0, -1, 0, -1, 4, -1, 0, -1, 0],
        [1, 2, 1, 2, 4, 2, 1, 2, 1].map(v => v / 16)
    ];
    const cnnMaps = cnnKernels.map(ker => {
        const fm = convolve2D(svdUpscaled, W, H, ker, 3);
        for (let i = 0; i < fm.length; i++) fm[i] = Math.max(0, fm[i]);
        return fm;
    });
    const cnnFused = new Float32Array(W * H);
    cnnMaps.forEach(fm => {
        for (let i = 0; i < W * H; i++) cnnFused[i] += fm[i];
    });
    const cnnActivation = cnnFused.reduce((a, v) => a + v, 0) / cnnFused.length;
    log.push(`[CNN] 4 kernel 3×3 (ReLU) | Aktivasi GAP: ${cnnActivation.toFixed(2)}`);

    const nPW = Math.floor(W / patchSz);
    const nPH = Math.floor(H / patchSz);
    const nP = nPW * nPH;
    const patchScores = new Float32Array(nP);
    for (let py = 0; py < nPH; py++) {
        for (let px = 0; px < nPW; px++) {
            let e = 0;
            for (let y = 0; y < patchSz; y++) {
                for (let x = 0; x < patchSz; x++) {
                    e += cnnFused[(py * patchSz + y) * W + (px * patchSz + x)];
                }
            }
            patchScores[py * nPW + px] = e / (patchSz * patchSz);
        }
    }
    const maxPS = Math.max(...patchScores);
    const expPS = Array.from(patchScores).map(v => Math.exp((v - maxPS) / 50));
    const sumExpPS = expPS.reduce((a, b) => a + b, 0) || 1;
    const attWeights = expPS.map(v => v / sumExpPS);
    const attEntropy = -attWeights.reduce((s, p) => s + (p > 0 ? p * Math.log2(p + 1e-9) : 0), 0);
    log.push(`[ViT] Patch: ${patchSz}×${patchSz} (${nP} token) | Entropy: ${attEntropy.toFixed(2)} bit`);

    const vitHeat = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const idx = Math.min(Math.floor(y / patchSz) * nPW + Math.floor(x / patchSz), nP - 1);
            vitHeat[y * W + x] = attWeights[idx] * nP;
        }
    }

    const fusedHeat = new Float32Array(W * H);
    const mxC = Math.max(...cnnFused) || 1;
    const mxV = Math.max(...vitHeat) || 1;
    for (let i = 0; i < W * H; i++) {
        fusedHeat[i] = (cnnFused[i] / mxC) * 0.5 + (vitHeat[i] / mxV) * 0.5;
    }

    const cnnFeatVec = cnnMaps.map(fm => fm.reduce((a, v) => a + v, 0) / fm.length);
    const vitFeatVec = attWeights.slice(0, Math.min(6, nP));
    const ensRaw = PALM_CLASSES.map((_, ci) => {
        const sc = cnnFeatVec.reduce((s, f, fi) => s + f * Math.sin((ci + 1) * (fi + 1) * 0.9), 0);
        const sv = vitFeatVec.reduce((s, w, wi) => s + w * Math.cos((ci + 1) * (wi + 1) * 1.1), 0);
        return sc * 0.6 + sv * 0.4;
    });
    const maxEns = Math.max(...ensRaw);
    const expEns = ensRaw.map(v => Math.exp(v - maxEns));
    const sumEns = expEns.reduce((a, b) => a + b, 0) || 1;
    const probs = expEns.map(v => v / sumEns);
    const maxProb = Math.max(...probs);
    const predClass = PALM_CLASSES[probs.indexOf(maxProb)];
    log.push(`[ENSEMBLE] CNN(60%) + ViT(40%) → ${predClass} (${Math.round(maxProb * 100)}%)`);

    drawNormalizedToCanvas("acCvOrig", src, W, H, null);
    drawNormalizedToCanvas("acCvDWT", normalizeDWTQuadrants(dwtOut, W, H, level2Applied), W, H, null);
    drawNormalizedToCanvas("acCvLL", LL, llW, llH, null);
    drawNormalizedToCanvas("acCvSVD", llRecon, llW, llH, "purple");
    drawNormalizedToCanvas("acCvCNN", cnnFused, W, H, "yellow");
    drawNormalizedToCanvas("acCvViT", vitHeat, W, H, "cyan");
    drawNormalizedToCanvas("acCvHeat", fusedHeat, W, H, "heat");
    drawAnnotatedOverlay("acCvFinal", src, fusedHeat, W, H, predClass, maxProb, PALM_COLORS);

    const acRegions = detectFeatureRegions(src, W, H, { blockSz: 24, maxBoxes: 3 });
    const acLLRegions = detectFeatureRegions(LL, llW, llH, { blockSz: 12, maxBoxes: 3 });
    ["acCvOrig", "acCvDWT", "acCvCNN", "acCvViT", "acCvHeat", "acCvFinal"].forEach(id => {
        const cv = document.getElementById(id);
        drawRegionBoxes(cv.getContext("2d"), acRegions, W, H, 0, 0, cv.width, cv.height);
    });
    ["acCvLL", "acCvSVD"].forEach(id => {
        const cv = document.getElementById(id);
        drawRegionBoxes(cv.getContext("2d"), acLLRegions, llW, llH, 0, 0, cv.width, cv.height);
    });

    document.getElementById("acClassOut").innerHTML = renderSimClassification(
        PALM_CLASSES, probs, predClass, maxProb, PALM_COLORS, "Ensemble CNN (60%) + ViT (40%)"
    );

    const metrics = [
        dwtEnergy.toFixed(1),
        `${svdEP}%`,
        cnnActivation.toFixed(1),
        `${attEntropy.toFixed(2)} bit`,
        `${compRatio}×`,
        `${Math.round(maxProb * 100)}%`
    ];
    metrics.forEach((v, i) => {
        document.getElementById(`acM${i}`).textContent = v;
    });
    document.getElementById("acLog").textContent = log.join("\n");

    const acAcc = Math.min(99, Math.max(75, computeAccProxy(src) + 12 + (maxProb * 100 - 50) * 0.1));
    updateAlgoMetrics("allcombined", {
        acc: parseFloat(acAcc.toFixed(1)),
        f1: parseFloat(computeF1Proxy(acAcc, 95).toFixed(1)),
        speed: 26,
        complexity: 95,
        energy: parseFloat(dwtEnergy.toFixed(1)),
        psnr: parseFloat((maxProb * 100).toFixed(1))
    });
}

function drawAnnotatedOverlay(id, src, heat, W, H, predClass, maxProb, classColors) {
    const cv = document.getElementById(id);
    const dispW = Math.round(cv.getBoundingClientRect().width) || 256;
    const dispH = Math.round((dispW * H) / W);
    cv.width = dispW;
    cv.height = dispH;
    const ctx = cv.getContext("2d");

    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < src.length; i++) {
        if (src[i] < mn) mn = src[i];
        if (src[i] > mx) mx = src[i];
    }
    const rng = mx - mn || 1;
    const base = new ImageData(W, H);
    for (let i = 0; i < W * H; i++) {
        const pv = Math.round(((src[i] - mn) / rng) * 255);
        base.data[i * 4] = base.data[i * 4 + 1] = base.data[i * 4 + 2] = pv;
        base.data[i * 4 + 3] = 255;
    }
    const off = document.createElement("canvas");
    off.width = W;
    off.height = H;
    off.getContext("2d").putImageData(base, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, 0, 0, dispW, dispH);

    let hmn = Infinity, hmx = -Infinity;
    for (let i = 0; i < heat.length; i++) {
        if (heat[i] < hmn) hmn = heat[i];
        if (heat[i] > hmx) hmx = heat[i];
    }
    const hr = hmx - hmn || 1;
    const pw = Math.max(1, Math.ceil(dispW / W));
    const ph = Math.max(1, Math.ceil(dispH / H));
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const t = (heat[y * W + x] - hmn) / hr;
            if (t > 0.48) {
                ctx.fillStyle = `rgba(${Math.round(232 * t)},${Math.round(145 * t)},40,${t * 0.42})`;
                ctx.fillRect(Math.round((x * dispW) / W), Math.round((y * dispH) / H), pw, ph);
            }
        }
    }

    const col = classColors[predClass] || "#9be2ad";
    ctx.fillStyle = `${col}dd`;
    ctx.fillRect(0, 0, dispW, 18);
    ctx.fillStyle = "#08130f";
    ctx.font = "bold 10px DM Sans, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${predClass} · ${Math.round(maxProb * 100)}%`, dispW / 2, 12);
}

function renderSimClassification(classes, probs, predClass, maxProb, classColors, subtitle) {
    return `
        <div class="lab-result-head">
            <strong style="color:${classColors[predClass]}">${predClass} (${(maxProb * 100).toFixed(1)}%)</strong>
            <small>${subtitle}</small>
        </div>
        ${classes.map((cls, i) => `
            <div class="lab-prob-row">
                <span>${cls}</span>
                <div><i style="width:${(probs[i] * 100).toFixed(1)}%;background:${classColors[cls]}"></i></div>
                <b style="color:${classColors[cls]}">${(probs[i] * 100).toFixed(1)}%</b>
            </div>
        `).join("")}
        <p class="helper lab-helper">
            Simulasi edukasi berbasis fitur piksel. Gunakan tab Klasifikasi untuk prediksi model PalmAI yang sesungguhnya.
        </p>
    `;
}


// ═══════════════════════════════════════════════
// PERBANDINGAN MODEL (CHART & TABEL)
// ═══════════════════════════════════════════════
function getCmpModels() {
    return CMP_MODELS_BASE.map(m => {
        const live = m.key && algoMetrics[m.key];
        const hasLive = Boolean(live && live.acc !== null);
        return {
            ...m,
            acc: hasLive ? live.acc : m.accBase,
            f1: hasLive ? live.f1 : m.f1Base,
            displayName: hasLive ? `${m.name} ★` : m.name,
            isLive: hasLive
        };
    });
}

function getFilteredModels() {
    const filter = document.getElementById("cmpFilter").value;
    const sort = document.getElementById("cmpSort").value;
    const models = getCmpModels().filter(m => (filter === "all" ? true : m.cat === filter));
    const key = cmpMode === "speed" ? "speed" : cmpMode === "complexity" ? "complexity" : "acc";

    if (sort === "desc") models.sort((a, b) => b[key] - a[key]);
    else if (sort === "asc") models.sort((a, b) => a[key] - b[key]);
    else models.sort((a, b) => a.name.localeCompare(b.name));
    return models;
}

function renderCmpChart() {
    const cv = document.getElementById("cmpCanvas");
    if (!cv) return;
    const models = getFilteredModels();

    if (cmpMode === "radar") {
        drawPalmRadarChart(cv, models);
    } else {
        const CW = Math.round(cv.getBoundingClientRect().width) || 800;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const isMobile = CW < 560;
        const key = cmpMode === "speed" ? "speed" : cmpMode === "complexity" ? "complexity" : "acc";
        const unit = cmpMode === "accuracy" ? "%" : " pts";
        const maxVal = Math.max(...models.map(m => m[key]), 1);

        const titles = {
            accuracy: "Akurasi Model (%)",
            speed: "Kecepatan Inferensi (pts)",
            complexity: "Kompleksitas Model (pts)"
        };

        const fitText = (ctx, text, maxW) => {
            if (ctx.measureText(text).width <= maxW) return text;
            let t = text;
            while (t.length > 3 && ctx.measureText(t + "…").width > maxW) {
                t = t.slice(0, -1);
            }
            return t + "…";
        };

        const roundRect = (ctx, x, y, w, h, r) => {
            const rr = Math.min(r, h / 2, w / 2);
            if (w <= 0) return;
            ctx.beginPath();
            ctx.moveTo(x + rr, y);
            ctx.lineTo(x + w - rr, y);
            ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
            ctx.lineTo(x + w, y + h - rr);
            ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
            ctx.lineTo(x + rr, y + h);
            ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
            ctx.lineTo(x, y + rr);
            ctx.quadraticCurveTo(x, y, x + rr, y);
            ctx.closePath();
            ctx.fill();
        };

        if (isMobile) {
            const padX = 12;
            const padT = cmpMode === "accuracy" ? 42 : 30;
            const padB = 14;
            const rowH = 44;
            const CH = padT + models.length * rowH + padB;
            cv.width = Math.round(CW * dpr);
            cv.height = Math.round(CH * dpr);
            cv.style.height = `${CH}px`;
            const ctx = cv.getContext("2d");
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

            ctx.fillStyle = "#050c09";
            ctx.fillRect(0, 0, CW, CH);

            ctx.fillStyle = "#cfe5d5";
            ctx.font = "bold 12px DM Sans, sans-serif";
            ctx.textAlign = "left";
            ctx.fillText(titles[cmpMode] || "", padX, 18);

            if (cmpMode === "accuracy") {
                ctx.fillStyle = "#7c9b86";
                ctx.font = "10px DM Sans, sans-serif";
                ctx.fillText("★ = simulasi dari citra sawit aktif", padX, 32);
            }

            const barMaxW = Math.max(100, CW - padX * 2);

            models.forEach((m, i) => {
                const y = padT + i * rowH;
                const val = m[key];
                const barW = Math.max(4, (val / maxVal) * barMaxW);
                const labelVal = `${val.toFixed(1)}${unit}`;

                if (i % 2 === 0) {
                    ctx.fillStyle = "rgba(155, 226, 173, 0.035)";
                    ctx.fillRect(0, y, CW, rowH);
                }

                // Nilai di kanan atas
                ctx.font = "bold 11px JetBrains Mono, monospace";
                ctx.fillStyle = m.color;
                ctx.textAlign = "right";
                const valW = ctx.measureText(labelVal).width;
                ctx.fillText(labelVal, CW - padX, y + 16);

                // Nama model di kiri atas (tidak terpotong)
                ctx.font = "600 11px DM Sans, sans-serif";
                ctx.fillStyle = "#e3f2e7";
                ctx.textAlign = "left";
                const maxNameW = Math.max(80, barMaxW - valW - 12);
                ctx.fillText(fitText(ctx, m.displayName, maxNameW), padX, y + 16);

                // Bar penuh di bawah label
                ctx.fillStyle = "#16291f";
                roundRect(ctx, padX, y + 24, barMaxW, 11, 5);

                ctx.fillStyle = m.color;
                roundRect(ctx, padX, y + 24, barW, 11, 5);
            });
        } else {
            const rowH = 34;
            const padL = Math.min(230, Math.max(150, Math.round(CW * 0.34)));
            const padR = 68;
            const padT = 30;
            const padB = 22;
            const CH = padT + models.length * rowH + padB;
            cv.width = Math.round(CW * dpr);
            cv.height = Math.round(CH * dpr);
            cv.style.height = `${CH}px`;
            const ctx = cv.getContext("2d");
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

            ctx.fillStyle = "#050c09";
            ctx.fillRect(0, 0, CW, CH);

            const barMaxW = Math.max(80, CW - padL - padR);
            const fullTitle = cmpMode === "accuracy"
                ? "Akurasi Model (%) — ★ = simulasi dari citra sawit aktif"
                : titles[cmpMode] || "";

            ctx.fillStyle = "#8ca694";
            ctx.font = "11px DM Sans, sans-serif";
            ctx.textAlign = "left";
            ctx.fillText(fitText(ctx, fullTitle, CW - padL - 12), padL, 18);

            models.forEach((m, i) => {
                const y = padT + i * rowH;
                const cy = y + rowH / 2;
                const val = m[key];
                const barW = Math.max(4, (val / maxVal) * barMaxW);

                if (i % 2 === 0) {
                    ctx.fillStyle = "rgba(155, 226, 173, 0.03)";
                    ctx.fillRect(0, y, CW, rowH);
                }

                ctx.fillStyle = m.color;
                ctx.font = "bold 10px DM Sans, sans-serif";
                ctx.textAlign = "right";
                ctx.fillText(fitText(ctx, m.displayName, padL - 16), padL - 10, cy + 4);

                ctx.fillStyle = "#16291f";
                roundRect(ctx, padL, cy - 8, barMaxW, 16, 4);

                ctx.fillStyle = m.color;
                roundRect(ctx, padL, cy - 8, barW, 16, 4);

                const label = `${val.toFixed(1)}${unit}`;
                ctx.font = "bold 10px JetBrains Mono, monospace";
                ctx.fillStyle = barW > 58 ? "#08130f" : m.color;
                ctx.textAlign = barW > 58 ? "right" : "left";
                ctx.fillText(label, barW > 58 ? padL + barW - 6 : padL + barW + 6, cy + 4);
            });
        }
    }

    updateCmpMetrics(models);
    renderCmpTable(models);
}

function drawPalmRadarChart(cv, models) {
    const CW = Math.round(cv.getBoundingClientRect().width) || 800;
    const CH = Math.min(440, Math.max(320, Math.round(CW * 0.56)));
    cv.width = CW;
    cv.height = CH;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#050c09";
    ctx.fillRect(0, 0, CW, CH);

    const cx = CW / 2, cy = CH / 2;
    const R = Math.min(cx, cy) - 56;
    const axes = ["Akurasi", "F1-Score", "Kecepatan", "Ringan", "Overall"];
    const N = axes.length;

    [0.25, 0.5, 0.75, 1].forEach(r => {
        ctx.strokeStyle = "#1d3326";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i <= N; i++) {
            const a = (i / N) * Math.PI * 2 - Math.PI / 2;
            const x = cx + Math.cos(a) * R * r;
            const y = cy + Math.sin(a) * R * r;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
    });

    axes.forEach((ax, i) => {
        const a = (i / N) * Math.PI * 2 - Math.PI / 2;
        ctx.strokeStyle = "#2b4735";
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        ctx.stroke();

        ctx.fillStyle = "#a2b8a8";
        ctx.font = "bold 10px DM Sans, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(ax, cx + Math.cos(a) * (R + 22), cy + Math.sin(a) * (R + 22) + 4);
    });

    const top5 = [...models].sort((a, b) => b.acc - a.acc).slice(0, 5);
    top5.forEach((m, mi) => {
        const scores = [
            m.acc / 100,
            m.f1 / 100,
            m.speed / 100,
            (100 - m.complexity) / 100,
            (m.acc + m.f1 + m.speed + (100 - m.complexity)) / 400
        ];
        ctx.beginPath();
        scores.forEach((s, i) => {
            const a = (i / N) * Math.PI * 2 - Math.PI / 2;
            const x = cx + Math.cos(a) * R * s;
            const y = cy + Math.sin(a) * R * s;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = `${m.color}20`;
        ctx.fill();

        ctx.fillStyle = m.color;
        ctx.fillRect(14, 14 + mi * 18, 10, 10);
        ctx.textAlign = "left";
        ctx.font = "10px DM Sans, sans-serif";
        ctx.fillText(m.displayName, 30, 23 + mi * 18);
    });
}

function updateCmpMetrics(models) {
    if (!models.length) return;
    const byAcc = [...models].sort((a, b) => b.acc - a.acc)[0];
    const bySpd = [...models].sort((a, b) => b.speed - a.speed)[0];
    const byF1 = [...models].sort((a, b) => b.f1 - a.f1)[0];
    const byEff = [...models].sort((a, b) => (b.acc / b.complexity) - (a.acc / a.complexity))[0];

    document.getElementById("cmpBestAcc").textContent = `${byAcc.acc.toFixed(1)}%`;
    document.getElementById("cmpBestAccModel").textContent = byAcc.displayName;
    document.getElementById("cmpFastest").textContent = `${bySpd.speed} pts`;
    document.getElementById("cmpFastestModel").textContent = bySpd.displayName;
    document.getElementById("cmpBestF1").textContent = `${byF1.f1.toFixed(1)}%`;
    document.getElementById("cmpBestF1Model").textContent = byF1.displayName;
    document.getElementById("cmpEfficient").textContent = (byEff.acc / byEff.complexity).toFixed(2);
    document.getElementById("cmpEfficientModel").textContent = byEff.displayName;
}

function renderCmpTable(models) {
    const catColors = { single: "#7ab8f5", combo: "#e4d68c", palmai: "#9be2ad" };
    const speedLabel = s => (s > 80 ? "Sangat cepat" : s > 55 ? "Cepat" : s > 35 ? "Sedang" : "Lambat");
    const compLabel = c => (c < 25 ? "Ringan" : c < 60 ? "Sedang" : c < 85 ? "Berat" : "Sangat berat");

    document.getElementById("cmpTableBody").innerHTML = models.map(m => `
        <tr>
            <td>
                <div class="lab-model-cell">
                    <span class="lab-dot" style="background:${m.color}"></span>
                    <strong>${m.name}</strong>
                    ${m.isLive ? '<span class="lab-live-pill">★ LIVE</span>' : ""}
                </div>
            </td>
            <td>
                <div class="lab-acc-cell">
                    <div class="lab-acc-bar"><i style="width:${m.acc}%;background:${m.color}"></i></div>
                    <b style="color:${m.color};font-family:var(--mono)">${m.acc.toFixed(1)}%</b>
                </div>
            </td>
            <td style="font-family:var(--mono);color:var(--yellow)">${m.f1.toFixed(1)}%</td>
            <td>${speedLabel(m.speed)}</td>
            <td>${compLabel(m.complexity)}</td>
            <td>
                <span class="lab-cat-pill" style="color:${catColors[m.cat]};background:${catColors[m.cat]}1a;border:1px solid ${catColors[m.cat]}44">
                    ${m.cat}
                </span>
            </td>
        </tr>
    `).join("");
}

// ── Wire Vision Lab Events ────────────────────
(function bindLabEvents() {
    const palmInput = document.getElementById("palmInput");
    const palmDrop = document.getElementById("palmDrop");

    palmInput.addEventListener("change", e => loadPalmFile(e.target.files[0]));
    ["dragenter", "dragover"].forEach(name => {
        palmDrop.addEventListener(name, e => {
            e.preventDefault();
            palmDrop.classList.add("dragover");
        });
    });
    ["dragleave", "drop"].forEach(name => {
        palmDrop.addEventListener(name, e => {
            e.preventDefault();
            palmDrop.classList.remove("dragover");
        });
    });
    palmDrop.addEventListener("drop", e => loadPalmFile(e.dataTransfer.files[0]));

    document.getElementById("palmDemoBtn").addEventListener("click", loadPalmDemo);
    document.getElementById("palmAnalyzeBtn").addEventListener("click", runPalmAnalysis);
    document.getElementById("palmClearBtn").addEventListener("click", palmClear);

    document.getElementById("palmThresh").addEventListener("input", e => {
        document.getElementById("ptvl").textContent = e.target.value;
        if (palmGray) runPalmAnalysis();
    });
    document.getElementById("palmSens").addEventListener("input", e => {
        document.getElementById("psvl").textContent = e.target.value;
        if (palmGray) runPalmAnalysis();
    });
    document.getElementById("palmBlur").addEventListener("input", e => {
        document.getElementById("pbvl").textContent = `${e.target.value}×${e.target.value}`;
        if (palmGray) runPalmAnalysis();
    });

    document.querySelectorAll("#algoTabs .lab-tab").forEach(btn => {
        btn.addEventListener("click", () => showAlgo(btn.dataset.algo, btn));
    });

    document.getElementById("runDwtBtn").addEventListener("click", runDWT);
    document.getElementById("resetDwtBtn").addEventListener("click", resetDWT);
    document.getElementById("dwtWavelet").addEventListener("change", runDWT);

    document.getElementById("svdRank").addEventListener("input", e => {
        document.getElementById("svdRankVal").textContent = e.target.value;
        runSVD();
    });
    document.getElementById("runSvdBtn").addEventListener("click", runSVD);
    document.getElementById("exportSvdBtn").addEventListener("click", exportSingularValues);

    document.getElementById("runCnnBtn").addEventListener("click", runCNN);
    document.getElementById("cnnLayer").addEventListener("change", runCNN);

    document.getElementById("runVitBtn").addEventListener("click", runViT);
    document.getElementById("vitPatch").addEventListener("change", runViT);

    document.getElementById("comboWavelet").addEventListener("change", runDWTSVD);
    document.getElementById("comboRank").addEventListener("input", e => {
        document.getElementById("comboRankVal").textContent = e.target.value;
        runDWTSVD();
    });
    document.getElementById("runDwtSvdBtn").addEventListener("click", runDWTSVD);

    document.getElementById("triWavelet").addEventListener("change", runDSC);
    document.getElementById("triRank").addEventListener("input", e => {
        document.getElementById("triRankVal").textContent = e.target.value;
        runDSC();
    });
    document.getElementById("triCnnFilter").addEventListener("change", runDSC);
    document.getElementById("runDscBtn").addEventListener("click", runDSC);

    document.getElementById("acWavelet").addEventListener("change", runAllCombined);
    document.getElementById("acDwtLevel").addEventListener("change", runAllCombined);
    document.getElementById("acRank").addEventListener("input", e => {
        document.getElementById("acRankV").textContent = e.target.value;
        runAllCombined();
    });
    document.getElementById("acPatch").addEventListener("change", runAllCombined);
    document.getElementById("runAcBtn").addEventListener("click", runAllCombined);

    document.querySelectorAll("#cmpTabs .lab-tab").forEach(btn => {
        btn.addEventListener("click", () => {
            cmpMode = btn.dataset.cmp;
            document.querySelectorAll("#cmpTabs .lab-tab").forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            renderCmpChart();
        });
    });
    document.getElementById("cmpSort").addEventListener("change", renderCmpChart);
    document.getElementById("cmpFilter").addEventListener("change", renderCmpChart);
    document.getElementById("cmpRenderBtn").addEventListener("click", renderCmpChart);
})();
let cmpResizeTimer = null;
window.addEventListener("resize", () => {
    clearTimeout(cmpResizeTimer);
    cmpResizeTimer = setTimeout(() => {
        if (document.getElementById("cmpCanvas")) renderCmpChart();
    }, 150);
});