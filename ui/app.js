const fileInput = document.getElementById("fileInput");
const pageTitle = document.getElementById("pageTitle");
const pagePlaceholder = document.getElementById("pagePlaceholder");
const pdfFrame = document.getElementById("pdfFrame");
const imagePreview = document.getElementById("imagePreview");
const pageFrame = document.getElementById("pageFrame");

let zoomLevel = 1;

const setPreviewVisible = (type, url) => {
  pagePlaceholder.hidden = true;
  pdfFrame.hidden = true;
  imagePreview.hidden = true;

  if (type === "pdf") {
    pdfFrame.src = url;
    pdfFrame.hidden = false;
  } else if (type === "image") {
    imagePreview.src = url;
    imagePreview.hidden = false;
  } else {
    pagePlaceholder.hidden = false;
  }
};

fileInput?.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (!file) return;

  const url = URL.createObjectURL(file);
  const isPdf =
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  const isImage = file.type.startsWith("image/");

  pageTitle.textContent = `Trang 1/1 (${file.name})`;

  if (isPdf) {
    setPreviewVisible("pdf", url);
  } else if (isImage) {
    setPreviewVisible("image", url);
  } else {
    setPreviewVisible(null);
    alert("Chỉ hỗ trợ PDF hoặc ảnh.");
  }
});

const applyZoom = (delta) => {
  zoomLevel = Math.max(0.65, Math.min(1.6, zoomLevel + delta));
  pageFrame.style.transform = `scale(${zoomLevel})`;
  pageFrame.style.transformOrigin = "top center";
};

document.querySelectorAll("[data-zoom]").forEach((button) => {
  button.addEventListener("click", () => {
    const action = button.getAttribute("data-zoom");
    if (action === "in") applyZoom(0.1);
    if (action === "out") applyZoom(-0.1);
    if (action === "reset") {
      zoomLevel = 1;
      pageFrame.style.transform = "scale(1)";
    }
  });
});
