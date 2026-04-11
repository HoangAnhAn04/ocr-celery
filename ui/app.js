const fileInput = document.getElementById("fileInput");
const changeDocBtn = document.getElementById("changeDocBtn");
const templateSelect = document.getElementById("templateSelect");
const pageTitle = document.getElementById("pageTitle");
const pageCounter = document.getElementById("pageCounter");
const pagePrevBtn = document.getElementById("pagePrevBtn");
const pageNextBtn = document.getElementById("pageNextBtn");
const pagePlaceholder = document.getElementById("pagePlaceholder");
const pdfFrame = document.getElementById("pdfFrame");
const pdfCanvas = document.getElementById("pdfCanvas");
const imagePreview = document.getElementById("imagePreview");
const pageFrame = document.getElementById("pageFrame");
const inputTime = document.getElementById("inputTime");

const runOcrBtn = document.getElementById("runOcrBtn");
const clearResultBtn = document.getElementById("clearResultBtn");
const saveNextBtn = document.getElementById("saveNextBtn");
const prevDocBtn = document.getElementById("prevDocBtn");
const backBtn = document.getElementById("backBtn");

const jobStatus = document.getElementById("jobStatus");
const requestIdText = document.getElementById("requestIdText");

const resultSoKyHieu = document.getElementById("resultSoKyHieu");
const resultNgayThang = document.getElementById("resultNgayThang");
const resultTenLoai = document.getElementById("resultTenLoai");
const resultTacGia = document.getElementById("resultTacGia");
const resultToSo = document.getElementById("resultToSo");
const manualNote = document.getElementById("manualNote");

let zoomLevel = 1;
let pollTimer = null;
let currentRequestId = null;
let currentPreviewType = null;
let currentPdfFile = null;
let currentPdfDoc = null;
let currentPdfPage = 1;
let currentPdfPages = 1;
let currentPdfRotation = 0;
let currentPdfRenderTask = null;
let currentPdfRenderTicket = 0;

if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

const CONFIG_STORAGE_KEY = "ocr-ui-request-config-v1";

const requestConfig = {
  apiBaseUrl: "http://localhost:9090",
  s3Path: "",
  customerId: 1,
  configTemplateId: 1,
  callbackUrl: "http://localhost:9090/health",
  accessKey: "",
  secretKey: "",
  endpoint: "",
  documentId: 1,
};

const resultBoxes = {
  soKyHieu: resultSoKyHieu,
  ngayThang: resultNgayThang,
  tenLoai: resultTenLoai,
  tacGia: resultTacGia,
  toSo: resultToSo,
};

const setStatus = (text, type = "idle") => {
  jobStatus.textContent = text;
  jobStatus.className = `status-chip ${type}`;
};

const setRequestId = (value) => {
  requestIdText.textContent = `Request ID: ${value || "--"}`;
};

const toNowString = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const clearResults = () => {
  Object.values(resultBoxes).forEach((el) => {
    if (el) el.textContent = "";
  });
};

