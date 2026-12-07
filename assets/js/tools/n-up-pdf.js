/**
 * NoPayPDF - N-up PDF Controller
 * Pure client-side vector imposition (2, 4, 6, 9, 16 pages per sheet)
 * using pdf-lib embedPages + PDFRender.drawEmbeddedPageInVisualRect.
 */

(function (window, document) {
    'use strict';

    const PAPER_SIZES = {
        A4: { width: 595.28, height: 841.89 },
        Letter: { width: 612, height: 792 },
        Legal: { width: 612, height: 1008 },
        A3: { width: 841.89, height: 1190.55 },
    };

    function resolveGridAndSheet(perSheet, paperKey, orientationPref) {
        const base = PAPER_SIZES[paperKey] || PAPER_SIZES.A4;
        let resolvedOrient = orientationPref;
        if (resolvedOrient === 'auto') {
            resolvedOrient = (perSheet === 2 || perSheet === 6) ? 'landscape' : 'portrait';
        }
        const outW = resolvedOrient === 'landscape' ? Math.max(base.width, base.height) : Math.min(base.width, base.height);
        const outH = resolvedOrient === 'landscape' ? Math.min(base.width, base.height) : Math.max(base.width, base.height);

        let cols = 2;
        let rows = 2;
        if (perSheet === 2) {
            cols = resolvedOrient === 'landscape' ? 2 : 1;
            rows = resolvedOrient === 'landscape' ? 1 : 2;
        } else if (perSheet === 4) {
            cols = 2;
            rows = 2;
        } else if (perSheet === 6) {
            cols = resolvedOrient === 'landscape' ? 3 : 2;
            rows = resolvedOrient === 'landscape' ? 2 : 3;
        } else if (perSheet === 9) {
            cols = 3;
            rows = 3;
        } else if (perSheet === 16) {
            cols = 4;
            rows = 4;
        }
        return { outW, outH, cols, rows, orientation: resolvedOrient };
    }

    function cellCoords(idx, cols, rows, order) {
        if (order === 'vertical') {
            return { col: Math.floor(idx / rows), row: idx % rows };
        }
        return { col: idx % cols, row: Math.floor(idx / cols) };
    }

    document.addEventListener('DOMContentLoaded', () => {
        const dropzone = document.getElementById('nup-dropzone');
        const fileInput = document.getElementById('nup-file-input');
        const workspace = document.getElementById('nup-workspace');
        const fileNameLabel = document.getElementById('file-name-label');
        const fileMetaLabel = document.getElementById('file-meta-label');
        const changeFileBtn = document.getElementById('change-file-btn');

        const perSheetRadios = document.querySelectorAll('input[name="nup-per-sheet"]');
        const orderRadios = document.querySelectorAll('input[name="nup-order"]');
        const sheetSizeSelect = document.getElementById('nup-sheet-size');
        const orientSelect = document.getElementById('nup-orientation');
        const marginInput = document.getElementById('nup-margin');
        const gutterInput = document.getElementById('nup-gutter');
        const outputNameInput = document.getElementById('nup-output-name');
        const drawBordersChk = document.getElementById('nup-draw-borders');

        const submitBtn = document.getElementById('nup-submit-btn');
        const progressContainer = document.getElementById('nup-progress-container');
        const progress = PDFCore.createProgress(progressContainer);

        const sheetSummary = document.getElementById('nup-sheet-summary');
        const previewCanvas = document.getElementById('nup-preview-canvas');

        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-nup-btn');
        const resetBtn = document.getElementById('nup-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        let currentFile = null;
        let currentBytes = null;
        let totalPages = 0;
        let pdfDocProxy = null;
        let previewThumbCanvases = new Map();
        let previewGeneration = 0;
        let resultBlob = null;
        let resultFilename = 'document-nup.pdf';

        function showError(msg) {
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function hideError() {
            errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', hideError);

        function readSettings() {
            const perSheet = parseInt(document.querySelector('input[name="nup-per-sheet"]:checked')?.value || '4', 10);
            const order = document.querySelector('input[name="nup-order"]:checked')?.value || 'horizontal';
            const paperKey = sheetSizeSelect.value || 'A4';
            const orient = orientSelect.value || 'auto';
            const margin = Math.max(0, Math.min(72, parseFloat(marginInput.value) || 0));
            const gutter = Math.max(0, Math.min(48, parseFloat(gutterInput.value) || 0));
            const drawBorders = Boolean(drawBordersChk.checked);
            return { perSheet, order, paperKey, orient, margin, gutter, drawBorders };
        }

        async function getCachedThumb(pageNum, gen) {
            if (previewThumbCanvases.has(pageNum)) {
                return previewThumbCanvases.get(pageNum);
            }
            if (!pdfDocProxy || gen !== previewGeneration) return null;
            const c = document.createElement('canvas');
            try {
                await PDFRender.renderPageToCanvas(pdfDocProxy, pageNum, { maxWidth: 260, targetCanvas: c });
                if (gen !== previewGeneration) return null;
                previewThumbCanvases.set(pageNum, c);
                return c;
            } catch (_) {
                return null;
            }
        }

        async function drawLiveSheetPreview() {
            if (!totalPages) return;
            const gen = ++previewGeneration;
            const cfg = readSettings();
            const layout = resolveGridAndSheet(cfg.perSheet, cfg.paperKey, cfg.orient);
            const sheetCount = Math.ceil(totalPages / cfg.perSheet);
            sheetSummary.textContent = `${cfg.perSheet}-up (${layout.cols}×${layout.rows}) • ${sheetCount} sheet${sheetCount === 1 ? '' : 's'}`;

            const maxPreviewPx = 380;
            const scale = Math.min(maxPreviewPx / layout.outW, maxPreviewPx / layout.outH);
            const canvasW = Math.max(120, Math.round(layout.outW * scale));
            const canvasH = Math.max(120, Math.round(layout.outH * scale));
            const dpr = Math.min(window.devicePixelRatio || 1, 2);

            previewCanvas.width = Math.round(canvasW * dpr);
            previewCanvas.height = Math.round(canvasH * dpr);
            previewCanvas.style.width = `${canvasW}px`;
            previewCanvas.style.height = `${canvasH}px`;

            const ctx = previewCanvas.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvasW, canvasH);

            const m = cfg.margin * scale;
            const g = cfg.gutter * scale;
            const usableW = Math.max(4, canvasW - 2 * m - (layout.cols - 1) * g);
            const usableH = Math.max(4, canvasH - 2 * m - (layout.rows - 1) * g);
            const cellW = usableW / layout.cols;
            const cellH = usableH / layout.rows;

            const pagesOnFirstSheet = Math.min(cfg.perSheet, totalPages);
            for (let idx = 0; idx < pagesOnFirstSheet; idx++) {
                if (gen !== previewGeneration) return;
                const { col, row } = cellCoords(idx, layout.cols, layout.rows, cfg.order);
                const cellX = m + col * (cellW + g);
                const cellY = m + row * (cellH + g);

                const thumb = await getCachedThumb(idx + 1, gen);
                if (gen !== previewGeneration) return;

                if (thumb && thumb.width > 0 && thumb.height > 0) {
                    const thumbScale = Math.min(cellW / thumb.width, cellH / thumb.height);
                    const dw = thumb.width * thumbScale;
                    const dh = thumb.height * thumbScale;
                    const dx = cellX + (cellW - dw) / 2;
                    const dy = cellY + (cellH - dh) / 2;
                    ctx.drawImage(thumb, dx, dy, dw, dh);
                } else {
                    ctx.fillStyle = '#f8fafc';
                    ctx.fillRect(cellX, cellY, cellW, cellH);
                }

                if (cfg.drawBorders) {
                    ctx.strokeStyle = '#94a3b8';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(cellX + 0.5, cellY + 0.5, Math.max(1, cellW - 1), Math.max(1, cellH - 1));
                }

                // Small slot index badge in preview corner
                ctx.fillStyle = 'rgba(37, 99, 235, 0.85)';
                ctx.fillRect(cellX + 3, cellY + 3, 18, 13);
                ctx.fillStyle = '#ffffff';
                ctx.font = 'bold 9px sans-serif';
                ctx.fillText(String(idx + 1), cellX + 6, cellY + 12.5);
            }
        }

        async function loadFile(files) {
            hideError();
            const file = files[0];
            if (!file) return;
            const { valid, errors } = PDFCore.validateFiles([file], { maxFiles: 1, maxSizeBytes: 250 * 1024 * 1024 });
            if (!valid.length) {
                showError(errors[0] || 'Please choose a valid PDF document.');
                return;
            }

            try {
                await PDFRender.destroyDoc(pdfDocProxy);
                pdfDocProxy = null;
                previewThumbCanvases.clear();

                const bytes = new Uint8Array(await PDFCore.readFileAsArrayBuffer(valid[0]));
                const loaded = await PDFRender.loadPreviewDoc(bytes);
                pdfDocProxy = loaded.pdfProxy;
                totalPages = loaded.numPages;
                currentFile = valid[0];
                currentBytes = bytes;
                resultBlob = null;

                const base = currentFile.name.replace(/\.[^/.]+$/, '');
                outputNameInput.value = `${base}-nup`;
                fileNameLabel.textContent = currentFile.name;
                fileMetaLabel.textContent = `${PDFCore.formatBytes(currentFile.size)} \u2022 ${totalPages} page${totalPages === 1 ? '' : 's'}`;

                dropzone.classList.add('hidden');
                workspace.classList.remove('hidden');
                resultView.classList.add('hidden');
                progress.reset();

                await drawLiveSheetPreview();
            } catch (err) {
                await PDFRender.destroyDoc(pdfDocProxy);
                pdfDocProxy = null;
                showError(PDFCore.formatPdfError(err));
            }
        }

        PDFCore.initDropzone({
            dropzoneEl: dropzone,
            inputEl: fileInput,
            accept: '.pdf,application/pdf',
            acceptExtensions: ['pdf'],
            acceptMimeTypes: ['application/pdf'],
            multiple: false,
            onFilesAdded: loadFile,
            onError: (errs) => showError(Array.isArray(errs) ? errs.join(' ') : String(errs)),
        });

        [...perSheetRadios, ...orderRadios, sheetSizeSelect, orientSelect, marginInput, gutterInput, drawBordersChk].forEach((el) => {
            el?.addEventListener('change', () => drawLiveSheetPreview());
            el?.addEventListener('input', () => drawLiveSheetPreview());
        });

        submitBtn?.addEventListener('click', async () => {
            if (!currentBytes || !totalPages) return;
            hideError();
            resultView.classList.add('hidden');
            submitBtn.disabled = true;

            try {
                const { PDFDocument, rgb } = window.PDFLib;
                const cfg = readSettings();
                const layout = resolveGridAndSheet(cfg.perSheet, cfg.paperKey, cfg.orient);

                progress.update(10, 'Loading source PDF pages...');
                const srcDoc = await PDFDocument.load(currentBytes, { ignoreEncryption: false });
                const outDoc = await PDFDocument.create();
                const srcPages = srcDoc.getPages();
                const totalSheets = Math.ceil(srcPages.length / cfg.perSheet);

                for (let sheetIdx = 0; sheetIdx < totalSheets; sheetIdx++) {
                    const start = sheetIdx * cfg.perSheet;
                    const end = Math.min(start + cfg.perSheet, srcPages.length);
                    const outPage = outDoc.addPage([layout.outW, layout.outH]);

                    const usableW = Math.max(10, layout.outW - 2 * cfg.margin - (layout.cols - 1) * cfg.gutter);
                    const usableH = Math.max(10, layout.outH - 2 * cfg.margin - (layout.rows - 1) * cfg.gutter);
                    const cellW = usableW / layout.cols;
                    const cellH = usableH / layout.rows;

                    for (let idx = 0; idx < end - start; idx++) {
                        const srcPage = srcPages[start + idx];
                        const box = PDFRender.getEffectivePageBox(srcPage);
                        const { col, row } = cellCoords(idx, layout.cols, layout.rows, cfg.order);
                        const cellX = cfg.margin + col * (cellW + cfg.gutter);
                        const cellYTop = cfg.margin + row * (cellH + cfg.gutter);

                        let embeddedSrc = null;
                        try {
                            embeddedSrc = await outDoc.embedPage(srcPage, {
                                left: box.x,
                                bottom: box.y,
                                right: box.x + box.width,
                                top: box.y + box.height,
                            });
                        } catch (_) {
                            embeddedSrc = null;
                        }

                        if (embeddedSrc) {
                            PDFRender.drawEmbeddedPageInVisualRect(
                                outPage,
                                embeddedSrc,
                                box,
                                { x: cellX, y: cellYTop, width: cellW, height: cellH },
                                layout.outH,
                                { scaleMode: 'fit' }
                            );
                        }

                        if (cfg.drawBorders) {
                            outPage.drawRectangle({
                                x: cellX,
                                y: layout.outH - cellYTop - cellH,
                                width: cellW,
                                height: cellH,
                                borderWidth: 0.5,
                                borderColor: rgb(0.75, 0.79, 0.85),
                            });
                        }
                    }

                    const pct = 15 + Math.round(((sheetIdx + 1) / totalSheets) * 75);
                    progress.update(pct, `Composing sheet ${sheetIdx + 1} of ${totalSheets}...`);
                }

                progress.update(95, 'Saving imposed PDF...');
                const outBytes = await outDoc.save({ useObjectStreams: true });
                resultBlob = new Blob([outBytes], { type: 'application/pdf' });
                const fallbackName = `${currentFile.name.replace(/\.[^/.]+$/, '')}-nup.pdf`;
                resultFilename = PDFCore.sanitizeFilename(outputNameInput.value || fallbackName, '.pdf');

                progress.complete('N-up PDF ready!');
                resultSummary.textContent = `${srcPages.length} source page${srcPages.length === 1 ? '' : 's'} arranged ${cfg.perSheet}-up onto ${totalSheets} ${cfg.paperKey} ${layout.orientation} sheet${totalSheets === 1 ? '' : 's'} (${PDFCore.formatBytes(resultBlob.size)}).`;
                resultView.classList.remove('hidden');
            } catch (err) {
                progress.reset();
                showError(PDFCore.formatPdfError(err, 'Failed to build N-up PDF layout.'));
            } finally {
                submitBtn.disabled = false;
            }
        });

        downloadBtn?.addEventListener('click', () => {
            if (!resultBlob) return;
            PDFCore.downloadBlob(resultBlob, resultFilename, 'application/pdf');
        });

        function resetTool() {
            PDFRender.destroyDoc(pdfDocProxy);
            pdfDocProxy = null;
            previewThumbCanvases.clear();
            currentFile = null;
            currentBytes = null;
            totalPages = 0;
            resultBlob = null;
            fileInput.value = '';
            progress.reset();
            hideError();
            resultView.classList.add('hidden');
            workspace.classList.add('hidden');
            dropzone.classList.remove('hidden');
        }

        changeFileBtn?.addEventListener('click', () => {
            if (fileInput) {
                fileInput.value = '';
                fileInput.click();
            }
        });
        resetBtn?.addEventListener('click', resetTool);
        window.addEventListener('pagehide', () => {
            PDFRender.destroyDoc(pdfDocProxy);
            pdfDocProxy = null;
            previewThumbCanvases.clear();
        });
    });
})(window, document);
