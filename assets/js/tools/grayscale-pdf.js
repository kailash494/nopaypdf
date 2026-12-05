/**
 * NoPayPDF - Grayscale PDF Controller
 * Supports Smart Vector Grayscale (in-place operator + XObject conversion preserving
 * selectable text) as well as rasterized Standard / High-Contrast / 1-Bit Binary PNG modes.
 * 100% Client-Side. Permissive MIT/Apache 2.0 implementation.
 */

(function (window, document) {
    'use strict';

    const CRC32_TABLE = (() => {
        const table = new Uint32Array(256);
        for (let i = 0; i < 256; i++) {
            let c = i;
            for (let k = 0; k < 8; k++) {
                c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
            }
            table[i] = c >>> 0;
        }
        return table;
    })();

    function computeCrc32(bytes) {
        let crc = 0xffffffff;
        for (let i = 0; i < bytes.length; i++) {
            crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
        }
        return (crc ^ 0xffffffff) >>> 0;
    }

    async function runStreamCodec(streamCtor, bytes) {
        const codec = new streamCtor('deflate');
        const writer = codec.writable.getWriter();
        const readPromise = new Response(codec.readable).arrayBuffer();
        await writer.write(bytes);
        await writer.close();
        return new Uint8Array(await readPromise);
    }

    async function inflateZlib(bytes) {
        if (typeof window.DecompressionStream !== 'function') return null;
        try {
            return await runStreamCodec(window.DecompressionStream, bytes);
        } catch {
            return null;
        }
    }

    async function deflateZlib(bytes) {
        if (typeof window.CompressionStream !== 'function') return null;
        return await runStreamCodec(window.CompressionStream, bytes);
    }

    function makePngChunk(typeStr, dataBytes) {
        const len = dataBytes ? dataBytes.length : 0;
        const out = new Uint8Array(12 + len);
        const view = new DataView(out.buffer);
        view.setUint32(0, len, false);
        for (let i = 0; i < 4; i++) out[4 + i] = typeStr.charCodeAt(i);
        if (len > 0) out.set(dataBytes, 8);
        view.setUint32(8 + len, computeCrc32(out.subarray(4, 8 + len)), false);
        return out;
    }

    async function encode1BitGrayscalePng(monoImageData) {
        const width = monoImageData.width;
        const height = monoImageData.height;
        const data = monoImageData.data;
        const rowBytes = Math.ceil(width / 8);
        const stride = 1 + rowBytes;
        const raw = new Uint8Array(stride * height);

        for (let y = 0; y < height; y++) {
            const rowOut = y * stride;
            raw[rowOut] = 0;
            const rowIn = y * width * 4;
            for (let x = 0; x < width; x++) {
                if (data[rowIn + x * 4] >= 128) {
                    raw[rowOut + 1 + (x >> 3)] |= 1 << (7 - (x & 7));
                }
            }
        }

        const compressed = await deflateZlib(raw);
        if (!compressed) return null;

        const ihdr = new Uint8Array(13);
        const ihdrView = new DataView(ihdr.buffer);
        ihdrView.setUint32(0, width, false);
        ihdrView.setUint32(4, height, false);
        ihdr[8] = 1; // 1 bit per pixel
        ihdr[9] = 0; // Color type 0: grayscale

        const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
        const cIhdr = makePngChunk('IHDR', ihdr);
        const cIdat = makePngChunk('IDAT', compressed);
        const cIend = makePngChunk('IEND', null);

        const png = new Uint8Array(sig.length + cIhdr.length + cIdat.length + cIend.length);
        let offset = 0;
        for (const part of [sig, cIhdr, cIdat, cIend]) {
            png.set(part, offset);
            offset += part.length;
        }
        return png;
    }

    function isPdfWhitespace(b) {
        return b === 0x00 || b === 0x09 || b === 0x0a || b === 0x0c || b === 0x0d || b === 0x20;
    }

    function isPdfDelimiter(b) {
        return b === 0x28 || b === 0x29 || b === 0x3c || b === 0x3e ||
            b === 0x5b || b === 0x5d || b === 0x7b || b === 0x7d ||
            b === 0x2f || b === 0x25;
    }

    function asciiSlice(bytes, start, end) {
        let out = '';
        for (let i = start; i < end; i++) {
            out += String.fromCharCode(bytes[i]);
        }
        return out;
    }

    function asciiBytes(str) {
        const out = new Uint8Array(str.length);
        for (let i = 0; i < str.length; i++) {
            out[i] = str.charCodeAt(i) & 0xff;
        }
        return out;
    }

    function fmtPdfNum(val) {
        const clamped = Math.max(0, Math.min(1, val));
        return Number(clamped.toFixed(4)).toString();
    }

    const PDF_NUM_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

    /**
     * Skips a BI ... ID ... EI inline image block cleanly without inspecting binary pixels.
     */
    function skipInlineImageBlock(bytes, startAfterBi) {
        const len = bytes.length;
        let i = startAfterBi;
        let width = 0;
        let height = 0;
        let bpc = 8;
        let imageMask = false;
        let colorSpace = '';
        let hasFilter = false;
        let lastKey = '';

        while (i < len) {
            while (i < len && isPdfWhitespace(bytes[i])) i++;
            if (i >= len) return len;

            const b = bytes[i];
            if (b === 0x25) {
                while (i < len && bytes[i] !== 0x0a && bytes[i] !== 0x0d) i++;
                continue;
            }
            if (b === 0x28) {
                i++;
                let depth = 1;
                while (i < len && depth > 0) {
                    if (bytes[i] === 0x5c) {
                        i = Math.min(len, i + 2);
                        continue;
                    }
                    if (bytes[i] === 0x28) depth++;
                    else if (bytes[i] === 0x29) depth--;
                    i++;
                }
                lastKey = '';
                continue;
            }
            if (b === 0x3c) {
                if (bytes[i + 1] === 0x3c) {
                    i += 2;
                } else {
                    i++;
                    while (i < len && bytes[i] !== 0x3e) i++;
                    if (i < len) i++;
                }
                lastKey = '';
                continue;
            }
            if (isPdfDelimiter(b) && b !== 0x2f) {
                i++;
                lastKey = '';
                continue;
            }

            const tokStart = i;
            if (b === 0x2f) i++;
            while (i < len && !isPdfWhitespace(bytes[i]) && !isPdfDelimiter(bytes[i])) i++;
            const tok = asciiSlice(bytes, tokStart, i);

            if (tok === 'ID') {
                // Skip single whitespace separator per PDF spec (or CRLF if ASCII filters aren't used)
                if (i < len && isPdfWhitespace(bytes[i])) {
                    i += 1;
                }
                const dataStart = i;
                let minJump = 0;
                if (!hasFilter && width > 0 && height > 0) {
                    const effectiveBpc = imageMask ? 1 : bpc;
                    const comps = imageMask ? 1
                        : (colorSpace === '/G' || colorSpace === '/DeviceGray') ? 1
                            : (colorSpace === '/RGB' || colorSpace === '/DeviceRGB') ? 3
                                : (colorSpace === '/CMYK' || colorSpace === '/DeviceCMYK') ? 4
                                    : 0;
                    if (comps > 0 && effectiveBpc > 0) {
                        const expected = Math.ceil((width * comps * effectiveBpc) / 8) * height;
                        if (expected > 2) minJump = expected - 2;
                    }
                }
                let scan = Math.min(len, dataStart + minJump);
                while (scan < len - 1) {
                    if (
                        bytes[scan] === 0x45 &&
                        bytes[scan + 1] === 0x49 &&
                        (scan === dataStart || isPdfWhitespace(bytes[scan - 1])) &&
                        (scan + 2 >= len || isPdfWhitespace(bytes[scan + 2]) || isPdfDelimiter(bytes[scan + 2]))
                    ) {
                        return scan + 2;
                    }
                    scan++;
                }
                return len;
            }

            if (tok.startsWith('/')) {
                if (lastKey === '/CS' || lastKey === '/ColorSpace') colorSpace = tok;
                lastKey = tok;
            } else {
                if (lastKey === '/W' || lastKey === '/Width') width = parseInt(tok, 10) || 0;
                else if (lastKey === '/H' || lastKey === '/Height') height = parseInt(tok, 10) || 0;
                else if (lastKey === '/BPC' || lastKey === '/BitsPerComponent') bpc = parseInt(tok, 10) || 8;
                else if (lastKey === '/IM' || lastKey === '/ImageMask') imageMask = tok === 'true';
                else if (lastKey === '/F' || lastKey === '/Filter') hasFilter = true;
                lastKey = '';
            }
        }
        return len;
    }

    /**
     * Rewrites RGB/CMYK content-stream operators to DeviceGray equivalents
     * while preserving PDF strings (...), hex strings <...>, and BI...ID...EI blocks verbatim.
     */
    function rewriteContentStreamToGrayscale(rawBytes) {
        const len = rawBytes.length;
        const edits = [];
        const stack = [];
        const csStack = [{ fill: null, stroke: null }];
        let i = 0;

        while (i < len) {
            const b = rawBytes[i];

            if (isPdfWhitespace(b)) {
                i++;
                continue;
            }

            // Comment
            if (b === 0x25) {
                while (i < len && rawBytes[i] !== 0x0a && rawBytes[i] !== 0x0d) i++;
                continue;
            }

            // Literal string (...) — skip completely without parsing operators
            if (b === 0x28) {
                const start = i++;
                let depth = 1;
                while (i < len && depth > 0) {
                    if (rawBytes[i] === 0x5c) {
                        i = Math.min(len, i + 2);
                        continue;
                    }
                    if (rawBytes[i] === 0x28) depth++;
                    else if (rawBytes[i] === 0x29) depth--;
                    i++;
                }
                stack.push({ kind: 'opaque', start, end: i });
                continue;
            }

            // Hex string <...> or Dict << ... >>
            if (b === 0x3c) {
                const start = i;
                if (rawBytes[i + 1] === 0x3c) {
                    i += 2;
                    stack.push({ kind: 'delim', start, end: i });
                } else {
                    i++;
                    while (i < len && rawBytes[i] !== 0x3e) i++;
                    if (i < len) i++;
                    stack.push({ kind: 'opaque', start, end: i });
                }
                continue;
            }

            if (b === 0x3e) {
                const start = i;
                i += rawBytes[i + 1] === 0x3e ? 2 : 1;
                stack.push({ kind: 'delim', start, end: i });
                continue;
            }

            if (b === 0x5b || b === 0x5d || b === 0x7b || b === 0x7d) {
                const start = i++;
                stack.push({ kind: 'delim', start, end: i });
                continue;
            }

            // Name object (/Foo)
            if (b === 0x2f) {
                const start = i++;
                while (i < len && !isPdfWhitespace(rawBytes[i]) && !isPdfDelimiter(rawBytes[i])) i++;
                stack.push({
                    kind: 'name',
                    start,
                    end: i,
                    text: asciiSlice(rawBytes, start, i),
                });
                continue;
            }

            // Regular token (number or operator)
            const start = i;
            while (i < len && !isPdfWhitespace(rawBytes[i]) && !isPdfDelimiter(rawBytes[i])) i++;
            const tok = asciiSlice(rawBytes, start, i);

            if (PDF_NUM_RE.test(tok)) {
                stack.push({ kind: 'number', start, end: i, val: parseFloat(tok) });
                continue;
            }

            if (tok === 'BI') {
                i = skipInlineImageBlock(rawBytes, i);
                stack.length = 0;
                continue;
            }

            const csTop = csStack[csStack.length - 1];
            const n = stack.length;

            if (tok === 'q') {
                csStack.push({ fill: csTop.fill, stroke: csTop.stroke });
            } else if (tok === 'Q') {
                if (csStack.length > 1) csStack.pop();
            } else if (tok === 'cs' || tok === 'CS') {
                const nameTok = n >= 1 ? stack[n - 1] : null;
                let csType = 'other';
                if (nameTok && nameTok.kind === 'name') {
                    if (nameTok.text === '/DeviceRGB') {
                        csType = 'DeviceRGB';
                        edits.push({ start: nameTok.start, end: i, bytes: asciiBytes(`/DeviceGray ${tok}`) });
                    } else if (nameTok.text === '/DeviceCMYK') {
                        csType = 'DeviceCMYK';
                        edits.push({ start: nameTok.start, end: i, bytes: asciiBytes(`/DeviceGray ${tok}`) });
                    } else if (nameTok.text === '/DeviceGray') {
                        csType = 'DeviceGray';
                    }
                }
                if (tok === 'cs') csTop.fill = csType;
                else csTop.stroke = csType;
            } else if (tok === 'rg' || tok === 'RG') {
                if (n >= 3 && stack[n - 3].kind === 'number' && stack[n - 2].kind === 'number' && stack[n - 1].kind === 'number') {
                    const lum = 0.299 * stack[n - 3].val + 0.587 * stack[n - 2].val + 0.114 * stack[n - 1].val;
                    const op = tok === 'rg' ? 'g' : 'G';
                    edits.push({ start: stack[n - 3].start, end: i, bytes: asciiBytes(`${fmtPdfNum(lum)} ${op}`) });
                }
                if (tok === 'rg') csTop.fill = 'DeviceRGB';
                else csTop.stroke = 'DeviceRGB';
            } else if (tok === 'k' || tok === 'K') {
                if (
                    n >= 4 &&
                    stack[n - 4].kind === 'number' &&
                    stack[n - 3].kind === 'number' &&
                    stack[n - 2].kind === 'number' &&
                    stack[n - 1].kind === 'number'
                ) {
                    const c = stack[n - 4].val;
                    const m = stack[n - 3].val;
                    const y = stack[n - 2].val;
                    const k = stack[n - 1].val;
                    const lum = (0.299 * (1 - c) + 0.587 * (1 - m) + 0.114 * (1 - y)) * (1 - k);
                    const op = tok === 'k' ? 'g' : 'G';
                    edits.push({ start: stack[n - 4].start, end: i, bytes: asciiBytes(`${fmtPdfNum(lum)} ${op}`) });
                }
                if (tok === 'k') csTop.fill = 'DeviceCMYK';
                else csTop.stroke = 'DeviceCMYK';
            } else if (tok === 'g') {
                csTop.fill = 'DeviceGray';
            } else if (tok === 'G') {
                csTop.stroke = 'DeviceGray';
            } else if (tok === 'sc' || tok === 'scn' || tok === 'SC' || tok === 'SCN') {
                const isFill = tok === 'sc' || tok === 'scn';
                const activeCs = isFill ? csTop.fill : csTop.stroke;
                if (activeCs === 'DeviceRGB' && n >= 3 && stack[n - 3].kind === 'number' && stack[n - 2].kind === 'number' && stack[n - 1].kind === 'number') {
                    const lum = 0.299 * stack[n - 3].val + 0.587 * stack[n - 2].val + 0.114 * stack[n - 1].val;
                    edits.push({ start: stack[n - 3].start, end: i, bytes: asciiBytes(`${fmtPdfNum(lum)} ${tok}`) });
                } else if (
                    activeCs === 'DeviceCMYK' &&
                    n >= 4 &&
                    stack[n - 4].kind === 'number' &&
                    stack[n - 3].kind === 'number' &&
                    stack[n - 2].kind === 'number' &&
                    stack[n - 1].kind === 'number'
                ) {
                    const c = stack[n - 4].val;
                    const m = stack[n - 3].val;
                    const y = stack[n - 2].val;
                    const k = stack[n - 1].val;
                    const lum = (0.299 * (1 - c) + 0.587 * (1 - m) + 0.114 * (1 - y)) * (1 - k);
                    edits.push({ start: stack[n - 4].start, end: i, bytes: asciiBytes(`${fmtPdfNum(lum)} ${tok}`) });
                }
            }

            stack.length = 0;
        }

        if (edits.length === 0) return null;

        let totalSize = 0;
        let cursor = 0;
        for (const edit of edits) {
            totalSize += (edit.start - cursor) + edit.bytes.length;
            cursor = edit.end;
        }
        totalSize += (len - cursor);

        const out = new Uint8Array(totalSize);
        let writePos = 0;
        cursor = 0;
        for (const edit of edits) {
            if (edit.start > cursor) {
                out.set(rawBytes.subarray(cursor, edit.start), writePos);
                writePos += edit.start - cursor;
            }
            out.set(edit.bytes, writePos);
            writePos += edit.bytes.length;
            cursor = edit.end;
        }
        if (cursor < len) {
            out.set(rawBytes.subarray(cursor), writePos);
        }
        return out;
    }

    document.addEventListener('DOMContentLoaded', () => {
        // --- DOM Elements ---
        const uploadPanel = document.getElementById('upload-panel');
        const pdfDropzone = document.getElementById('pdf-dropzone');
        const pdfFileInput = document.getElementById('pdf-file-input');
        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        const configPanel = document.getElementById('config-panel');
        const docFilename = document.getElementById('doc-filename');
        const docMeta = document.getElementById('doc-meta');
        const changeFileBtn = document.getElementById('change-file-btn');

        // Form controls
        const toneRadios = document.querySelectorAll('input[name="tone-mode"]');
        const toneOptionLabels = document.querySelectorAll('.tone-option-label');
        const thresholdSliderGroup = document.getElementById('threshold-slider-group');
        const thresholdSlider = document.getElementById('threshold-slider');
        const thresholdValLabel = document.getElementById('threshold-val-label');
        const resolutionGroup = document.getElementById('resolution-group');
        const resolutionSelect = document.getElementById('resolution-select');
        const grayscaleModeNote = document.getElementById('grayscale-mode-note');
        const pageScopeRadios = document.querySelectorAll('input[name="page-scope"]');
        const customRangeInput = document.getElementById('custom-range-input');
        const convertGrayscaleBtn = document.getElementById('convert-grayscale-btn');

        // Preview Canvases
        const originalPreviewCanvas = document.getElementById('original-preview-canvas');
        const grayscalePreviewCanvas = document.getElementById('grayscale-preview-canvas');
        const monoSingleCanvas = document.getElementById('mono-single-canvas');
        const splitPreviewWrap = document.getElementById('split-preview-wrap');
        const monoPreviewWrap = document.getElementById('mono-preview-wrap');
        const toggleSplitViewBtn = document.getElementById('toggle-split-view-btn');
        const toggleMonoOnlyBtn = document.getElementById('toggle-mono-only-btn');

        // Progress & Result
        const progressPanel = document.getElementById('progress-panel');
        const progressBar = document.getElementById('progress-bar');
        const progressTitle = document.getElementById('progress-title');
        const progressDesc = document.getElementById('progress-desc');
        const resultPanel = document.getElementById('result-panel');
        const resultSummary = document.getElementById('result-summary');
        const resOrigSize = document.getElementById('res-orig-size');
        const resMonoSize = document.getElementById('res-mono-size');
        const downloadGrayscalePdfBtn = document.getElementById('download-grayscale-pdf-btn');
        const grayscaleResetBtn = document.getElementById('grayscale-reset-btn');

        // --- Application State ---
        let originalFile = null;
        let originalArrayBuffer = null;
        let pdfDocProxy = null;
        let totalPages = 1;
        let lastConvertedPdfBytes = null;
        let cachedPage1ImageData = null;

        PDFRender.initPdfJsWorker();

        function showError(msg) {
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function clearError() {
            errorAlert.classList.add('hidden');
            errorMessage.textContent = '';
        }

        errorDismissBtn?.addEventListener('click', clearError);

        // --- Initialize Dropzone ---
        PDFCore.initDropzone({
            dropzoneEl: pdfDropzone,
            inputEl: pdfFileInput,
            accept: '.pdf,application/pdf',
            multiple: false,
            onFilesAdded: async (files) => {
                const validation = PDFCore.validateFiles(files, {
                    acceptExtensions: ['pdf'],
                    maxFiles: 1,
                    maxSizeBytes: 100 * 1024 * 1024,
                });

                if (validation.errors.length > 0) {
                    showError(validation.errors[0]);
                    return;
                }

                await loadPdfDocument(validation.valid[0]);
            },
            onError: (err) => showError(err),
        });

        // --- Document Loader ---
        async function loadPdfDocument(file) {
            clearError();

            try {
                const nextBuffer = await PDFCore.readFileAsArrayBuffer(file);
                const loaded = await PDFRender.loadPreviewDoc(nextBuffer);
                if (pdfDocProxy) {
                    await PDFRender.destroyDoc(pdfDocProxy);
                    pdfDocProxy = null;
                }
                originalFile = file;
                originalArrayBuffer = nextBuffer;
                pdfDocProxy = loaded.pdfProxy;
                totalPages = loaded.numPages;
                lastConvertedPdfBytes = null;

                docFilename.textContent = file.name;
                docMeta.textContent = `${totalPages} page${totalPages === 1 ? '' : 's'} • ${PDFCore.formatBytes(file.size)}`;

                uploadPanel.classList.add('hidden');
                resultPanel.classList.add('hidden');
                configPanel.classList.remove('hidden');

                await renderPage1Original();
                updateGrayscalePreview();

                if (typeof lucide !== 'undefined') lucide.createIcons();
            } catch (err) {
                console.error('Error loading PDF:', err);
                showError(PDFCore.formatPdfError(err));
            }
        }

        // --- Page 1 Rendering & Caching ---
        async function renderPage1Original() {
            if (!pdfDocProxy) return;
            const page = await pdfDocProxy.getPage(1);
            const intrinsicRotation = page.rotate || 0;
            const unscaled = page.getViewport({ scale: 1.0, rotation: intrinsicRotation });
            const scale = Math.min(320 / unscaled.width, 1.5);
            const viewport = page.getViewport({ scale, rotation: intrinsicRotation });

            originalPreviewCanvas.width = Math.floor(viewport.width);
            originalPreviewCanvas.height = Math.floor(viewport.height);

            const ctx = originalPreviewCanvas.getContext('2d', { alpha: false });
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, originalPreviewCanvas.width, originalPreviewCanvas.height);

            await page.render({ canvasContext: ctx, viewport }).promise;
            cachedPage1ImageData = ctx.getImageData(0, 0, originalPreviewCanvas.width, originalPreviewCanvas.height);
        }

        // --- Live Grayscale Pixel Transformation ---
        function applyGrayscaleAlgorithm(srcImageData, toneMode, threshold) {
            const width = srcImageData.width;
            const height = srcImageData.height;
            const srcData = srcImageData.data;

            const outImageData = new ImageData(width, height);
            const dstData = outImageData.data;
            const len = srcData.length;

            for (let i = 0; i < len; i += 4) {
                const lum = 0.299 * srcData[i] + 0.587 * srcData[i + 1] + 0.114 * srcData[i + 2];

                let finalVal = lum;
                if (toneMode === 'contrast') {
                    const t = lum / 255;
                    const s = t < 0.55
                        ? 0.55 * Math.pow(t / 0.55, 1.85)
                        : 1 - 0.45 * Math.pow((1 - t) / 0.45, 2.0);
                    finalVal = Math.max(0, Math.min(255, Math.round(s * 255)));
                } else if (toneMode === 'threshold') {
                    finalVal = lum >= threshold ? 255 : 0;
                } else {
                    finalVal = Math.max(0, Math.min(255, Math.round(lum)));
                }

                dstData[i] = finalVal;
                dstData[i + 1] = finalVal;
                dstData[i + 2] = finalVal;
                dstData[i + 3] = srcData[i + 3];
            }

            return outImageData;
        }

        function updateGrayscalePreview() {
            if (!cachedPage1ImageData) return;

            const selectedTone = document.querySelector('input[name="tone-mode"]:checked')?.value || 'vector';
            const threshold = parseInt(thresholdSlider.value, 10) || 160;
            const previewTone = selectedTone === 'vector' ? 'standard' : selectedTone;

            const transformed = applyGrayscaleAlgorithm(cachedPage1ImageData, previewTone, threshold);

            grayscalePreviewCanvas.width = transformed.width;
            grayscalePreviewCanvas.height = transformed.height;
            grayscalePreviewCanvas.getContext('2d').putImageData(transformed, 0, 0);

            monoSingleCanvas.width = transformed.width;
            monoSingleCanvas.height = transformed.height;
            monoSingleCanvas.getContext('2d').putImageData(transformed, 0, 0);
        }

        function syncToneModeUi(mode) {
            toneOptionLabels.forEach((lbl) => {
                if (lbl.dataset.mode === mode) {
                    lbl.className = 'flex items-start gap-3 p-3 rounded-xl border-2 border-blue-600 bg-blue-50/40 cursor-pointer transition-all tone-option-label';
                } else {
                    lbl.className = 'flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:border-slate-300 bg-white cursor-pointer transition-all tone-option-label';
                }
            });

            if (thresholdSliderGroup) {
                thresholdSliderGroup.classList.toggle('hidden', mode !== 'threshold');
            }
            if (resolutionGroup) {
                resolutionGroup.classList.toggle('hidden', mode === 'vector');
            }
            if (grayscaleModeNote) {
                if (mode === 'vector') {
                    grayscaleModeNote.textContent = 'Smart Vector mode converts color operators and embedded RGB images in place so your text stays sharp, selectable, and compact.';
                } else if (mode === 'threshold') {
                    grayscaleModeNote.textContent = '1-Bit Binary PNG export eliminates gray tones completely and compresses crisp black-and-white scans without 32-bit file bloat.';
                } else {
                    grayscaleModeNote.textContent = 'Flatten mode renders targeted pages into high-resolution monochrome pages for guaranteed visual printer compatibility.';
                }
            }
        }

        toneRadios.forEach((radio) => {
            radio.addEventListener('change', () => {
                syncToneModeUi(radio.value);
                updateGrayscalePreview();
            });
        });

        thresholdSlider?.addEventListener('input', (e) => {
            thresholdValLabel.textContent = e.target.value;
            updateGrayscalePreview();
        });

        toggleSplitViewBtn?.addEventListener('click', () => {
            toggleSplitViewBtn.className = 'px-2.5 py-1 rounded-md font-semibold bg-white text-blue-600 shadow-2xs';
            toggleMonoOnlyBtn.className = 'px-2.5 py-1 rounded-md font-semibold text-slate-600 hover:text-slate-900';
            splitPreviewWrap.classList.remove('hidden');
            monoPreviewWrap.classList.add('hidden');
        });

        toggleMonoOnlyBtn?.addEventListener('click', () => {
            toggleMonoOnlyBtn.className = 'px-2.5 py-1 rounded-md font-semibold bg-white text-blue-600 shadow-2xs';
            toggleSplitViewBtn.className = 'px-2.5 py-1 rounded-md font-semibold text-slate-600 hover:text-slate-900';
            splitPreviewWrap.classList.add('hidden');
            monoPreviewWrap.classList.remove('hidden');
        });

        pageScopeRadios.forEach((radio) => {
            radio.addEventListener('change', () => {
                if (radio.value === 'custom') {
                    customRangeInput.classList.remove('hidden');
                    customRangeInput.focus();
                } else {
                    customRangeInput.classList.add('hidden');
                }
            });
        });

        // --- Smart Vector Stream Helpers ---
        function getStreamFilterInfo(rawStream, doc) {
            const { PDFName, PDFArray, PDFDict } = window.PDFLib;
            const dp = doc.context.lookup(rawStream.dict.get(PDFName.of('DecodeParms')));
            if (dp instanceof PDFDict) {
                const pred = dp.get(PDFName.of('Predictor'))?.asNumber?.() ?? 1;
                if (pred > 1) return { kind: 'unsupported' };
            } else if (dp instanceof PDFArray) {
                for (let idx = 0; idx < dp.size(); idx++) {
                    const entry = doc.context.lookup(dp.get(idx));
                    const pred = entry instanceof PDFDict ? (entry.get(PDFName.of('Predictor'))?.asNumber?.() ?? 1) : 1;
                    if (pred > 1) return { kind: 'unsupported' };
                }
            }

            const filter = doc.context.lookup(rawStream.dict.get(PDFName.of('Filter')));
            if (!filter) return { kind: 'none' };
            if (filter === PDFName.of('FlateDecode')) return { kind: 'flate' };
            if (filter === PDFName.of('DCTDecode')) return { kind: 'dct' };
            if (filter instanceof PDFArray && filter.size() === 1) {
                const f0 = doc.context.lookup(filter.get(0));
                if (f0 === PDFName.of('FlateDecode')) return { kind: 'flate' };
                if (f0 === PDFName.of('DCTDecode')) return { kind: 'dct' };
            }
            return { kind: 'unsupported' };
        }

        async function rewriteContentStreamRef(ref, doc, visitedRefs) {
            const { PDFName, PDFRawStream, PDFNumber, PDFRef } = window.PDFLib;
            if (ref instanceof PDFRef) {
                const key = ref.toString();
                if (visitedRefs.has(key)) return;
                visitedRefs.add(key);
            }
            const stream = doc.context.lookup(ref);
            if (!(stream instanceof PDFRawStream)) return;

            const filterInfo = getStreamFilterInfo(stream, doc);
            if (filterInfo.kind !== 'none' && filterInfo.kind !== 'flate') return;

            const rawBytes = filterInfo.kind === 'flate'
                ? await inflateZlib(stream.contents)
                : stream.contents;
            if (!rawBytes) return;

            const rewritten = rewriteContentStreamToGrayscale(rawBytes);
            if (!rewritten) return;

            const deflated = await deflateZlib(rewritten);
            const newDict = stream.dict.clone(doc.context);
            newDict.delete(PDFName.of('DecodeParms'));

            if (deflated && (filterInfo.kind === 'flate' || deflated.length < rewritten.length)) {
                newDict.set(PDFName.of('Filter'), PDFName.of('FlateDecode'));
                newDict.set(PDFName.of('Length'), PDFNumber.of(deflated.length));
                if (ref instanceof PDFRef) {
                    doc.context.assign(ref, PDFRawStream.of(newDict, deflated));
                }
            } else {
                newDict.delete(PDFName.of('Filter'));
                newDict.set(PDFName.of('Length'), PDFNumber.of(rewritten.length));
                if (ref instanceof PDFRef) {
                    doc.context.assign(ref, PDFRawStream.of(newDict, rewritten));
                }
            }
        }

        function isSafeRgbColorSpace(dict, doc) {
            const { PDFName, PDFArray, PDFRawStream } = window.PDFLib;
            const cs = doc.context.lookup(dict.get(PDFName.of('ColorSpace')));
            if (cs === PDFName.of('DeviceRGB')) return true;
            if (cs instanceof PDFArray && cs.size() >= 1) {
                const head = doc.context.lookup(cs.get(0));
                if (head === PDFName.of('DeviceRGB')) return true;
                if (head === PDFName.of('ICCBased') && cs.size() >= 2) {
                    const prof = doc.context.lookup(cs.get(1));
                    if (prof instanceof PDFRawStream) {
                        const n = doc.context.lookup(prof.dict.get(PDFName.of('N')))?.asNumber?.();
                        return n === 3;
                    }
                }
            }
            return false;
        }

        async function convertImageXObjectGrayscale(imgStream, ref, doc) {
            const { PDFName, PDFRawStream, PDFNumber, PDFBool } = window.PDFLib;
            const dict = imgStream.dict;

            // Skip image masks, alpha SMasks, color-key Masks, custom Decode arrays, or non-8-bit depths
            const isMask = doc.context.lookup(dict.get(PDFName.of('ImageMask')));
            if (isMask === PDFBool.True || isMask === true) return;
            if (dict.get(PDFName.of('SMask')) || dict.get(PDFName.of('Mask')) || dict.get(PDFName.of('Decode'))) return;

            const bpc = doc.context.lookup(dict.get(PDFName.of('BitsPerComponent')))?.asNumber?.() ?? 8;
            if (bpc !== 8) return;

            if (!isSafeRgbColorSpace(dict, doc)) return;

            const w = doc.context.lookup(dict.get(PDFName.of('Width')))?.asNumber?.() || 0;
            const h = doc.context.lookup(dict.get(PDFName.of('Height')))?.asNumber?.() || 0;
            if (w <= 0 || h <= 0) return;

            const filterInfo = getStreamFilterInfo(imgStream, doc);

            if (filterInfo.kind === 'dct') {
                let bmp = null;
                try {
                    const blob = new Blob([imgStream.contents], { type: 'image/jpeg' });
                    bmp = await createImageBitmap(blob);
                    const c = document.createElement('canvas');
                    c.width = bmp.width;
                    c.height = bmp.height;
                    const ctx = c.getContext('2d', { alpha: false });
                    ctx.drawImage(bmp, 0, 0);
                    const imgData = ctx.getImageData(0, 0, c.width, c.height);
                    const d = imgData.data;
                    for (let p = 0; p < d.length; p += 4) {
                        const lum = Math.max(0, Math.min(255, Math.round(0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2])));
                        d[p] = lum;
                        d[p + 1] = lum;
                        d[p + 2] = lum;
                    }
                    ctx.putImageData(imgData, 0, 0);
                    const grayBlob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.88));
                    c.width = 0;
                    c.height = 0;
                    if (!grayBlob) return;

                    const grayBytes = new Uint8Array(await grayBlob.arrayBuffer());
                    const newDict = dict.clone(doc.context);
                    newDict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
                    newDict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
                    newDict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
                    newDict.set(PDFName.of('Width'), PDFNumber.of(bmp.width));
                    newDict.set(PDFName.of('Height'), PDFNumber.of(bmp.height));
                    newDict.set(PDFName.of('Length'), PDFNumber.of(grayBytes.length));
                    newDict.delete(PDFName.of('DecodeParms'));
                    doc.context.assign(ref, PDFRawStream.of(newDict, grayBytes));
                } catch {
                    // Leave image intact if JPEG decoding fails
                } finally {
                    if (bmp) bmp.close();
                }
                return;
            }

            if (filterInfo.kind === 'none' || filterInfo.kind === 'flate') {
                const rawBytes = filterInfo.kind === 'flate'
                    ? await inflateZlib(imgStream.contents)
                    : imgStream.contents;
                if (!rawBytes || rawBytes.length !== w * h * 3) return;

                const grayBytes = new Uint8Array(w * h);
                for (let p = 0, q = 0; p < grayBytes.length; p++, q += 3) {
                    grayBytes[p] = Math.max(0, Math.min(255, Math.round(0.299 * rawBytes[q] + 0.587 * rawBytes[q + 1] + 0.114 * rawBytes[q + 2])));
                }

                const deflated = await deflateZlib(grayBytes);
                const finalBytes = deflated || grayBytes;
                const newDict = dict.clone(doc.context);
                newDict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceGray'));
                newDict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
                newDict.set(PDFName.of('Length'), PDFNumber.of(finalBytes.length));
                newDict.delete(PDFName.of('DecodeParms'));
                if (deflated) {
                    newDict.set(PDFName.of('Filter'), PDFName.of('FlateDecode'));
                } else {
                    newDict.delete(PDFName.of('Filter'));
                }
                doc.context.assign(ref, PDFRawStream.of(newDict, finalBytes));
            }
        }

        async function processResourcesGrayscale(resObj, doc, visitedRefs) {
            const { PDFName, PDFDict, PDFRawStream, PDFRef } = window.PDFLib;
            const resDict = resObj instanceof PDFDict ? resObj : doc.context.lookup(resObj);
            if (!(resDict instanceof PDFDict)) return;

            const xObjects = doc.context.lookup(resDict.get(PDFName.of('XObject')));
            if (xObjects instanceof PDFDict) {
                for (const [, val] of xObjects.entries()) {
                    const refKey = val instanceof PDFRef ? val.toString() : null;
                    if (refKey) {
                        if (visitedRefs.has(refKey)) continue;
                        visitedRefs.add(refKey);
                    }
                    const obj = doc.context.lookup(val);
                    if (!(obj instanceof PDFRawStream)) continue;
                    const subtype = doc.context.lookup(obj.dict.get(PDFName.of('Subtype')));
                    if (subtype === PDFName.of('Form')) {
                        await rewriteContentStreamRef(val, doc, new Set());
                        const nestedRes = obj.dict.get(PDFName.of('Resources'));
                        if (nestedRes) await processResourcesGrayscale(nestedRes, doc, visitedRefs);
                    } else if (subtype === PDFName.of('Image') && val instanceof PDFRef) {
                        await convertImageXObjectGrayscale(obj, val, doc);
                    }
                }
            }

            const patterns = doc.context.lookup(resDict.get(PDFName.of('Pattern')));
            if (patterns instanceof PDFDict) {
                for (const [, pVal] of patterns.entries()) {
                    const pRefKey = pVal instanceof PDFRef ? pVal.toString() : null;
                    if (pRefKey) {
                        if (visitedRefs.has(pRefKey)) continue;
                        visitedRefs.add(pRefKey);
                    }
                    const pObj = doc.context.lookup(pVal);
                    if (pObj instanceof PDFRawStream) {
                        const pType = doc.context.lookup(pObj.dict.get(PDFName.of('PatternType')))?.asNumber?.();
                        if (pType === 1) {
                            await rewriteContentStreamRef(pVal, doc, new Set());
                            const patRes = pObj.dict.get(PDFName.of('Resources'));
                            if (patRes) await processResourcesGrayscale(patRes, doc, visitedRefs);
                        }
                    }
                }
            }
        }

        async function convertDocumentVectorGrayscale(targetPageSet) {
            const { PDFDocument, PDFArray, PDFRef, PDFName } = window.PDFLib;
            const doc = await PDFDocument.load(originalArrayBuffer.slice(0));
            const pages = doc.getPages();
            const visitedRefs = new Set();

            for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
                const pageNum = pageIdx + 1;
                const pct = Math.round(5 + (pageNum / pages.length) * 85);
                progressBar.style.width = `${pct}%`;

                if (!targetPageSet.has(pageNum)) continue;

                progressTitle.textContent = `Converting Page ${pageNum} of ${pages.length}...`;
                progressDesc.textContent = 'Preserving native vector text & rewriting color streams...';

                const page = pages[pageIdx];
                const rawContents = page.node.Contents();
                const resolvedContents = rawContents instanceof PDFRef ? doc.context.lookup(rawContents) : rawContents;

                if (resolvedContents instanceof PDFArray) {
                    for (let idx = 0; idx < resolvedContents.size(); idx++) {
                        await rewriteContentStreamRef(resolvedContents.get(idx), doc, visitedRefs);
                    }
                } else if (rawContents instanceof PDFRef) {
                    await rewriteContentStreamRef(rawContents, doc, visitedRefs);
                }

                const pageRes = page.node.normalizedEntries?.().Resources || page.node.Resources?.();
                if (pageRes) {
                    await processResourcesGrayscale(pageRes, doc, visitedRefs);
                }

                await new Promise((r) => setTimeout(r, 0));
            }

            progressBar.style.width = '95%';
            progressTitle.textContent = 'Packaging PDF...';
            progressDesc.textContent = 'Finalizing vector grayscale PDF...';
            return await doc.save();
        }

        async function convertDocumentFlattenGrayscale(selectedTone, threshold, targetDpi, targetPageSet) {
            const { PDFDocument } = window.PDFLib;
            const sourcePdfDoc = await PDFDocument.load(originalArrayBuffer.slice(0));
            const outPdfDoc = await PDFDocument.create();
            const renderScale = targetDpi / 72.0;

            for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
                const pct = Math.round(5 + (pageNum / totalPages) * 85);
                progressBar.style.width = `${pct}%`;

                if (targetPageSet.has(pageNum)) {
                    progressTitle.textContent = `Converting Page ${pageNum} of ${totalPages}...`;
                    progressDesc.textContent = selectedTone === 'threshold'
                        ? 'Generating compact 1-bit monochrome image...'
                        : `Applying ${selectedTone} monochrome filter at ${targetDpi} DPI...`;

                    const page = await pdfDocProxy.getPage(pageNum);
                    const intrinsicRotation = page.rotate || 0;
                    const uprightPt = page.getViewport({ scale: 1.0, rotation: intrinsicRotation });
                    const viewport = page.getViewport({ scale: renderScale, rotation: intrinsicRotation });

                    const offCanvas = document.createElement('canvas');
                    offCanvas.width = Math.floor(viewport.width);
                    offCanvas.height = Math.floor(viewport.height);

                    const ctx = offCanvas.getContext('2d', { alpha: false });
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, offCanvas.width, offCanvas.height);

                    await page.render({ canvasContext: ctx, viewport }).promise;

                    const srcImgData = ctx.getImageData(0, 0, offCanvas.width, offCanvas.height);
                    const monoImgData = applyGrayscaleAlgorithm(srcImgData, selectedTone, threshold);

                    let embeddedImage;
                    if (selectedTone === 'threshold') {
                        const png1Bit = await encode1BitGrayscalePng(monoImgData);
                        if (png1Bit) {
                            embeddedImage = await outPdfDoc.embedPng(png1Bit);
                        } else {
                            ctx.putImageData(monoImgData, 0, 0);
                            const fallbackBlob = await new Promise((resolve) => offCanvas.toBlob(resolve, 'image/png'));
                            if (!fallbackBlob) {
                                offCanvas.width = 0;
                                offCanvas.height = 0;
                                throw new Error(`Page ${pageNum} exceeded browser canvas resolution limit at ${targetDpi} DPI.`);
                            }
                            embeddedImage = await outPdfDoc.embedPng(await PDFCore.readFileAsArrayBuffer(fallbackBlob));
                        }
                    } else {
                        ctx.putImageData(monoImgData, 0, 0);
                        const jpegBlob = await new Promise((resolve) => offCanvas.toBlob(resolve, 'image/jpeg', 0.88));
                        if (!jpegBlob) {
                            offCanvas.width = 0;
                            offCanvas.height = 0;
                            throw new Error(`Page ${pageNum} exceeded browser canvas resolution limit at ${targetDpi} DPI. Try a lower DPI preset.`);
                        }
                        embeddedImage = await outPdfDoc.embedJpg(await PDFCore.readFileAsArrayBuffer(jpegBlob));
                    }

                    const newPage = outPdfDoc.addPage([uprightPt.width, uprightPt.height]);
                    newPage.drawImage(embeddedImage, {
                        x: 0,
                        y: 0,
                        width: uprightPt.width,
                        height: uprightPt.height,
                    });

                    offCanvas.width = 0;
                    offCanvas.height = 0;
                } else {
                    progressTitle.textContent = `Copying Page ${pageNum} of ${totalPages}...`;
                    const [copiedPage] = await outPdfDoc.copyPages(sourcePdfDoc, [pageNum - 1]);
                    outPdfDoc.addPage(copiedPage);
                }

                await new Promise((r) => setTimeout(r, 0));
            }

            progressBar.style.width = '95%';
            progressTitle.textContent = 'Packaging PDF...';
            progressDesc.textContent = 'Compressing monochrome document streams...';
            return await outPdfDoc.save();
        }

        // --- Sequential Conversion Pipeline ---
        convertGrayscaleBtn?.addEventListener('click', async () => {
            if (!originalArrayBuffer || !pdfDocProxy || !window.PDFLib) return;
            clearError();

            const selectedTone = document.querySelector('input[name="tone-mode"]:checked')?.value || 'vector';
            const threshold = parseInt(thresholdSlider.value, 10) || 160;
            const targetDpi = parseInt(resolutionSelect.value, 10) || 150;
            const pageScope = document.querySelector('input[name="page-scope"]:checked')?.value || 'all';

            let targetPages = [];
            if (pageScope === 'all') {
                for (let i = 1; i <= totalPages; i++) targetPages.push(i);
            } else {
                const parsed = PDFRender.parsePageRanges(customRangeInput.value, totalPages);
                if (!parsed.valid) {
                    showError(parsed.error || 'Please enter a valid page range.');
                    return;
                }
                targetPages = parsed.flatPages;
            }

            const targetPageSet = new Set(targetPages);

            progressPanel.classList.remove('hidden');
            resultPanel.classList.add('hidden');
            progressBar.style.width = '5%';
            progressTitle.textContent = 'Preparing Conversion...';
            progressDesc.textContent = selectedTone === 'vector'
                ? `Converting ${targetPages.length} of ${totalPages} pages in vector grayscale mode...`
                : `Rasterizing and converting ${targetPages.length} of ${totalPages} pages at ${targetDpi} DPI...`;
            convertGrayscaleBtn.disabled = true;

            try {
                lastConvertedPdfBytes = selectedTone === 'vector'
                    ? await convertDocumentVectorGrayscale(targetPageSet)
                    : await convertDocumentFlattenGrayscale(selectedTone, threshold, targetDpi, targetPageSet);

                progressBar.style.width = '100%';
                progressPanel.classList.add('hidden');
                resultPanel.classList.remove('hidden');

                if (resultSummary) {
                    resultSummary.textContent = selectedTone === 'vector'
                        ? 'Native selectable text and vector graphics preserved in crisp grayscale.'
                        : selectedTone === 'threshold'
                            ? 'Converted using compact 1-bit pure black-and-white encoding.'
                            : 'Your printer-ready monochrome document is ready.';
                }
                resOrigSize.textContent = PDFCore.formatBytes(originalFile.size);
                resMonoSize.textContent = PDFCore.formatBytes(lastConvertedPdfBytes.byteLength);

                if (typeof lucide !== 'undefined') lucide.createIcons();
            } catch (err) {
                console.error('Grayscale conversion error:', err);
                progressPanel.classList.add('hidden');
                showError('Failed to convert PDF: ' + err.message);
            } finally {
                convertGrayscaleBtn.disabled = false;
            }
        });

        // Download Converted Document
        downloadGrayscalePdfBtn?.addEventListener('click', () => {
            if (!lastConvertedPdfBytes || !originalFile) return;
            const originalBase = originalFile.name.replace(/\.[^/.]+$/, '');
            const exportName = `${originalBase}-grayscale.pdf`;
            PDFCore.downloadBlob(lastConvertedPdfBytes, exportName, 'application/pdf');
        });

        // Reset
        changeFileBtn?.addEventListener('click', resetAll);
        grayscaleResetBtn?.addEventListener('click', resetAll);

        async function resetAll() {
            if (pdfDocProxy) {
                await PDFRender.destroyDoc(pdfDocProxy);
                pdfDocProxy = null;
            }
            originalFile = null;
            originalArrayBuffer = null;
            cachedPage1ImageData = null;
            lastConvertedPdfBytes = null;
            if (pdfFileInput) pdfFileInput.value = '';
            const vectorRadio = document.getElementById('tone-vector');
            if (vectorRadio) {
                vectorRadio.checked = true;
                syncToneModeUi('vector');
            }
            const scopeAllRadio = document.getElementById('scope-all');
            if (scopeAllRadio) scopeAllRadio.checked = true;
            if (customRangeInput) {
                customRangeInput.value = '';
                customRangeInput.classList.add('hidden');
            }
            [originalPreviewCanvas, grayscalePreviewCanvas, monoSingleCanvas].forEach((c) => {
                if (c) { c.width = 0; c.height = 0; }
            });
            configPanel.classList.add('hidden');
            resultPanel.classList.add('hidden');
            progressPanel.classList.add('hidden');
            uploadPanel.classList.remove('hidden');
        }
    });
})(window, document);
