/**
 * NoPayPDF - PDF to JPG / PNG Client-Side Controller
 * 100% In-Browser Execution via PDF.js & JSZip
 */

(function () {
    'use strict';

    // DOM Elements
    const dropzoneView = document.getElementById('dropzone-view');
    const workspaceView = document.getElementById('workspace-view');
    const dropzoneEl = document.getElementById('pdf-to-jpg-dropzone');
    const fileInput = document.getElementById('pdf-to-jpg-file-input');
    const changeFileBtn = document.getElementById('change-file-btn');
    const docNameEl = document.getElementById('doc-name');
    const docSizeEl = document.getElementById('doc-size');
    const docPageCountEl = document.getElementById('doc-page-count');

    // Settings
    const formatRadios = document.querySelectorAll('input[name="image-format"]');
    const dpiSelect = document.getElementById('dpi-select');
    const dpiWarning = document.getElementById('dpi-warning');
    const qualitySliderContainer = document.getElementById('quality-slider-container');
    const qualitySlider = document.getElementById('jpg-quality');
    const qualityDisplay = document.getElementById('quality-display');

    // Page Scope
    const scopeRadios = document.querySelectorAll('input[name="page-scope"]');
    const customRangeRow = document.getElementById('custom-range-row');
    const rangeInput = document.getElementById('page-range-input');
    const rangeFeedback = document.getElementById('range-preview-feedback');
    const selectedPagesCountEl = document.getElementById('selected-pages-count');
    const pagesPreviewGrid = document.getElementById('pages-preview-grid');
    const selectAllBtn = document.getElementById('p2j-select-all');
    const selectOddBtn = document.getElementById('p2j-select-odd');
    const selectEvenBtn = document.getElementById('p2j-select-even');
    const selectInvertBtn = document.getElementById('p2j-select-invert');
    const selectClearBtn = document.getElementById('p2j-select-clear');

    // Preview Modal
    const previewModal = document.getElementById('p2j-preview-modal');
    const previewModalTitle = document.getElementById('p2j-modal-title');
    const previewModalImg = document.getElementById('p2j-modal-img');
    const previewModalCanvas = document.getElementById('p2j-modal-canvas');
    const previewModalCloseBtn = document.getElementById('p2j-modal-close-btn');
    let lastModalTrigger = null;

    // Action & Result
    const convertBtn = document.getElementById('convert-action-btn');
    const progressContainer = document.getElementById('convert-progress-container');
    const resultView = document.getElementById('result-view');
    const resultSummary = document.getElementById('result-summary');
    const downloadZipBtn = document.getElementById('download-zip-btn');
    const convertedImagesGrid = document.getElementById('converted-images-grid');
    const resetBtn = document.getElementById('convert-reset-btn');
    const errorAlert = document.getElementById('error-alert');
    const errorMessage = document.getElementById('error-message');
    const errorDismissBtn = document.getElementById('error-dismiss-btn');

    // State
    const progress = PDFCore.createProgress(progressContainer);
    let currentFile = null;
    let currentPdfProxy = null;
    let totalPages = 0;
    let selectedPages = new Set();
    let renderAbortCtrl = null;
    let convertedEntries = []; // Array<{ pageNum: number, name: string, blob: Blob, url: string, width: number, height: number, sizeBytes: number }>

    function showError(msg) {
        if (!errorAlert || !errorMessage) return;
        errorMessage.textContent = msg;
        errorAlert.classList.remove('hidden');
    }

    function clearError() {
        if (errorAlert) errorAlert.classList.add('hidden');
    }

    if (errorDismissBtn) {
        errorDismissBtn.addEventListener('click', clearError);
    }

    function cleanupPreviews() {
        if (renderAbortCtrl) {
            renderAbortCtrl.abort();
            renderAbortCtrl = null;
        }
        if (currentPdfProxy) {
            try { currentPdfProxy.destroy(); } catch (e) {}
            currentPdfProxy = null;
        }
        convertedEntries.forEach(entry => {
            if (entry.url) {
                try { URL.revokeObjectURL(entry.url); } catch (e) {}
            }
        });
        convertedEntries = [];
        selectedPages.clear();
        pagesPreviewGrid.innerHTML = '';
        convertedImagesGrid.innerHTML = '';
    }

    // Format toggle (JPG / PNG / WebP / TIFF)
    formatRadios.forEach(radio => {
        radio.addEventListener('change', () => {
            const val = document.querySelector('input[name="image-format"]:checked')?.value || 'jpg';
            const usesLossyQuality = val === 'jpg' || val === 'webp';
            if (qualitySliderContainer) {
                qualitySliderContainer.classList.toggle('hidden', !usesLossyQuality);
            }
        });
    });

    function applyQuickSelection(pagesFn) {
        if (totalPages === 0) return;
        selectedPages = pagesFn();
        const isAll = selectedPages.size === totalPages;
        const targetScopeRadio = document.querySelector(`input[name="page-scope"][value="${isAll ? 'all' : 'custom'}"]`);
        if (targetScopeRadio) targetScopeRadio.checked = true;
        if (customRangeRow) customRangeRow.classList.toggle('hidden', isAll);
        if (!isAll) syncRangeInputFromSelection();
        updateThumbnailSelectionUI();
    }

    if (selectAllBtn) {
        selectAllBtn.addEventListener('click', () => applyQuickSelection(() => {
            const s = new Set();
            for (let i = 1; i <= totalPages; i++) s.add(i);
            return s;
        }));
    }
    if (selectOddBtn) {
        selectOddBtn.addEventListener('click', () => applyQuickSelection(() => {
            const s = new Set();
            for (let i = 1; i <= totalPages; i += 2) s.add(i);
            return s;
        }));
    }
    if (selectEvenBtn) {
        selectEvenBtn.addEventListener('click', () => applyQuickSelection(() => {
            const s = new Set();
            for (let i = 2; i <= totalPages; i += 2) s.add(i);
            return s;
        }));
    }
    if (selectInvertBtn) {
        selectInvertBtn.addEventListener('click', () => applyQuickSelection(() => {
            const s = new Set();
            for (let i = 1; i <= totalPages; i++) {
                if (!selectedPages.has(i)) s.add(i);
            }
            return s;
        }));
    }
    if (selectClearBtn) {
        selectClearBtn.addEventListener('click', () => applyQuickSelection(() => new Set()));
    }

    // Quality slider display
    if (qualitySlider && qualityDisplay) {
        qualitySlider.addEventListener('input', () => {
            qualityDisplay.textContent = `${qualitySlider.value}%`;
        });
    }

    // DPI warning
    if (dpiSelect && dpiWarning) {
        dpiSelect.addEventListener('change', () => {
            const dpi = parseInt(dpiSelect.value, 10);
            if (dpi === 300 && totalPages > 20) {
                dpiWarning.classList.remove('hidden');
            } else {
                dpiWarning.classList.add('hidden');
            }
        });
    }

    // Scope toggle (All vs Custom)
    scopeRadios.forEach(radio => {
        radio.addEventListener('change', () => {
            const isCustom = document.querySelector('input[name="page-scope"]:checked')?.value === 'custom';
            if (customRangeRow) {
                if (isCustom) {
                    customRangeRow.classList.remove('hidden');
                    syncRangeInputFromSelection();
                } else {
                    customRangeRow.classList.add('hidden');
                    // Select all
                    selectedPages.clear();
                    for (let i = 1; i <= totalPages; i++) selectedPages.add(i);
                    updateThumbnailSelectionUI();
                }
            }
        });
    });

    function syncRangeInputFromSelection() {
        if (!rangeInput) return;
        const sorted = Array.from(selectedPages).sort((a, b) => a - b);
        if (sorted.length === 0) {
            rangeInput.value = '';
            return;
        }
        // Build ranges
        const ranges = [];
        let start = sorted[0];
        let end = sorted[0];

        for (let i = 1; i < sorted.length; i++) {
            if (sorted[i] === end + 1) {
                end = sorted[i];
            } else {
                ranges.push(start === end ? `${start}` : `${start}-${end}`);
                start = sorted[i];
                end = sorted[i];
            }
        }
        ranges.push(start === end ? `${start}` : `${start}-${end}`);
        rangeInput.value = ranges.join(', ');
        validateRangeInput();
    }

    function validateRangeInput() {
        if (!rangeInput || !rangeFeedback) return { valid: false, flatPages: [] };
        const val = rangeInput.value.trim();
        const parsed = PDFRender.parsePageRanges(val, totalPages);

        if (!parsed.valid) {
            rangeFeedback.textContent = parsed.error;
            rangeFeedback.className = 'text-xs text-red-600 mt-1 font-medium';
            return parsed;
        }

        rangeFeedback.textContent = `Valid selection: ${parsed.flatPages.length} page(s) selected.`;
        rangeFeedback.className = 'text-xs text-emerald-600 mt-1 font-medium';
        return parsed;
    }

    if (rangeInput) {
        rangeInput.addEventListener('input', () => {
            const parsed = validateRangeInput();
            if (parsed.valid) {
                selectedPages = new Set(parsed.flatPages);
                updateThumbnailSelectionUI();
            }
        });
    }

    function updateThumbnailSelectionUI() {
        if (selectedPagesCountEl) {
            selectedPagesCountEl.textContent = selectedPages.size;
        }
        const cards = pagesPreviewGrid.querySelectorAll('.page-thumbnail-card');
        cards.forEach(card => {
            const p = parseInt(card.dataset.page, 10);
            const isSelected = selectedPages.has(p);
            const chk = card.querySelector('.page-checkbox');
            if (chk) chk.checked = isSelected;
            if (isSelected) {
                card.classList.add('selected');
            } else {
                card.classList.remove('selected');
            }
        });
    }

    // Load file and initiate previews
    async function handleFileLoaded(file) {
        clearError();
        cleanupPreviews();

        currentFile = file;
        docNameEl.textContent = file.name;
        docSizeEl.textContent = PDFCore.formatBytes(file.size);

        try {
            const buffer = await file.arrayBuffer();
            const { pdfProxy, numPages } = await PDFRender.loadPreviewDocument(buffer);
            currentPdfProxy = pdfProxy;
            totalPages = numPages;
            docPageCountEl.textContent = numPages;

            // Default all pages selected
            for (let i = 1; i <= numPages; i++) selectedPages.add(i);

            // Check DPI warning
            if (dpiSelect && parseInt(dpiSelect.value, 10) === 300 && totalPages > 20) {
                dpiWarning?.classList.remove('hidden');
            } else {
                dpiWarning?.classList.add('hidden');
            }

            dropzoneView.classList.add('hidden');
            resultView.classList.add('hidden');
            workspaceView.classList.remove('hidden');

            renderThumbnails();
        } catch (err) {
            console.error('PDF to JPG load error:', err);
            showError(`Failed to read "${file.name}": ${PDFCore.formatPdfError(err)}`);
            cleanupPreviews();
            workspaceView.classList.add('hidden');
            dropzoneView.classList.remove('hidden');
        }
    }

    async function renderThumbnails() {
        if (!currentPdfProxy) return;
        pagesPreviewGrid.innerHTML = '';
        renderAbortCtrl = new AbortController();
        const signal = renderAbortCtrl.signal;

        for (let i = 1; i <= totalPages; i++) {
            const card = document.createElement('div');
            card.className = 'page-thumbnail-card bg-white p-2 rounded-xl border border-slate-200 shadow-xs flex flex-col items-center justify-between cursor-pointer relative';
            card.dataset.page = i;

            card.innerHTML = `
                <div class="w-full flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1 px-0.5">
                    <span>#${i}</span>
                    <input type="checkbox" class="page-checkbox rounded text-blue-600 focus:ring-blue-500 pointer-events-none" checked>
                </div>
                <div class="canvas-wrapper w-full h-[120px] flex items-center justify-center bg-slate-50 rounded-lg overflow-hidden border border-slate-100">
                    <span class="text-[10px] text-slate-400 loading-indicator animate-pulse">Loading...</span>
                </div>
            `;

            card.addEventListener('click', () => {
                const p = parseInt(card.dataset.page, 10);
                if (selectedPages.has(p)) {
                    selectedPages.delete(p);
                } else {
                    selectedPages.add(p);
                }

                // If scope is "all", automatically switch to "custom" on individual deselect
                const scopeCustomRadio = document.querySelector('input[name="page-scope"][value="custom"]');
                if (scopeCustomRadio && selectedPages.size < totalPages) {
                    scopeCustomRadio.checked = true;
                    customRangeRow?.classList.remove('hidden');
                }
                syncRangeInputFromSelection();
                updateThumbnailSelectionUI();
            });

            pagesPreviewGrid.appendChild(card);
        }

        updateThumbnailSelectionUI();

        await PDFRender.renderThumbnailsBatched(currentPdfProxy, pagesPreviewGrid, {
            batchSize: 6,
            signal,
            maxWidth: 150,
            onPageRendered: (pageNum, canvas) => {
                const card = pagesPreviewGrid.querySelector(`.page-thumbnail-card[data-page="${pageNum}"]`);
                if (card) {
                    const wrapper = card.querySelector('.canvas-wrapper');
                    if (wrapper) {
                        canvas.className = 'page-thumbnail-canvas max-h-[120px]';
                        wrapper.innerHTML = '';
                        wrapper.appendChild(canvas);
                    }
                }
            }
        });

        if (typeof lucide !== 'undefined') {
            lucide.createIcons();
        }
    }

    // Dropzone setup
    PDFCore.initDropzone({
        dropzoneEl,
        inputEl: fileInput,
        multiple: false,
        onFilesAdded: (files) => {
            if (files.length > 0) handleFileLoaded(files[0]);
        },
        onError: (errs) => showError(errs.join(' '))
    });

    if (changeFileBtn) {
        changeFileBtn.addEventListener('click', () => {
            fileInput.value = '';
            fileInput.click();
        });
    }

    function encodeCanvasToBaselineTiff(canvas, dpi) {
        const w = canvas.width;
        const h = canvas.height;
        const rgba = canvas.getContext('2d').getImageData(0, 0, w, h).data;
        const pixelBytes = w * h * 3;
        const headerOffset = 8;
        const ifdCount = 12;
        const ifdBytes = 2 + ifdCount * 12 + 4;
        const extraDataStart = headerOffset + ifdBytes; // 158
        const bitsPerSampleOffset = extraDataStart; // 6 bytes
        const xResOffset = extraDataStart + 6; // 8 bytes
        const yResOffset = extraDataStart + 14; // 8 bytes
        const pixelStart = extraDataStart + 22; // 180

        const buf = new ArrayBuffer(pixelStart + pixelBytes);
        const view = new DataView(buf);
        const out = new Uint8Array(buf);

        // Little-endian TIFF header ("II", 42, IFD offset 8)
        view.setUint8(0, 0x49);
        view.setUint8(1, 0x49);
        view.setUint16(2, 42, true);
        view.setUint32(4, headerOffset, true);
        view.setUint16(headerOffset, ifdCount, true);

        let entryPos = headerOffset + 2;
        const writeTag = (tag, type, count, valueOrOffset) => {
            view.setUint16(entryPos, tag, true);
            view.setUint16(entryPos + 2, type, true);
            view.setUint32(entryPos + 4, count, true);
            if (type === 3 && count === 1) {
                view.setUint16(entryPos + 8, valueOrOffset, true);
                view.setUint16(entryPos + 10, 0, true);
            } else {
                view.setUint32(entryPos + 8, valueOrOffset, true);
            }
            entryPos += 12;
        };

        writeTag(256, 4, 1, w); // ImageWidth
        writeTag(257, 4, 1, h); // ImageLength
        writeTag(258, 3, 3, bitsPerSampleOffset); // BitsPerSample [8,8,8]
        writeTag(259, 3, 1, 1); // Compression: uncompressed
        writeTag(262, 3, 1, 2); // PhotometricInterpretation: RGB
        writeTag(273, 4, 1, pixelStart); // StripOffsets
        writeTag(277, 3, 1, 3); // SamplesPerPixel
        writeTag(278, 4, 1, h); // RowsPerStrip
        writeTag(279, 4, 1, pixelBytes); // StripByteCounts
        writeTag(282, 5, 1, xResOffset); // XResolution
        writeTag(283, 5, 1, yResOffset); // YResolution
        writeTag(296, 3, 1, 2); // ResolutionUnit: inch
        view.setUint32(entryPos, 0, true); // Next IFD = 0

        view.setUint16(bitsPerSampleOffset, 8, true);
        view.setUint16(bitsPerSampleOffset + 2, 8, true);
        view.setUint16(bitsPerSampleOffset + 4, 8, true);

        const safeDpi = Math.max(72, Math.round(dpi || 150));
        view.setUint32(xResOffset, safeDpi, true);
        view.setUint32(xResOffset + 4, 1, true);
        view.setUint32(yResOffset, safeDpi, true);
        view.setUint32(yResOffset + 4, 1, true);

        let pOut = pixelStart;
        for (let i = 0; i < rgba.length; i += 4) {
            out[pOut++] = rgba[i];
            out[pOut++] = rgba[i + 1];
            out[pOut++] = rgba[i + 2];
        }

        return new Blob([buf], { type: 'image/tiff' });
    }

    async function openPreviewModal({ title, imgUrl, isTiff, pageNum, triggerEl }) {
        if (!previewModal) return;
        lastModalTrigger = triggerEl || document.activeElement;
        if (previewModalTitle) previewModalTitle.textContent = title || 'Image Preview';

        if (!isTiff && imgUrl && previewModalImg) {
            previewModalCanvas?.classList.add('hidden');
            previewModalImg.src = imgUrl;
            previewModalImg.classList.remove('hidden');
        } else if (currentPdfProxy && pageNum && previewModalCanvas) {
            previewModalImg?.classList.add('hidden');
            previewModalCanvas.classList.remove('hidden');
            await PDFRender.renderPageToCanvas(currentPdfProxy, pageNum, {
                maxWidth: 1100,
                targetCanvas: previewModalCanvas,
            });
        }
        previewModal.classList.remove('hidden');
        previewModalCloseBtn?.focus();
    }

    function closePreviewModal() {
        if (!previewModal || previewModal.classList.contains('hidden')) return;
        previewModal.classList.add('hidden');
        if (previewModalImg) previewModalImg.src = '';
        if (lastModalTrigger && typeof lastModalTrigger.focus === 'function') {
            lastModalTrigger.focus();
        }
    }

    previewModalCloseBtn?.addEventListener('click', closePreviewModal);
    previewModal?.addEventListener('click', (e) => {
        if (e.target === previewModal) closePreviewModal();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && previewModal && !previewModal.classList.contains('hidden')) {
            e.preventDefault();
            closePreviewModal();
        }
    });

    // Conversion Execution Engine
    if (convertBtn) {
        convertBtn.addEventListener('click', async () => {
            clearError();
            if (resultView) resultView.classList.add('hidden');
            if (!currentPdfProxy || totalPages === 0) {
                showError('Please select a valid PDF file first.');
                return;
            }

            const scope = document.querySelector('input[name="page-scope"]:checked')?.value || 'all';
            if (scope === 'custom') {
                const parsed = validateRangeInput();
                if (!parsed.valid || parsed.flatPages.length === 0) {
                    showError(parsed.error || 'Please enter valid page ranges to convert.');
                    return;
                }
                selectedPages = new Set(parsed.flatPages);
                updateThumbnailSelectionUI();
            }

            const targetPages = Array.from(selectedPages).sort((a, b) => a - b);
            if (targetPages.length === 0) {
                showError('Please select at least one page to convert.');
                return;
            }

            const FORMAT_META = {
                jpg: { mime: 'image/jpeg', ext: 'jpg' },
                png: { mime: 'image/png', ext: 'png' },
                webp: { mime: 'image/webp', ext: 'webp' },
                tif: { mime: 'image/tiff', ext: 'tif' },
            };
            const format = document.querySelector('input[name="image-format"]:checked')?.value || 'jpg';
            const fmtMeta = FORMAT_META[format] || FORMAT_META.jpg;
            const mimeType = fmtMeta.mime;
            const ext = fmtMeta.ext;

            const dpiVal = parseInt(dpiSelect?.value || '150', 10);
            // 72 DPI = 1.0 scale; 150 DPI = 2.083; 300 DPI = 4.166
            const scale = dpiVal / 72;

            const qualityVal = (format === 'jpg' || format === 'webp')
                ? parseFloat((parseInt(qualitySlider?.value || '88', 10) / 100).toFixed(2))
                : 1.0;

            const baseName = (currentFile?.name ? currentFile.name.replace(/\.[^/.]+$/, '') : 'document') || 'document';
            const padWidth = Math.max(2, String(totalPages).length);

            try {
                convertBtn.disabled = true;
                convertBtn.classList.add('opacity-75', 'cursor-not-allowed');
                progress.start(`Rendering ${targetPages.length} page(s) at ${dpiVal} DPI...`);

                convertedEntries.forEach(e => {
                    if (e.url) try { URL.revokeObjectURL(e.url); } catch (err) {}
                });
                convertedEntries = [];
                convertedImagesGrid.innerHTML = '';

                for (let i = 0; i < targetPages.length; i++) {
                    const pageNum = targetPages[i];
                    progress.update(
                        Math.round((i / targetPages.length) * 85),
                        `Rendering page ${pageNum} (${i + 1} of ${targetPages.length})...`
                    );

                    const page = await currentPdfProxy.getPage(pageNum);
                    const viewport = page.getViewport({ scale, rotation: page.rotate || 0 });

                    const canvas = document.createElement('canvas');
                    canvas.width = Math.max(1, Math.floor(viewport.width));
                    canvas.height = Math.max(1, Math.floor(viewport.height));

                    const ctx = canvas.getContext('2d', { alpha: format === 'png' });

                    // Paint solid white background for non-alpha image formats
                    if (format !== 'png') {
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, canvas.width, canvas.height);
                    }

                    await page.render({ canvasContext: ctx, viewport }).promise;

                    const outWidth = canvas.width;
                    const outHeight = canvas.height;

                    let blob;
                    let cardThumbUrl = '';
                    if (format === 'tif') {
                        blob = encodeCanvasToBaselineTiff(canvas, dpiVal);
                        cardThumbUrl = canvas.toDataURL('image/png');
                    } else {
                        blob = await new Promise(resolve => canvas.toBlob(resolve, mimeType, qualityVal));
                    }
                    canvas.width = 0;
                    canvas.height = 0;

                    if (!blob) {
                        throw new Error(`Failed to encode page ${pageNum} as ${ext.toUpperCase()}.`);
                    }

                    const previewUrl = URL.createObjectURL(blob);
                    const pad = String(pageNum).padStart(padWidth, '0');
                    const imgFileName = `${baseName}-page-${pad}.${ext}`;

                    convertedEntries.push({
                        pageNum,
                        name: imgFileName,
                        mimeType,
                        ext,
                        isTiff: format === 'tif',
                        blob,
                        url: previewUrl,
                        cardThumbUrl: cardThumbUrl || previewUrl,
                        width: outWidth,
                        height: outHeight,
                        sizeBytes: blob.size,
                    });

                    // Yield control to main thread
                    await new Promise(resolve => setTimeout(resolve, 0));
                }

                progress.complete('Conversion complete!');

                // Render result cards into convertedImagesGrid
                convertedEntries.forEach(entry => {
                    const safeName = PDFCore.escapeHtml(entry.name);
                    const card = document.createElement('div');
                    card.className = 'converted-image-card bg-white p-3 rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between';
                    card.innerHTML = `
                        <div>
                            <div class="w-full h-[150px] bg-slate-50 border border-slate-100 rounded-lg overflow-hidden flex items-center justify-center p-1 mb-2 relative group">
                                <img src="${entry.cardThumbUrl}" alt="${safeName}" class="max-h-full max-w-full object-contain">
                                <button type="button" class="btn-zoom-entry absolute top-1.5 right-1.5 p-1.5 rounded-lg bg-white/90 hover:bg-white text-slate-700 shadow-xs border border-slate-200" aria-label="Zoom ${safeName}" title="Inspect full size">
                                    <i data-lucide="zoom-in" class="w-3.5 h-3.5"></i>
                                </button>
                            </div>
                            <div class="px-0.5">
                                <div class="flex items-center justify-between text-xs font-bold text-slate-800">
                                    <span>Page ${entry.pageNum}</span>
                                    <span class="text-[11px] text-slate-400 font-normal">${entry.width} × ${entry.height} px</span>
                                </div>
                                <p class="text-[11px] text-slate-500 mt-0.5 truncate" title="${safeName}">${safeName}</p>
                                <span class="text-[10px] font-semibold text-slate-400">${PDFCore.formatBytes(entry.sizeBytes)}</span>
                            </div>
                        </div>
                        <div class="mt-3 pt-2 border-t border-slate-100">
                            <button type="button" class="btn-download-single w-full py-1.5 px-3 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors">
                                <i data-lucide="download" class="w-3.5 h-3.5"></i>
                                <span>Download</span>
                            </button>
                        </div>
                    `;

                    card.querySelector('.btn-download-single')?.addEventListener('click', () => {
                        PDFCore.downloadBlob(entry.blob, entry.name, entry.mimeType);
                    });
                    card.querySelector('.btn-zoom-entry')?.addEventListener('click', (e) => {
                        openPreviewModal({
                            title: `${entry.name} (${entry.width} × ${entry.height} px)`,
                            imgUrl: entry.url,
                            isTiff: entry.isTiff,
                            pageNum: entry.pageNum,
                            triggerEl: e.currentTarget,
                        });
                    });

                    convertedImagesGrid.appendChild(card);
                });

                if (typeof lucide !== 'undefined') {
                    lucide.createIcons();
                }

                // Summary and ZIP button setup
                if (resultSummary) {
                    const totalSize = convertedEntries.reduce((sum, e) => sum + e.sizeBytes, 0);
                    resultSummary.textContent = `Converted ${convertedEntries.length} page(s) to ${format.toUpperCase()} (${dpiVal} DPI, ${PDFCore.formatBytes(totalSize)} total).`;
                }

                if (downloadZipBtn) {
                    if (convertedEntries.length === 1) {
                        downloadZipBtn.innerHTML = `
                            <i data-lucide="download" class="w-4 h-4"></i>
                            <span>Download ${format.toUpperCase()} Image</span>
                        `;
                    } else {
                        downloadZipBtn.innerHTML = `
                            <i data-lucide="archive" class="w-4 h-4"></i>
                            <span>Download All as ZIP (${convertedEntries.length} Images)</span>
                        `;
                    }
                    if (typeof lucide !== 'undefined') lucide.createIcons();
                }

                if (resultView) {
                    resultView.classList.remove('hidden');
                    resultView.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            } catch (err) {
                console.error('PDF to JPG error:', err);
                showError(err.message || 'An error occurred while converting the PDF.');
                progress.reset();
            } finally {
                convertBtn.disabled = false;
                convertBtn.classList.remove('opacity-75', 'cursor-not-allowed');
            }
        });
    }

    // Download ZIP button
    if (downloadZipBtn) {
        downloadZipBtn.addEventListener('click', async () => {
            if (convertedEntries.length === 0) return;
            const format = document.querySelector('input[name="image-format"]:checked')?.value || 'jpg';
            const mimeMap = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', tif: 'image/tiff' };
            const mimeType = mimeMap[format] || 'image/jpeg';
            const baseName = PDFCore.sanitizeFilename(currentFile?.name || 'document', 'pdf').replace(/\.pdf$/i, '') || 'document';

            if (convertedEntries.length === 1) {
                const single = convertedEntries[0];
                PDFCore.downloadBlob(single.blob, single.name, single.mimeType || mimeType);
            } else {
                const zip = new window.JSZip();
                convertedEntries.forEach((e) => zip.file(e.name, e.blob, { binary: true }));
                const zipBlob = await zip.generateAsync({ type: 'blob' });
                PDFCore.downloadBlob(zipBlob, `${baseName}-images.zip`, 'application/zip');
            }
        });
    }

    // Reset button
    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            cleanupPreviews();
            currentFile = null;
            totalPages = 0;
            if (fileInput) fileInput.value = '';
            if (rangeInput) rangeInput.value = '';
            if (rangeFeedback) rangeFeedback.textContent = '';
            const jpgRadio = document.querySelector('input[name="image-format"][value="jpg"]');
            if (jpgRadio) jpgRadio.checked = true;
            if (qualitySliderContainer) qualitySliderContainer.classList.remove('hidden');
            if (dpiSelect) dpiSelect.value = '150';
            if (qualitySlider) qualitySlider.value = '88';
            if (qualityDisplay) qualityDisplay.textContent = '88%';
            const allScope = document.querySelector('input[name="page-scope"][value="all"]');
            if (allScope) allScope.checked = true;
            if (customRangeRow) customRangeRow.classList.add('hidden');
            progress.reset();
            resultView?.classList.add('hidden');
            workspaceView.classList.add('hidden');
            dropzoneView.classList.remove('hidden');
            clearError();
        });
    }

})();
