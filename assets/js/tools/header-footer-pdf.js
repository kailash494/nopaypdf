/**
 * NoPayPDF - Header & Footer Controller
 * Dedicated 6-slot Header & Footer stamping studio with macros, margin protection,
 * mirrored facing pages, Liberation OFL Unicode fonts, and live preview.
 */

(function (window, document) {
    'use strict';

    function toRomanUpper(num) {
        const n = Math.floor(num);
        if (n < 1 || n > 3999) return String(num);
        const table = [
            [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
            [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
            [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
        ];
        let rem = n;
        let out = '';
        for (const [val, sym] of table) {
            while (rem >= val) {
                out += sym;
                rem -= val;
            }
        }
        return out;
    }

    function expandMacros(template, n, total, filename) {
        if (!template) return '';
        const today = new Date().toISOString().split('T')[0];
        const baseName = filename ? filename.replace(/\.[^/.]+$/, '') : 'document';
        const romanUp = toRomanUpper(n);
        return template
            .replace(/\{roman\}/g, romanUp.toLowerCase())
            .replace(/\{Roman\}/g, romanUp)
            .replace(/\{n\}/g, String(n))
            .replace(/\{total\}/g, String(total))
            .replace(/\{date\}/g, today)
            .replace(/\{filename\}/g, baseName);
    }

    function hexToRgb01(hex) {
        const clean = (hex || '').replace('#', '');
        if (clean.length !== 6) return { r: 0.2, g: 0.25, b: 0.35 };
        return {
            r: parseInt(clean.slice(0, 2), 16) / 255,
            g: parseInt(clean.slice(2, 4), 16) / 255,
            b: parseInt(clean.slice(4, 6), 16) / 255,
        };
    }

    document.addEventListener('DOMContentLoaded', () => {
        const dropzone = document.getElementById('hf-dropzone');
        const fileInput = document.getElementById('hf-file-input');
        const workspace = document.getElementById('hf-workspace');
        const fileNameLabel = document.getElementById('file-name-label');
        const fileMetaLabel = document.getElementById('file-meta-label');
        const changeFileBtn = document.getElementById('change-file-btn');

        const hdrLeft = document.getElementById('hf-hdr-left');
        const hdrCenter = document.getElementById('hf-hdr-center');
        const hdrRight = document.getElementById('hf-hdr-right');
        const ftrLeft = document.getElementById('hf-ftr-left');
        const ftrCenter = document.getElementById('hf-ftr-center');
        const ftrRight = document.getElementById('hf-ftr-right');
        const slotInputs = [hdrLeft, hdrCenter, hdrRight, ftrLeft, ftrCenter, ftrRight].filter(Boolean);
        const macroBtns = document.querySelectorAll('.hf-macro-btn');

        const startNumInput = document.getElementById('hf-start-number');
        const skipFirstChk = document.getElementById('hf-skip-first');
        const mirrorEvenChk = document.getElementById('hf-mirror-even');
        const fontSelect = document.getElementById('hf-font-family');
        const fontSizeInput = document.getElementById('hf-font-size');
        const marginSelect = document.getElementById('hf-margin');
        const colorInput = document.getElementById('hf-color');
        const colorHexInput = document.getElementById('hf-color-hex');
        const increaseMarginsChk = document.getElementById('hf-increase-margins');
        const scopeRadios = document.querySelectorAll('input[name="hf-scope"]');
        const customRangeInput = document.getElementById('hf-custom-range');

        const submitBtn = document.getElementById('hf-submit-btn');
        const progressContainer = document.getElementById('hf-progress-container');
        const progress = PDFCore.createProgress(progressContainer);

        const prevPageBtn = document.getElementById('hf-prev-page-btn');
        const nextPageBtn = document.getElementById('hf-next-page-btn');
        const previewPageLabel = document.getElementById('hf-preview-page-label');
        const previewCanvas = document.getElementById('hf-preview-canvas');
        const overlayCanvas = document.getElementById('hf-overlay-canvas');

        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-hf-btn');
        const resetBtn = document.getElementById('hf-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        if (!dropzone || !window.PDFLib) return;

        let currentFile = null;
        let currentBuffer = null;
        let pdfDocProxy = null;
        let totalPages = 0;
        let previewPageNum = 1;
        let previewBaseVp = null;
        let lastFocusedSlot = hdrCenter || slotInputs[0];
        let outputBytes = null;

        function showError(msg) {
            if (!errorAlert || !errorMessage) return;
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function clearError() {
            if (errorAlert) errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', clearError);

        slotInputs.forEach((inp) => {
            inp.addEventListener('focus', () => { lastFocusedSlot = inp; });
            inp.addEventListener('input', () => { updateOverlayPreview(); });
        });

        macroBtns.forEach((btn) => {
            btn.addEventListener('click', () => {
                const target = lastFocusedSlot || hdrCenter;
                if (!target) return;
                const token = btn.dataset.macro || '';
                const start = target.selectionStart ?? target.value.length;
                const end = target.selectionEnd ?? target.value.length;
                target.value = target.value.slice(0, start) + token + target.value.slice(end);
                target.focus();
                if (typeof target.setSelectionRange === 'function') {
                    target.setSelectionRange(start + token.length, start + token.length);
                }
                updateOverlayPreview();
            });
        });

        function buildSlotsForPage(pageNum) {
            const skipFirst = Boolean(skipFirstChk?.checked);
            if (skipFirst && pageNum === 1) return [];

            const startNum = Math.max(1, parseInt(startNumInput?.value || '1', 10) || 1);
            const logicalNum = skipFirst ? (startNum + pageNum - 2) : (startNum + pageNum - 1);
            const logicalTotal = Math.max(1, totalPages - (skipFirst ? 1 : 0));
            const fn = currentFile?.name || 'document.pdf';

            let hl = expandMacros(hdrLeft?.value || '', logicalNum, logicalTotal, fn);
            const hc = expandMacros(hdrCenter?.value || '', logicalNum, logicalTotal, fn);
            let hr = expandMacros(hdrRight?.value || '', logicalNum, logicalTotal, fn);
            let fl = expandMacros(ftrLeft?.value || '', logicalNum, logicalTotal, fn);
            const fc = expandMacros(ftrCenter?.value || '', logicalNum, logicalTotal, fn);
            let fr = expandMacros(ftrRight?.value || '', logicalNum, logicalTotal, fn);

            if (mirrorEvenChk?.checked && pageNum % 2 === 0) {
                [hl, hr] = [hr, hl];
                [fl, fr] = [fr, fl];
            }

            const slots = [];
            if (hl) slots.push({ text: hl, align: 'left', zone: 'top' });
            if (hc) slots.push({ text: hc, align: 'center', zone: 'top' });
            if (hr) slots.push({ text: hr, align: 'right', zone: 'top' });
            if (fl) slots.push({ text: fl, align: 'left', zone: 'bottom' });
            if (fc) slots.push({ text: fc, align: 'center', zone: 'bottom' });
            if (fr) slots.push({ text: fr, align: 'right', zone: 'bottom' });
            return slots;
        }

        function updateOverlayPreview() {
            if (!overlayCanvas || !previewBaseVp) return;
            const cw = overlayCanvas.width;
            const ch = overlayCanvas.height;
            const ctx = overlayCanvas.getContext('2d');
            ctx.clearRect(0, 0, cw, ch);

            const scaleX = cw / Math.max(1, previewBaseVp.width);
            const scaleY = ch / Math.max(1, previewBaseVp.height);
            const marginPt = parseInt(marginSelect?.value || '30', 10) || 30;
            const fontSizePt = Math.max(6, Math.min(36, parseInt(fontSizeInput?.value || '10', 10) || 10));
            const slots = buildSlotsForPage(previewPageNum);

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
            ctx.fillStyle = colorInput?.value || '#334155';
            ctx.font = `${fontPx}px ${cssFam}`;
            ctx.textBaseline = 'alphabetic';

            const capH = fontSizePt * 0.75;
            const topY = (marginPt + capH) * scaleY;
            const botY = Math.max(marginPt + capH, previewBaseVp.height - marginPt) * scaleY;

            for (const s of slots) {
                const x = s.align === 'left'
                    ? marginPt * scaleX
                    : (s.align === 'right' ? (previewBaseVp.width - marginPt) * scaleX : (previewBaseVp.width / 2) * scaleX);
                ctx.textAlign = s.align;
                ctx.fillText(s.text, x, s.zone === 'top' ? topY : botY);
            }
            ctx.restore();
        }

        async function renderPreviewPage(pageNum) {
            if (!pdfDocProxy || !previewCanvas || !overlayCanvas) return;
            previewPageNum = Math.max(1, Math.min(totalPages, pageNum));
            if (previewPageLabel) previewPageLabel.textContent = `Page ${previewPageNum} of ${totalPages}`;
            if (prevPageBtn) prevPageBtn.disabled = previewPageNum <= 1;
            if (nextPageBtn) nextPageBtn.disabled = previewPageNum >= totalPages;

            const page = await pdfDocProxy.getPage(previewPageNum);
            previewBaseVp = page.getViewport({ scale: 1.0, rotation: page.rotate || 0 });
            await PDFRender.renderPageToCanvas(pdfDocProxy, previewPageNum, {
                maxWidth: 380,
                targetCanvas: previewCanvas,
            });
            overlayCanvas.width = previewCanvas.width;
            overlayCanvas.height = previewCanvas.height;
            updateOverlayPreview();
        }

        prevPageBtn?.addEventListener('click', () => {
            if (previewPageNum > 1) renderPreviewPage(previewPageNum - 1);
        });
        nextPageBtn?.addEventListener('click', () => {
            if (previewPageNum < totalPages) renderPreviewPage(previewPageNum + 1);
        });

        [startNumInput, skipFirstChk, mirrorEvenChk, fontSelect, fontSizeInput, marginSelect, increaseMarginsChk].forEach((el) => {
            el?.addEventListener('input', updateOverlayPreview);
            el?.addEventListener('change', updateOverlayPreview);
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
        scopeRadios.forEach((r) => {
            r.addEventListener('change', () => {
                customRangeInput?.classList.toggle('hidden', r.value !== 'custom');
            });
        });

        async function loadFile(file) {
            clearError();
            try {
                const ab = await PDFCore.readFileAsArrayBuffer(file);
                const loaded = await PDFRender.loadPreviewDoc(ab);
                if (pdfDocProxy) {
                    await PDFRender.destroyDoc(pdfDocProxy);
                    pdfDocProxy = null;
                }
                currentFile = file;
                currentBuffer = ab;
                pdfDocProxy = loaded.pdfProxy;
                totalPages = loaded.numPages;
                outputBytes = null;

                if (fileNameLabel) fileNameLabel.textContent = file.name;
                if (fileMetaLabel) fileMetaLabel.textContent = `${PDFCore.formatBytes(file.size)} • ${totalPages} page${totalPages === 1 ? '' : 's'}`;

                dropzone.classList.add('hidden');
                resultView?.classList.add('hidden');
                workspace.classList.remove('hidden');
                progress.reset();

                await renderPreviewPage(1);
                if (typeof lucide !== 'undefined') lucide.createIcons();
            } catch (err) {
                console.error('Header/Footer load error:', err);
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
            onFilesAdded: async (files) => {
                if (files[0]) await loadFile(files[0]);
            },
            onError: (errs) => showError(Array.isArray(errs) ? errs.join(' ') : String(errs)),
        });

        changeFileBtn?.addEventListener('click', () => {
            if (fileInput) {
                fileInput.value = '';
                fileInput.click();
            }
        });

        submitBtn?.addEventListener('click', async () => {
            if (!currentBuffer || !currentFile) return;
            clearError();
            resultView?.classList.add('hidden');

            const scope = document.querySelector('input[name="hf-scope"]:checked')?.value || 'all';
            const targetSet = new Set();
            if (scope === 'all') {
                for (let p = 1; p <= totalPages; p++) targetSet.add(p);
            } else if (scope === 'odd') {
                for (let p = 1; p <= totalPages; p += 2) targetSet.add(p);
            } else if (scope === 'even') {
                for (let p = 2; p <= totalPages; p += 2) targetSet.add(p);
            } else {
                const parsed = PDFRender.parsePageRanges(customRangeInput?.value || '', totalPages);
                if (!parsed.valid) {
                    showError(parsed.error || 'Please enter valid page numbers.');
                    return;
                }
                parsed.flatPages.forEach((p) => targetSet.add(p));
            }

            submitBtn.disabled = true;
            submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
            progress.start('Stamping headers and footers...');

            try {
                const { PDFDocument, rgb, degrees } = window.PDFLib;
                const srcDoc = await PDFDocument.load(currentBuffer.slice(0));
                const increaseMargins = Boolean(increaseMarginsChk?.checked);
                const outDoc = increaseMargins ? await PDFDocument.create() : srcDoc;

                const margin = parseInt(marginSelect?.value || '30', 10) || 30;
                const fontSize = Math.max(6, Math.min(36, parseInt(fontSizeInput?.value || '10', 10) || 10));
                const { r, g, b } = hexToRgb01(colorInput?.value || '#334155');
                const fontColor = rgb(r, g, b);

                let anyUnicode = false;
                const allSlotsByPage = [];
                for (let p = 1; p <= totalPages; p++) {
                    const slots = targetSet.has(p) ? buildSlotsForPage(p) : [];
                    if (slots.some((s) => /[^\x20-\x7E\xA0-\xFF]/.test(s.text))) anyUnicode = true;
                    allSlotsByPage.push(slots);
                }

                const { font, unicodeCapable } = await PDFRender.embedPdfFont(
                    outDoc,
                    fontSelect?.value || 'Helvetica',
                    anyUnicode
                );

                for (let idx = 0; idx < totalPages; idx++) {
                    const pageNum = idx + 1;
                    progress.update(Math.round(10 + (pageNum / totalPages) * 80), `Formatting page ${pageNum} of ${totalPages}...`);

                    const srcPage = srcDoc.getPage(idx);
                    const srcBox = PDFRender.getEffectivePageBox(srcPage);
                    const slots = allSlotsByPage[idx];

                    let targetPage = srcPage;
                    let targetBox = srcBox;
                    if (increaseMargins) {
                        if (!targetSet.has(pageNum) || slots.length === 0) {
                            const [copied] = await outDoc.copyPages(srcDoc, [idx]);
                            outDoc.addPage(copied);
                            continue;
                        }
                        targetPage = outDoc.addPage([srcBox.visualWidth, srcBox.visualHeight]);
                        const emb = await outDoc.embedPage(srcPage, {
                            left: srcBox.x,
                            bottom: srcBox.y,
                            right: srcBox.x + srcBox.width,
                            top: srcBox.y + srcBox.height,
                        });
                        const hasTop = slots.some((s) => s.zone === 'top');
                        const hasBot = slots.some((s) => s.zone === 'bottom');
                        const topGutter = hasTop ? Math.min(srcBox.visualHeight * 0.25, margin + fontSize * 1.45 + 6) : 8;
                        const botGutter = hasBot ? Math.min(srcBox.visualHeight * 0.25, margin + fontSize * 1.45 + 6) : 8;
                        PDFRender.drawEmbeddedPageInVisualRect(targetPage, emb, srcBox, {
                            x: 10,
                            y: topGutter,
                            width: Math.max(24, srcBox.visualWidth - 20),
                            height: Math.max(24, srcBox.visualHeight - topGutter - botGutter),
                        }, srcBox.visualHeight);
                        targetBox = PDFRender.getEffectivePageBox(targetPage);
                    }

                    const capH = fontSize * 0.75;
                    for (const s of slots) {
                        const safeText = PDFRender.filterEncodableText(s.text, font, unicodeCapable);
                        if (!safeText) continue;
                        const tw = font.widthOfTextAtSize(safeText, fontSize);
                        let vcx = targetBox.visualWidth / 2;
                        if (s.align === 'left') {
                            vcx = Math.min(targetBox.visualWidth / 2, margin + tw / 2);
                        } else if (s.align === 'right') {
                            vcx = Math.max(targetBox.visualWidth / 2, targetBox.visualWidth - margin - tw / 2);
                        }
                        const baselineY = s.zone === 'top'
                            ? (margin + capH)
                            : Math.max(margin + capH, targetBox.visualHeight - margin);
                        const placement = PDFRender.visualCenterRectToPdfDraw(
                            vcx, baselineY - capH / 2, tw, capH, 0, targetBox
                        );
                        targetPage.drawText(safeText, {
                            x: placement.x,
                            y: placement.y,
                            size: fontSize,
                            font,
                            color: fontColor,
                            rotate: degrees(placement.rotateDeg),
                        });
                    }
                }

                progress.update(95, 'Saving stamped PDF...');
                outputBytes = await outDoc.save();
                progress.complete('Complete!');
                if (resultSummary) {
                    resultSummary.textContent = `Applied headers & footers across ${targetSet.size} page${targetSet.size === 1 ? '' : 's'} (${PDFCore.formatBytes(outputBytes.byteLength)}).`;
                }
                resultView?.classList.remove('hidden');
                resultView?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (err) {
                console.error('Header/Footer export error:', err);
                progress.reset();
                showError(err.message || 'Failed to stamp headers & footers.');
            } finally {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
            }
        });

        downloadBtn?.addEventListener('click', () => {
            if (!outputBytes || !currentFile) return;
            const base = currentFile.name.replace(/\.pdf$/i, '') || 'document';
            PDFCore.downloadBlob(outputBytes, `${base}-headers-footers.pdf`, 'application/pdf');
        });

        async function resetAll() {
            if (pdfDocProxy) {
                await PDFRender.destroyDoc(pdfDocProxy);
                pdfDocProxy = null;
            }
            currentFile = null;
            currentBuffer = null;
            totalPages = 0;
            previewPageNum = 1;
            previewBaseVp = null;
            outputBytes = null;
            if (fileInput) fileInput.value = '';
            clearError();
            progress.reset();
            resultView?.classList.add('hidden');
            workspace.classList.add('hidden');
            dropzone.classList.remove('hidden');
        }

        resetBtn?.addEventListener('click', resetAll);
        window.addEventListener('pagehide', () => {
            if (pdfDocProxy) {
                PDFRender.destroyDoc(pdfDocProxy);
                pdfDocProxy = null;
            }
        });
    });
})(window, document);