const normalizeText = (value) =>
  (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const stopPolling = () => {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
};

const getApiBase = () => requestConfig.apiBaseUrl.trim().replace(/\/$/, "");

const collectSubmitPayload = () => {
  const payload = {
    s3_path: requestConfig.s3Path,
    customer_id: requestConfig.customerId,
    config_template_id: requestConfig.configTemplateId,
    callback_url: requestConfig.callbackUrl,
    access_key: requestConfig.accessKey,
    secret_key: requestConfig.secretKey,
    endpoint: requestConfig.endpoint,
    document_id: requestConfig.documentId,
  };

  return payload;
};

const renderByKey = (key, value) => {
  if (!resultBoxes[key]) return;
  resultBoxes[key].textContent = value || "";
};

const fillFromFieldsArray = (fields) => {
  if (!Array.isArray(fields)) return;

  fields.forEach((field) => {
    const name = normalizeText(field.Name || field.name || "");
    const code = normalizeText(field.Code || field.code || "");
    const value = (field.Value ?? field.value ?? "").toString().trim();

    if (!value) return;

    if (
      name.includes("so") &&
      (name.includes("ky hieu") || code === "skh" || code === "svb")
    ) {
      renderByKey("soKyHieu", value);
      return;
    }

    if (name.includes("ngay") || code === "nt" || code === "nky") {
      renderByKey("ngayThang", value);
      return;
    }

    if (
      name.includes("ten loai") ||
      name.includes("trich yeu") ||
      code === "tlvty" ||
      code === "ttndvb" ||
      code === "tlvb"
    ) {
      renderByKey("tenLoai", value);
      return;
    }

    if (
      name.includes("tac gia") ||
      name.includes("co quan") ||
      code === "tg" ||
      code === "cqbh"
    ) {
      renderByKey("tacGia", value);
      return;
    }

    if (name.includes("to so") || code === "ts") {
      renderByKey("toSo", value);
      return;
    }

    if (name.includes("ghi chu") || code === "gc" || code === "ghichu") {
      renderByKey("ghiChu", value);
    }
  });
};

const fillFromObject = (obj) => {
  if (!obj || typeof obj !== "object") return;

  renderByKey(
    "soKyHieu",
    obj["Số, ký hiệu"] || obj.so_ky_hieu || obj.SKH || obj.SVB || "",
  );
  renderByKey(
    "ngayThang",
    obj["Ngày tháng"] || obj.ngay_thang || obj.NT || obj.NKy || "",
  );
  renderByKey(
    "tenLoai",
    obj["Tên loại và trích yếu"] ||
      obj.ten_loai_va_trich_yeu ||
      obj.TLVTY ||
      obj.TTNDVB ||
      "",
  );
  renderByKey(
    "tacGia",
    obj["Tác giả"] ||
      obj["Cơ quan ban hành"] ||
      obj.tac_gia ||
      obj.TG ||
      obj.CQBH ||
      "",
  );
  renderByKey("toSo", obj["Tờ số"] || obj.to_so || obj.TS || obj.Page || "");
  renderByKey(
    "ghiChu",
    obj["Ghi chú"] || obj.ghi_chu || obj.GC || obj.GHICHU || "",
  );
};

const applyResult = (statusResponse) => {
  const rawResult = statusResponse?.result;
  const resultObj =
    typeof rawResult === "string"
      ? (() => {
          try {
            return JSON.parse(rawResult);
          } catch {
            return null;
          }
        })()
      : rawResult;

  if (!resultObj || typeof resultObj !== "object") return;

  const finalJson =
    resultObj.final_json ||
    resultObj?.data?.json ||
    resultObj?.result?.final_json ||
    null;

  if (finalJson?.fields) {
    fillFromFieldsArray(finalJson.fields);
  }

  if (finalJson) {
    fillFromObject(finalJson);
  }
};

const pollRequestStatus = async () => {
  if (!currentRequestId) return;
  const base = getApiBase();
  if (!base) return;

  try {
    const resp = await fetch(`${base}/api/request-status/${currentRequestId}`);
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }

    const data = await resp.json();
    const status = (data.status || "").toUpperCase();

    if (status === "PENDING" || status === "STARTED" || status === "RETRY") {
      setStatus(`Đang xử lý: ${status}`, "running");
      return;
    }

    if (status === "SUCCESS") {
      setStatus("Xử lý thành công", "success");
      inputTime.textContent = toNowString();
      applyResult(data);
      stopPolling();
      runOcrBtn.disabled = false;
      return;
    }

    if (status === "FAILURE") {
      setStatus("Xử lý thất bại", "error");
      stopPolling();
      runOcrBtn.disabled = false;
      return;
    }

    setStatus(`Trạng thái: ${status || "UNKNOWN"}`, "running");
  } catch (error) {
    setStatus(`Lỗi khi kiểm tra trạng thái: ${error.message}`, "error");
    stopPolling();
    runOcrBtn.disabled = false;
  }
};

const startPolling = () => {
  stopPolling();
  pollTimer = setInterval(pollRequestStatus, 3000);
};

const setPreviewVisible = (type, url) => {
  currentPreviewType = type;
  pagePlaceholder.hidden = true;
  pdfFrame.hidden = true;
  pdfCanvas.hidden = true;
  imagePreview.hidden = true;

  if (type === "pdf") {
    pdfCanvas.hidden = false;
  } else if (type === "image") {
    imagePreview.src = url;
    imagePreview.hidden = false;
  } else {
    pagePlaceholder.hidden = false;
  }
};

