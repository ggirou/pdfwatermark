(() => {
  'use strict';

  const MAX_FILE_SIZE = 25 * 1024 * 1024;
  const PREVIEW_MAX_EDGE = 1500;
  const EXPORT_DPI = 200;
  const MAX_CANVAS_PIXELS = 24_000_000;
  const $ = (selector) => document.querySelector(selector);

  const ui = {
    input: $('#file-input'), choose: $('#choose-file'), browse: $('#browse-link'),
    text: $('#watermark-text'), size: $('#size'), angle: $('#angle'), spacing: $('#spacing'),
    color: $('#color'), repeat: $('#repeat'), sizeValue: $('#size-value'),
    angleValue: $('#angle-value'), spacingValue: $('#spacing-value'), colorValue: $('.color-value'),
    empty: $('#empty-state'), loading: $('#loading-state'), loadingMessage: $('#loading-message'),
    error: $('#error-state'), canvasWrap: $('#canvas-wrap'), previewCanvas: $('#preview-canvas'),
    pageControls: $('#page-controls'), pageNumber: $('#page-number'), pageCount: $('#page-count'),
    previous: $('#previous-page'), next: $('#next-page'), zoom: $('#preview-zoom'),
    fileInfo: $('#file-info'), fileIcon: $('#file-type-icon'), fileName: $('#file-name'), fileMeta: $('#file-meta'),
    hint: $('#preview-hint'), actions: $('#download-actions'), downloadImage: $('#download-image'),
    downloadPdf: $('#download-pdf'), progress: $('#progress-wrap'), progressBar: $('#progress-bar'),
    progressLabel: $('#progress-label')
  };

  const state = { file: null, kind: null, image: null, pdf: null, page: 1, pageCount: 1, previewBase: null, busy: false, loadId: 0 };
  const previewContext = ui.previewCanvas.getContext('2d');

  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  const formatBytes = (bytes) => bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} Ko`
    : `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;

  function settings() {
    return {
      text: ui.text.value.trim(),
      size: Number(ui.size.value) / 100,
      angle: Number(ui.angle.value),
      spacing: Number(ui.spacing.value) / 100,
      color: ui.color.value,
      repeat: ui.repeat.checked
    };
  }

  function updateControlLabels() {
    ui.sizeValue.value = `${ui.size.value} %`;
    ui.angleValue.value = `${Number(ui.angle.value) < 0 ? '−' : '+'}${Math.abs(Number(ui.angle.value))}°`;
    ui.spacingValue.value = `${ui.spacing.value} %`;
    ui.colorValue.textContent = ui.color.value.toUpperCase();
    ui.colorValue.nextElementSibling.style.backgroundColor = ui.color.value;
    if (state.previewBase) drawPreview();
  }

  function drawWatermark(context, width, height, options) {
    if (!options.text) return;
    const shortEdge = Math.min(width, height);
    const fontSize = Math.max(12, shortEdge * options.size);
    const gap = shortEdge * options.spacing;
    const diagonal = Math.hypot(width, height);
    context.save();
    context.translate(width / 2, height / 2);
    context.rotate(options.angle * Math.PI / 180);
    context.font = `700 ${fontSize}px Arial, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = options.color;
    context.globalAlpha = 0.31;

    if (options.repeat) {
      const textWidth = context.measureText(options.text).width;
      const stepX = Math.max(textWidth + gap, fontSize * 2.4);
      const stepY = Math.max(fontSize * 2.2 + gap, fontSize * 3);
      const columns = Math.ceil((diagonal * 2) / stepX) + 1;
      const rows = Math.ceil((diagonal * 2) / stepY) + 1;
      for (let row = -Math.ceil(rows / 2); row <= Math.ceil(rows / 2); row += 1) {
        const offset = row % 2 === 0 ? 0 : stepX / 2;
        for (let column = -Math.ceil(columns / 2); column <= Math.ceil(columns / 2); column += 1) {
          context.fillText(options.text, column * stepX + offset, row * stepY);
        }
      }
    } else {
      context.fillText(options.text, 0, 0, width * 0.84);
    }
    context.restore();
  }

  function drawPreview() {
    if (!state.previewBase) return;
    const { width, height } = state.previewBase;
    ui.previewCanvas.width = width;
    ui.previewCanvas.height = height;
    previewContext.clearRect(0, 0, width, height);
    previewContext.drawImage(state.previewBase, 0, 0, width, height);
    drawWatermark(previewContext, width, height, settings());
    ui.zoom.textContent = `${Math.round(Math.min(1, 1500 / Math.max(width, height)) * 100)} %`;
  }

  function showError(message) {
    ui.loading.hidden = true;
    ui.empty.hidden = true;
    ui.canvasWrap.hidden = true;
    ui.error.textContent = message;
    ui.error.hidden = false;
    ui.hint.hidden = false;
    ui.hint.textContent = 'Importez un autre fichier pour continuer';
  }

  function rejectFile(message) {
    state.file = null;
    state.kind = null;
    state.image = null;
    state.pdf = null;
    state.previewBase = null;
    ui.fileInfo.hidden = true;
    ui.actions.hidden = true;
    ui.pageControls.hidden = true;
    showError(message);
  }

  function fitCanvas(source, maxEdge = PREVIEW_MAX_EDGE) {
    const scale = Math.min(1, maxEdge / Math.max(source.width, source.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  async function renderPdfPage(pageNumber, options = {}) {
    const page = await state.pdf.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetScale = options.dpi ? options.dpi / 72 : Math.min(PREVIEW_MAX_EDGE / Math.max(baseViewport.width, baseViewport.height), 2);
    const pixelScale = Math.sqrt(MAX_CANVAS_PIXELS / (baseViewport.width * baseViewport.height));
    const scale = Math.min(targetScale, pixelScale);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    return canvas;
  }

  async function loadFile(file) {
    if (!file) return;
    const loadId = ++state.loadId;
    if (file.size > MAX_FILE_SIZE) {
      rejectFile('Ce fichier dépasse la limite de 25 Mo. Choisissez un fichier plus léger.');
      return;
    }
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImage = ['image/png', 'image/jpeg'].includes(file.type) || /\.(png|jpe?g)$/i.test(file.name);
    if (!isPdf && !isImage) {
      rejectFile('Format non pris en charge. Choisissez un PDF, une image PNG ou une image JPG.');
      return;
    }

    state.file = file;
    state.kind = isPdf ? 'pdf' : 'image';
    state.image = null;
    state.pdf = null;
    state.page = 1;
    state.pageCount = 1;
    state.previewBase = null;
    ui.error.hidden = true;
    ui.empty.hidden = true;
    ui.canvasWrap.hidden = true;
    ui.loading.hidden = false;
    ui.loadingMessage.textContent = 'Chargement du document…';
    ui.fileInfo.hidden = false;
    ui.fileIcon.textContent = isPdf ? 'PDF' : 'IMG';
    ui.fileName.textContent = file.name;
    ui.fileMeta.textContent = `${formatBytes(file.size)} · Préparation`;
    ui.fileName.title = file.name;
    ui.actions.hidden = false;
    ui.downloadPdf.hidden = false;
    ui.pageControls.hidden = true;

    try {
      if (isPdf) {
        if (!window.pdfjsLib) throw new Error('La bibliothèque PDF.js n’a pas pu être chargée. Vérifiez votre connexion puis rechargez la page.');
        const data = new Uint8Array(await file.arrayBuffer());
        const pdf = await pdfjsLib.getDocument({ data }).promise;
        if (loadId !== state.loadId) return;
        state.pdf = pdf;
        state.pageCount = pdf.numPages;
        ui.pageControls.hidden = pdf.numPages <= 1;
        ui.pageCount.textContent = String(pdf.numPages);
        ui.fileMeta.textContent = `${formatBytes(file.size)} · ${pdf.numPages} page${pdf.numPages > 1 ? 's' : ''}`;
        state.previewBase = await renderPdfPage(1);
      } else {
        const image = new Image();
        image.src = URL.createObjectURL(file);
        await image.decode();
        URL.revokeObjectURL(image.src);
        if (loadId !== state.loadId) return;
        state.image = image;
        state.previewBase = fitCanvas(image);
        ui.fileMeta.textContent = `${formatBytes(file.size)} · ${image.naturalWidth} × ${image.naturalHeight} px`;
        ui.downloadPdf.hidden = false;
      }
      if (loadId !== state.loadId) return;
      ui.loading.hidden = true;
      ui.canvasWrap.hidden = false;
      ui.hint.hidden = true;
      ui.previous.disabled = true;
      ui.next.disabled = state.pageCount <= 1;
      drawPreview();
    } catch (error) {
      if (loadId !== state.loadId) return;
      showError(error?.message || 'Impossible de lire ce document. Vérifiez le fichier et réessayez.');
    }
  }

  async function changePage(nextPage) {
    if (!state.pdf || nextPage < 1 || nextPage > state.pageCount) return;
    ui.loading.hidden = false;
    ui.loadingMessage.textContent = 'Chargement de la page…';
    ui.canvasWrap.hidden = true;
    try {
      state.previewBase = await renderPdfPage(nextPage);
      state.page = nextPage;
      ui.pageNumber.textContent = String(nextPage);
      ui.previous.disabled = nextPage === 1;
      ui.next.disabled = nextPage === state.pageCount;
      drawPreview();
      ui.loading.hidden = true;
      ui.canvasWrap.hidden = false;
    } catch (error) {
      showError(error?.message || 'Impossible de rendre cette page.');
    }
  }

  function canvasWithWatermark(source, maxPixels = MAX_CANVAS_PIXELS) {
    let scale = Math.min(1, Math.sqrt(maxPixels / (source.width * source.height)));
    const width = Math.max(1, Math.floor(source.width * scale));
    const height = Math.max(1, Math.floor(source.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);
    drawWatermark(context, width, height, settings());
    return canvas;
  }

  function setBusy(busy, label = 'Préparation…', progress = 0) {
    state.busy = busy;
    ui.downloadPdf.disabled = busy;
    ui.downloadImage.disabled = busy;
    ui.progress.hidden = !busy;
    ui.progressLabel.textContent = label;
    ui.progressBar.style.width = `${progress}%`;
  }

  function safeFileBase() {
    return (state.file?.name.replace(/\.[^.]+$/, '') || 'document').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 100);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function getExportSource(pageNumber) {
    if (state.kind === 'image') return state.image;
    return renderPdfPage(pageNumber, { dpi: EXPORT_DPI });
  }

  async function exportImage() {
    if (!state.file || state.busy) return;
    setBusy(true, 'Création du PNG…', 20);
    try {
      const source = await getExportSource(state.kind === 'pdf' ? state.page : 1);
      const canvas = canvasWithWatermark(source);
      canvas.toBlob((blob) => {
        if (!blob) { setBusy(false); showError('Impossible de créer cette image.'); return; }
        downloadBlob(blob, `${safeFileBase()}-watermark.png`);
        setBusy(false, 'Terminé', 100);
      }, 'image/png');
    } catch (error) {
      setBusy(false);
      showError(error?.message || 'Impossible de créer l’image.');
    }
  }

  async function exportPdf() {
    if (!state.file || state.busy || !window.jspdf?.jsPDF) {
      if (!window.jspdf?.jsPDF) showError('La bibliothèque d’export PDF n’a pas pu être chargée. Vérifiez votre connexion puis rechargez la page.');
      return;
    }
    const total = state.kind === 'pdf' ? state.pageCount : 1;
    setBusy(true, `Préparation de la page 1 sur ${total}…`, 0);
    try {
      let documentPdf = null;
      for (let index = 1; index <= total; index += 1) {
        ui.progressLabel.textContent = `Filigrane de la page ${index} sur ${total}…`;
        ui.progressBar.style.width = `${Math.round(((index - 1) / total) * 90)}%`;
        const source = state.kind === 'pdf'
          ? await renderPdfPage(index, { dpi: EXPORT_DPI })
          : await getExportSource(index);
        const watermarked = canvasWithWatermark(source);
        let widthPt;
        let heightPt;
        if (state.kind === 'pdf') {
          const page = await state.pdf.getPage(index);
          const pageSize = page.getViewport({ scale: 1 });
          widthPt = pageSize.width;
          heightPt = pageSize.height;
        } else {
          widthPt = source.naturalWidth * 72 / EXPORT_DPI;
          heightPt = source.naturalHeight * 72 / EXPORT_DPI;
        }
        const orientation = widthPt > heightPt ? 'landscape' : 'portrait';
        if (!documentPdf) {
          documentPdf = new window.jspdf.jsPDF({ orientation, unit: 'pt', format: [widthPt, heightPt], compress: true, putOnlyUsedFonts: true });
        } else {
          documentPdf.addPage([widthPt, heightPt], orientation);
        }
        documentPdf.addImage(watermarked.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, widthPt, heightPt, undefined, 'FAST');
        watermarked.width = 1;
        watermarked.height = 1;
        if (index % 2 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      }
      setBusy(true, 'Finalisation du PDF…', 95);
      const blob = documentPdf.output('blob');
      downloadBlob(blob, `${safeFileBase()}-watermark.pdf`);
      setBusy(false, 'Terminé', 100);
    } catch (error) {
      setBusy(false);
      showError(error?.message || 'Impossible de créer le PDF. Essayez un fichier plus léger.');
    }
  }

  ui.choose.addEventListener('click', () => ui.input.click());
  ui.browse.addEventListener('click', () => ui.input.click());
  ui.input.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    loadFile(file);
  });
  for (const control of [ui.text, ui.size, ui.angle, ui.spacing, ui.color, ui.repeat]) {
    control.addEventListener(control === ui.text ? 'input' : 'input', updateControlLabels);
    if (control === ui.repeat || control === ui.color) control.addEventListener('change', updateControlLabels);
  }
  ui.previous.addEventListener('click', () => changePage(state.page - 1));
  ui.next.addEventListener('click', () => changePage(state.page + 1));
  ui.downloadImage.addEventListener('click', exportImage);
  ui.downloadPdf.addEventListener('click', exportPdf);

  const stage = $('#preview-stage');
  for (const eventName of ['dragenter', 'dragover']) {
    stage.addEventListener(eventName, (event) => { event.preventDefault(); stage.classList.add('is-dragging'); });
  }
  for (const eventName of ['dragleave', 'drop']) {
    stage.addEventListener(eventName, (event) => { event.preventDefault(); stage.classList.remove('is-dragging'); });
  }
  stage.addEventListener('drop', (event) => loadFile(event.dataTransfer?.files?.[0]));

  const today = new Date();
  const dateText = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  ui.text.value = `EXAMPLE ${dateText}`;
  updateControlLabels();
})();
