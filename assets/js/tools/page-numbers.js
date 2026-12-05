/**
 * NoPayPDF - Page Numbers & Header/Footer Controller
 * Supports Arabic, Roman, Alpha, Bates Stamping, Facing-Page Mirroring, Margin Expansion,
 * Bundled Unicode Liberation Fonts, Multi-Page Preview & /Rotate/CropBox Stamping
 */

(function () {
    'use strict';

    // DOM Elements
    const dropzone = document.getElementById('page-numbers-dropzone');
    const fileInput = document.getElementById('page-numbers-file-input');
    const workspace = document.getElementById('page-numbers-workspace');
    const fileNameLabel = document.getElementById('file-name-label');
    const fileMetaLabel = document.getElementById('file-meta-label');
    const changeFileBtn = document.getElementById('change-file-btn');

    // Numbering Controls
    const enablePageNumbers = document.getElementById('enable-page-numbers');
    const pageNumbersOptions = document.getElementById('page-numbers-options');
    const pnPosition = document.getElementById('pn-position');
    const pnFormat = document.getElementById('pn-format');
    const customTemplateContainer = document.getElementById('custom-template-container');
    const pnCustomTemplate = document.getElementById('pn-custom-template');
    const batesOptionsContainer = document.getElementById('bates-options-container');
    const pnBatesPrefix = document.getElementById('pn-bates-prefix');
    const pnBatesDigits = document.getElementById('pn-bates-digits');
    const pnBatesSuffix = document.getElementById('pn-bates-suffix');
    const pnStartNumber = document.getElementById('pn-start-number');
    const pnSkipFirstPage = document.getElementById('pn-skip-first-page');
    const pnMirrorEven = document.getElementById('pn-mirror-even');
    const pnIncreaseMargins = document.getElementById('pn-increase-margins');

    // Header & Footer Slots
    const hdrLeft = document.getElementById('hdr-left');
    const hdrCenter = document.getElementById('hdr-center');
    const hdrRight = document.getElementById('hdr-right');
    const ftrLeft = document.getElementById('ftr-left');
    const ftrCenter = document.getElementById('ftr-center');
    const ftrRight = document.getElementById('ftr-right');

    // Typography & Margins
    const pnFontFamily = document.getElementById('pn-font-family');
    const pnFontSize = document.getElementById('pn-font-size');
    const pnMargin = document.getElementById('pn-margin');
    const pnColor = document.getElementById('pn-color');
    const pnColorHex = document.getElementById('pn-color-hex');
    const customRangeContainer = document.getElementById('pn-custom-range-container');
    const pageRangesInput = document.getElementById('pn-page-ranges-input');

    // Preview Canvases & Switcher
    const prevPageBtn = document.getElementById('pn-prev-page-btn');
    const nextPageBtn = document.getElementById('pn-next-page-btn');
    const previewPageLabel = document.getElementById('pn-preview-page-label');
    const previewPageCanvas = document.getElementById('preview-page-canvas');
    const previewOverlayCanvas = document.getElementById('preview-overlay-canvas');

    // Actions & Result
    const submitBtn = document.getElementById('page-numbers-submit-btn');
    const progressContainer = document.getElementById('page-numbers-progress-container');
    const resultView = document.getElementById('result-view');
    const resultSummary = document.getElementById('result-summary');
    const downloadBtn = document.getElementById('download-numbered-btn');
    const resetBtn = document.getElementById('page-numbers-reset-btn');
    const errorAlert = document.getElementById('error-alert');
    const errorMessage = document.getElementById('error-message');
    const errorDismissBtn = document.getElementById('error-dismiss-btn');

    // State
    const progress = PDFCore.createProgress(progressContainer);
    let currentFile = null;
    let currentBuffer = null;
    let currentPdfDoc = null;
    let totalPages = 0;
    let previewPageNum = 1;
    let previewBaseViewport = null;
    let numberedBlob = null;
    let loadSeq = 0;

    PDFRender.initPdfJsWorker();

    function showError(msg) {
        if (!errorAlert || !errorMessage) return;
        errorMessage.textContent = msg;
        errorAlert.classList.remove('hidden');
    }

    function clearError() {
        if (errorAlert) errorAlert.classList.add('hidden');
    }

    function invalidateResult() {
        numberedBlob = null;
        if (resultView) resultView.classList.add('hidden');
    }

    if (errorDismissBtn) errorDismissBtn.addEventListener('click', clearError);

    // ----------------------------------------------------
    // NUMBERING & MACRO FORMATTERS
    // ----------------------------------------------------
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

    function toAlphaUpper(num) {
        let n = Math.floor(num);
        if (n < 1) return String(num);
        let out = '';
        while (n > 0) {
            n -= 1;
            out = String.fromCharCode(65 + (n % 26)) + out;
            n = Math.floor(n / 26);
        }
        return out;
    }

    function getBatesConfig() {
        const digitsRaw = parseInt(pnBatesDigits?.value || '6', 10);
        return {
            prefix: pnBatesPrefix?.value ?? 'EXH-',
            digits: Number.isFinite(digitsRaw) ? Math.max(2, Math.min(12, digitsRaw)) : 6,
            suffix: pnBatesSuffix?.value ?? '',
        };
    }

    function formatBates(num, cfg, padOverride) {
        const digits = padOverride ? Math.max(2, Math.min(12, padOverride)) : cfg.digits;
        const padded = String(Math.max(0, num)).padStart(digits, '0');
        return `${cfg.prefix}${padded}${cfg.suffix}`;
    }

    function resolveTemplate(template, n, total, filename, batesCfg, suppressNum = false) {
        if (!template) return '';
        const today = new Date().toISOString().split('T')[0];
        const baseName = filename ? filename.replace(/\.[^/.]+$/, '') : 'document';
        const romanUp = suppressNum ? '' : toRomanUpper(n);
        const romanLow = suppressNum ? '' : romanUp.toLowerCase();
        const alphaUp = suppressNum ? '' : toAlphaUpper(n);
        const alphaLow = suppressNum ? '' : alphaUp.toLowerCase();

        return template
            .replace(/\{bates(?::(\d+))?\}/gi, (_, padStr) => (
                suppressNum ? '' : formatBates(n, batesCfg, padStr ? parseInt(padStr, 10) : null)
            ))
            .replace(/\{roman\}/g, romanLow)
            .replace(/\{Roman\}/g, romanUp)
            .replace(/\{alpha\}/g, alphaLow)
            .replace(/\{Alpha\}/g, alphaUp)
            .replace(/\{n\}/g, suppressNum ? '' : String(n))
            .replace(/\{total\}/g, String(total))
            .replace(/\{date\}/g, today)
            .replace(/\{filename\}/g, baseName)
            .replace(/\s{2,}/g, ' ')
            .trim();
    }

    function getPageNumberString(formatChoice, n, total, filename, batesCfg) {
        switch (formatChoice) {
            case 'page-n-of-total':
                return `Page ${n} of ${total}`;
            case 'page-n':
                return `Page ${n}`;
            case 'n-of-total':
                return `${n} / ${total}`;
            case 'n-only':
                return `${n}`;
            case 'roman-upper':
                return `Page ${toRomanUpper(n)}`;
            case 'roman-lower':
                return toRomanUpper(n).toLowerCase();
            case 'alpha-upper':
                return toAlphaUpper(n);
            case 'alpha-lower':
                return toAlphaUpper(n).toLowerCase();
            case 'bates':
                return formatBates(n, batesCfg);
            case 'custom':
                return resolveTemplate(pnCustomTemplate?.value || '{n}', n, total, filename, batesCfg);
            default:
                return `Page ${n} of ${total}`;
        }
    }

    function mirrorPositionName(pos) {
        if (pos.endsWith('-left')) return pos.replace(/-left$/, '-right');
        if (pos.endsWith('-right')) return pos.replace(/-right$/, '-left');
        return pos;
    }

    function sanitizeWinAnsi(str) {
        if (!str) return '';
        return str
            .replace(/[\u2018\u2019]/g, "'")
            .replace(/[\u201C\u201D]/g, '"')
            .replace(/[\u2013\u2014]/g, '-')
            .replace(/\u2022/g, '*')
            .replace(/\u2026/g, '...')
            .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
    }

    // ----------------------------------------------------
    // UI LISTENERS
    // ----------------------------------------------------
    if (enablePageNumbers && pageNumbersOptions) {
        enablePageNumbers.addEventListener('change', () => {
            const on = enablePageNumbers.checked;
            pageNumbersOptions.style.opacity = on ? '1' : '0.45';
            pageNumbersOptions.style.pointerEvents = on ? 'auto' : 'none';
            invalidateResult();
            updateLivePreview();
        });
    }

    if (pnFormat) {
        pnFormat.addEventListener('change', () => {
            customTemplateContainer?.classList.toggle('hidden', pnFormat.value !== 'custom');
            batesOptionsContainer?.classList.toggle('hidden', pnFormat.value !== 'bates');
            invalidateResult();
            updateLivePreview();
        });
    }

    document.querySelectorAll('input[name="pn-page-target"]').forEach((radio) => {
        radio.addEventListener('change', () => {
            customRangeContainer?.classList.toggle('hidden', radio.value !== 'custom');
            invalidateResult();
        });
    });

    if (pnColor && pnColorHex) {
        pnColor.addEventListener('input', () => {
            pnColorHex.value = pnColor.value;
            invalidateResult();
            updateLivePreview();
        });
        pnColorHex.addEventListener('input', () => {
            if (/^#[0-9A-Fa-f]{6}$/.test(pnColorHex.value)) {
                pnColor.value = pnColorHex.value;
                invalidateResult();
                updateLivePreview();
            }
        });
    }

    [
        pnPosition, pnCustomTemplate, pnBatesPrefix, pnBatesDigits, pnBatesSuffix,
        pnStartNumber, pnSkipFirstPage, pnMirrorEven, pnIncreaseMargins,
        hdrLeft, hdrCenter, hdrRight, ftrLeft, ftrCenter, ftrRight,
        pnFontFamily, pnFontSize, pnMargin,
    ].filter(Boolean).forEach((el) => {
        el.addEventListener('input', () => { invalidateResult(); updateLivePreview(); });
        el.addEventListener('change', () => { invalidateResult(); updateLivePreview(); });
    });

    // ----------------------------------------------------
    // SHARED SLOT COMPUTATION & LIVE PREVIEW
    // ----------------------------------------------------
    function buildPageTextInputs({ pageNum, pageIdx, totalCount, filename, startNumber, skipFirst, mirrorEven, numbersEnabled, numberPos, numberFormat, batesCfg }) {
        let logicalNum = startNumber + pageIdx;
        let shouldStampNumber = numbersEnabled;
        let suppressHeaderNum = false;

        if (skipFirst) {
            if (pageNum === 1) {
                shouldStampNumber = false;
                suppressHeaderNum = true;
            } else {
                logicalNum = startNumber + (pageIdx - 1);
            }
        }
        const logicalTotal = Math.max(1, totalCount - (skipFirst ? 1 : 0));
        const shouldMirror = mirrorEven && pageNum % 2 === 0;

        let hl = resolveTemplate(hdrLeft?.value || '', logicalNum, logicalTotal, filename, batesCfg, suppressHeaderNum);
        const hc = resolveTemplate(hdrCenter?.value || '', logicalNum, logicalTotal, filename, batesCfg, suppressHeaderNum);
        let hr = resolveTemplate(hdrRight?.value || '', logicalNum, logicalTotal, filename, batesCfg, suppressHeaderNum);

        let fl = resolveTemplate(ftrLeft?.value || '', logicalNum, logicalTotal, filename, batesCfg, suppressHeaderNum);
        const fc = resolveTemplate(ftrCenter?.value || '', logicalNum, logicalTotal, filename, batesCfg, suppressHeaderNum);
        let fr = resolveTemplate(ftrRight?.value || '', logicalNum, logicalTotal, filename, batesCfg, suppressHeaderNum);

        if (shouldMirror) {
            [hl, hr] = [hr, hl];
            [fl, fr] = [fr, fl];
        }

        const effectivePos = shouldMirror ? mirrorPositionName(numberPos) : numberPos;
        const numberText = shouldStampNumber
            ? getPageNumberString(numberFormat, logicalNum, logicalTotal, filename, batesCfg)
            : '';

        return {
            hdrLeftText: hl,
            hdrCenterText: hc,
            hdrRightText: hr,
            ftrLeftText: fl,
            ftrCenterText: fc,
            ftrRightText: fr,
            numberText,
            numberPos: effectivePos,
        };
    }

    function computeSlotPlacements({ pageWidth, pageHeight, margin, fontSize, texts }) {
        const placements = [];
        const lineStep = Math.round(fontSize * 1.35);

        const pushItem = (text, align, zone, lineIdx) => {
            if (!text) return;
            placements.push({ text, align, zone, lineIdx });
        };

        pushItem(texts.hdrLeftText, 'left', 'top', 0);
        pushItem(texts.hdrCenterText, 'center', 'top', 0);
        pushItem(texts.hdrRightText, 'right', 'top', 0);
        pushItem(texts.ftrLeftText, 'left', 'bottom', 0);
        pushItem(texts.ftrCenterText, 'center', 'bottom', 0);
        pushItem(texts.ftrRightText, 'right', 'bottom', 0);

        if (texts.numberText) {
            const isTop = texts.numberPos.startsWith('top-');
            const zone = isTop ? 'top' : 'bottom';
            const align = texts.numberPos.endsWith('-left') ? 'left' : (texts.numberPos.endsWith('-right') ? 'right' : 'center');
            const hasConflict = placements.some((p) => p.zone === zone && p.align === align);
            pushItem(texts.numberText, align, zone, hasConflict ? 1 : 0);
        }

        const topLines = Math.max(0, ...placements.filter(p => p.zone === 'top').map(p => p.lineIdx + 1));
        const bottomLines = Math.max(0, ...placements.filter(p => p.zone === 'bottom').map(p => p.lineIdx + 1));

        const items = placements.map((p) => {
            const xLeft = Math.min(pageWidth / 2, margin);
            const xCenter = pageWidth / 2;
            const xRight = Math.max(pageWidth / 2, pageWidth - margin);
            const x = p.align === 'left' ? xLeft : (p.align === 'right' ? xRight : xCenter);
            const offset = p.lineIdx * lineStep;
            const capH = fontSize * 0.75;
            const baselineTopY = margin + offset + capH;
            const baselineBottomY = Math.max(margin + capH, pageHeight - margin - offset);
            return {
                ...p,
                x,
                baselineY: p.zone === 'top' ? baselineTopY : baselineBottomY,
            };
        });

        return { items, topLines, bottomLines };
    }

    function updateLivePreview() {
        if (!previewOverlayCanvas || !previewBaseViewport) return;
        const cw = previewOverlayCanvas.width;
        const ch = previewOverlayCanvas.height;
        const ctx = previewOverlayCanvas.getContext('2d');
        ctx.clearRect(0, 0, cw, ch);

        const scaleX = cw / Math.max(1, previewBaseViewport.width);
        const scaleY = ch / Math.max(1, previewBaseViewport.height);
        const scale = Math.min(scaleX, scaleY);

        const rawSize = parseInt(pnFontSize?.value || '11', 10);
        const fontSizePt = Number.isFinite(rawSize) ? Math.max(6, Math.min(36, rawSize)) : 11;
        const fontPx = Math.max(6, fontSizePt * scale);

        const famVal = pnFontFamily?.value || 'Helvetica';
        const cssFam = (famVal.includes('Times') || famVal.includes('Serif'))
            ? 'Times New Roman, serif'
            : ((famVal.includes('Courier') || famVal.includes('Mono')) ? 'Courier New, monospace' : 'Arial, sans-serif');
        const marginPt = parseInt(pnMargin?.value || '30', 10);
        const startRaw = parseInt(pnStartNumber?.value || '1', 10);
        const startNumber = Number.isFinite(startRaw) && startRaw >= 1 ? startRaw : 1;

        const texts = buildPageTextInputs({
            pageNum: previewPageNum,
            pageIdx: previewPageNum - 1,
            totalCount: totalPages || 1,
            filename: currentFile?.name || 'document.pdf',
            startNumber,
            skipFirst: Boolean(pnSkipFirstPage?.checked),
            mirrorEven: Boolean(pnMirrorEven?.checked),
            numbersEnabled: enablePageNumbers?.checked !== false,
            numberPos: pnPosition?.value || 'bottom-center',
            numberFormat: pnFormat?.value || 'page-n-of-total',
            batesCfg: getBatesConfig(),
        });

        const { items, topLines, bottomLines } = computeSlotPlacements({
            pageWidth: previewBaseViewport.width,
            pageHeight: previewBaseViewport.height,
            margin: marginPt,
            fontSize: fontSizePt,
            texts,
        });

        // Subtle visual margin guide when Increase Document Margins is checked
        if (pnIncreaseMargins?.checked) {
            const topInsetPx = (topLines > 0 ? marginPt + topLines * fontSizePt * 1.45 : 8) * scaleY;
            const botInsetPx = (bottomLines > 0 ? marginPt + bottomLines * fontSizePt * 1.45 : 8) * scaleY;
            const sidePx = 12 * scaleX;
            ctx.save();
            ctx.strokeStyle = 'rgba(37, 99, 235, 0.45)';
            ctx.setLineDash([4, 3]);
            ctx.lineWidth = 1;
            ctx.strokeRect(sidePx, topInsetPx, Math.max(20, cw - sidePx * 2), Math.max(20, ch - topInsetPx - botInsetPx));
            ctx.restore();
        }

        ctx.save();
        ctx.fillStyle = pnColor?.value || '#334155';
        ctx.font = `${fontPx}px ${cssFam}`;
        ctx.textBaseline = 'alphabetic';

        items.forEach((p) => {
            ctx.textAlign = p.align;
            ctx.fillText(p.text, p.x * scaleX, p.baselineY * scaleY);
        });
        ctx.restore();
    }

    async function renderPreviewPage(pageNum) {
        if (!currentPdfDoc) return;
        previewPageNum = Math.max(1, Math.min(totalPages, pageNum));
        if (previewPageLabel) previewPageLabel.textContent = `Page ${previewPageNum} of ${totalPages}`;
        if (prevPageBtn) prevPageBtn.disabled = previewPageNum <= 1;
        if (nextPageBtn) nextPageBtn.disabled = previewPageNum >= totalPages;

        const page = await currentPdfDoc.getPage(previewPageNum);
        const upright = page.getViewport({ scale: 1.0, rotation: page.rotate || 0 });
        previewBaseViewport = upright;

        const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
        const vp = page.getViewport({ scale: dpr, rotation: page.rotate || 0 });

        previewPageCanvas.width = Math.max(1, Math.floor(vp.width));
        previewPageCanvas.height = Math.max(1, Math.floor(vp.height));
        previewOverlayCanvas.width = previewPageCanvas.width;
        previewOverlayCanvas.height = previewPageCanvas.height;

        const ctx = previewPageCanvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, previewPageCanvas.width, previewPageCanvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;

        updateLivePreview();
    }

    if (prevPageBtn) prevPageBtn.addEventListener('click', () => { if (previewPageNum > 1) renderPreviewPage(previewPageNum - 1); });
    if (nextPageBtn) nextPageBtn.addEventListener('click', () => { if (previewPageNum < totalPages) renderPreviewPage(previewPageNum + 1); });

    // ----------------------------------------------------
    // FILE INGESTION
    // ----------------------------------------------------
    async function loadPdfFile(file) {
        clearError();
        invalidateResult();
        const seq = ++loadSeq;

        try {
            submitBtn.disabled = true;
            progress.start('Reading PDF document...');

            const nextBuffer = await PDFCore.readFileAsArrayBuffer(file);
            const preview = await PDFRender.loadPreviewDoc(nextBuffer);

            if (seq !== loadSeq) {
                await PDFRender.destroyDoc(preview.pdfDoc);
                return;
            }
            if (currentPdfDoc) {
                await PDFRender.destroyDoc(currentPdfDoc);
                currentPdfDoc = null;
            }

            currentFile = file;
            currentBuffer = nextBuffer;
            currentPdfDoc = preview.pdfDoc;
            totalPages = preview.pageCount;

            fileNameLabel.textContent = file.name;
            fileMetaLabel.textContent = `${PDFCore.formatBytes(file.size)} • ${totalPages} page${totalPages === 1 ? '' : 's'}`;

            await renderPreviewPage(1);

            dropzone.classList.add('hidden');
            workspace.classList.remove('hidden');
            progress.reset();
            submitBtn.disabled = false;
        } catch (err) {
            console.error('File load error:', err);
            showError(PDFCore.formatPdfError ? PDFCore.formatPdfError(err) : 'Unable to open this PDF file.');
            progress.reset();
            submitBtn.disabled = !currentBuffer;
        }
    }

    PDFCore.initDropzone({
        dropzoneEl: dropzone,
        inputEl: fileInput,
        accept: '.pdf,application/pdf',
        acceptExtensions: ['pdf'],
        acceptMimeTypes: ['application/pdf'],
        multiple: false,
        onFilesAdded: (files) => {
            const file = files[0];
            if (file) loadPdfFile(file);
        },
        onError: (errs) => showError(errs.join(' ')),
    });

    if (changeFileBtn) {
        changeFileBtn.addEventListener('click', () => {
            if (fileInput) {
                fileInput.value = '';
                fileInput.click();
            }
        });
    }

    function hexToRgb01(hex) {
        const clean = hex.replace('#', '');
        if (clean.length !== 6) return { r: 0.2, g: 0.25, b: 0.35 };
        return {
            r: parseInt(clean.slice(0, 2), 16) / 255,
            g: parseInt(clean.slice(2, 4), 16) / 255,
            b: parseInt(clean.slice(4, 6), 16) / 255,
        };
    }

    async function embedChosenFont(doc, fontChoice, forceUnicode) {
        const { StandardFonts } = window.PDFLib;
        const wantsLiberation = fontChoice.startsWith('Liberation') || forceUnicode;

        if (wantsLiberation && window.fontkit && typeof doc.registerFontkit === 'function') {
            try {
                doc.registerFontkit(window.fontkit);
                const ttfPath = (fontChoice === 'LiberationSerif' || fontChoice === 'TimesRoman')
                    ? '/assets/fonts/liberation/LiberationSerif-Regular.ttf'
                    : ((fontChoice === 'LiberationMono' || fontChoice === 'Courier')
                        ? '/assets/fonts/liberation/LiberationMono-Regular.ttf'
                        : '/assets/fonts/liberation/LiberationSans-Regular.ttf');
                const resp = await fetch(ttfPath);
                if (resp.ok) {
                    const bytes = await resp.arrayBuffer();
                    const embedded = await doc.embedFont(bytes, { subset: true });
                    return { font: embedded, unicodeCapable: true };
                }
            } catch (_) {}
        }

        const stdMap = {
            Helvetica: StandardFonts.Helvetica,
            LiberationSans: StandardFonts.Helvetica,
            TimesRoman: StandardFonts.TimesRoman,
            LiberationSerif: StandardFonts.TimesRoman,
            Courier: StandardFonts.Courier,
            LiberationMono: StandardFonts.Courier,
        };
        const stdFont = await doc.embedFont(stdMap[fontChoice] || StandardFonts.Helvetica);
        return { font: stdFont, unicodeCapable: false };
    }

    function drawEmbeddedSourceInsideMargins(outPage, embeddedSrc, srcBox, topGutter, botGutter, sidePad) {
        const { degrees } = window.PDFLib;
        const vw = srcBox.visualWidth;
        const vh = srcBox.visualHeight;
        const availW = Math.max(36, vw - sidePad * 2);
        const availH = Math.max(36, vh - topGutter - botGutter);
        const scale = Math.min(availW / Math.max(1, vw), availH / Math.max(1, vh));

        const w = embeddedSrc.width * scale;
        const h = embeddedSrc.height * scale;
        const cwRot = srcBox.rotation;
        const visDrawW = (cwRot === 90 || cwRot === 270) ? h : w;
        const visDrawH = (cwRot === 90 || cwRot === 270) ? w : h;

        const leftVis = (vw - visDrawW) / 2;
        const topOffsetVis = topGutter + (availH - visDrawH) / 2;
        const botPdfY = vh - topOffsetVis - visDrawH;

        let x = leftVis;
        let y = botPdfY;
        let pdfRot = 0;

        if (cwRot === 90) {
            x = leftVis;
            y = botPdfY + visDrawH;
            pdfRot = -90;
        } else if (cwRot === 180) {
            x = leftVis + visDrawW;
            y = botPdfY + visDrawH;
            pdfRot = 180;
        } else if (cwRot === 270) {
            x = leftVis + visDrawW;
            y = botPdfY;
            pdfRot = 90;
        }

        outPage.drawPage(embeddedSrc, {
            x,
            y,
            width: w,
            height: h,
            rotate: degrees(pdfRot),
        });
    }

    // ----------------------------------------------------
    // PDF COMPILATION & STAMPING ENGINE
    // ----------------------------------------------------
    if (submitBtn) {
        submitBtn.addEventListener('click', async () => {
            if (!currentBuffer || !currentFile) {
                showError('Please upload a PDF file first.');
                return;
            }

            const targetMode = document.querySelector('input[name="pn-page-target"]:checked')?.value || 'all';
            let targetPageSet = new Set();
            if (targetMode === 'all') {
                for (let p = 1; p <= totalPages; p++) targetPageSet.add(p);
            } else {
                const parsed = PDFRender.parsePageRanges(pageRangesInput?.value || '', totalPages);
                if (!parsed.valid || parsed.flatPages.length === 0) {
                    showError(parsed.error || 'Please specify valid target page numbers.');
                    return;
                }
                targetPageSet = new Set(parsed.flatPages);
            }

            clearError();
            if (resultView) resultView.classList.add('hidden');

            try {
                submitBtn.disabled = true;
                submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
                progress.start('Initializing document stamping...');

                const { PDFDocument, rgb, degrees } = window.PDFLib;
                const srcDoc = await PDFDocument.load(currentBuffer.slice(0));
                const count = srcDoc.getPageCount();

                const rawFontSize = parseInt(pnFontSize?.value || '11', 10);
                const fontSize = Number.isFinite(rawFontSize) ? Math.max(6, Math.min(36, rawFontSize)) : 11;
                const rawMargin = parseInt(pnMargin?.value || '30', 10);
                const margin = Number.isFinite(rawMargin) && rawMargin >= 0 ? Math.min(200, rawMargin) : 30;
                const { r, g, b } = hexToRgb01(pnColor?.value || '#334155');
                const fontColor = rgb(r, g, b);

                const filename = currentFile.name;
                const rawStartStr = (pnStartNumber?.value || '1').trim();
                const startNumber = Number(rawStartStr);
                if (!rawStartStr || !Number.isInteger(startNumber) || startNumber < 1) {
                    throw new Error('Starting page number must be a whole number of 1 or greater.');
                }

                const skipFirst = Boolean(pnSkipFirstPage?.checked);
                const mirrorEven = Boolean(pnMirrorEven?.checked);
                const increaseMargins = Boolean(pnIncreaseMargins?.checked);
                const numbersEnabled = enablePageNumbers?.checked !== false;
                const numberPos = pnPosition?.value || 'bottom-center';
                const numberFormat = pnFormat?.value || 'page-n-of-total';
                const batesCfg = getBatesConfig();

                const pageTexts = [];
                let anyUnicode = false;
                for (let i = 0; i < count; i++) {
                    const texts = buildPageTextInputs({
                        pageNum: i + 1,
                        pageIdx: i,
                        totalCount: count,
                        filename,
                        startNumber,
                        skipFirst,
                        mirrorEven,
                        numbersEnabled,
                        numberPos,
                        numberFormat,
                        batesCfg,
                    });
                    const combined = Object.values(texts).join(' ');
                    if (/[^\x20-\x7E\xA0-\xFF]/.test(combined)) anyUnicode = true;
                    pageTexts.push(texts);
                }

                const outDoc = increaseMargins ? await PDFDocument.create() : srcDoc;
                const { font, unicodeCapable } = await embedChosenFont(outDoc, pnFontFamily?.value || 'Helvetica', anyUnicode);

                const prepText = (str) => {
                    if (!str) return '';
                    if (!unicodeCapable) return sanitizeWinAnsi(str);
                    let safe = '';
                    for (const ch of str) {
                        try {
                            font.widthOfTextAtSize(ch, 10);
                            safe += ch;
                        } catch (_) {}
                    }
                    return safe;
                };

                function stampSlot(page, pageBox, slot) {
                    const safeText = prepText(slot.text);
                    if (!safeText) return;
                    const textWidth = font.widthOfTextAtSize(safeText, fontSize);
                    const capH = fontSize * 0.75;
                    let vcx = pageBox.visualWidth / 2;
                    if (slot.align === 'left') {
                        vcx = Math.min(pageBox.visualWidth / 2, margin + textWidth / 2);
                    } else if (slot.align === 'right') {
                        vcx = Math.max(pageBox.visualWidth / 2, pageBox.visualWidth - margin - textWidth / 2);
                    }
                    const vcy = slot.baselineY - capH / 2;

                    const placement = PDFRender.visualCenterRectToPdfDraw(vcx, vcy, textWidth, capH, 0, pageBox);
                    page.drawText(safeText, {
                        x: placement.x,
                        y: placement.y,
                        size: fontSize,
                        font,
                        color: fontColor,
                        rotate: degrees(placement.rotateDeg),
                    });
                }

                for (let i = 0; i < count; i++) {
                    const pageNum = i + 1;
                    progress.update(15 + Math.round((i / count) * 75), `Formatting page ${pageNum} of ${count}...`);

                    const srcPage = srcDoc.getPage(i);
                    const srcBox = PDFRender.getEffectivePageBox(srcPage);
                    const texts = pageTexts[i];
                    const { items, topLines, bottomLines } = computeSlotPlacements({
                        pageWidth: srcBox.visualWidth,
                        pageHeight: srcBox.visualHeight,
                        margin,
                        fontSize,
                        texts,
                    });

                    if (!targetPageSet.has(pageNum)) {
                        if (increaseMargins) {
                            const [copied] = await outDoc.copyPages(srcDoc, [i]);
                            outDoc.addPage(copied);
                        }
                        continue;
                    }

                    let targetPage = srcPage;
                    let targetBox = srcBox;
                    if (increaseMargins) {
                        targetPage = outDoc.addPage([srcBox.visualWidth, srcBox.visualHeight]);
                        const embedded = await outDoc.embedPage(srcPage);
                        const topGutter = topLines > 0 ? Math.min(srcBox.visualHeight * 0.3, margin + topLines * fontSize * 1.45 + 6) : 8;
                        const botGutter = bottomLines > 0 ? Math.min(srcBox.visualHeight * 0.3, margin + bottomLines * fontSize * 1.45 + 6) : 8;
                        drawEmbeddedSourceInsideMargins(targetPage, embedded, srcBox, topGutter, botGutter, 10);
                        targetBox = PDFRender.getEffectivePageBox(targetPage);
                    }

                    items.forEach((slot) => stampSlot(targetPage, targetBox, slot));
                }

                progress.update(92, 'Generating finalized PDF document...');
                const pdfBytes = await outDoc.save({ useObjectStreams: true });
                numberedBlob = new Blob([pdfBytes], { type: 'application/pdf' });
                progress.complete('Document numbered successfully!');

                if (resultSummary) {
                    resultSummary.textContent = `Applied formatting across ${targetPageSet.size} page(s) (${PDFCore.formatBytes(numberedBlob.size)}).`;
                }

                if (resultView) {
                    resultView.classList.remove('hidden');
                    resultView.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            } catch (err) {
                console.error('Page numbering error:', err);
                showError(err.message || 'An error occurred while numbering the document.');
                progress.reset();
            } finally {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
            }
        });
    }

    if (downloadBtn) {
        downloadBtn.addEventListener('click', () => {
            if (!numberedBlob || !currentFile) return;
            const originalName = currentFile.name.replace(/\.[^/.]+$/, '');
            PDFCore.downloadBlob(numberedBlob, `${originalName}-numbered.pdf`, 'application/pdf');
        });
    }

    if (resetBtn) {
        resetBtn.addEventListener('click', async () => {
            ++loadSeq;
            currentFile = null;
            currentBuffer = null;
            numberedBlob = null;
            previewBaseViewport = null;
            previewPageNum = 1;
            totalPages = 0;

            if (currentPdfDoc) {
                await PDFRender.destroyDoc(currentPdfDoc);
                currentPdfDoc = null;
            }
            if (fileInput) fileInput.value = '';
            if (hdrLeft) hdrLeft.value = '';
            if (hdrCenter) hdrCenter.value = '';
            if (hdrRight) hdrRight.value = '';
            if (ftrLeft) ftrLeft.value = '';
            if (ftrCenter) ftrCenter.value = '';
            if (ftrRight) ftrRight.value = '';
            if (pnCustomTemplate) pnCustomTemplate.value = 'Doc #{n} of {total}';
            if (pnBatesPrefix) pnBatesPrefix.value = 'EXH-';
            if (pnBatesDigits) pnBatesDigits.value = '6';
            if (pnBatesSuffix) pnBatesSuffix.value = '';
            if (pageRangesInput) pageRangesInput.value = '';
            if (pnStartNumber) pnStartNumber.value = '1';
            if (pnSkipFirstPage) pnSkipFirstPage.checked = false;
            if (pnMirrorEven) pnMirrorEven.checked = false;
            if (pnIncreaseMargins) pnIncreaseMargins.checked = false;
            if (enablePageNumbers) enablePageNumbers.checked = true;
            if (pageNumbersOptions) {
                pageNumbersOptions.style.opacity = '1';
                pageNumbersOptions.style.pointerEvents = 'auto';
            }
            if (pnPosition) pnPosition.value = 'bottom-center';
            if (pnFormat) pnFormat.value = 'page-n-of-total';
            if (pnFontFamily) pnFontFamily.value = 'Helvetica';
            if (pnFontSize) pnFontSize.value = '11';
            if (pnMargin) pnMargin.value = '30';
            if (pnColor) pnColor.value = '#334155';
            if (pnColorHex) pnColorHex.value = '#334155';
            customTemplateContainer?.classList.add('hidden');
            batesOptionsContainer?.classList.add('hidden');
            customRangeContainer?.classList.add('hidden');
            const allRadio = document.querySelector('input[name="pn-page-target"][value="all"]');
            if (allRadio) allRadio.checked = true;

            [previewPageCanvas, previewOverlayCanvas].forEach((c) => {
                if (c) {
                    c.width = 0;
                    c.height = 0;
                }
            });

            clearError();
            progress.reset();
            resultView?.classList.add('hidden');
            workspace.classList.add('hidden');
            dropzone.classList.remove('hidden');
        });
    }

    window.addEventListener('pagehide', () => {
        if (currentPdfDoc) {
            PDFRender.destroyDoc(currentPdfDoc);
            currentPdfDoc = null;
        }
    });
})();
