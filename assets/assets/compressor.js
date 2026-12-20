document.addEventListener("DOMContentLoaded", () => {
  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("fileInput");
  const targetKbInput = document.getElementById("targetKb");
  const formatSelect = document.getElementById("outputFormat");
  const compressBtn = document.getElementById("compressBtn");
  const fileLabel = document.getElementById("fileLabel");
  const resultBox = document.getElementById("resultBox");
  const origSizeEl = document.getElementById("origSize");
  const newSizeEl = document.getElementById("newSize");
  const savedPctEl = document.getElementById("savedPct");
  const previewImg = document.getElementById("previewImg");
  const downloadBtn = document.getElementById("downloadBtn");
  const warningEl = document.getElementById("warningMsg");

  if (!dropzone || !fileInput) return;

  let selectedFile = null;
  let currentObjectUrl = null;

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / 1024 / 1024).toFixed(2) + " MB";
  }

  function handleFile(file) {
    if (!file) return;
    if (file.type === "image/heic" || file.name.toLowerCase().endsWith(".heic") || file.name.toLowerCase().endsWith(".heif")) {
      alert("iPhone HEIC photo no dey supported yet. Please convert am to JPG first and try again.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      alert("File too big (over 20MB). Pick a smaller photo to avoid browser crash.");
      return;
    }
    if (!file.type.startsWith("image/")) {
      alert("Please select a valid image file (JPG, PNG, or WebP).");
      return;
    }
    selectedFile = file;
    fileLabel.textContent = `Selected: ${file.name} (${formatBytes(file.size)})`;
    resultBox.classList.remove("show");
    if (warningEl) warningEl.textContent = "";
  }

  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); }
  });
  dropzone.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("dragover"); });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault(); dropzone.classList.remove("dragover");
    if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener("change", () => {
    if (fileInput.files.length) handleFile(fileInput.files[0]);
  });

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("load fail")); };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
  }

  async function compressToTarget(img, targetBytes, mime) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    let width = img.naturalWidth;
    let height = img.naturalHeight;
    let bestBlob = null;
    const MAX_DIM = 4000;
    if (width > MAX_DIM || height > MAX_DIM) {
      const scale = MAX_DIM / Math.max(width, height);
      width = Math.round(width * scale); height = Math.round(height * scale);
    }
    for (let scaleStep = 0; scaleStep < 7; scaleStep++) {
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (mime === "image/jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height); }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let low = 0.05, high = 0.95;
      for (let i = 0; i < 8; i++) {
        const mid = (low + high) / 2;
        let blob = await canvasToBlob(canvas, mime, mid);
        if (!blob && mime === "image/webp") {
          blob = await canvasToBlob(canvas, "image/jpeg", mid);
          mime = "image/jpeg";
        }
        if (!blob) break;
        if (blob.size <= targetBytes) { bestBlob = blob; low = mid; } else { high = mid; }
      }
      if (bestBlob && bestBlob.size <= targetBytes) return { blob: bestBlob, mime };
      width *= 0.8; height *= 0.8;
    }
    if (!bestBlob) {
      const last = await canvasToBlob(canvas, mime, 0.08);
      bestBlob = last;
    }
    return { blob: bestBlob, mime };
  }

  compressBtn.addEventListener("click", async () => {
    if (!selectedFile) { alert("Please choose an image first."); return; }
    const targetKb = parseFloat(targetKbInput.value);
    if (!targetKb || targetKb < 5 || targetKb > 10000) { alert("Enter target between 5 KB and 10000 KB."); return; }
    compressBtn.disabled = true;
    compressBtn.textContent = "Compressing...";
    try {
      const img = await loadImage(selectedFile);
      let mime = formatSelect.value;
      const targetBytes = targetKb * 1024;
      const { blob, mime: finalMime } = await compressToTarget(img, targetBytes, mime);
      if (!blob) throw new Error("Compression failed.");
      if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
      currentObjectUrl = URL.createObjectURL(blob);
      const saved = Math.max(0, Math.round(((selectedFile.size - blob.size) / selectedFile.size) * 100));
      origSizeEl.textContent = formatBytes(selectedFile.size);
      newSizeEl.textContent = formatBytes(blob.size);
      savedPctEl.textContent = saved + "%";
      previewImg.src = currentObjectUrl;
      const ext = finalMime === "image/webp" ? "webp" : "jpg";
      const baseName = selectedFile.name.replace(/\.[^/.]+$/, "");
      downloadBtn.href = currentObjectUrl;
      downloadBtn.download = `${baseName}-${Math.round(targetKb)}kb.${ext}`;
      if (blob.size > targetBytes) {
        resultBox.classList.add("warning");
        if (warningEl) warningEl.innerHTML = `⚠️ We try our best, but smallest we fit get na <b>${formatBytes(blob.size)}</b>, still pass ${targetKb}KB. Try WebP format or a smaller original photo.`;
      } else {
        resultBox.classList.remove("warning");
        if (warningEl) warningEl.textContent = `✅ Perfect! E dey under ${targetKb}KB - ready for upload.`;
      }
      resultBox.classList.add("show");
    } catch (err) {
      alert("Could not compress this image. Try another JPG/PNG file.");
    } finally {
      compressBtn.disabled = false;
      compressBtn.textContent = "Compress Image Now";
    }
  });
});
