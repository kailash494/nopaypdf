/**
 * NoPayPDF - Rotate PDF Pages Controller
 * Instant lossless rotation with Portrait/Landscape/Odd/Even batch selectors,
 * cached zero-re-render CSS transform previews, undo/reset, and page.setRotation export.
 */

(function (window, document) {
    'use strict';

    document.addEventListener('DOMContentLoaded', () => {
        const dropzoneView = document.getElementById('dropzone-view');
        const rotateDropzone = document.getElementById('rotate-dropzone');
        const rotateFileInput = document.getElementById('rotate-file-input');
        const workspaceView = document.getElementById('workspace-view');

        const docNameEl = document.getElementById('doc-name');
        const docSizeEl = document.getElementById('doc-size');
        const docPageCountEl = document.getElementById('doc-page-count');
        const undoBtn = document.getElementById('rot-undo-btn');
        const resetAllBtn = document.getElementById('rot-reset-all-btn');
        const changeFileBtn = document.getElementById('change-file-btn');

        const batchScopeSelect = document.getElementById('rot-batch-scope');
        const batchCcwBtn = document.getElementById('rot-batch-ccw-btn');
        const batchCwBtn = document.getElementById('rot-batch-cw-btn');
        const batch180Btn = document.getElementById('rot-batch-180-btn');
        const rotateGrid = document.getElementById('rotate-grid');

        const submitBtn = document.getElementById('rotate-submit-btn');
        const progressContainer = document.getElementById('rotate-progress-container');
        const progress = PDFCore.createProgress(progressContainer);
        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-rotated-btn');
        const resetBtn = document.getElementById('rotate-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        if (!rotateDropzone || !rotateGrid || !window.PDFLib) return;

        let currentFile = null;
        let currentBuffer = null;
        let pdfProxy = null;
        let totalPages = 0;
        let thumbAbortCtrl = null;
        let pageStates = []; // { pageNum, baseW, baseH, deltaDeg }
        const undoStack = [];
        let outputBytes = null;
        let outputFilename = 'rotated.pdf';

        function showError(msg) {
            if (!errorAlert || !errorMessage) return;
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function clearError() {
            if (errorAlert) errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', clearError);

        function normAngle(deg) {
            return ((deg % 360) + 360) % 360;
        }

        function isLandscapeNow(st) {
            const d = normAngle(st.deltaDeg);
            const effW = (d === 90 || d === 270) ? st.baseH : st.baseW;
            const effH = (d === 90 || d === 270) ? st.baseW : st.baseH;
            return effW > effH;
        }

        function pushUndo() {
            undoStack.push(pageStates.map((s) => s.deltaDeg));
            if (undoStack.length > 30) undoStack.shift();
            if (undoBtn) undoBtn.disabled = false;
        }

        function syncCardTransforms() {
            for (const st of pageStates) {
                const card = rotateGrid.querySelector(`.rot-page-card[data-page="${st.pageNum}"]`);
                if (!card) continue;
                const canvas = card.querySelector('canvas');
                if (canvas) {
                    canvas.style.transform = `rotate(${st.deltaDeg}deg)`;
                }
                const orientBadge = card.querySelector('.rot-orient-badge');
                const deltaBadge = card.querySelector('.rot-delta-badge');
                if (orientBadge) {
                    orientBadge.textContent = isLandscapeNow(st) ? 'Landscape' : 'Portrait';
                }
                if (deltaBadge) {
                    const d = normAngle(st.deltaDeg);
                    deltaBadge.textContent = d === 0 ? '0°' : `+${d}°`;
                    deltaBadge.className = d === 0
                        ? 'rot-delta-badge px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-bold'
                        : 'rot-delta-badge px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[10px] font-bold';
                }
            }
        }

        function buildGrid() {
            rotateGrid.replaceChildren();
            for (const st of pageStates) {
                const p = st.pageNum;
                const card = document.createElement('div');
                card.className = 'rot-page-card page-thumbnail-card bg-white rounded-xl border border-slate-200 p-2.5 flex flex-col gap-2';
                card.dataset.page = String(p);
                card.innerHTML = `
                    <div class="flex items-center justify-between gap-1">
                        <span class="text-[11px] font-bold text-slate-800 tabular-nums">Page ${p}</span>
                        <div class="flex items-center gap-1">
                            <span class="rot-orient-badge text-[10px] text-slate-500 font-medium">${isLandscapeNow(st) ? 'Landscape' : 'Portrait'}</span>
                            <span class="rot-delta-badge px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-bold">0°</span>
                        </div>
                    </div>
                    <div class="rot-thumb-slot aspect-square bg-slate-50 rounded-lg border border-slate-100 flex items-center justify-center overflow-hidden p-1.5">
                        <span class="text-[10px] text-slate-400">Rendering...</span>
                    </div>
                    <div class="grid grid-cols-3 gap-1 pt-0.5">
                        <button type="button" class="btn-rot-ccw py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-[11px] font-semibold flex items-center justify-center gap-0.5 cursor-pointer" data-page="${p}" title="Rotate -90°">
                            <i data-lucide="rotate-ccw" class="w-3 h-3"></i>
                            <span>90</span>
                        </button>
                        <button type="button" class="btn-rot-180 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-[11px] font-semibold cursor-pointer" data-page="${p}" title="Rotate 180°">
                            180&deg;
                        </button>
                        <button type="button" class="btn-rot-cw py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-[11px] font-semibold flex items-center justify-center gap-0.5 cursor-pointer" data-page="${p}" title="Rotate +90°">
                            <span>90</span>
                            <i data-lucide="rotate-cw" class="w-3 h-3"></i>
                        </button>
                    </div>
                `;
                rotateGrid.appendChild(card);
            }
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }

        rotateGrid.addEventListener('click', (e) => {
            const ccwBtn = e.target.closest('.btn-rot-ccw');
            const cwBtn = e.target.closest('.btn-rot-cw');
            const btn180 = e.target.closest('.btn-rot-180');
            const targetBtn = ccwBtn || cwBtn || btn180;
            if (!targetBtn) return;

            const pNum = parseInt(targetBtn.dataset.page || '0', 10);
            const st = pageStates.find((x) => x.pageNum === pNum);
            if (!st) return;

            pushUndo();
            if (ccwBtn) st.deltaDeg = normAngle(st.deltaDeg - 90);
            else if (cwBtn) st.deltaDeg = normAngle(st.deltaDeg + 90);
            else st.deltaDeg = normAngle(st.deltaDeg + 180);
            syncCardTransforms();
        });

        function applyBatchDelta(delta) {
            if (pageStates.length === 0) return;
            const scope = batchScopeSelect?.value || 'all';
            const targets = pageStates.filter((st) => {
                if (scope === 'odd') return st.pageNum % 2 === 1;
                if (scope === 'even') return st.pageNum % 2 === 0;
                if (scope === 'portrait') return !isLandscapeNow(st);
                if (scope === 'landscape') return isLandscapeNow(st);
                return true;
            });
            if (targets.length === 0) {
                showError(`No pages matched "${scope}" orientation filter.`);
                return;
            }
            clearError();
            pushUndo();
            for (const st of targets) {
                st.deltaDeg = normAngle(st.deltaDeg + delta);
            }
            syncCardTransforms();
        }

        batchCcwBtn?.addEventListener('click', () => applyBatchDelta(-90));
        batchCwBtn?.addEventListener('click', () => applyBatchDelta(90));
        batch180Btn?.addEventListener('click', () => applyBatchDelta(180));

        undoBtn?.addEventListener('click', () => {
            if (undoStack.length === 0) return;
            const prev = undoStack.pop();
            pageStates.forEach((st, idx) => { st.deltaDeg = prev[idx] ?? 0; });
            if (undoStack.length === 0) undoBtn.disabled = true;
            syncCardTransforms();
        });

        resetAllBtn?.addEventListener('click', () => {
            if (pageStates.every((s) => normAngle(s.deltaDeg) === 0)) return;
            pushUndo();
            pageStates.forEach((st) => { st.deltaDeg = 0; });
            syncCardTransforms();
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
                undoStack.length = 0;
                if (undoBtn) undoBtn.disabled = true;
                outputBytes = null;

                // Measure initial visual dimensions for instant Portrait/Landscape classification
                pageStates = [];
                for (let p = 1; p <= totalPages; p++) {
                    const page = await pdfProxy.getPage(p);
                    const vp = page.getViewport({ scale: 1.0, rotation: page.rotate || 0 });
                    pageStates.push({
                        pageNum: p,
                        baseW: vp.width,
                        baseH: vp.height,
                        deltaDeg: 0,
                    });
                }

                if (docNameEl) docNameEl.textContent = file.name;
                if (docSizeEl) docSizeEl.textContent = PDFCore.formatBytes(file.size);
                if (docPageCountEl) docPageCountEl.textContent = String(totalPages);

                dropzoneView?.classList.add('hidden');
                resultView?.classList.add('hidden');
                workspaceView?.classList.remove('hidden');
                progress.reset();

                buildGrid();
                syncCardTransforms();

                thumbAbortCtrl = new AbortController();
                PDFRender.renderThumbnailsBatched(pdfProxy, rotateGrid, {
                    batchSize: 6,
                    maxWidth: 190,
                    signal: thumbAbortCtrl.signal,
                    onPageRendered: (pageNum, canvas) => {
                        canvas.className = 'page-thumbnail-canvas max-w-full max-h-full object-contain transition-transform duration-200';
                        const st = pageStates.find((x) => x.pageNum === pageNum);
                        if (st) canvas.style.transform = `rotate(${st.deltaDeg}deg)`;
                        const slot = rotateGrid.querySelector(`.rot-page-card[data-page="${pageNum}"] .rot-thumb-slot`);
                        if (slot) slot.replaceChildren(canvas);
                    },
                });
            } catch (err) {
                console.error('Rotate PDF load error:', err);
                showError(PDFCore.formatPdfError(err));
            }
        }

        PDFCore.initDropzone({
            dropzoneEl: rotateDropzone,
            inputEl: rotateFileInput,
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
            if (rotateFileInput) {
                rotateFileInput.value = '';
                rotateFileInput.click();
            }
        });

        submitBtn?.addEventListener('click', async () => {
            if (!currentBuffer || !currentFile) return;
            clearError();
            resultView?.classList.add('hidden');

            submitBtn.disabled = true;
            submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
            progress.start('Updating PDF page rotation headers...');

            try {
                const { PDFDocument, degrees } = window.PDFLib;
                const doc = await PDFDocument.load(currentBuffer.slice(0));
                const pdfPages = doc.getPages();
                let changedCount = 0;

                for (let idx = 0; idx < pdfPages.length; idx++) {
                    const st = pageStates[idx];
                    const delta = st ? normAngle(st.deltaDeg) : 0;
                    if (delta !== 0) {
                        const page = pdfPages[idx];
                        const orig = (typeof page.getRotation === 'function' ? page.getRotation()?.angle : 0) || 0;
                        page.setRotation(degrees(normAngle(orig + delta)));
                        changedCount++;
                    }
                }

                progress.update(85, 'Saving rotated PDF...');
                outputBytes = await doc.save();
                const base = currentFile.name.replace(/\.pdf$/i, '') || 'document';
                outputFilename = `${base}-rotated.pdf`;

                progress.complete('Rotation saved!');
                if (resultSummary) {
                    resultSummary.textContent = `Updated orientation on ${changedCount} of ${totalPages} page${totalPages === 1 ? '' : 's'} losslessly (${PDFCore.formatBytes(outputBytes.byteLength)}).`;
                }
                resultView?.classList.remove('hidden');
                resultView?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (err) {
                console.error('Rotate export error:', err);
                progress.reset();
                showError(err.message || 'Failed to save rotated PDF.');
            } finally {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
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
            pageStates = [];
            undoStack.length = 0;
            if (undoBtn) undoBtn.disabled = true;
            outputBytes = null;
            rotateGrid.replaceChildren();
            if (rotateFileInput) rotateFileInput.value = '';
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
