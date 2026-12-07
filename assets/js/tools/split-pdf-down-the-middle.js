/**
 * NoPayPDF - Split PDF Down the Middle / Booklet Cutter Controller
 * Uses pure vector setCropBox/setMediaBox duplication (rotation-aware), interactive
 * draggable cut line, saddle-stitch booklet scan repagination, and RTL support.
 */

(function (window, document) {
    'use strict';

    function cropPageByVisualMargins(page, mLeft, mRight, mTop, mBottom) {
        const box = PDFRender.getEffectivePageBox(page);
        const curX = box.x;
        const curY = box.y;
        const curW = box.width;
        const curH = box.height;
        const rot = box.rotation;

        const maxVW = Math.max(0, box.visualWidth - 12);
        const maxVH = Math.max(0, box.visualHeight - 12);
        const pLeft = Math.min(Math.max(0, mLeft), maxVW);
        const pRight = Math.min(Math.max(0, mRight), Math.max(0, maxVW - pLeft));
        const pTop = Math.min(Math.max(0, mTop), maxVH);
        const pBottom = Math.min(Math.max(0, mBottom), Math.max(0, maxVH - pTop));

        let newX = curX;
        let newY = curY;
        let newW = curW;
        let newH = curH;

        if (rot === 0) {
            newX = curX + pLeft;
            newY = curY + pBottom;
            newW = Math.max(12, curW - pLeft - pRight);
            newH = Math.max(12, curH - pTop - pBottom);
        } else if (rot === 90) {
            newX = curX + pTop;
            newY = curY + pLeft;
            newW = Math.max(12, curW - pTop - pBottom);
            newH = Math.max(12, curH - pLeft - pRight);
        } else if (rot === 180) {
            newX = curX + pRight;
            newY = curY + pTop;
            newW = Math.max(12, curW - pLeft - pRight);
            newH = Math.max(12, curH - pTop - pBottom);
        } else if (rot === 270) {
            newX = curX + pBottom;
            newY = curY + pRight;
            newW = Math.max(12, curW - pTop - pBottom);
            newH = Math.max(12, curH - pLeft - pRight);
        }

        page.setCropBox(newX, newY, newW, newH);
        page.setMediaBox(newX, newY, newW, newH);
    }

    document.addEventListener('DOMContentLoaded', () => {
        const dropzoneView = document.getElementById('dropzone-view');
        const splitDropzone = document.getElementById('split-mid-dropzone');
        const splitFileInput = document.getElementById('split-mid-file-input');
        const workspaceView = document.getElementById('workspace-view');

        const docNameEl = document.getElementById('doc-name');
        const docSizeEl = document.getElementById('doc-size');
        const docPageCountEl = document.getElementById('doc-page-count');
        const docDimsLabelEl = document.getElementById('doc-dims-label');
        const changeFileBtn = document.getElementById('change-file-btn');

        const stageEl = document.getElementById('split-mid-stage');
        const previewCanvas = document.getElementById('split-mid-canvas');
        const halfATint = document.getElementById('split-half-a-tint');
        const halfBTint = document.getElementById('split-half-b-tint');
        const cutLineEl = document.getElementById('split-cut-line');
        const handlePctEl = document.getElementById('split-handle-pct');

        const axisRadios = document.querySelectorAll('input[name="split-mid-axis"]');
        const ratioSlider = document.getElementById('split-mid-ratio');
        const ratioLabel = document.getElementById('split-ratio-label');
        const centerBtn = document.getElementById('split-mid-center-btn');
        const bookletChk = document.getElementById('split-mid-booklet');
        const rtlChk = document.getElementById('split-mid-rtl');
        const scopeRadios = document.querySelectorAll('input[name="split-mid-scope"]');
        const customRangeInput = document.getElementById('split-mid-custom-range');

        const submitBtn = document.getElementById('split-mid-submit-btn');
        const progressContainer = document.getElementById('split-mid-progress-container');
        const progress = PDFCore.createProgress(progressContainer);
        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-split-mid-btn');
        const resetBtn = document.getElementById('split-mid-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        if (!splitDropzone || !window.PDFLib) return;

        let currentFile = null;
        let currentBuffer = null;
        let pdfProxy = null;
        let totalPages = 0;
        let activeAxis = 'vertical';
        let splitRatioPct = 50;
        let isDraggingLine = false;
        let outputBytes = null;
        let outputFilename = 'split-halves.pdf';

        function showError(msg) {
            if (!errorAlert || !errorMessage) return;
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function clearError() {
            if (errorAlert) errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', clearError);

        function updateCutLineOverlay() {
            if (!cutLineEl || !halfATint || !halfBTint) return;
            const pct = Math.max(15, Math.min(85, splitRatioPct));
            if (ratioSlider) ratioSlider.value = String(pct);
            if (ratioLabel) ratioLabel.textContent = `${pct}%`;
            if (handlePctEl) handlePctEl.textContent = `${pct}%`;

            if (activeAxis === 'vertical') {
                halfATint.style.cssText = `top:0; bottom:0; left:0; width:${pct}%;`;
                halfBTint.style.cssText = `top:0; bottom:0; left:${pct}%; right:0;`;
                cutLineEl.style.cssText = `top:0; bottom:0; left:${pct}%; width:3px; transform:translateX(-50%); cursor:ew-resize;`;
            } else {
                halfATint.style.cssText = `left:0; right:0; top:0; height:${pct}%;`;
                halfBTint.style.cssText = `left:0; right:0; top:${pct}%; bottom:0;`;
                cutLineEl.style.cssText = `left:0; right:0; top:${pct}%; height:3px; transform:translateY(-50%); cursor:ns-resize;`;
            }
        }

        function setAxis(axis) {
            activeAxis = axis === 'horizontal' ? 'horizontal' : 'vertical';
            const r = document.querySelector(`input[name="split-mid-axis"][value="${activeAxis}"]`);
            if (r) r.checked = true;
            updateCutLineOverlay();
        }

        axisRadios.forEach((r) => {
            r.addEventListener('change', () => setAxis(r.value));
        });

        ratioSlider?.addEventListener('input', () => {
            splitRatioPct = parseInt(ratioSlider.value || '50', 10) || 50;
            updateCutLineOverlay();
        });

        centerBtn?.addEventListener('click', () => {
            splitRatioPct = 50;
            updateCutLineOverlay();
        });

        function updateRatioFromPointer(clientX, clientY) {
            if (!stageEl) return;
            const rect = stageEl.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;
            const rel = activeAxis === 'vertical'
                ? (clientX - rect.left) / rect.width
                : (clientY - rect.top) / rect.height;
            splitRatioPct = Math.max(15, Math.min(85, Math.round(rel * 100)));
            updateCutLineOverlay();
        }

        cutLineEl?.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            isDraggingLine = true;
            cutLineEl.setPointerCapture?.(e.pointerId);
        });
        window.addEventListener('pointermove', (e) => {
            if (!isDraggingLine) return;
            updateRatioFromPointer(e.clientX, e.clientY);
        });
        window.addEventListener('pointerup', () => {
            isDraggingLine = false;
        });

        scopeRadios.forEach((r) => {
            r.addEventListener('change', () => {
                if (r.value === 'custom') {
                    customRangeInput?.classList.remove('hidden');
                    customRangeInput?.focus();
                } else {
                    customRangeInput?.classList.add('hidden');
                }
            });
        });

        async function loadFile(file) {
            clearError();
            try {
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
                splitRatioPct = 50;
                outputBytes = null;

                const page1 = await pdfProxy.getPage(1);
                const vp1 = page1.getViewport({ scale: 1.0, rotation: page1.rotate || 0 });

                if (docNameEl) docNameEl.textContent = file.name;
                if (docSizeEl) docSizeEl.textContent = PDFCore.formatBytes(file.size);
                if (docPageCountEl) docPageCountEl.textContent = String(totalPages);
                if (docDimsLabelEl) docDimsLabelEl.textContent = `${Math.round(vp1.width)} \u00D7 ${Math.round(vp1.height)} pt`;

                // Auto-detect Landscape vs Portrait spread orientation
                setAxis(vp1.width >= vp1.height ? 'vertical' : 'horizontal');

                dropzoneView?.classList.add('hidden');
                resultView?.classList.add('hidden');
                workspaceView?.classList.remove('hidden');
                progress.reset();

                await PDFRender.renderPageToCanvas(pdfProxy, 1, {
                    maxWidth: 480,
                    targetCanvas: previewCanvas,
                });
                updateCutLineOverlay();

                if (typeof lucide !== 'undefined') lucide.createIcons();
            } catch (err) {
                console.error('Split-in-half load error:', err);
                showError(PDFCore.formatPdfError(err));
            }
        }

        PDFCore.initDropzone({
            dropzoneEl: splitDropzone,
            inputEl: splitFileInput,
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
            if (splitFileInput) {
                splitFileInput.value = '';
                splitFileInput.click();
            }
        });

        submitBtn?.addEventListener('click', async () => {
            if (!currentBuffer || !currentFile) return;
            clearError();
            resultView?.classList.add('hidden');

            const scope = document.querySelector('input[name="split-mid-scope"]:checked')?.value || 'all';
            let targetPages = [];
            if (scope === 'all') {
                for (let p = 1; p <= totalPages; p++) targetPages.push(p);
            } else {
                const parsed = PDFRender.parsePageRanges(customRangeInput?.value || '', totalPages);
                if (!parsed.valid) {
                    showError(parsed.error || 'Please enter a valid page range.');
                    return;
                }
                targetPages = parsed.flatPages;
            }

            const ratio = Math.max(0.15, Math.min(0.85, splitRatioPct / 100));
            const isBooklet = Boolean(bookletChk?.checked);
            const isRtl = Boolean(rtlChk?.checked);

            submitBtn.disabled = true;
            submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
            progress.start(`Splitting ${targetPages.length} spread${targetPages.length === 1 ? '' : 's'} into halves...`);

            try {
                const { PDFDocument } = window.PDFLib;
                const srcDoc = await PDFDocument.load(currentBuffer.slice(0));
                const outDoc = await PDFDocument.create();

                const splitPairs = []; // [{ leftOrTop: PDFPage, rightOrBottom: PDFPage }]
                for (let i = 0; i < targetPages.length; i++) {
                    const idx = targetPages[i] - 1;
                    progress.update(
                        Math.round(10 + ((i + 1) / targetPages.length) * 70),
                        `Cutting spread ${i + 1} of ${targetPages.length}...`
                    );

                    const [halfA, halfB] = await outDoc.copyPages(srcDoc, [idx, idx]);
                    const box = PDFRender.getEffectivePageBox(halfA);

                    if (activeAxis === 'vertical') {
                        const cutX = box.visualWidth * ratio;
                        cropPageByVisualMargins(halfA, 0, box.visualWidth - cutX, 0, 0); // Left
                        cropPageByVisualMargins(halfB, cutX, 0, 0, 0); // Right
                    } else {
                        const cutY = box.visualHeight * ratio;
                        cropPageByVisualMargins(halfA, 0, 0, 0, box.visualHeight - cutY); // Top
                        cropPageByVisualMargins(halfB, 0, 0, cutY, 0); // Bottom
                    }
                    splitPairs.push({ first: halfA, second: halfB });
                }

                let orderedPages = [];
                if (isBooklet) {
                    const frontPages = [];
                    const backPages = [];
                    for (let i = 0; i < splitPairs.length; i++) {
                        const { first, second } = splitPairs[i];
                        const evenIdx = i % 2 === 0;
                        if (!isRtl) {
                            // LTR saddle-stitch: even spread -> [back=Left(first), front=Right(second)], odd -> [front=Left, back=Right]
                            if (evenIdx) {
                                frontPages.push(second);
                                backPages.push(first);
                            } else {
                                frontPages.push(first);
                                backPages.push(second);
                            }
                        } else {
                            // RTL saddle-stitch: even spread -> [front=Left(first), back=Right(second)]
                            if (evenIdx) {
                                frontPages.push(first);
                                backPages.push(second);
                            } else {
                                frontPages.push(second);
                                backPages.push(first);
                            }
                        }
                    }
                    orderedPages = [...frontPages, ...backPages.reverse()];
                } else {
                    for (const { first, second } of splitPairs) {
                        if (isRtl && activeAxis === 'vertical') {
                            orderedPages.push(second, first);
                        } else {
                            orderedPages.push(first, second);
                        }
                    }
                }

                for (const p of orderedPages) {
                    outDoc.addPage(p);
                }

                progress.update(92, 'Saving split PDF...');
                outputBytes = await outDoc.save();
                const base = currentFile.name.replace(/\.pdf$/i, '') || 'document';
                outputFilename = isBooklet ? `${base}-booklet-pages.pdf` : `${base}-split-halves.pdf`;

                progress.complete('Spreads cut cleanly!');
                if (resultSummary) {
                    resultSummary.textContent = `Split ${targetPages.length} spread${targetPages.length === 1 ? '' : 's'} into ${orderedPages.length} clean vector pages (${PDFCore.formatBytes(outputBytes.byteLength)}).`;
                }
                resultView?.classList.remove('hidden');
                resultView?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (err) {
                console.error('Split-in-half error:', err);
                progress.reset();
                showError(err.message || 'Failed to split PDF pages in half.');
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
            if (pdfProxy) {
                await PDFRender.destroyDoc(pdfProxy);
                pdfProxy = null;
            }
            currentFile = null;
            currentBuffer = null;
            totalPages = 0;
            splitRatioPct = 50;
            outputBytes = null;
            if (previewCanvas) {
                previewCanvas.width = 0;
                previewCanvas.height = 0;
            }
            if (splitFileInput) splitFileInput.value = '';
            if (bookletChk) bookletChk.checked = false;
            if (rtlChk) rtlChk.checked = false;
            const scopeAll = document.getElementById('split-mid-scope-all');
            if (scopeAll) scopeAll.checked = true;
            if (customRangeInput) {
                customRangeInput.value = '';
                customRangeInput.classList.add('hidden');
            }
            clearError();
            progress.reset();
            resultView?.classList.add('hidden');
            workspaceView?.classList.add('hidden');
            dropzoneView?.classList.remove('hidden');
        }

        resetBtn?.addEventListener('click', resetAll);
        window.addEventListener('pagehide', () => {
            if (pdfProxy) {
                PDFRender.destroyDoc(pdfProxy);
                pdfProxy = null;
            }
        });
    });
})(window, document);
