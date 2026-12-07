/**
 * NoPayPDF - Extract PDF Pages Controller
 * Visual thumbnail selection with Shift+Click, range string sync,
 * magnifier preview, and merged PDF vs separate PDFs (.zip) export.
 */

(function (window, document) {
    'use strict';

    function compressSortedPagesToRange(pagesArr) {
        if (!pagesArr || pagesArr.length === 0) return '';
        const sorted = [...pagesArr].sort((a, b) => a - b);
        const ranges = [];
        let start = sorted[0];
        let prev = sorted[0];
        for (let i = 1; i < sorted.length; i++) {
            if (sorted[i] === prev + 1) {
                prev = sorted[i];
            } else {
                ranges.push(start === prev ? String(start) : `${start}-${prev}`);
                start = sorted[i];
                prev = sorted[i];
            }
        }
        ranges.push(start === prev ? String(start) : `${start}-${prev}`);
        return ranges.join(', ');
    }

    document.addEventListener('DOMContentLoaded', () => {
        const dropzoneView = document.getElementById('dropzone-view');
        const extractDropzone = document.getElementById('extract-dropzone');
        const extractFileInput = document.getElementById('extract-file-input');
        const workspaceView = document.getElementById('workspace-view');

        const docNameEl = document.getElementById('doc-name');
        const docSizeEl = document.getElementById('doc-size');
        const docPageCountEl = document.getElementById('doc-page-count');
        const changeFileBtn = document.getElementById('change-file-btn');
        const zoomBtns = Array.from(document.querySelectorAll('[data-ext-zoom]'));

        const selectAllBtn = document.getElementById('ext-select-all');
        const selectOddBtn = document.getElementById('ext-select-odd');
        const selectEvenBtn = document.getElementById('ext-select-even');
        const selectInvertBtn = document.getElementById('ext-select-invert');
        const selectClearBtn = document.getElementById('ext-select-clear');
        const selectedCountEl = document.getElementById('ext-selected-count');
        const rangeInput = document.getElementById('ext-range-input');
        const extractGrid = document.getElementById('extract-grid');

        const magModal = document.getElementById('ext-magnifier-modal');
        const magTitle = document.getElementById('ext-mag-title');
        const magPrevBtn = document.getElementById('ext-mag-prev');
        const magNextBtn = document.getElementById('ext-mag-next');
        const magCloseBtn = document.getElementById('ext-mag-close');
        const magCanvas = document.getElementById('ext-mag-canvas');

        const submitBtn = document.getElementById('extract-submit-btn');
        const progressContainer = document.getElementById('extract-progress-container');
        const progress = PDFCore.createProgress(progressContainer);
        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-extracted-btn');
        const resetBtn = document.getElementById('extract-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        if (!extractDropzone || !extractGrid || !window.PDFLib) return;

        let currentFile = null;
        let currentBuffer = null;
        let pdfProxy = null;
        let totalPages = 0;
        let thumbAbortCtrl = null;
        let lastClickedPage = null;
        let magnifiedPage = 1;
        let lastMagTrigger = null;

        const selectedPages = new Set();
        const thumbCache = new Map();

        let lastExportPayload = null;
        let lastExportName = 'extracted.pdf';
        let lastExportMime = 'application/pdf';

        function showError(msg) {
            if (!errorAlert || !errorMessage) return;
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function clearError() {
            if (errorAlert) errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', clearError);

        function setGridDensity(mode) {
            extractGrid.classList.remove('organize-grid-sm', 'organize-grid-md', 'organize-grid-lg');
            extractGrid.classList.add(`organize-grid-${mode}`);
            zoomBtns.forEach((btn) => {
                const active = btn.dataset.extZoom === mode;
                btn.setAttribute('aria-pressed', active ? 'true' : 'false');
                btn.className = active
                    ? 'px-2 py-1 rounded-md bg-white text-slate-900 shadow-2xs cursor-pointer'
                    : 'px-2 py-1 rounded-md text-slate-600 hover:text-slate-900 cursor-pointer';
            });
        }

        zoomBtns.forEach((btn) => {
            btn.addEventListener('click', () => setGridDensity(btn.dataset.extZoom || 'md'));
        });

        function syncSelectionUi(updateRangeField = true) {
            if (selectedCountEl) selectedCountEl.textContent = String(selectedPages.size);
            extractGrid.querySelectorAll('.ext-page-card').forEach((card) => {
                const pNum = parseInt(card.dataset.page || '0', 10);
                const isSel = selectedPages.has(pNum);
                card.classList.toggle('selected', isSel);
                const badge = card.querySelector('.ext-check-badge');
                if (badge) {
                    badge.className = isSel
                        ? 'ext-check-badge w-5 h-5 rounded-md bg-blue-600 text-white flex items-center justify-center text-[11px] font-bold shadow-2xs'
                        : 'ext-check-badge w-5 h-5 rounded-md bg-white border border-slate-300 text-transparent flex items-center justify-center text-[11px] font-bold';
                }
            });
            if (updateRangeField && rangeInput) {
                rangeInput.value = compressSortedPagesToRange(Array.from(selectedPages));
            }
        }

        function buildGridPlaceholders() {
            extractGrid.replaceChildren();
            for (let p = 1; p <= totalPages; p++) {
                const card = document.createElement('div');
                card.className = 'ext-page-card page-thumbnail-card bg-white rounded-xl border border-slate-200 p-2.5 flex flex-col gap-2 cursor-pointer relative';
                card.dataset.page = String(p);
                card.innerHTML = `
                    <div class="flex items-center justify-between gap-1">
                        <span class="ext-check-badge w-5 h-5 rounded-md bg-white border border-slate-300 text-transparent flex items-center justify-center text-[11px] font-bold">&#10003;</span>
                        <span class="text-[11px] font-bold text-slate-700 tabular-nums">Page ${p}</span>
                        <button type="button" class="ext-mag-btn p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-pointer" aria-label="Zoom preview page ${p}" data-page="${p}">
                            <i data-lucide="zoom-in" class="w-3.5 h-3.5"></i>
                        </button>
                    </div>
                    <div class="ext-thumb-slot aspect-[3/4] bg-slate-50 rounded-lg border border-slate-100 flex items-center justify-center overflow-hidden">
                        <span class="text-[10px] text-slate-400">Rendering...</span>
                    </div>
                `;
                extractGrid.appendChild(card);
            }
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }

        extractGrid.addEventListener('click', (e) => {
            const magBtn = e.target.closest('.ext-mag-btn');
            if (magBtn) {
                e.stopPropagation();
                openMagnifier(parseInt(magBtn.dataset.page || '1', 10), magBtn);
                return;
            }
            const card = e.target.closest('.ext-page-card');
            if (!card) return;
            const pNum = parseInt(card.dataset.page || '0', 10);
            if (!pNum) return;

            if (e.shiftKey && lastClickedPage !== null) {
                const lo = Math.min(lastClickedPage, pNum);
                const hi = Math.max(lastClickedPage, pNum);
                const targetAdd = !selectedPages.has(pNum);
                for (let p = lo; p <= hi; p++) {
                    if (targetAdd) selectedPages.add(p);
                    else selectedPages.delete(p);
                }
            } else {
                if (selectedPages.has(pNum)) selectedPages.delete(pNum);
                else selectedPages.add(pNum);
            }
            lastClickedPage = pNum;
            syncSelectionUi(true);
        });

        async function openMagnifier(pageNum, triggerEl = null) {
            if (!pdfProxy || !magModal || !magCanvas) return;
            lastMagTrigger = triggerEl || document.activeElement;
            magnifiedPage = Math.max(1, Math.min(totalPages, pageNum));
            if (magTitle) magTitle.textContent = `Page ${magnifiedPage} of ${totalPages}`;
            if (magPrevBtn) magPrevBtn.disabled = magnifiedPage <= 1;
            if (magNextBtn) magNextBtn.disabled = magnifiedPage >= totalPages;
            magModal.classList.remove('hidden');
            try {
                await PDFRender.renderPageToCanvas(pdfProxy, magnifiedPage, {
                    maxWidth: 720,
                    targetCanvas: magCanvas,
                });
            } catch (_) {}
            magCloseBtn?.focus();
        }

        function closeMagnifier() {
            if (!magModal || magModal.classList.contains('hidden')) return;
            magModal.classList.add('hidden');
            if (lastMagTrigger && typeof lastMagTrigger.focus === 'function') {
                lastMagTrigger.focus();
            }
        }

        magCloseBtn?.addEventListener('click', closeMagnifier);
        magModal?.addEventListener('click', (e) => {
            if (e.target === magModal) closeMagnifier();
        });
        magPrevBtn?.addEventListener('click', () => {
            if (magnifiedPage > 1) openMagnifier(magnifiedPage - 1, lastMagTrigger);
        });
        magNextBtn?.addEventListener('click', () => {
            if (magnifiedPage < totalPages) openMagnifier(magnifiedPage + 1, lastMagTrigger);
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && magModal && !magModal.classList.contains('hidden')) {
                closeMagnifier();
            }
        });

        selectAllBtn?.addEventListener('click', () => {
            for (let p = 1; p <= totalPages; p++) selectedPages.add(p);
            syncSelectionUi(true);
        });
        selectOddBtn?.addEventListener('click', () => {
            selectedPages.clear();
            for (let p = 1; p <= totalPages; p += 2) selectedPages.add(p);
            syncSelectionUi(true);
        });
        selectEvenBtn?.addEventListener('click', () => {
            selectedPages.clear();
            for (let p = 2; p <= totalPages; p += 2) selectedPages.add(p);
            syncSelectionUi(true);
        });
        selectInvertBtn?.addEventListener('click', () => {
            for (let p = 1; p <= totalPages; p++) {
                if (selectedPages.has(p)) selectedPages.delete(p);
                else selectedPages.add(p);
            }
            syncSelectionUi(true);
        });
        selectClearBtn?.addEventListener('click', () => {
            selectedPages.clear();
            syncSelectionUi(true);
        });

        rangeInput?.addEventListener('input', () => {
            const val = rangeInput.value.trim();
            if (!val) {
                selectedPages.clear();
                syncSelectionUi(false);
                return;
            }
            const parsed = PDFRender.parsePageRanges(val, totalPages);
            if (parsed.valid) {
                selectedPages.clear();
                for (const p of parsed.flatPages) selectedPages.add(p);
                syncSelectionUi(false);
            }
        });

        async function loadFile(file) {
            clearError();
            try {
                if (thumbAbortCtrl) {
                    thumbAbortCtrl.abort();
                    thumbAbortCtrl = null;
                }
                const ab = await PDFCore.readFileAsArrayBuffer(file);
                const loaded = await PDFRender.loadPreviewDoc(ab);
                if (pdfProxy) {
                    await PDFRender.destroyDoc(pdfProxy);
                    pdfProxy = null;
                }

                currentFile = file;
                currentBuffer = ab;
                pdfProxy = loaded.pdfProxy;
                totalPages = loaded.numPages;
                selectedPages.clear();
                thumbCache.clear();
                lastClickedPage = null;
                lastExportPayload = null;

                if (docNameEl) docNameEl.textContent = file.name;
                if (docSizeEl) docSizeEl.textContent = PDFCore.formatBytes(file.size);
                if (docPageCountEl) docPageCountEl.textContent = String(totalPages);

                dropzoneView?.classList.add('hidden');
                resultView?.classList.add('hidden');
                workspaceView?.classList.remove('hidden');
                progress.reset();

                buildGridPlaceholders();
                syncSelectionUi(true);

                thumbAbortCtrl = new AbortController();
                const signal = thumbAbortCtrl.signal;
                PDFRender.renderThumbnailsBatched(pdfProxy, extractGrid, {
                    batchSize: 6,
                    maxWidth: 200,
                    signal,
                    onPageRendered: (pageNum, canvas) => {
                        canvas.className = 'page-thumbnail-canvas w-full h-full object-contain';
                        thumbCache.set(pageNum, canvas);
                        const slot = extractGrid.querySelector(`.ext-page-card[data-page="${pageNum}"] .ext-thumb-slot`);
                        if (slot) {
                            slot.replaceChildren(canvas);
                        }
                    },
                });
            } catch (err) {
                console.error('Extract PDF load error:', err);
                showError(PDFCore.formatPdfError(err));
            }
        }

        PDFCore.initDropzone({
            dropzoneEl: extractDropzone,
            inputEl: extractFileInput,
            accept: '.pdf,application/pdf',
            acceptExtensions: ['pdf'],
            acceptMimeTypes: ['application/pdf'],
            multiple: false,
            onFilesAdded: async (files) => {
                if (files.length > 0) await loadFile(files[0]);
            },
            onError: (errs) => showError(Array.isArray(errs) ? errs.join(' ') : String(errs)),
        });

        changeFileBtn?.addEventListener('click', () => {
            if (extractFileInput) {
                extractFileInput.value = '';
                extractFileInput.click();
            }
        });

        submitBtn?.addEventListener('click', async () => {
            if (!currentBuffer || !currentFile) return;
            clearError();
            resultView?.classList.add('hidden');

            const rawRangeVal = (rangeInput?.value || '').trim();
            if (selectedPages.size === 0 && !rawRangeVal) {
                showError('Select at least one page to extract.');
                return;
            }
            if (rawRangeVal) {
                const check = PDFRender.parsePageRanges(rawRangeVal, totalPages);
                if (!check.valid) {
                    showError(check.error || 'Please enter valid page numbers.');
                    return;
                }
                selectedPages.clear();
                for (const p of check.flatPages) selectedPages.add(p);
                syncSelectionUi(false);
            }

            const pagesToExtract = Array.from(selectedPages).sort((a, b) => a - b);
            if (pagesToExtract.length === 0) {
                showError('Select at least one page to extract.');
                return;
            }

            const outputMode = document.querySelector('input[name="extract-output-mode"]:checked')?.value || 'merged';
            const base = currentFile.name.replace(/\.pdf$/i, '') || 'document';

            submitBtn.disabled = true;
            submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
            progress.start(`Extracting ${pagesToExtract.length} page${pagesToExtract.length === 1 ? '' : 's'}...`);

            try {
                const { PDFDocument } = window.PDFLib;
                const srcDoc = await PDFDocument.load(currentBuffer.slice(0));
                const zeroIndices = pagesToExtract.map((p) => p - 1);

                if (outputMode === 'merged') {
                    const outDoc = await PDFDocument.create();
                    const copied = await outDoc.copyPages(srcDoc, zeroIndices);
                    copied.forEach((p) => outDoc.addPage(p));
                    progress.update(85, 'Saving extracted PDF...');
                    lastExportPayload = await outDoc.save();
                    lastExportName = `${base}-extracted.pdf`;
                    lastExportMime = 'application/pdf';

                    progress.complete('Extraction complete!');
                    if (resultSummary) {
                        resultSummary.textContent = `Extracted ${pagesToExtract.length} page${pagesToExtract.length === 1 ? '' : 's'} into "${lastExportName}" (${PDFCore.formatBytes(lastExportPayload.byteLength)}).`;
                    }
                } else {
                    if (typeof window.JSZip === 'undefined') {
                        throw new Error('JSZip archive engine is unavailable.');
                    }
                    const zip = new window.JSZip();
                    for (let i = 0; i < pagesToExtract.length; i++) {
                        const pageNum = pagesToExtract[i];
                        progress.update(
                            Math.round(((i + 1) / pagesToExtract.length) * 80),
                            `Extracting page ${pageNum}...`
                        );
                        const singleDoc = await PDFDocument.create();
                        const [cp] = await singleDoc.copyPages(srcDoc, [pageNum - 1]);
                        singleDoc.addPage(cp);
                        const pageBytes = await singleDoc.save();
                        const padded = String(pageNum).padStart(String(totalPages).length, '0');
                        zip.file(`${base}-page-${padded}.pdf`, pageBytes, { binary: true });
                    }
                    progress.update(90, 'Packaging ZIP archive...');
                    lastExportPayload = await zip.generateAsync({
                        type: 'blob',
                        compression: 'DEFLATE',
                        compressionOptions: { level: 6 },
                    });
                    lastExportName = `${base}-extracted-pages.zip`;
                    lastExportMime = 'application/zip';

                    progress.complete('ZIP archive ready!');
                    if (resultSummary) {
                        resultSummary.textContent = `Extracted ${pagesToExtract.length} standalone PDF${pagesToExtract.length === 1 ? '' : 's'} into "${lastExportName}" (${PDFCore.formatBytes(lastExportPayload.size)}).`;
                    }
                }

                if (downloadBtn) {
                    const span = downloadBtn.querySelector('span');
                    if (span) {
                        span.textContent = outputMode === 'zip' ? 'Download Extracted ZIP' : 'Download Extracted PDF';
                    }
                }
                resultView?.classList.remove('hidden');
                resultView?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (err) {
                console.error('Extract error:', err);
                progress.reset();
                showError(err.message || 'Failed to extract selected pages.');
            } finally {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
            }
        });

        downloadBtn?.addEventListener('click', () => {
            if (!lastExportPayload) return;
            PDFCore.downloadBlob(lastExportPayload, lastExportName, lastExportMime);
        });

        async function resetAll() {
            if (thumbAbortCtrl) {
                thumbAbortCtrl.abort();
                thumbAbortCtrl = null;
            }
            if (pdfProxy) {
                await PDFRender.destroyDoc(pdfProxy);
                pdfProxy = null;
            }
            currentFile = null;
            currentBuffer = null;
            totalPages = 0;
            selectedPages.clear();
            thumbCache.clear();
            lastExportPayload = null;
            extractGrid.replaceChildren();
            if (extractFileInput) extractFileInput.value = '';
            if (rangeInput) rangeInput.value = '';
            clearError();
            progress.reset();
            resultView?.classList.add('hidden');
            workspaceView?.classList.add('hidden');
            dropzoneView?.classList.remove('hidden');
        }

        resetBtn?.addEventListener('click', resetAll);
        window.addEventListener('pagehide', () => {
            if (thumbAbortCtrl) thumbAbortCtrl.abort();
            if (pdfProxy) {
                PDFRender.destroyDoc(pdfProxy);
                pdfProxy = null;
            }
        });
    });
})(window, document);
