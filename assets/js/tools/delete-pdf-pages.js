/**
 * NoPayPDF - Delete PDF Pages Controller
 * Click-to-mark deletion grid with Shift+Click, range marks, S/M/L slider,
 * high-resolution magnifier modal, undo history, and all-page deletion guard.
 */

(function (window, document) {
    'use strict';

    document.addEventListener('DOMContentLoaded', () => {
        const dropzoneView = document.getElementById('dropzone-view');
        const deleteDropzone = document.getElementById('delete-dropzone');
        const deleteFileInput = document.getElementById('delete-file-input');
        const workspaceView = document.getElementById('workspace-view');

        const docNameEl = document.getElementById('doc-name');
        const docSizeEl = document.getElementById('doc-size');
        const summaryBadge = document.getElementById('del-summary-badge');
        const undoBtn = document.getElementById('del-undo-btn');
        const changeFileBtn = document.getElementById('change-file-btn');

        const markOddBtn = document.getElementById('del-mark-odd');
        const markEvenBtn = document.getElementById('del-mark-even');
        const invertBtn = document.getElementById('del-invert-marks');
        const clearBtn = document.getElementById('del-clear-marks');
        const sizeSlider = document.getElementById('del-size-slider');
        const sizeLabel = document.getElementById('del-size-label');
        const rangeInput = document.getElementById('del-range-input');
        const applyRangeBtn = document.getElementById('del-apply-range-btn');

        const allWarningEl = document.getElementById('del-all-warning');
        const deleteGrid = document.getElementById('delete-grid');

        const magModal = document.getElementById('del-magnifier-modal');
        const magTitle = document.getElementById('del-mag-title');
        const magPrevBtn = document.getElementById('del-mag-prev');
        const magNextBtn = document.getElementById('del-mag-next');
        const magCloseBtn = document.getElementById('del-mag-close');
        const magCanvas = document.getElementById('del-mag-canvas');

        const submitBtn = document.getElementById('delete-submit-btn');
        const progressContainer = document.getElementById('delete-progress-container');
        const progress = PDFCore.createProgress(progressContainer);
        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-deleted-btn');
        const resetBtn = document.getElementById('delete-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        if (!deleteDropzone || !deleteGrid || !window.PDFLib) return;

        let currentFile = null;
        let currentBuffer = null;
        let pdfProxy = null;
        let totalPages = 0;
        let thumbAbortCtrl = null;
        let lastClickedPage = null;
        let magnifiedPage = 1;
        let lastMagTrigger = null;

        let deletedPages = new Set();
        const undoStack = [];
        let outputBytes = null;
        let outputFilename = 'cleaned.pdf';

        function showError(msg) {
            if (!errorAlert || !errorMessage) return;
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function clearError() {
            if (errorAlert) errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', clearError);

        function pushUndo() {
            undoStack.push(new Set(deletedPages));
            if (undoStack.length > 30) undoStack.shift();
            if (undoBtn) undoBtn.disabled = false;
        }

        function updateUiState() {
            const markedCount = deletedPages.size;
            const keptCount = Math.max(0, totalPages - markedCount);
            if (summaryBadge) {
                summaryBadge.textContent = `${markedCount} marked for deletion · ${keptCount} remaining`;
            }

            const deletingAll = totalPages > 0 && keptCount === 0;
            allWarningEl?.classList.toggle('hidden', !deletingAll);
            if (submitBtn) submitBtn.disabled = deletingAll || markedCount === 0;

            deleteGrid.querySelectorAll('.del-page-card').forEach((card) => {
                const pNum = parseInt(card.dataset.page || '0', 10);
                const isDel = deletedPages.has(pNum);
                card.className = isDel
                    ? 'del-page-card page-thumbnail-card bg-rose-50/90 rounded-xl border-2 border-rose-500 p-2.5 flex flex-col gap-2 cursor-pointer relative shadow-xs'
                    : 'del-page-card page-thumbnail-card bg-white rounded-xl border border-slate-200 p-2.5 flex flex-col gap-2 cursor-pointer relative';

                const statusPill = card.querySelector('.del-status-pill');
                const overlay = card.querySelector('.del-remove-overlay');
                if (statusPill) {
                    statusPill.textContent = isDel ? 'Restore' : 'Delete';
                    statusPill.className = isDel
                        ? 'del-status-pill px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold'
                        : 'del-status-pill px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 text-[10px] font-semibold';
                }
                if (overlay) {
                    overlay.classList.toggle('hidden', !isDel);
                }
            });
        }

        function buildGrid() {
            deleteGrid.replaceChildren();
            for (let p = 1; p <= totalPages; p++) {
                const card = document.createElement('div');
                card.className = 'del-page-card page-thumbnail-card bg-white rounded-xl border border-slate-200 p-2.5 flex flex-col gap-2 cursor-pointer relative';
                card.dataset.page = String(p);
                card.innerHTML = `
                    <div class="flex items-center justify-between gap-1">
                        <span class="text-[11px] font-bold text-slate-700 tabular-nums">Page ${p}</span>
                        <div class="flex items-center gap-1">
                            <button type="button" class="del-mag-btn p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-pointer" aria-label="Zoom preview page ${p}" data-page="${p}">
                                <i data-lucide="zoom-in" class="w-3.5 h-3.5"></i>
                            </button>
                            <span class="del-status-pill px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 text-[10px] font-semibold">Delete</span>
                        </div>
                    </div>
                    <div class="relative aspect-[3/4] bg-slate-50 rounded-lg border border-slate-100 overflow-hidden flex items-center justify-center">
                        <div class="del-thumb-slot w-full h-full flex items-center justify-center">
                            <span class="text-[10px] text-slate-400">Rendering...</span>
                        </div>
                        <div class="del-remove-overlay hidden absolute inset-0 bg-rose-600/35 flex items-center justify-center pointer-events-none">
                            <span class="px-2.5 py-1 rounded-full bg-rose-700 text-white text-[11px] font-bold shadow">Marked for Removal</span>
                        </div>
                    </div>
                `;
                deleteGrid.appendChild(card);
            }
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }

        deleteGrid.addEventListener('click', (e) => {
            const magBtn = e.target.closest('.del-mag-btn');
            if (magBtn) {
                e.stopPropagation();
                openMagnifier(parseInt(magBtn.dataset.page || '1', 10), magBtn);
                return;
            }
            const card = e.target.closest('.del-page-card');
            if (!card) return;
            const pNum = parseInt(card.dataset.page || '0', 10);
            if (!pNum) return;

            pushUndo();
            if (e.shiftKey && lastClickedPage !== null) {
                const lo = Math.min(lastClickedPage, pNum);
                const hi = Math.max(lastClickedPage, pNum);
                const markDel = !deletedPages.has(pNum);
                for (let p = lo; p <= hi; p++) {
                    if (markDel) deletedPages.add(p);
                    else deletedPages.delete(p);
                }
            } else {
                if (deletedPages.has(pNum)) deletedPages.delete(pNum);
                else deletedPages.add(pNum);
            }
            lastClickedPage = pNum;
            updateUiState();
        });

        undoBtn?.addEventListener('click', () => {
            if (undoStack.length === 0) return;
            deletedPages = undoStack.pop();
            if (undoStack.length === 0) undoBtn.disabled = true;
            updateUiState();
        });

        markOddBtn?.addEventListener('click', () => {
            pushUndo();
            for (let p = 1; p <= totalPages; p += 2) deletedPages.add(p);
            updateUiState();
        });
        markEvenBtn?.addEventListener('click', () => {
            pushUndo();
            for (let p = 2; p <= totalPages; p += 2) deletedPages.add(p);
            updateUiState();
        });
        invertBtn?.addEventListener('click', () => {
            pushUndo();
            for (let p = 1; p <= totalPages; p++) {
                if (deletedPages.has(p)) deletedPages.delete(p);
                else deletedPages.add(p);
            }
            updateUiState();
        });
        clearBtn?.addEventListener('click', () => {
            if (deletedPages.size === 0) return;
            pushUndo();
            deletedPages.clear();
            updateUiState();
        });

        applyRangeBtn?.addEventListener('click', () => {
            clearError();
            const parsed = PDFRender.parsePageRanges(rangeInput?.value || '', totalPages);
            if (!parsed.valid) {
                showError(parsed.error || 'Enter valid page numbers to mark for deletion.');
                return;
            }
            pushUndo();
            for (const p of parsed.flatPages) deletedPages.add(p);
            updateUiState();
        });

        sizeSlider?.addEventListener('input', () => {
            const v = sizeSlider.value;
            const map = { '1': ['sm', 'S'], '2': ['md', 'M'], '3': ['lg', 'L'] };
            const [cls, lbl] = map[v] || ['md', 'M'];
            deleteGrid.classList.remove('organize-grid-sm', 'organize-grid-md', 'organize-grid-lg');
            deleteGrid.classList.add(`organize-grid-${cls}`);
            if (sizeLabel) sizeLabel.textContent = lbl;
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
                deletedPages.clear();
                undoStack.length = 0;
                if (undoBtn) undoBtn.disabled = true;
                lastClickedPage = null;
                outputBytes = null;

                if (docNameEl) docNameEl.textContent = file.name;
                if (docSizeEl) docSizeEl.textContent = PDFCore.formatBytes(file.size);

                dropzoneView?.classList.add('hidden');
                resultView?.classList.add('hidden');
                workspaceView?.classList.remove('hidden');
                progress.reset();

                buildGrid();
                updateUiState();

                thumbAbortCtrl = new AbortController();
                PDFRender.renderThumbnailsBatched(pdfProxy, deleteGrid, {
                    batchSize: 6,
                    maxWidth: 200,
                    signal: thumbAbortCtrl.signal,
                    onPageRendered: (pageNum, canvas) => {
                        canvas.className = 'page-thumbnail-canvas w-full h-full object-contain';
                        const slot = deleteGrid.querySelector(`.del-page-card[data-page="${pageNum}"] .del-thumb-slot`);
                        if (slot) slot.replaceChildren(canvas);
                    },
                });
            } catch (err) {
                console.error('Delete pages load error:', err);
                showError(PDFCore.formatPdfError(err));
            }
        }

        PDFCore.initDropzone({
            dropzoneEl: deleteDropzone,
            inputEl: deleteFileInput,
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
            if (deleteFileInput) {
                deleteFileInput.value = '';
                deleteFileInput.click();
            }
        });

        submitBtn?.addEventListener('click', async () => {
            if (!currentBuffer || !currentFile) return;
            clearError();
            resultView?.classList.add('hidden');

            const keepIndices = [];
            for (let p = 1; p <= totalPages; p++) {
                if (!deletedPages.has(p)) keepIndices.push(p - 1);
            }
            if (keepIndices.length === 0) {
                showError('You cannot delete all pages from the document. Keep at least 1 page.');
                return;
            }
            if (deletedPages.size === 0) {
                showError('Select at least one page to delete.');
                return;
            }

            submitBtn.disabled = true;
            submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
            progress.start('Rebuilding PDF without deleted pages...');

            try {
                const { PDFDocument } = window.PDFLib;
                const srcDoc = await PDFDocument.load(currentBuffer.slice(0));
                const outDoc = await PDFDocument.create();
                const copied = await outDoc.copyPages(srcDoc, keepIndices);
                copied.forEach((p) => outDoc.addPage(p));

                progress.update(85, 'Saving updated PDF...');
                outputBytes = await outDoc.save();
                const base = currentFile.name.replace(/\.pdf$/i, '') || 'document';
                outputFilename = `${base}-updated.pdf`;

                progress.complete('Pages deleted!');
                if (resultSummary) {
                    resultSummary.textContent = `Removed ${deletedPages.size} page${deletedPages.size === 1 ? '' : 's'} cleanly; ${keepIndices.length} page${keepIndices.length === 1 ? '' : 's'} saved (${PDFCore.formatBytes(outputBytes.byteLength)}).`;
                }
                resultView?.classList.remove('hidden');
                resultView?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (err) {
                console.error('Delete pages export error:', err);
                progress.reset();
                showError(err.message || 'Failed to delete marked pages.');
            } finally {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
                updateUiState();
            }
        });

        downloadBtn?.addEventListener('click', () => {
            if (!outputBytes) return;
            PDFCore.downloadBlob(outputBytes, outputFilename, 'application/pdf');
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
            deletedPages.clear();
            undoStack.length = 0;
            if (undoBtn) undoBtn.disabled = true;
            outputBytes = null;
            deleteGrid.replaceChildren();
            if (deleteFileInput) deleteFileInput.value = '';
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
