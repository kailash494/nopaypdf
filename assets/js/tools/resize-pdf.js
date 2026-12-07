/**
 * NoPayPDF - Resize PDF & Margins Controller
 * Supports standard/custom paper resizing (Scale to fit or Center)
 * and extra white page margin padding (pt, mm, in) via vector XObjects.
 */

(function (window, document) {
    'use strict';

    const PAPER_PRESETS = {
        A4: { widthPt: 595.28, heightPt: 841.89 },
        Letter: { widthPt: 612, heightPt: 792 },
        Legal: { widthPt: 612, heightPt: 1008 },
        A3: { widthPt: 841.89, heightPt: 1190.55 },
        A5: { widthPt: 419.53, heightPt: 595.28 },
    };

    function toPoints(value, unit) {
        const v = Number(value) || 0;
        if (unit === 'in') return v * 72;
        if (unit === 'mm') return v * (72 / 25.4);
        return v;
    }

    function fromPoints(pts, unit) {
        if (unit === 'in') return Number((pts / 72).toFixed(2));
        if (unit === 'mm') return Number((pts * (25.4 / 72)).toFixed(1));
        return Number(pts.toFixed(1));
    }

    function computeTargetGeometry(srcVW, srcVH, cfg) {
        if (cfg.mode === 'margins') {
            const outW = Math.max(36, srcVW + cfg.mLeft + cfg.mRight);
            const outH = Math.max(36, srcVH + cfg.mTop + cfg.mBottom);
            return {
                outW,
                outH,
                destRect: { x: cfg.mLeft, y: cfg.mTop, width: srcVW, height: srcVH },
                scaleMode: 'fit',
            };
        }

        let targetW = Math.max(36, cfg.targetWPt);
        let targetH = Math.max(36, cfg.targetHPt);
        if (cfg.orientation === 'portrait') {
            targetW = Math.min(cfg.targetWPt, cfg.targetHPt);
            targetH = Math.max(cfg.targetWPt, cfg.targetHPt);
        } else if (cfg.orientation === 'landscape') {
            targetW = Math.max(cfg.targetWPt, cfg.targetHPt);
            targetH = Math.min(cfg.targetWPt, cfg.targetHPt);
        } else {
            // Auto matches source orientation
            const srcLandscape = srcVW > srcVH;
            const minDim = Math.min(targetW, targetH);
            const maxDim = Math.max(targetW, targetH);
            targetW = srcLandscape ? maxDim : minDim;
            targetH = srcLandscape ? minDim : maxDim;
        }

        return {
            outW: targetW,
            outH: targetH,
            destRect: { x: 0, y: 0, width: targetW, height: targetH },
            scaleMode: cfg.fitMode,
        };
    }

    document.addEventListener('DOMContentLoaded', () => {
        const dropzone = document.getElementById('resize-dropzone');
        const fileInput = document.getElementById('resize-file-input');
        const workspace = document.getElementById('resize-workspace');
        const fileNameLabel = document.getElementById('file-name-label');
        const fileMetaLabel = document.getElementById('file-meta-label');
        const changeFileBtn = document.getElementById('change-file-btn');

        const modeRadios = document.querySelectorAll('input[name="resize-mode"]');
        const sizePanel = document.getElementById('resize-size-panel');
        const marginsPanel = document.getElementById('resize-margins-panel');

        const presetSelect = document.getElementById('resize-preset');
        const resizeUnitSelect = document.getElementById('resize-unit');
        const orientSelect = document.getElementById('resize-orientation');
        const customWInput = document.getElementById('resize-custom-w');
        const customHInput = document.getElementById('resize-custom-h');
        const resizeUnitLabels = document.querySelectorAll('.resize-unit-label');
        const fitRadios = document.querySelectorAll('input[name="resize-fit"]');

        const marginsUnitSelect = document.getElementById('margins-unit');
        const marginsUnitLabels = document.querySelectorAll('.margins-unit-label');
        const marginsLinkChk = document.getElementById('margins-link');
        const mTopInput = document.getElementById('margin-top');
        const mRightInput = document.getElementById('margin-right');
        const mBottomInput = document.getElementById('margin-bottom');
        const mLeftInput = document.getElementById('margin-left');
        const marginSideInputs = [mTopInput, mRightInput, mBottomInput, mLeftInput];

        const scopeRadios = document.querySelectorAll('input[name="resize-scope"]');
        const customRangeInput = document.getElementById('resize-custom-range');

        const submitBtn = document.getElementById('resize-submit-btn');
        const progressContainer = document.getElementById('resize-progress-container');
        const progress = PDFCore.createProgress(progressContainer);

        const prevBtn = document.getElementById('resize-prev-btn');
        const nextBtn = document.getElementById('resize-next-btn');
        const pageLabel = document.getElementById('resize-page-label');
        const dimsBadge = document.getElementById('resize-dims-badge');
        const previewCanvas = document.getElementById('resize-preview-canvas');

        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-resize-btn');
        const resetBtn = document.getElementById('resize-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        let currentFile = null;
        let currentBytes = null;
        let totalPages = 0;
        let currentPage = 1;
        let lastResizeUnit = 'pt';
        let lastMarginsUnit = 'pt';
        let pdfDocProxy = null;
        let cachedPreviewPage = new Map();
        let previewGen = 0;
        let resultBlob = null;
        let resultFilename = 'document-resized.pdf';

        function showError(msg) {
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function hideError() {
            errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', hideError);

        function readConfig() {
            const mode = document.querySelector('input[name="resize-mode"]:checked')?.value || 'resize';
            const resizeUnit = resizeUnitSelect.value || 'pt';
            const marginsUnit = marginsUnitSelect.value || 'pt';
            const orientation = orientSelect.value || 'auto';
            const fitMode = document.querySelector('input[name="resize-fit"]:checked')?.value || 'fit';

            const targetWPt = toPoints(customWInput.value, resizeUnit);
            const targetHPt = toPoints(customHInput.value, resizeUnit);

            const mTop = Math.max(0, toPoints(mTopInput.value, marginsUnit));
            const mRight = Math.max(0, toPoints(mRightInput.value, marginsUnit));
            const mBottom = Math.max(0, toPoints(mBottomInput.value, marginsUnit));
            const mLeft = Math.max(0, toPoints(mLeftInput.value, marginsUnit));

            const scope = document.querySelector('input[name="resize-scope"]:checked')?.value || 'all';
            const customRange = customRangeInput.value.trim();

            return {
                mode,
                resizeUnit,
                marginsUnit,
                orientation,
                fitMode,
                targetWPt,
                targetHPt,
                mTop,
                mRight,
                mBottom,
                mLeft,
                scope,
                customRange,
            };
        }

        function resolveScopedPages() {
            const cfg = readConfig();
            if (cfg.scope === 'all') return Array.from({ length: totalPages }, (_, i) => i + 1);
            if (cfg.scope === 'odd') return Array.from({ length: totalPages }, (_, i) => i + 1).filter((n) => n % 2 === 1);
            if (cfg.scope === 'even') return Array.from({ length: totalPages }, (_, i) => i + 1).filter((n) => n % 2 === 0);
            if (cfg.customRange) {
                const parsed = PDFRender.parsePageRanges(cfg.customRange, totalPages);
                return parsed.valid ? parsed.flatPages : [];
            }
            return [];
        }

        function syncPresetToInputs() {
            const preset = PAPER_PRESETS[presetSelect.value];
            const unit = resizeUnitSelect.value;
            if (!preset) return;
            customWInput.value = String(fromPoints(preset.widthPt, unit));
            customHInput.value = String(fromPoints(preset.heightPt, unit));
        }

        presetSelect?.addEventListener('change', () => {
            syncPresetToInputs();
            renderPreview();
        });

        resizeUnitSelect?.addEventListener('change', () => {
            const newUnit = resizeUnitSelect.value;
            const wPt = toPoints(customWInput.value, lastResizeUnit);
            const hPt = toPoints(customHInput.value, lastResizeUnit);
            customWInput.value = String(fromPoints(wPt, newUnit));
            customHInput.value = String(fromPoints(hPt, newUnit));
            lastResizeUnit = newUnit;
            resizeUnitLabels.forEach((lbl) => { lbl.textContent = newUnit; });
            renderPreview();
        });

        [customWInput, customHInput].forEach((el) => {
            el?.addEventListener('input', () => {
                presetSelect.value = 'Custom';
                renderPreview();
            });
        });

        marginsUnitSelect?.addEventListener('change', () => {
            const newUnit = marginsUnitSelect.value;
            marginSideInputs.forEach((inp) => {
                const pts = toPoints(inp.value, lastMarginsUnit);
                inp.value = String(fromPoints(pts, newUnit));
            });
            lastMarginsUnit = newUnit;
            marginsUnitLabels.forEach((lbl) => { lbl.textContent = newUnit; });
            renderPreview();
        });

        marginSideInputs.forEach((inp) => {
            inp?.addEventListener('input', () => {
                if (marginsLinkChk.checked) {
                    const v = inp.value;
                    marginSideInputs.forEach((other) => {
                        if (other !== inp) other.value = v;
                    });
                }
                renderPreview();
            });
        });

        marginsLinkChk?.addEventListener('change', () => {
            if (marginsLinkChk.checked) {
                const v = mTopInput.value;
                marginSideInputs.forEach((inp) => { inp.value = v; });
                renderPreview();
            }
        });

        modeRadios.forEach((r) => {
            r?.addEventListener('change', () => {
                const mode = document.querySelector('input[name="resize-mode"]:checked')?.value || 'resize';
                sizePanel.classList.toggle('hidden', mode !== 'resize');
                marginsPanel.classList.toggle('hidden', mode !== 'margins');
                renderPreview();
            });
        });

        scopeRadios.forEach((r) => {
            r?.addEventListener('change', () => {
                const scope = document.querySelector('input[name="resize-scope"]:checked')?.value || 'all';
                customRangeInput.classList.toggle('hidden', scope !== 'custom');
                renderPreview();
            });
        });

        customRangeInput?.addEventListener('input', () => renderPreview());
        orientSelect?.addEventListener('change', () => renderPreview());
        fitRadios.forEach((r) => r?.addEventListener('change', () => renderPreview()));

        async function getCachedPageCanvas(pageNum, gen) {
            if (cachedPreviewPage.has(pageNum)) return cachedPreviewPage.get(pageNum);
            if (!pdfDocProxy || gen !== previewGen) return null;
            const page = await pdfDocProxy.getPage(pageNum);
            const vp1 = page.getViewport({ scale: 1.0, rotation: page.rotate || 0 });
            const off = document.createElement('canvas');
            await PDFRender.renderPageToCanvas(pdfDocProxy, pageNum, { maxWidth: 420, targetCanvas: off });
            if (gen !== previewGen) return null;
            const entry = {
                canvas: off,
                info: { pdfWidthPt: vp1.width, pdfHeightPt: vp1.height, viewport: vp1 },
            };
            cachedPreviewPage.set(pageNum, entry);
            return entry;
        }

        async function renderPreview() {
            if (!pdfDocProxy || !totalPages) return;
            const gen = ++previewGen;
            pageLabel.textContent = `Page ${currentPage} of ${totalPages}`;
            prevBtn.disabled = currentPage <= 1;
            nextBtn.disabled = currentPage >= totalPages;

            const cached = await getCachedPageCanvas(currentPage, gen);
            if (!cached || gen !== previewGen) return;

            const srcVW = cached.info.pdfWidthPt || cached.info.viewport.width;
            const srcVH = cached.info.pdfHeightPt || cached.info.viewport.height;
            const cfg = readConfig();
            const scopedSet = new Set(resolveScopedPages());
            const isScoped = scopedSet.has(currentPage);

            const geom = isScoped
                ? computeTargetGeometry(srcVW, srcVH, cfg)
                : { outW: srcVW, outH: srcVH, destRect: { x: 0, y: 0, width: srcVW, height: srcVH }, scaleMode: 'fit' };

            const unit = cfg.mode === 'margins' ? cfg.marginsUnit : cfg.resizeUnit;
            const beforeStr = `${fromPoints(srcVW, unit)} × ${fromPoints(srcVH, unit)} ${unit}`;
            const afterStr = isScoped
                ? `${fromPoints(geom.outW, unit)} × ${fromPoints(geom.outH, unit)} ${unit}`
                : 'Unchanged (outside scope)';
            dimsBadge.textContent = `Before: ${beforeStr}  →  After: ${afterStr}`;

            const maxPx = 330;
            const scale = Math.min(maxPx / geom.outW, maxPx / geom.outH);
            const canvasW = Math.max(100, Math.round(geom.outW * scale));
            const canvasH = Math.max(100, Math.round(geom.outH * scale));
            const dpr = Math.min(window.devicePixelRatio || 1, 2);

            previewCanvas.width = Math.round(canvasW * dpr);
            previewCanvas.height = Math.round(canvasH * dpr);
            previewCanvas.style.width = `${canvasW}px`;
            previewCanvas.style.height = `${canvasH}px`;

            const ctx = previewCanvas.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvasW, canvasH);

            const dx = geom.destRect.x * scale;
            const dy = geom.destRect.y * scale;
            const dw = geom.destRect.width * scale;
            const dh = geom.destRect.height * scale;

            const contentScale = geom.scaleMode === 'center'
                ? scale
                : Math.min(dw / srcVW, dh / srcVH);
            const drawW = srcVW * contentScale;
            const drawH = srcVH * contentScale;
            const drawX = dx + (dw - drawW) / 2;
            const drawY = dy + (dh - drawH) / 2;

            ctx.drawImage(cached.canvas, drawX, drawY, drawW, drawH);

            if (isScoped) {
                ctx.save();
                ctx.setLineDash([4, 3]);
                ctx.strokeStyle = '#3b82f6';
                ctx.lineWidth = 1;
                ctx.strokeRect(drawX + 0.5, drawY + 0.5, Math.max(1, drawW - 1), Math.max(1, drawH - 1));
                ctx.restore();
            }
        }

        async function loadFile(files) {
            hideError();
            const file = files[0];
            if (!file) return;
            const { valid, errors } = PDFCore.validateFiles([file], { maxFiles: 1, maxSizeBytes: 250 * 1024 * 1024 });
            if (!valid.length) {
                showError(errors[0] || 'Please select a valid PDF document.');
                return;
            }

            try {
                await PDFRender.destroyDoc(pdfDocProxy);
                pdfDocProxy = null;
                cachedPreviewPage.clear();

                const bytes = new Uint8Array(await PDFCore.readFileAsArrayBuffer(valid[0]));
                const loaded = await PDFRender.loadPreviewDoc(bytes);
                pdfDocProxy = loaded.pdfProxy;
                totalPages = loaded.numPages;
                currentPage = 1;
                currentFile = valid[0];
                currentBytes = bytes;
                resultBlob = null;

                fileNameLabel.textContent = currentFile.name;
                fileMetaLabel.textContent = `${PDFCore.formatBytes(currentFile.size)} \u2022 ${totalPages} page${totalPages === 1 ? '' : 's'}`;

                dropzone.classList.add('hidden');
                workspace.classList.remove('hidden');
                resultView.classList.add('hidden');
                progress.reset();

                await renderPreview();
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

        prevBtn?.addEventListener('click', () => {
            if (currentPage > 1) {
                currentPage--;
                renderPreview();
            }
        });
        nextBtn?.addEventListener('click', () => {
            if (currentPage < totalPages) {
                currentPage++;
                renderPreview();
            }
        });

        submitBtn?.addEventListener('click', async () => {
            if (!currentBytes || !totalPages) return;
            hideError();

            const scopedList = resolveScopedPages();
            if (!scopedList.length) {
                showError('No matching pages found for the selected page scope.');
                return;
            }
            const scopedSet = new Set(scopedList);
            const cfg = readConfig();

            resultView.classList.add('hidden');
            submitBtn.disabled = true;

            try {
                const { PDFDocument } = window.PDFLib;
                progress.update(10, 'Loading source PDF...');
                const srcDoc = await PDFDocument.load(currentBytes, { ignoreEncryption: false });
                const outDoc = await PDFDocument.create();
                const srcPages = srcDoc.getPages();

                for (let i = 0; i < srcPages.length; i++) {
                    const pageNum = i + 1;
                    if (!scopedSet.has(pageNum)) {
                        const [copied] = await outDoc.copyPages(srcDoc, [i]);
                        outDoc.addPage(copied);
                    } else {
                        const srcPage = srcPages[i];
                        const box = PDFRender.getEffectivePageBox(srcPage);
                        const geom = computeTargetGeometry(box.visualWidth, box.visualHeight, cfg);
                        const outPage = outDoc.addPage([geom.outW, geom.outH]);

                        let embedded = null;
                        try {
                            embedded = await outDoc.embedPage(srcPage, {
                                left: box.x,
                                bottom: box.y,
                                right: box.x + box.width,
                                top: box.y + box.height,
                            });
                        } catch (_) {
                            embedded = null;
                        }

                        if (embedded) {
                            PDFRender.drawEmbeddedPageInVisualRect(
                                outPage,
                                embedded,
                                box,
                                geom.destRect,
                                geom.outH,
                                { scaleMode: geom.scaleMode }
                            );
                        }
                    }

                    const pct = 15 + Math.round(((i + 1) / srcPages.length) * 75);
                    progress.update(pct, `Processing page ${pageNum} of ${srcPages.length}...`);
                }

                progress.update(95, 'Saving updated PDF...');
                const outBytes = await outDoc.save({ useObjectStreams: true });
                resultBlob = new Blob([outBytes], { type: 'application/pdf' });
                const base = currentFile.name.replace(/\.[^/.]+$/, '');
                resultFilename = PDFCore.sanitizeFilename(
                    cfg.mode === 'margins' ? `${base}-margins.pdf` : `${base}-resized.pdf`,
                    '.pdf'
                );

                progress.complete('Resized PDF ready!');
                resultSummary.textContent = `${scopedList.length} of ${srcPages.length} page${srcPages.length === 1 ? '' : 's'} updated (${PDFCore.formatBytes(resultBlob.size)}).`;
                resultView.classList.remove('hidden');
            } catch (err) {
                progress.reset();
                showError(PDFCore.formatPdfError(err, 'Failed to resize PDF pages.'));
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
            cachedPreviewPage.clear();
            currentFile = null;
            currentBytes = null;
            totalPages = 0;
            currentPage = 1;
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
            cachedPreviewPage.clear();
        });
    });
})(window, document);
