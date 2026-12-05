/**
 * NoPayPDF - Compress PDF Controller
 * Smart Hybrid (Vector-Preserving Image Downsampling + QPDF Optimization),
 * Lossless QPDF, and Flatten Visual Re-encoding
 * 100% Client-Side Processing
 */

(function () {
    'use strict';

    // DOM Elements
    const dropzone = document.getElementById('compress-dropzone');
    const fileInput = document.getElementById('compress-file-input');
    const workspace = document.getElementById('compress-workspace');
    const fileNameLabel = document.getElementById('file-name-label');
    const fileMetaLabel = document.getElementById('file-meta-label');
    const changeFileBtn = document.getElementById('change-file-btn');
    const presetCards = document.querySelectorAll('.preset-card');
    const hybridOptionsPanel = document.getElementById('hybrid-options-panel');
    const hybridQualitySlider = document.getElementById('hybrid-quality-slider');
    const hybridQualityVal = document.getElementById('hybrid-quality-val');
    const hybridDpiSelect = document.getElementById('hybrid-dpi-select');
    const hybridGrayscaleChk = document.getElementById('hybrid-grayscale-chk');
    const visualNotice = document.getElementById('visual-compression-notice');
    const submitBtn = document.getElementById('compress-submit-btn');
    const progressContainer = document.getElementById('compress-progress-container');
    const resultView = document.getElementById('result-view');
    const resultSummary = document.getElementById('result-summary');
    const metricOriginal = document.getElementById('metric-original-size');
    const metricCompressed = document.getElementById('metric-compressed-size');
    const metricReduction = document.getElementById('metric-reduction-percent');
    const noSavingsGuard = document.getElementById('no-savings-guard');
    const downloadBtn = document.getElementById('download-compressed-btn');
    const downloadOriginalBtn = document.getElementById('download-original-btn');
    const resetBtn = document.getElementById('compress-reset-btn');
    const errorAlert = document.getElementById('error-alert');
    const errorMessage = document.getElementById('error-message');
    const errorDismissBtn = document.getElementById('error-dismiss-btn');

    // State
    const progress = PDFCore.createProgress(progressContainer);
    let currentFile = null;
    let currentBuffer = null;
    let currentPdfDoc = null;
    let totalPages = 0;
    let compressedBlob = null;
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

    if (errorDismissBtn) {
        errorDismissBtn.addEventListener('click', clearError);
    }

    if (hybridQualitySlider && hybridQualityVal) {
        hybridQualitySlider.addEventListener('input', () => {
            hybridQualityVal.textContent = `${hybridQualitySlider.value}%`;
        });
    }

    function syncPresetUI() {
        const selected = document.querySelector('input[name="compression-preset"]:checked')?.value || 'hybrid';

        presetCards.forEach((card) => {
            const radio = card.querySelector('input[type="radio"]');
            if (radio && radio.checked) {
                card.classList.add('border-blue-600', 'bg-blue-50/30');
                card.classList.remove('border-slate-200', 'bg-slate-50/50');
            } else {
                card.classList.remove('border-blue-600', 'bg-blue-50/30');
                card.classList.add('border-slate-200', 'bg-slate-50/50');
            }
        });

        if (hybridOptionsPanel) {
            hybridOptionsPanel.classList.toggle('hidden', selected !== 'hybrid');
        }
        if (visualNotice) {
            const isFlatten = selected === 'balanced' || selected === 'strong' || selected === 'extreme';
            visualNotice.classList.toggle('hidden', !isFlatten);
        }
    }

    if (workspace) {
        workspace.addEventListener('change', (e) => {
            if (e.target && e.target.matches('input[name="compression-preset"]')) {
                syncPresetUI();
            }
        });
    }
    syncPresetUI();

    async function loadPdfFile(file) {
        clearError();
        if (resultView) resultView.classList.add('hidden');
        const seq = ++loadSeq;
        let nextPreview = null;

        try {
            submitBtn.disabled = true;
            progress.start('Reading PDF document...');

            const nextBuffer = await PDFCore.readFileAsArrayBuffer(file);
            nextPreview = await PDFRender.loadPreviewDoc(nextBuffer);

            if (seq !== loadSeq) {
                await PDFRender.destroyDoc(nextPreview.pdfDoc);
                return;
            }

            if (currentPdfDoc) {
                await PDFRender.destroyDoc(currentPdfDoc);
                currentPdfDoc = null;
            }

            currentFile = file;
            currentBuffer = nextBuffer;
            currentPdfDoc = nextPreview.pdfDoc;
            totalPages = nextPreview.pageCount;
            compressedBlob = null;
            nextPreview = null;

            fileNameLabel.textContent = file.name;
            fileMetaLabel.textContent = `${PDFCore.formatBytes(file.size)} • ${totalPages} page${totalPages === 1 ? '' : 's'}`;

            dropzone.classList.add('hidden');
            workspace.classList.remove('hidden');
            progress.reset();
            submitBtn.disabled = false;
        } catch (err) {
            if (nextPreview?.pdfDoc) {
                await PDFRender.destroyDoc(nextPreview.pdfDoc);
            }
            console.error('File load error:', err);
            showError('Unable to open this PDF document: ' + (err.message || String(err)));
            progress.reset();
            submitBtn.disabled = !currentBuffer;
        }
    }

    PDFCore.initDropzone({
        dropzoneEl: dropzone,
        inputEl: fileInput,
        multiple: false,
        onFilesAdded: (files) => {
            const file = files[0];
            if (file) loadPdfFile(file);
        },
        onError: (errs) => {
            showError(errs.join(' '));
        },
    });

    if (changeFileBtn) {
        changeFileBtn.addEventListener('click', () => {
            if (fileInput) {
                fileInput.value = '';
                fileInput.click();
            }
        });
    }

    // ----------------------------------------------------
    // SMART HYBRID HELPERS
    // ----------------------------------------------------
    async function inflateDeflateBytes(bytes) {
        if (typeof DecompressionStream !== 'function') return null;
        for (const algo of ['deflate', 'deflate-raw']) {
            try {
                const ds = new DecompressionStream(algo);
                const writer = ds.writable.getWriter();
                writer.write(bytes);
                writer.close();
                const ab = await new Response(ds.readable).arrayBuffer();
                return new Uint8Array(ab);
            } catch (_) {
                // try next deflate framing
            }
        }
        return null;
    }

    async function decodeJpegBitmap(jpegBytes) {
        const blob = new Blob([jpegBytes], { type: 'image/jpeg' });
        if ('createImageBitmap' in window) {
            try {
                return await createImageBitmap(blob);
            } catch (_) {
                // fallback to Image element
            }
        }
        const url = URL.createObjectURL(blob);
        try {
            return await new Promise((resolve, reject) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => reject(new Error('JPEG decode failed'));
                img.src = url;
            });
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    function pdfNum(val) {
        if (val === undefined || val === null) return null;
        if (typeof val.asNumber === 'function') return val.asNumber();
        const n = Number(val);
        return Number.isFinite(n) ? n : null;
    }

    function collectPageImageInches(pdfDoc) {
        const { PDFName, PDFDict, PDFRef, PDFRawStream } = window.PDFLib;
        const targets = new Map();
        const pageCount = pdfDoc.getPageCount();

        const walkResources = (resObj, maxWIn, maxHIn, visitedForms) => {
            const res = pdfDoc.context.lookup(resObj);
            if (!(res instanceof PDFDict)) return;
            const xobjs = pdfDoc.context.lookup(res.get(PDFName.of('XObject')));
            if (!(xobjs instanceof PDFDict)) return;

            for (const [, rawVal] of xobjs.entries()) {
                if (!(rawVal instanceof PDFRef)) continue;
                const refKey = rawVal.toString();
                const obj = pdfDoc.context.lookup(rawVal);
                if (!(obj instanceof PDFRawStream)) continue;

                const subtype = obj.dict.get(PDFName.of('Subtype'));
                if (subtype === PDFName.of('Image')) {
                    const prev = targets.get(refKey);
                    if (!prev) {
                        targets.set(refKey, { maxWIn, maxHIn });
                    } else {
                        prev.maxWIn = Math.max(prev.maxWIn, maxWIn);
                        prev.maxHIn = Math.max(prev.maxHIn, maxHIn);
                    }
                } else if (subtype === PDFName.of('Form') && !visitedForms.has(refKey)) {
                    visitedForms.add(refKey);
                    const formRes = obj.dict.get(PDFName.of('Resources'));
                    if (formRes) walkResources(formRes, maxWIn, maxHIn, visitedForms);
                }
            }
        };

        for (let i = 0; i < pageCount; i++) {
            const page = pdfDoc.getPage(i);
            const box = PDFRender.getEffectivePageBox(page);
            const maxWIn = Math.max(1, box.visualWidth / 72);
            const maxHIn = Math.max(1, box.visualHeight / 72);
            const res = page.node.get(PDFName.of('Resources'));
            if (res) walkResources(res, maxWIn, maxHIn, new Set());
        }
        return targets;
    }

    function resolveSafeImageChannels(pdfDoc, csRaw) {
        const { PDFName, PDFArray, PDFStream } = window.PDFLib;
        if (!csRaw) return null;
        const cs = pdfDoc.context.lookup(csRaw);
        if (cs === PDFName.of('DeviceRGB')) return 3;
        if (cs === PDFName.of('DeviceGray')) return 1;
        if (cs === PDFName.of('DeviceCMYK') || cs === PDFName.of('Indexed')) return null;

        if (cs instanceof PDFArray && cs.size() > 0) {
            const kind = pdfDoc.context.lookup(cs.get(0));
            if (kind === PDFName.of('Indexed') || kind === PDFName.of('DeviceCMYK')
                || kind === PDFName.of('Separation') || kind === PDFName.of('DeviceN')) {
                return null;
            }
            if (kind === PDFName.of('ICCBased') && cs.size() >= 2) {
                const profile = pdfDoc.context.lookup(cs.get(1));
                if (profile && (profile instanceof PDFStream || profile.dict)) {
                    const n = pdfNum(profile.dict.get(PDFName.of('N')));
                    if (n === 3 || n === 1) return n;
                }
            }
        }
        return null;
    }

    function getSingleStreamFilter(pdfDoc, filterRaw) {
        const { PDFArray, PDFName } = window.PDFLib;
        if (!filterRaw) return null;
        const f = pdfDoc.context.lookup(filterRaw);
        if (f instanceof PDFName) return f;
        if (f instanceof PDFArray) {
            if (f.size() === 0) return null;
            if (f.size() === 1) return pdfDoc.context.lookup(f.get(0));
            return Symbol('unsupported-chain');
        }
        return Symbol('unknown-filter');
    }

    async function compressHybrid(buffer, qualityPct, maxDpi, toGrayscale) {
        const { PDFDocument, PDFName, PDFRawStream, PDFNumber } = window.PDFLib;
        progress.update(10, 'Inspecting embedded images...');

        const pdfDoc = await PDFDocument.load(buffer.slice(0));
        const placementInches = collectPageImageInches(pdfDoc);
        const candidates = [];

        for (const [ref, obj] of pdfDoc.context.enumerateIndirectObjects()) {
            if (!(obj instanceof PDFRawStream)) continue;
            const dict = obj.dict;
            if (dict.get(PDFName.of('Subtype')) !== PDFName.of('Image')) continue;

            // Skip masks, SMasks, ImageMasks, non-8-bit components, CMYK & Indexed color spaces cleanly
            if (dict.has(PDFName.of('SMask')) || dict.has(PDFName.of('Mask'))) continue;
            const imgMask = dict.get(PDFName.of('ImageMask'));
            if (imgMask && String(imgMask) === 'true') continue;

            const bpc = pdfNum(pdfDoc.context.lookup(dict.get(PDFName.of('BitsPerComponent'))));
            if (bpc !== 8) continue;

            const channels = resolveSafeImageChannels(pdfDoc, dict.get(PDFName.of('ColorSpace')));
            if (channels !== 1 && channels !== 3) continue;

            const filterName = getSingleStreamFilter(pdfDoc, dict.get(PDFName.of('Filter')));
            const isDct = filterName === PDFName.of('DCTDecode');
            const isFlate = filterName === PDFName.of('FlateDecode');
            const isRaw = filterName === null;
            if (!isDct && !isFlate && !isRaw) continue;

            if (isFlate && dict.has(PDFName.of('DecodeParms'))) {
                const dp = pdfDoc.context.lookup(dict.get(PDFName.of('DecodeParms')));
                const pred = dp && typeof dp.get === 'function' ? pdfNum(dp.get(PDFName.of('Predictor'))) : 0;
                if (pred && pred > 1) continue;
            }

            const width = pdfNum(pdfDoc.context.lookup(dict.get(PDFName.of('Width'))));
            const height = pdfNum(pdfDoc.context.lookup(dict.get(PDFName.of('Height'))));
            if (!width || !height || width < 32 || height < 32) continue;

            candidates.push({ refKey: ref.toString(), stream: obj, dict, width, height, channels, isDct, isFlate });
        }

        let modifiedCount = 0;
        const qVal = Math.max(0.5, Math.min(0.9, qualityPct / 100));

        for (let idx = 0; idx < candidates.length; idx++) {
            const c = candidates[idx];
            progress.update(
                15 + Math.round((idx / Math.max(1, candidates.length)) * 50),
                `Optimizing embedded image ${idx + 1} of ${candidates.length}...`
            );

            try {
                const origBytes = c.stream.contents;
                if (!origBytes || origBytes.length < 4096) continue;

                const dimsIn = placementInches.get(c.refKey) || { maxWIn: 8.5, maxHIn: 11 };
                const maxPxW = Math.max(64, Math.round(dimsIn.maxWIn * maxDpi));
                const maxPxH = Math.max(64, Math.round(dimsIn.maxHIn * maxDpi));
                const downscale = Math.min(1, maxPxW / c.width, maxPxH / c.height);
                const outW = Math.max(1, Math.round(c.width * downscale));
                const outH = Math.max(1, Math.round(c.height * downscale));

                const outCanvas = document.createElement('canvas');
                outCanvas.width = outW;
                outCanvas.height = outH;
                const ctx = outCanvas.getContext('2d', { alpha: false });
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, outW, outH);

                if (c.isDct) {
                    const bmp = await decodeJpegBitmap(origBytes);
                    ctx.drawImage(bmp, 0, 0, outW, outH);
                    if (bmp && typeof bmp.close === 'function') bmp.close();
                } else {
                    const rawPixels = c.isFlate ? await inflateDeflateBytes(origBytes) : origBytes;
                    if (!rawPixels || rawPixels.length < c.width * c.height * c.channels) {
                        outCanvas.width = 0;
                        outCanvas.height = 0;
                        continue;
                    }
                    const srcCanvas = document.createElement('canvas');
                    srcCanvas.width = c.width;
                    srcCanvas.height = c.height;
                    const srcCtx = srcCanvas.getContext('2d', { alpha: false });
                    const imgData = srcCtx.createImageData(c.width, c.height);
                    const rgba = imgData.data;
                    const pxCount = c.width * c.height;
                    if (c.channels === 3) {
                        for (let p = 0, s = 0, d = 0; p < pxCount; p++, s += 3, d += 4) {
                            rgba[d] = rawPixels[s];
                            rgba[d + 1] = rawPixels[s + 1];
                            rgba[d + 2] = rawPixels[s + 2];
                            rgba[d + 3] = 255;
                        }
                    } else {
                        for (let p = 0, d = 0; p < pxCount; p++, d += 4) {
                            const g = rawPixels[p];
                            rgba[d] = g;
                            rgba[d + 1] = g;
                            rgba[d + 2] = g;
                            rgba[d + 3] = 255;
                        }
                    }
                    srcCtx.putImageData(imgData, 0, 0);
                    ctx.drawImage(srcCanvas, 0, 0, outW, outH);
                    srcCanvas.width = 0;
                    srcCanvas.height = 0;
                }

                if (toGrayscale) {
                    const imgData = ctx.getImageData(0, 0, outW, outH);
                    const d = imgData.data;
                    for (let i = 0; i < d.length; i += 4) {
                        const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
                        d[i] = lum;
                        d[i + 1] = lum;
                        d[i + 2] = lum;
                    }
                    ctx.putImageData(imgData, 0, 0);
                }

                const jpegBlob = await new Promise((res) => outCanvas.toBlob(res, 'image/jpeg', qVal));
                outCanvas.width = 0;
                outCanvas.height = 0;
                if (!jpegBlob) continue;

                const newBytes = new Uint8Array(await jpegBlob.arrayBuffer());
                if (newBytes.length > 0 && newBytes.length < origBytes.length) {
                    c.stream.contents = newBytes;
                    c.dict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
                    c.dict.set(PDFName.of('Width'), PDFNumber.of(outW));
                    c.dict.set(PDFName.of('Height'), PDFNumber.of(outH));
                    c.dict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
                    c.dict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
                    c.dict.delete(PDFName.of('DecodeParms'));
                    c.dict.delete(PDFName.of('Decode'));
                    c.dict.set(PDFName.of('Length'), PDFNumber.of(newBytes.length));
                    modifiedCount++;
                }
            } catch (_) {
                // Leave exotic/damaged image stream untouched
            }
        }

        const pass1Bytes = modifiedCount > 0 ? await pdfDoc.save({ useObjectStreams: false }) : buffer;
        progress.update(72, 'Running QPDF structural stream optimization...');
        const qpdfRes = await QPDFClient.optimizeLossless(pass1Bytes);
        progress.update(95, 'Finalizing Smart Hybrid PDF...');
        return new Blob([qpdfRes.outputBytes], { type: 'application/pdf' });
    }

    async function compressLossless(buffer) {
        progress.update(20, 'Initializing WebAssembly engine...');
        const result = await QPDFClient.optimizeLossless(buffer);
        progress.update(90, 'Finalizing lossless output...');
        return new Blob([result.outputBytes], { type: 'application/pdf' });
    }

    async function compressVisual(buffer, scale, quality) {
        const { PDFDocument } = window.PDFLib;
        const outPdf = await PDFDocument.create();

        const preview = await PDFRender.loadPreviewDoc(buffer);
        const pdfJsDoc = preview.pdfDoc;
        const count = preview.pageCount;

        try {
            for (let pageNum = 1; pageNum <= count; pageNum++) {
                const pct = Math.round(15 + ((pageNum - 1) / count) * 75);
                progress.update(pct, `Optimizing page ${pageNum} of ${count}...`);

                const page = await pdfJsDoc.getPage(pageNum);
                const viewport = page.getViewport({ scale });

                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.floor(viewport.width));
                canvas.height = Math.max(1, Math.floor(viewport.height));
                const ctx = canvas.getContext('2d', { alpha: false });

                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, canvas.width, canvas.height);

                await page.render({ canvasContext: ctx, viewport }).promise;

                const jpegDataUrl = canvas.toDataURL('image/jpeg', quality);
                canvas.width = 0;
                canvas.height = 0;

                const unscaledViewport = page.getViewport({ scale: 1.0 });
                const embeddedImage = await outPdf.embedJpg(jpegDataUrl);
                const newPage = outPdf.addPage([unscaledViewport.width, unscaledViewport.height]);
                newPage.drawImage(embeddedImage, {
                    x: 0,
                    y: 0,
                    width: unscaledViewport.width,
                    height: unscaledViewport.height,
                });

                await new Promise((resolve) => setTimeout(resolve, 0));
            }
        } finally {
            await PDFRender.destroyDoc(pdfJsDoc);
        }

        progress.update(95, 'Assembling compressed document...');
        const pdfBytes = await outPdf.save();
        return new Blob([pdfBytes], { type: 'application/pdf' });
    }

    if (submitBtn) {
        submitBtn.addEventListener('click', async () => {
            if (!currentBuffer || !currentFile) {
                showError('Please upload a PDF file first.');
                return;
            }

            clearError();
            if (resultView) resultView.classList.add('hidden');
            if (noSavingsGuard) noSavingsGuard.classList.add('hidden');

            const selectedPreset = document.querySelector('input[name="compression-preset"]:checked')?.value || 'hybrid';

            try {
                submitBtn.disabled = true;
                submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
                progress.start('Starting compression...');

                let resultBlob;
                if (selectedPreset === 'hybrid') {
                    const q = parseInt(hybridQualitySlider?.value || '72', 10);
                    const dpi = parseInt(hybridDpiSelect?.value || '144', 10);
                    const gray = Boolean(hybridGrayscaleChk && hybridGrayscaleChk.checked);
                    resultBlob = await compressHybrid(currentBuffer, q, dpi, gray);
                } else if (selectedPreset === 'lossless') {
                    resultBlob = await compressLossless(currentBuffer);
                } else if (selectedPreset === 'balanced') {
                    resultBlob = await compressVisual(currentBuffer, 1.5, 0.72);
                } else if (selectedPreset === 'strong') {
                    resultBlob = await compressVisual(currentBuffer, 1.25, 0.55);
                } else if (selectedPreset === 'extreme') {
                    resultBlob = await compressVisual(currentBuffer, 1.0, 0.40);
                } else {
                    resultBlob = await compressHybrid(currentBuffer, 72, 144, false);
                }

                compressedBlob = resultBlob;
                progress.complete('Compression complete!');

                const originalSize = currentFile.size;
                const newSize = resultBlob.size;
                const savedBytes = originalSize - newSize;
                const savedPct = Math.round((savedBytes / originalSize) * 100);

                if (metricOriginal) metricOriginal.textContent = PDFCore.formatBytes(originalSize);
                if (metricCompressed) metricCompressed.textContent = PDFCore.formatBytes(newSize);

                if (savedBytes > 0) {
                    if (metricReduction) metricReduction.textContent = `-${savedPct}%`;
                    if (resultSummary) {
                        resultSummary.textContent = `File reduced from ${PDFCore.formatBytes(originalSize)} to ${PDFCore.formatBytes(newSize)} (saved ${savedPct}%).`;
                    }
                } else {
                    if (metricReduction) metricReduction.textContent = `0%`;
                    if (noSavingsGuard) noSavingsGuard.classList.remove('hidden');
                    if (resultSummary) {
                        resultSummary.textContent = `Document processed (${PDFCore.formatBytes(newSize)}). This file was already compressed.`;
                    }
                }

                if (resultView) {
                    resultView.classList.remove('hidden');
                    resultView.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            } catch (err) {
                console.error('Compression error:', err);
                showError(err.message || 'An error occurred during compression.');
                progress.reset();
            } finally {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
            }
        });
    }

    if (downloadBtn) {
        downloadBtn.addEventListener('click', () => {
            if (!compressedBlob || !currentFile) return;
            const originalName = currentFile.name.replace(/\.[^/.]+$/, '');
            const downloadName = `${originalName}-compressed.pdf`;
            PDFCore.downloadBlob(compressedBlob, downloadName, 'application/pdf');
        });
    }

    if (downloadOriginalBtn) {
        downloadOriginalBtn.addEventListener('click', () => {
            if (!currentBuffer || !currentFile) return;
            const downloadName = PDFCore.sanitizeFilename(currentFile.name, 'pdf', { preserveCase: true });
            PDFCore.downloadBlob(new Blob([currentBuffer], { type: 'application/pdf' }), downloadName, 'application/pdf');
        });
    }

    if (resetBtn) {
        resetBtn.addEventListener('click', async () => {
            ++loadSeq;
            currentFile = null;
            currentBuffer = null;
            compressedBlob = null;
            totalPages = 0;
            if (currentPdfDoc) {
                await PDFRender.destroyDoc(currentPdfDoc);
                currentPdfDoc = null;
            }
            if (fileInput) fileInput.value = '';

            const defaultPreset = document.querySelector('input[name="compression-preset"][value="hybrid"]');
            if (defaultPreset) defaultPreset.checked = true;
            if (hybridQualitySlider) hybridQualitySlider.value = '72';
            if (hybridQualityVal) hybridQualityVal.textContent = '72%';
            if (hybridDpiSelect) hybridDpiSelect.value = '144';
            if (hybridGrayscaleChk) hybridGrayscaleChk.checked = false;
            syncPresetUI();

            clearError();
            progress.reset();

            if (noSavingsGuard) noSavingsGuard.classList.add('hidden');
            if (resultView) resultView.classList.add('hidden');
            if (workspace) workspace.classList.add('hidden');
            if (dropzone) dropzone.classList.remove('hidden');
        });
    }
})();
