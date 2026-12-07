/**
 * NoPayPDF - Bates Numbering PDF Controller
 * Continuous sequential legal exhibit stamping across 1+ PDFs, custom output filenames,
 * margin protection, Liberation OFL fonts, live preview, and .pdf / .zip export.
 */

(function (window, document) {
    'use strict';

    function hexToRgb01(hex) {
        const clean = (hex || '').replace('#', '');
        if (clean.length !== 6) return { r: 0.12, g: 0.16, b: 0.24 };
        return {
            r: parseInt(clean.slice(0, 2), 16) / 255,
            g: parseInt(clean.slice(2, 4), 16) / 255,
            b: parseInt(clean.slice(4, 6), 16) / 255,
        };
    }

    document.addEventListener('DOMContentLoaded', () => {
        const dropzone = document.getElementById('bates-dropzone');
        const fileInput = document.getElementById('bates-file-input');
        const workspace = document.getElementById('bates-workspace');

        const fileCountEl = document.getElementById('bates-file-count');
        const totalPagesEl = document.getElementById('bates-total-pages');
        const spanBadgeEl = document.getElementById('bates-span-badge');
        const addMoreBtn = document.getElementById('bates-add-more-btn');
        const addMoreInput = document.getElementById('bates-add-more-input');
        const fileListEl = document.getElementById('bates-file-list');

        const prefixInput = document.getElementById('bates-prefix');
        const startNumInput = document.getElementById('bates-start-number');
        const digitsSelect = document.getElementById('bates-digits');
        const suffixInput = document.getElementById('bates-suffix');
        const caseHeaderInput = document.getElementById('bates-case-header');
        const posSelect = document.getElementById('bates-position');
        const fontSelect = document.getElementById('bates-font-family');
        const fontSizeInput = document.getElementById('bates-font-size');
        const marginSelect = document.getElementById('bates-margin');
        const colorInput = document.getElementById('bates-color');
        const colorHexInput = document.getElementById('bates-color-hex');
        const increaseMarginsChk = document.getElementById('bates-increase-margins');
        const filenamePatternInput = document.getElementById('bates-filename-pattern');

        const previewFileLabel = document.getElementById('bates-preview-file-label');
        const previewCanvas = document.getElementById('bates-preview-canvas');
        const overlayCanvas = document.getElementById('bates-overlay-canvas');

        const submitBtn = document.getElementById('bates-submit-btn');
        const progressContainer = document.getElementById('bates-progress-container');
        const progress = PDFCore.createProgress(progressContainer);
        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-bates-btn');
        const resetBtn = document.getElementById('bates-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        if (!dropzone || !fileListEl || !window.PDFLib) return;

        let idSeq = 0;
        let queue = []; // { id, name, size, buffer, pageCount }
        let previewProxy = null;
        let previewBaseVp = null;
        let previewSourceId = null;

        let outputPayload = null;
        let outputFilename = 'bates-stamped.pdf';
        let outputMime = 'application/pdf';

        function showError(msg) {
            if (!errorAlert || !errorMessage) return;
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function clearError() {
            if (errorAlert) errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', clearError);

        function formatBatesCode(num) {
            const prefix = prefixInput?.value ?? 'EXH-';
            const suffix = suffixInput?.value ?? '';
            const digits = Math.max(4, Math.min(8, parseInt(digitsSelect?.value || '6', 10) || 6));
            return `${prefix}${String(Math.max(0, num)).padStart(digits, '0')}${suffix}`;
        }

        function computeQueueSpans() {
            const start = Math.max(1, parseInt(startNumInput?.value || '1', 10) || 1);
            let cursor = start;
            return queue.map((item, idx) => {
                const startBatesNum = cursor;
                const endBatesNum = cursor + Math.max(0, item.pageCount - 1);
                cursor += item.pageCount;
                return {
                    ...item,
                    fileIndex: idx + 1,
                    startNum: startBatesNum,
                    endNum: endBatesNum,
                    startCode: formatBatesCode(startBatesNum),
                    endCode: formatBatesCode(endBatesNum),
                };
            });
        }

        function buildOutputFileName(spanItem) {
            const base = (spanItem.name || 'document').replace(/\.pdf$/i, '').replace(/[^\w.\-]+/g, '_') || 'document';
            const rawPattern = (filenamePatternInput?.value || '[FILENUMBER]-[BASENAME]').trim() || '[FILENUMBER]-[BASENAME]';
            const fileNumPadded = String(spanItem.fileIndex).padStart(2, '0');
            const expanded = rawPattern
                .replace(/\[FILENUMBER\]/gi, fileNumPadded)
                .replace(/\[BASENAME\]/gi, base)
                .replace(/\[STARTBATES\]/gi, spanItem.startCode)
                .replace(/\[ENDBATES\]/gi, spanItem.endCode);
            return PDFCore.sanitizeFilename(expanded, 'pdf', { preserveCase: true });
        }

        function renderQueueUi() {
            if (queue.length === 0) {
                workspace?.classList.add('hidden');
                dropzone?.classList.remove('hidden');
                return;
            }
            const spans = computeQueueSpans();
            const totalPages = spans.reduce((s, x) => s + x.pageCount, 0);
            if (fileCountEl) fileCountEl.textContent = String(spans.length);
            if (totalPagesEl) totalPagesEl.textContent = String(totalPages);
            if (spanBadgeEl) {
                spanBadgeEl.textContent = spans.length > 0
                    ? `Total Span: ${spans[0].startCode} \u2192 ${spans[spans.length - 1].endCode}`
                    : '';
            }

            fileListEl.innerHTML = spans.map((item, idx) => {
                const safeName = PDFCore.escapeHtml(item.name);
                return `
                    <div class="bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                        <div class="flex items-center gap-3 min-w-0">
                            <span class="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 font-bold flex items-center justify-center shrink-0">#${idx + 1}</span>
                            <div class="min-w-0">
                                <p class="font-bold text-slate-900 truncate">${safeName}</p>
                                <p class="text-[11px] text-slate-500">${item.pageCount} page${item.pageCount === 1 ? '' : 's'} &bull; <span class="font-mono text-blue-700 font-semibold">${PDFCore.escapeHtml(item.startCode)} &rarr; ${PDFCore.escapeHtml(item.endCode)}</span></p>
                            </div>
                        </div>
                        <div class="flex items-center gap-1.5 sm:justify-end">
                            <button type="button" data-up-id="${item.id}" ${idx === 0 ? 'disabled' : ''} aria-label="Move ${safeName} up" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer">Up</button>
                            <button type="button" data-down-id="${item.id}" ${idx === spans.length - 1 ? 'disabled' : ''} aria-label="Move ${safeName} down" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer">Down</button>
                            <button type="button" data-remove-id="${item.id}" aria-label="Remove ${safeName}" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer">
                                <i data-lucide="x" class="w-4 h-4"></i>
                            </button>
                        </div>
                    </div>
                `;
            }).join('');

            if (typeof lucide !== 'undefined') lucide.createIcons();
            updateOverlayPreview();
            ensureFirstFilePreview();
        }

        async function ensureFirstFilePreview() {
            const first = queue[0];
            if (!first) {
                previewSourceId = null;
                return;
            }
            if (previewSourceId === first.id && previewBaseVp) return;
            try {
                const loaded = await PDFRender.loadPreviewDoc(first.buffer);
                if (previewProxy) {
                    await PDFRender.destroyDoc(previewProxy);
                    previewProxy = null;
                }
                previewProxy = loaded.pdfProxy;
                previewSourceId = first.id;
                const page = await previewProxy.getPage(1);
                previewBaseVp = page.getViewport({ scale: 1.0, rotation: page.rotate || 0 });
                if (previewFileLabel) previewFileLabel.textContent = first.name;

                await PDFRender.renderPageToCanvas(previewProxy, 1, {
                    maxWidth: 360,
                    targetCanvas: previewCanvas,
                });
                if (overlayCanvas && previewCanvas) {
                    overlayCanvas.width = previewCanvas.width;
                    overlayCanvas.height = previewCanvas.height;
                }
                updateOverlayPreview();
            } catch (_) {}
        }

        function updateOverlayPreview() {
            if (!overlayCanvas || !previewBaseVp || queue.length === 0) return;
            const cw = overlayCanvas.width;
            const ch = overlayCanvas.height;
            const ctx = overlayCanvas.getContext('2d');
            ctx.clearRect(0, 0, cw, ch);

            const scaleX = cw / Math.max(1, previewBaseVp.width);
            const scaleY = ch / Math.max(1, previewBaseVp.height);
            const marginPt = parseInt(marginSelect?.value || '30', 10) || 30;
            const fontSizePt = Math.max(6, Math.min(36, parseInt(fontSizeInput?.value || '10', 10) || 10));
            const startNum = Math.max(1, parseInt(startNumInput?.value || '1', 10) || 1);
            const batesLabel = formatBatesCode(startNum);
            const caseHeader = (caseHeaderInput?.value || '').trim();
            const pos = posSelect?.value || 'bottom-right';

            const fam = fontSelect?.value || 'Helvetica';
            const cssFam = fam.includes('Times') || fam.includes('Serif')
                ? 'Times New Roman, serif'
                : (fam.includes('Courier') || fam.includes('Mono') ? 'Courier New, monospace' : 'Arial, sans-serif');
            const fontPx = Math.max(6, fontSizePt * Math.min(scaleX, scaleY));

            if (increaseMarginsChk?.checked) {
                const padY = (marginPt + fontSizePt * 1.45) * scaleY;
                const padX = 12 * scaleX;
                ctx.save();
                ctx.strokeStyle = 'rgba(37, 99, 235, 0.45)';
                ctx.setLineDash([4, 3]);
                ctx.strokeRect(padX, padY, Math.max(20, cw - padX * 2), Math.max(20, ch - padY * 2));
                ctx.restore();
            }

            ctx.save();
            ctx.fillStyle = colorInput?.value || '#1e293b';
            ctx.font = `bold ${fontPx}px ${cssFam}`;
            ctx.textBaseline = 'alphabetic';

            const capH = fontSizePt * 0.75;
            const topY = (marginPt + capH) * scaleY;
            const botY = Math.max(marginPt + capH, previewBaseVp.height - marginPt) * scaleY;
            const align = pos.endsWith('-left') ? 'left' : (pos.endsWith('-right') ? 'right' : 'center');
            const isTop = pos.startsWith('top-');
            const bx = align === 'left'
                ? marginPt * scaleX
                : (align === 'right' ? (previewBaseVp.width - marginPt) * scaleX : (previewBaseVp.width / 2) * scaleX);
            ctx.textAlign = align;
            ctx.fillText(batesLabel, bx, isTop ? topY : botY);

            if (caseHeader) {
                ctx.font = `${fontPx}px ${cssFam}`;
                ctx.textAlign = 'center';
                ctx.fillText(caseHeader, (previewBaseVp.width / 2) * scaleX, isTop ? botY : topY);
            }
            ctx.restore();
        }

        async function ingestFiles(files) {
            clearError();
            try {
                const { PDFDocument } = window.PDFLib;
                for (const file of files) {
                    const ab = await PDFCore.readFileAsArrayBuffer(file);
                    const doc = await PDFDocument.load(ab.slice(0), { ignoreEncryption: false });
                    queue.push({
                        id: ++idSeq,
                        name: file.name,
                        size: file.size,
                        buffer: ab,
                        pageCount: doc.getPageCount(),
                    });
                }
                outputPayload = null;
                dropzone.classList.add('hidden');
                resultView?.classList.add('hidden');
                workspace.classList.remove('hidden');
                progress.reset();
                renderQueueUi();
            } catch (err) {
                console.error('Bates load error:', err);
                showError(PDFCore.formatPdfError(err));
            }
        }

        PDFCore.initDropzone({
            dropzoneEl: dropzone,
            inputEl: fileInput,
            accept: '.pdf,application/pdf',
            acceptExtensions: ['pdf'],
            acceptMimeTypes: ['application/pdf'],
            multiple: true,
            onFilesAdded: ingestFiles,
            onError: (errs) => showError(Array.isArray(errs) ? errs.join(' ') : String(errs)),
        });

        addMoreBtn?.addEventListener('click', () => {
            if (addMoreInput) {
                addMoreInput.value = '';
                addMoreInput.click();
            }
        });
        addMoreInput?.addEventListener('change', () => {
            if (addMoreInput.files && addMoreInput.files.length > 0) {
                const { valid, errors } = PDFCore.validateFiles(addMoreInput.files, {
                    acceptExtensions: ['pdf'],
                    acceptMimeTypes: ['application/pdf'],
                    multiple: true,
                });
                if (errors.length > 0) showError(errors.join(' '));
                if (valid.length > 0) ingestFiles(valid);
            }
        });

        fileListEl.addEventListener('click', (e) => {
            const upBtn = e.target.closest('button[data-up-id]');
            const downBtn = e.target.closest('button[data-down-id]');
            const remBtn = e.target.closest('button[data-remove-id]');
            if (upBtn) {
                const id = parseInt(upBtn.dataset.upId || '0', 10);
                const idx = queue.findIndex((x) => x.id === id);
                if (idx > 0) {
                    [queue[idx - 1], queue[idx]] = [queue[idx], queue[idx - 1]];
                    renderQueueUi();
                }
            } else if (downBtn) {
                const id = parseInt(downBtn.dataset.downId || '0', 10);
                const idx = queue.findIndex((x) => x.id === id);
                if (idx >= 0 && idx < queue.length - 1) {
                    [queue[idx], queue[idx + 1]] = [queue[idx + 1], queue[idx]];
                    renderQueueUi();
                }
            } else if (remBtn) {
                const id = parseInt(remBtn.dataset.removeId || '0', 10);
                queue = queue.filter((x) => x.id !== id);
                renderQueueUi();
            }
        });

        [prefixInput, startNumInput, digitsSelect, suffixInput, caseHeaderInput, posSelect, fontSelect, fontSizeInput, marginSelect, increaseMarginsChk].forEach((el) => {
            el?.addEventListener('input', renderQueueUi);
            el?.addEventListener('change', renderQueueUi);
        });
        colorInput?.addEventListener('input', () => {
            if (colorHexInput) colorHexInput.value = colorInput.value;
            updateOverlayPreview();
        });
        colorHexInput?.addEventListener('input', () => {
            if (/^#[0-9A-Fa-f]{6}$/.test(colorHexInput.value)) {
                if (colorInput) colorInput.value = colorHexInput.value;
                updateOverlayPreview();
            }
        });

        submitBtn?.addEventListener('click', async () => {
            clearError();
            if (queue.length === 0) return;
            resultView?.classList.add('hidden');

            const spans = computeQueueSpans();
            const margin = parseInt(marginSelect?.value || '30', 10) || 30;
            const fontSize = Math.max(6, Math.min(36, parseInt(fontSizeInput?.value || '10', 10) || 10));
            const pos = posSelect?.value || 'bottom-right';
            const caseHeader = (caseHeaderInput?.value || '').trim();
            const increaseMargins = Boolean(increaseMarginsChk?.checked);
            const { PDFDocument, rgb, degrees } = window.PDFLib;
            const { r, g, b } = hexToRgb01(colorInput?.value || '#1e293b');
            const fontColor = rgb(r, g, b);

            const anyUnicode = /[^\x20-\x7E\xA0-\xFF]/.test(
                `${prefixInput?.value || ''}${suffixInput?.value || ''}${caseHeader}`
            );

            submitBtn.disabled = true;
            submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
            progress.start('Applying Bates numbering across exhibit queue...');

            try {
                const processedEntries = [];
                for (let fIdx = 0; fIdx < spans.length; fIdx++) {
                    const spanItem = spans[fIdx];
                    progress.update(Math.round(10 + ((fIdx + 0.5) / spans.length) * 75), `Stamping ${spanItem.name}...`);

                    const srcDoc = await PDFDocument.load(spanItem.buffer.slice(0));
                    const outDoc = increaseMargins ? await PDFDocument.create() : srcDoc;
                    const { font, unicodeCapable } = await PDFRender.embedPdfFont(
                        outDoc,
                        fontSelect?.value || 'Helvetica',
                        anyUnicode
                    );

                    const count = srcDoc.getPageCount();
                    const align = pos.endsWith('-left') ? 'left' : (pos.endsWith('-right') ? 'right' : 'center');
                    const isTop = pos.startsWith('top-');
                    const capH = fontSize * 0.75;

                    for (let pIdx = 0; pIdx < count; pIdx++) {
                        const batesStr = formatBatesCode(spanItem.startNum + pIdx);
                        const srcPage = srcDoc.getPage(pIdx);
                        const srcBox = PDFRender.getEffectivePageBox(srcPage);
                        let targetPage = srcPage;
                        let targetBox = srcBox;

                        if (increaseMargins) {
                            targetPage = outDoc.addPage([srcBox.visualWidth, srcBox.visualHeight]);
                            const emb = await outDoc.embedPage(srcPage, {
                                left: srcBox.x,
                                bottom: srcBox.y,
                                right: srcBox.x + srcBox.width,
                                top: srcBox.y + srcBox.height,
                            });
                            const topGutter = (isTop || caseHeader) ? Math.min(srcBox.visualHeight * 0.25, margin + fontSize * 1.45 + 6) : 8;
                            const botGutter = (!isTop || caseHeader) ? Math.min(srcBox.visualHeight * 0.25, margin + fontSize * 1.45 + 6) : 8;
                            PDFRender.drawEmbeddedPageInVisualRect(targetPage, emb, srcBox, {
                                x: 10,
                                y: topGutter,
                                width: Math.max(24, srcBox.visualWidth - 20),
                                height: Math.max(24, srcBox.visualHeight - topGutter - botGutter),
                            }, srcBox.visualHeight);
                            targetBox = PDFRender.getEffectivePageBox(targetPage);
                        }

                        const safeBates = PDFRender.filterEncodableText(batesStr, font, unicodeCapable);
                        if (safeBates) {
                            const bw = font.widthOfTextAtSize(safeBates, fontSize);
                            let vcx = targetBox.visualWidth / 2;
                            if (align === 'left') vcx = Math.min(targetBox.visualWidth / 2, margin + bw / 2);
                            else if (align === 'right') vcx = Math.max(targetBox.visualWidth / 2, targetBox.visualWidth - margin - bw / 2);
                            const baseY = isTop ? (margin + capH) : Math.max(margin + capH, targetBox.visualHeight - margin);
                            const place = PDFRender.visualCenterRectToPdfDraw(vcx, baseY - capH / 2, bw, capH, 0, targetBox);
                            targetPage.drawText(safeBates, {
                                x: place.x,
                                y: place.y,
                                size: fontSize,
                                font,
                                color: fontColor,
                                rotate: degrees(place.rotateDeg),
                            });
                        }

                        if (caseHeader) {
                            const safeCase = PDFRender.filterEncodableText(caseHeader, font, unicodeCapable);
                            if (safeCase) {
                                const cw = font.widthOfTextAtSize(safeCase, fontSize);
                                const cBaseY = isTop ? Math.max(margin + capH, targetBox.visualHeight - margin) : (margin + capH);
                                const cPlace = PDFRender.visualCenterRectToPdfDraw(
                                    targetBox.visualWidth / 2, cBaseY - capH / 2, cw, capH, 0, targetBox
                                );
                                targetPage.drawText(safeCase, {
                                    x: cPlace.x,
                                    y: cPlace.y,
                                    size: fontSize,
                                    font,
                                    color: fontColor,
                                    rotate: degrees(cPlace.rotateDeg),
                                });
                            }
                        }
                    }

                    const bytes = await outDoc.save();
                    processedEntries.push({
                        name: buildOutputFileName(spanItem),
                        bytes,
                    });
                }

                if (processedEntries.length === 1) {
                    outputPayload = processedEntries[0].bytes;
                    outputFilename = processedEntries[0].name;
                    outputMime = 'application/pdf';
                } else {
                    const zip = new window.JSZip();
                    const used = new Set();
                    for (const item of processedEntries) {
                        let name = item.name;
                        let n = 2;
                        while (used.has(name.toLowerCase())) {
                            name = item.name.replace(/\.pdf$/i, `-${n++}.pdf`);
                        }
                        used.add(name.toLowerCase());
                        zip.file(name, item.bytes, { binary: true });
                    }
                    progress.update(92, 'Packaging Bates stamped ZIP...');
                    outputPayload = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
                    outputFilename = 'bates-stamped-exhibits.zip';
                    outputMime = 'application/zip';
                }

                const spanEnd = spans[spans.length - 1]?.endCode || spans[0]?.startCode || '';
                const outSize = outputPayload instanceof Blob ? outputPayload.size : outputPayload.byteLength;
                progress.complete('Bates stamping complete!');
                if (resultSummary) {
                    resultSummary.textContent = `Stamped ${spans.length} file${spans.length === 1 ? '' : 's'} (${spans[0].startCode} \u2192 ${spanEnd}, ${PDFCore.formatBytes(outSize)}).`;
                }
                if (downloadBtn) {
                    const sp = downloadBtn.querySelector('span');
                    if (sp) sp.textContent = processedEntries.length === 1 ? 'Download Bates PDF' : `Download Bates ZIP (${processedEntries.length} PDFs)`;
                }
                resultView?.classList.remove('hidden');
                resultView?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (err) {
                console.error('Bates export error:', err);
                progress.reset();
                showError(err.message || 'Failed to stamp Bates numbers.');
            } finally {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
            }
        });

        downloadBtn?.addEventListener('click', () => {
            if (!outputPayload) return;
            PDFCore.downloadBlob(outputPayload, outputFilename, outputMime);
        });

        async function resetAll() {
            if (previewProxy) {
                await PDFRender.destroyDoc(previewProxy);
                previewProxy = null;
            }
            previewBaseVp = null;
            previewSourceId = null;
            queue = [];
            outputPayload = null;
            if (fileInput) fileInput.value = '';
            if (addMoreInput) addMoreInput.value = '';
            if (previewCanvas) { previewCanvas.width = 0; previewCanvas.height = 0; }
            if (overlayCanvas) { overlayCanvas.width = 0; overlayCanvas.height = 0; }
            clearError();
            progress.reset();
            resultView?.classList.add('hidden');
            renderQueueUi();
        }

        resetBtn?.addEventListener('click', resetAll);
        window.addEventListener('pagehide', () => {
            if (previewProxy) {
                PDFRender.destroyDoc(previewProxy);
                previewProxy = null;
            }
        });
    });
})(window, document);