const updatePageHeader = () => {
  const fileName = currentPdfFile?.name || "Chưa có tài liệu";
  if (currentPreviewType === "pdf" && currentPdfDoc) {
    pageTitle.textContent = `Trang ${currentPdfPage}/${currentPdfPages} (${fileName})`;
    pageCounter.textContent = `${currentPdfPage}/${currentPdfPages}`;
    return;
  }

  pageCounter.textContent = "1/1";
  pageTitle.textContent = fileName;
};

const renderCurrentPdfPage = async () => {
  if (!currentPdfDoc) return;

  const renderTicket = ++currentPdfRenderTicket;

  if (currentPdfRenderTask) {
    currentPdfRenderTask.cancel();
    try {
      await currentPdfRenderTask.promise;
    } catch {
      // Ignore cancellation errors from previous render requests.
    }
    currentPdfRenderTask = null;
  }

  const page = await currentPdfDoc.getPage(currentPdfPage);
  const baseViewport = page.getViewport({
    scale: 1,
    rotation: currentPdfRotation,
  });

  const frameRect = pageFrame.getBoundingClientRect();
  const padding = 40;
  const maxWidth = Math.max(120, frameRect.width - padding);
  const fitWidthScale = maxWidth / baseViewport.width;
  const finalScale = fitWidthScale * zoomLevel;
  const viewport = page.getViewport({
    scale: finalScale,
    rotation: currentPdfRotation,
  });

  const context = pdfCanvas.getContext("2d");
  pdfCanvas.width = Math.floor(viewport.width);
  pdfCanvas.height = Math.floor(viewport.height);

  currentPdfRenderTask = page.render({
    canvasContext: context,
    viewport,
  });

  try {
    await currentPdfRenderTask.promise;
  } catch (error) {
    if (error?.name !== "RenderingCancelledException") {
      throw error;
    }
    return;
  } finally {
    currentPdfRenderTask = null;
  }

  if (renderTicket !== currentPdfRenderTicket) return;
  updatePageHeader();
};

const loadPdfDocument = async (file) => {
  if (!window.pdfjsLib || !pdfCanvas) {
    pdfFrame.hidden = true;
    pdfCanvas.hidden = true;
    setStatus(
      "Không tải được PDF renderer. Kiểm tra mạng để tải thư viện PDF.js.",
      "error",
    );
    return;
  }

  const fileData = await file.arrayBuffer();
  currentPdfDoc = await window.pdfjsLib.getDocument({ data: fileData }).promise;
  currentPdfPages = currentPdfDoc.numPages || 1;
  currentPdfPage = 1;
  currentPdfRotation = 0;
  zoomLevel = 1;
  await renderCurrentPdfPage();
};

fileInput?.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (!file) return;

  const url = URL.createObjectURL(file);
  const isPdf =
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  const isImage = file.type.startsWith("image/");

  pageTitle.textContent = file.name;

  if (isPdf) {
    currentPdfFile = file;
    currentPdfDoc = null;
    setPreviewVisible("pdf", url);
    loadPdfDocument(file).catch((error) => {
      setStatus(`Không thể render PDF: ${error.message}`, "error");
    });
  } else if (isImage) {
    currentPdfFile = null;
    currentPdfDoc = null;
    currentPdfPage = 1;
    currentPdfPages = 1;
    currentPdfRotation = 0;
    pageCounter.textContent = "1/1";
    setPreviewVisible("image", url);
    imagePreview.dataset.rotation = "0";
    imagePreview.style.transform = `scale(${zoomLevel}) rotate(0deg)`;
    imagePreview.style.transformOrigin = "center center";
  } else {
    currentPdfFile = null;
    currentPdfDoc = null;
    setPreviewVisible(null);
    alert("Chỉ hỗ trợ PDF hoặc ảnh.");
  }

  updatePageHeader();
});

changeDocBtn?.addEventListener("click", () => {
  fileInput?.click();
});

templateSelect?.addEventListener("change", () => {
  requestConfig.configTemplateId = Number(templateSelect.value);
});

runOcrBtn?.addEventListener("click", async () => {
  try {
    clearResults();
    const base = getApiBase();
    const payload = collectSubmitPayload();

    runOcrBtn.disabled = true;
    setStatus("Đang gửi yêu cầu OCR...", "running");

    const resp = await fetch(`${base}/api/submit-ocr`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!resp.ok) {
      throw new Error(`Submit thất bại: HTTP ${resp.status}`);
    }

    const data = await resp.json();
    currentRequestId = data.request_id;
    setRequestId(currentRequestId);
    setStatus("Đã gửi yêu cầu, đang chờ xử lý...", "running");
    inputTime.textContent = toNowString();

    await pollRequestStatus();
    startPolling();
  } catch (error) {
    setStatus(error.message, "error");
    runOcrBtn.disabled = false;
  }
});

clearResultBtn?.addEventListener("click", () => {
  clearResults();
  if (manualNote) {
    manualNote.value = "";
  }
  stopPolling();
  currentRequestId = null;
  setRequestId(null);
  setStatus("Đã xoá kết quả", "idle");
  runOcrBtn.disabled = false;
});

saveNextBtn?.addEventListener("click", () => {
  const payload = {
    request_id: currentRequestId,
    so_ky_hieu: resultSoKyHieu.textContent,
    ngay_thang: resultNgayThang.textContent,
    ten_loai_va_trich_yeu: resultTenLoai.textContent,
    tac_gia: resultTacGia.textContent,
    to_so: resultToSo.textContent,
    ghi_chu: manualNote?.value || "",
    saved_at: new Date().toISOString(),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ocr-result-${currentRequestId || "draft"}.json`;
  a.click();
  URL.revokeObjectURL(url);

  clearResults();
  if (manualNote) {
    manualNote.value = "";
  }
  setStatus("Đã lưu kết quả và chuyển tài liệu kế tiếp", "idle");
});

prevDocBtn?.addEventListener("click", () => {
  setStatus("Chưa cấu hình nguồn danh sách tài liệu", "idle");
});

backBtn?.addEventListener("click", () => {
  if (window.history.length > 1) {
    window.history.back();
  }
});

const applyZoom = (delta) => {
  zoomLevel = Math.max(0.65, Math.min(1.6, zoomLevel + delta));

  if (currentPreviewType === "pdf" && currentPdfDoc) {
    renderCurrentPdfPage().catch((error) => {
      setStatus(`Không thể zoom PDF: ${error.message}`, "error");
    });
    return;
  }

  if (currentPreviewType === "image") {
    const rotation = Number(imagePreview.dataset.rotation || "0");
    imagePreview.style.transform = `scale(${zoomLevel}) rotate(${rotation}deg)`;
    imagePreview.style.transformOrigin = "center center";
  }
};

const gotoPdfPage = (nextPage) => {
  if (!currentPdfDoc) return;
  const bounded = Math.min(Math.max(nextPage, 1), currentPdfPages);
  if (bounded === currentPdfPage) return;
  currentPdfPage = bounded;
  renderCurrentPdfPage().catch((error) => {
    setStatus(`Không thể chuyển trang PDF: ${error.message}`, "error");
  });
};

pagePrevBtn?.addEventListener("click", () => gotoPdfPage(currentPdfPage - 1));
pageNextBtn?.addEventListener("click", () => gotoPdfPage(currentPdfPage + 1));

document.querySelectorAll("[data-zoom]").forEach((button) => {
  button.addEventListener("click", () => {
    const action = button.getAttribute("data-zoom");
    if (action === "in") applyZoom(0.1);
    if (action === "out") applyZoom(-0.1);
    if (action === "rotate") {
      if (currentPreviewType === "pdf" && currentPdfDoc) {
        currentPdfRotation = (currentPdfRotation + 90) % 360;
        renderCurrentPdfPage().catch((error) => {
          setStatus(`Không thể xoay PDF: ${error.message}`, "error");
        });
      }

      if (currentPreviewType === "image") {
        const current = Number(imagePreview.dataset.rotation || "0");
        const next = (current + 90) % 360;
        imagePreview.dataset.rotation = String(next);
        imagePreview.style.transform = `scale(${zoomLevel}) rotate(${next}deg)`;
        imagePreview.style.transformOrigin = "center center";
      }
    }
  });
});

window.addEventListener("resize", () => {
  if (currentPreviewType === "pdf" && currentPdfDoc) {
    renderCurrentPdfPage().catch(() => {});
  }
});

requestConfig.configTemplateId = Number(templateSelect?.value || 1);
