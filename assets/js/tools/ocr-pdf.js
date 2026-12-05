/**
 * NoPayPDF - OCR PDF Controller
 * Client-side optical character recognition via Tesseract.js (v5.1.1) WebAssembly engine.
 * Supports 62 languages, live searchable filtering, per-page preview/quick OCR,
 * and Unicode-capable invisible PDF text overlay via fontkit + Liberation Sans.
 * Permissive MIT/Apache 2.0 implementation.
 */

(function (window, document) {
    'use strict';

    document.addEventListener('DOMContentLoaded', () => {
        // --- DOM Elements ---
        const uploadPanel = document.getElementById('upload-panel');
        const pdfDropzone = document.getElementById('pdf-dropzone');
        const pdfFileInput = document.getElementById('pdf-file-input');
        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        const ocrConfigPanel = document.getElementById('ocr-config-panel');
        const docFilename = document.getElementById('doc-filename');
        const docMeta = document.getElementById('doc-meta');
        const ocrChangeFileBtn = document.getElementById('ocr-change-file-btn');
        const longDocTip = document.getElementById('long-doc-tip');
        const longDocPageCount = document.getElementById('long-doc-page-count');

        // Preview & Quick Action
        const ocrPreviewCanvas = document.getElementById('ocr-preview-canvas');
        const ocrPrevPageBtn = document.getElementById('ocr-prev-page-btn');
        const ocrNextPageBtn = document.getElementById('ocr-next-page-btn');
        const ocrPreviewPageLabel = document.getElementById('ocr-preview-page-label');
        const ocrQuickPageBtn = document.getElementById('ocr-quick-page-btn');

        // Settings
        const ocrLangSearch = document.getElementById('ocr-lang-search');
        const ocrLanguageSelect = document.getElementById('ocr-language-select');
        const ocrLangCountHint = document.getElementById('ocr-lang-count-hint');
        const ocrDpiSelect = document.getElementById('ocr-dpi-select');
        const ocrScopeRadios = document.querySelectorAll('input[name="ocr-scope"]');
        const ocrCustomRangeInput = document.getElementById('ocr-custom-range-input');
        const ocrExportPdfChk = document.getElementById('ocr-export-pdf-chk');
        const ocrExportTxtChk = document.getElementById('ocr-export-txt-chk');
        const startOcrBtn = document.getElementById('start-ocr-btn');

        // Progress
        const ocrProgressPanel = document.getElementById('ocr-progress-panel');
        const ocrProgressBar = document.getElementById('ocr-progress-bar');
        const ocrProgressTitle = document.getElementById('ocr-progress-title');
        const ocrProgressDesc = document.getElementById('ocr-progress-desc');
        const cancelOcrBtn = document.getElementById('cancel-ocr-btn');

        // Results
        const ocrResultPanel = document.getElementById('ocr-result-panel');
        const ocrResultSummary = document.getElementById('ocr-result-summary');
        const nonLatinNotice = document.getElementById('non-latin-notice');
        const extractedTextArea = document.getElementById('extracted-text-area');
        const copyTextBtn = document.getElementById('copy-text-btn');
        const copyBtnText = document.getElementById('copy-btn-text');
        const downloadSearchablePdfBtn = document.getElementById('download-searchable-pdf-btn');
        const downloadTextBtn = document.getElementById('download-text-btn');
        const ocrResetBtn = document.getElementById('ocr-reset-btn');

        // --- Application State ---
        let originalFile = null;
        let originalArrayBuffer = null;
        let pdfDocProxy = null;
        let totalPages = 1;
        let currentPreviewPage = 1;
        let renderSeq = 0;

        let activeWorker = null;
        let isCancelled = false;

        let lastSearchablePdfBytes = null;
        let lastFullExtractedText = '';
        let liberationFontBytes = null;

        // Snapshot initial 62 language options for live search filtering
        const allLanguageOptions = ocrLanguageSelect
            ? Array.from(ocrLanguageSelect.options).map((opt) => ({
                value: opt.value,
                label: opt.textContent,
            }))
            : [];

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

        // --- Searchable Language Filter ---
        function applyLanguageFilter(queryText) {
            if (!ocrLanguageSelect) return;
            const q = (queryText || '').trim().toLowerCase();
            const currentVal = ocrLanguageSelect.value;
            const matches = !q
                ? allLanguageOptions
                : allLanguageOptions.filter(
                    (o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)
                );

            ocrLanguageSelect.replaceChildren();
            if (matches.length === 0) {
                const emptyOpt = document.createElement('option');
                emptyOpt.value = '';
                emptyOpt.disabled = true;
                emptyOpt.selected = true;
                emptyOpt.textContent = 'No matching languages found';
                ocrLanguageSelect.appendChild(emptyOpt);
                if (ocrLangCountHint) {
                    ocrLangCountHint.textContent = '0 matches — clear search filter to browse all languages.';
                }
                return;
            }

            const fragment = document.createDocumentFragment();
            for (const item of matches) {
                const opt = document.createElement('option');
                opt.value = item.value;
                opt.textContent = item.label;
                fragment.appendChild(opt);
            }
            ocrLanguageSelect.appendChild(fragment);

            if (matches.some((m) => m.value === currentVal)) {
                ocrLanguageSelect.value = currentVal;
            } else {
                ocrLanguageSelect.value = matches[0].value;
            }

            if (ocrLangCountHint) {
                ocrLangCountHint.textContent = q
                    ? `Showing ${matches.length} of ${allLanguageOptions.length} matching language models.`
                    : `Showing all ${allLanguageOptions.length} neural LSTM language models (loaded locally).`;
            }
        }

        ocrLangSearch?.addEventListener('input', (e) => {
            applyLanguageFilter(e.target.value);
        });

        // --- Preview Renderer ---
        async function renderPreviewPage(pageNum) {
            if (!pdfDocProxy || !ocrPreviewCanvas) return;
            const seq = ++renderSeq;
            const clamped = Math.max(1, Math.min(totalPages, pageNum));
            currentPreviewPage = clamped;

            if (ocrPreviewPageLabel) {
                ocrPreviewPageLabel.textContent = `${clamped} / ${totalPages}`;
            }
            if (ocrPrevPageBtn) ocrPrevPageBtn.disabled = clamped <= 1;
            if (ocrNextPageBtn) ocrNextPageBtn.disabled = clamped >= totalPages;

            try {
                const page = await pdfDocProxy.getPage(clamped);
                if (seq !== renderSeq) return;
                const intrinsicRotation = page.rotate || 0;
                const baseVp = page.getViewport({ scale: 1.0, rotation: intrinsicRotation });
                const scale = Math.min(340 / Math.max(1, baseVp.width), 1.4);
                const viewport = page.getViewport({ scale, rotation: intrinsicRotation });

                ocrPreviewCanvas.width = Math.floor(viewport.width);
                ocrPreviewCanvas.height = Math.floor(viewport.height);

                const ctx = ocrPreviewCanvas.getContext('2d', { alpha: false });
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, ocrPreviewCanvas.width, ocrPreviewCanvas.height);

                await page.render({ canvasContext: ctx, viewport }).promise;
            } catch (err) {
                if (seq === renderSeq) {
                    console.warn('OCR preview render warning:', err);
                }
            }
        }

        ocrPrevPageBtn?.addEventListener('click', () => {
            if (currentPreviewPage > 1) renderPreviewPage(currentPreviewPage - 1);
        });

        ocrNextPageBtn?.addEventListener('click', () => {
            if (currentPreviewPage < totalPages) renderPreviewPage(currentPreviewPage + 1);
        });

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
                    maxSizeBytes: 80 * 1024 * 1024,
                });

                if (validation.errors.length > 0) {
                    showError(validation.errors[0]);
                    return;
                }

                await loadPdfDocument(validation.valid[0]);
            },
            onError: (err) => showError(err),
        });

        // --- Load Document ---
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
                currentPreviewPage = 1;
                lastSearchablePdfBytes = null;
                lastFullExtractedText = '';

                docFilename.textContent = file.name;
                docMeta.textContent = `${totalPages} page${totalPages === 1 ? '' : 's'} • ${PDFCore.formatBytes(file.size)}`;

                if (totalPages > 15) {
                    longDocPageCount.textContent = String(totalPages);
                    longDocTip.classList.remove('hidden');
                } else {
                    longDocTip.classList.add('hidden');
                }

                uploadPanel.classList.add('hidden');
                ocrResultPanel.classList.add('hidden');
                ocrConfigPanel.classList.remove('hidden');

                await renderPreviewPage(1);

                if (typeof lucide !== 'undefined') lucide.createIcons();
            } catch (err) {
                console.error('Error loading PDF:', err);
                showError(PDFCore.formatPdfError(err));
            }
        }

        // Scope Switcher
        ocrScopeRadios.forEach((radio) => {
            radio.addEventListener('change', () => {
                if (radio.value === 'custom') {
                    ocrCustomRangeInput.classList.remove('hidden');
                    ocrCustomRangeInput.focus();
                } else {
                    ocrCustomRangeInput.classList.add('hidden');
                }
            });
        });

        // Cancellation Handler
        cancelOcrBtn?.addEventListener('click', async () => {
            isCancelled = true;
            ocrProgressTitle.textContent = 'Cancelling OCR...';
            if (activeWorker) {
                try {
                    await activeWorker.terminate();
                } catch (e) {}
                activeWorker = null;
            }
            ocrProgressPanel.classList.add('hidden');
            startOcrBtn.disabled = false;
            if (ocrQuickPageBtn) ocrQuickPageBtn.disabled = false;
        });

        function terminateWorkerOnUnload() {
            if (activeWorker) {
                activeWorker.terminate().catch(() => {});
                activeWorker = null;
            }
        }
        window.addEventListener('beforeunload', terminateWorkerOnUnload);
        window.addEventListener('pagehide', terminateWorkerOnUnload);

        function extractWordsFromResult(resultData) {
            if (Array.isArray(resultData.words) && resultData.words.length > 0) {
                return resultData.words;
            }

            const flattened = [];
            if (Array.isArray(resultData.blocks)) {
                for (const block of resultData.blocks) {
                    for (const paragraph of block.paragraphs || []) {
                        for (const line of paragraph.lines || []) {
                            for (const word of line.words || []) {
                                flattened.push(word);
                            }
                        }
                    }
                }
            }
            return flattened;
        }

        async function loadLiberationFontBytes() {
            if (liberationFontBytes) return liberationFontBytes;
            const res = await fetch('/assets/fonts/liberation/LiberationSans-Regular.ttf');
            if (!res.ok) {
                throw new Error('Could not load Unicode font asset.');
            }
            liberationFontBytes = await res.arrayBuffer();
            return liberationFontBytes;
        }

        function filterEncodableGlyphs(text, font) {
            const embedFont = font?.embedder?.font;
            if (!embedFont || typeof embedFont.hasGlyphForCodePoint !== 'function') {
                return { text, hadUnsupported: false };
            }
            let out = '';
            let hadUnsupported = false;
            for (const ch of text) {
                const cp = ch.codePointAt(0);
                if (cp !== undefined && embedFont.hasGlyphForCodePoint(cp)) {
                    out += ch;
                } else {
                    hadUnsupported = true;
                }
            }
            return { text: out.trim(), hadUnsupported };
        }

        // --- Core OCR Pipeline ---
        async function runOcrPipeline(targetPages) {
            if (!originalArrayBuffer || !pdfDocProxy || typeof Tesseract === 'undefined' || !window.PDFLib) {
                showError('Required OCR libraries are still loading. Please check your internet connection and try again.');
                return;
            }
            clearError();

            const selectedLang = ocrLanguageSelect.value;
            if (!selectedLang) {
                showError('Please choose a valid OCR document language.');
                return;
            }

            const wantPdf = ocrExportPdfChk ? ocrExportPdfChk.checked : true;
            const wantTxt = ocrExportTxtChk ? ocrExportTxtChk.checked : true;
            if (!wantPdf && !wantTxt) {
                showError('Please select at least one output format (Searchable PDF or Plain Text).');
                return;
            }

            const targetDpi = parseInt(ocrDpiSelect.value, 10) || 250;

            isCancelled = false;
            startOcrBtn.disabled = true;
            if (ocrQuickPageBtn) ocrQuickPageBtn.disabled = true;
            ocrProgressPanel.classList.remove('hidden');
            ocrResultPanel.classList.add('hidden');
            ocrProgressBar.style.width = '5%';
            ocrProgressTitle.textContent = 'Initializing Tesseract OCR Engine...';
            ocrProgressDesc.textContent = `Loading ${selectedLang} neural language model...`;

            let worker = null;
            const fullTextAccumulator = [];
            let totalWordsFound = 0;
            let hadUnsupportedPdfGlyphs = false;

            try {
                worker = await Tesseract.createWorker(selectedLang, 1, {
                    logger: (m) => {
                        if (m.status === 'recognizing text') {
                            const pct = Math.round(m.progress * 100);
                            ocrProgressDesc.textContent = `Recognizing text characters (${pct}%)...`;
                        } else if (m.status === 'loading tesseract core') {
                            ocrProgressDesc.textContent = 'Loading WebAssembly recognition engine...';
                        } else if (m.status === 'loading language traineddata') {
                            ocrProgressDesc.textContent = `Downloading ${selectedLang} language data...`;
                        }
                    },
                });

                activeWorker = worker;
                if (isCancelled) return;

                await worker.setParameters({
                    user_defined_dpi: String(targetDpi),
                });

                let pdfDoc = null;
                let helveticaFont = null;
                let unicodeFont = null;
                let unicodeFontAttempted = false;

                if (wantPdf) {
                    const { PDFDocument, StandardFonts } = window.PDFLib;
                    pdfDoc = await PDFDocument.load(originalArrayBuffer.slice(0));
                    helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
                }

                const ensureUnicodeFont = async () => {
                    if (unicodeFont || unicodeFontAttempted || !pdfDoc || typeof window.fontkit === 'undefined') {
                        return unicodeFont;
                    }
                    unicodeFontAttempted = true;
                    try {
                        const fontBytes = await loadLiberationFontBytes();
                        pdfDoc.registerFontkit(window.fontkit);
                        unicodeFont = await pdfDoc.embedFont(fontBytes, { subset: true });
                    } catch (fontErr) {
                        console.warn('Unicode font load fallback:', fontErr);
                    }
                    return unicodeFont;
                };

                const { degrees } = window.PDFLib;
                const renderScale = targetDpi / 72.0;

                for (let idx = 0; idx < targetPages.length; idx++) {
                    if (isCancelled) break;

                    const pageNum = targetPages[idx];
                    const overallPercent = Math.round(10 + (idx / targetPages.length) * 80);
                    ocrProgressBar.style.width = `${overallPercent}%`;
                    ocrProgressTitle.textContent = `Processing Page ${pageNum} of ${totalPages}...`;
                    ocrProgressDesc.textContent = 'Rendering high-resolution scan page...';

                    const pageProxy = await pdfDocProxy.getPage(pageNum);
                    const intrinsicRotation = pageProxy.rotate || 0;
                    const viewport = pageProxy.getViewport({ scale: renderScale, rotation: intrinsicRotation });

                    const canvas = document.createElement('canvas');
                    canvas.width = Math.floor(viewport.width);
                    canvas.height = Math.floor(viewport.height);

                    const ctx = canvas.getContext('2d', { alpha: false });
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);

                    await pageProxy.render({ canvasContext: ctx, viewport }).promise;

                    if (isCancelled) {
                        canvas.width = 0; canvas.height = 0;
                        break;
                    }

                    ocrProgressDesc.textContent = 'Analyzing text layout and neural inference...';
                    const ocrResult = await worker.recognize(canvas, {}, { text: true, blocks: true });

                    if (isCancelled) {
                        canvas.width = 0; canvas.height = 0;
                        break;
                    }

                    const pageText = (ocrResult.data?.text || '').trim();
                    fullTextAccumulator.push(`--- Page ${pageNum} ---\n${pageText}\n`);

                    const words = extractWordsFromResult(ocrResult.data);
                    totalWordsFound += words.length;

                    if (wantPdf && pdfDoc) {
                        const pdfPage = pdfDoc.getPage(pageNum - 1);
                        const pageBox = PDFRender.getEffectivePageBox(pdfPage);
                        const scaleX = pageBox.visualWidth / Math.max(1, canvas.width);
                        const scaleY = pageBox.visualHeight / Math.max(1, canvas.height);

                        for (const word of words) {
                            const rawWord = (word.text || '').trim();
                            if (!rawWord || !word.bbox) continue;

                            const needsUnicodeFont = /[^\x20-\x7E\xA0-\xFF]/.test(rawWord);
                            let drawFont = helveticaFont;
                            let drawText = rawWord;

                            if (needsUnicodeFont) {
                                const uFont = await ensureUnicodeFont();
                                if (uFont) {
                                    const filtered = filterEncodableGlyphs(rawWord, uFont);
                                    drawFont = uFont;
                                    drawText = filtered.text;
                                    if (filtered.hadUnsupported) hadUnsupportedPdfGlyphs = true;
                                } else {
                                    drawText = rawWord.replace(/[^\x20-\x7E\xA0-\xFF]/g, '').trim();
                                    if (drawText !== rawWord) hadUnsupportedPdfGlyphs = true;
                                }
                            }

                            if (!drawText) continue;

                            const bbox = word.bbox;
                            const wordW = Math.max(2, (bbox.x1 - bbox.x0) * scaleX);
                            const wordH = Math.max(4, (bbox.y1 - bbox.y0) * scaleY);
                            const vcx = ((bbox.x0 + bbox.x1) / 2) * scaleX;
                            const vcy = ((bbox.y0 + bbox.y1) / 2) * scaleY;

                            let fontSize = Math.max(4, Math.min(wordH * 0.9, 72));
                            let measuredW = wordW;
                            try {
                                measuredW = drawFont.widthOfTextAtSize(drawText, fontSize);
                                if (measuredW > wordW * 1.05 && measuredW > 0) {
                                    fontSize = Math.max(4, fontSize * (wordW / measuredW));
                                    measuredW = drawFont.widthOfTextAtSize(drawText, fontSize);
                                }
                            } catch (_) {}

                            const placement = PDFRender.visualCenterRectToPdfDraw(
                                vcx, vcy, measuredW, fontSize, 0, pageBox
                            );

                            try {
                                pdfPage.drawText(drawText, {
                                    x: placement.x,
                                    y: placement.y,
                                    size: fontSize,
                                    font: drawFont,
                                    opacity: 0,
                                    rotate: degrees(placement.rotateDeg),
                                });
                            } catch (_) {
                                hadUnsupportedPdfGlyphs = true;
                            }
                        }
                    }

                    canvas.width = 0;
                    canvas.height = 0;

                    await new Promise((r) => setTimeout(r, 0));
                }

                if (isCancelled) return;

                lastFullExtractedText = fullTextAccumulator.join('\n');

                if (wantPdf && pdfDoc) {
                    ocrProgressBar.style.width = '95%';
                    ocrProgressTitle.textContent = 'Compiling Searchable Document...';
                    ocrProgressDesc.textContent = 'Saving searchable PDF with invisible text layers...';
                    lastSearchablePdfBytes = await pdfDoc.save();
                } else {
                    lastSearchablePdfBytes = null;
                }

                ocrProgressBar.style.width = '100%';
                ocrProgressPanel.classList.add('hidden');
                ocrResultPanel.classList.remove('hidden');

                ocrResultSummary.textContent = `Extracted approximately ${totalWordsFound.toLocaleString()} words across ${targetPages.length} recognized page${targetPages.length === 1 ? '' : 's'}.`;
                extractedTextArea.value = lastFullExtractedText;

                downloadSearchablePdfBtn?.classList.toggle('hidden', !lastSearchablePdfBytes);
                downloadTextBtn?.classList.toggle('hidden', !wantTxt);

                if (wantPdf && hadUnsupportedPdfGlyphs) {
                    nonLatinNotice.classList.remove('hidden');
                } else {
                    nonLatinNotice.classList.add('hidden');
                }

                if (typeof lucide !== 'undefined') lucide.createIcons();
            } catch (err) {
                if (isCancelled) {
                    ocrProgressPanel.classList.add('hidden');
                    return;
                }
                console.error('OCR processing error:', err);
                ocrProgressPanel.classList.add('hidden');
                showError('OCR failed: ' + (err.message || 'Error executing optical character recognition.'));
            } finally {
                if (worker) {
                    try {
                        await worker.terminate();
                    } catch (e) {}
                    activeWorker = null;
                }
                startOcrBtn.disabled = false;
                if (ocrQuickPageBtn) ocrQuickPageBtn.disabled = false;
            }
        }

        // --- Full / Range OCR Action ---
        startOcrBtn?.addEventListener('click', async () => {
            const scope = document.querySelector('input[name="ocr-scope"]:checked')?.value || 'all';
            let targetPages = [];
            if (scope === 'all') {
                for (let i = 1; i <= totalPages; i++) targetPages.push(i);
            } else {
                const parsed = PDFRender.parsePageRanges(ocrCustomRangeInput.value, totalPages);
                if (!parsed.valid) {
                    showError(parsed.error || 'Please enter a valid page range.');
                    return;
                }
                targetPages = parsed.flatPages;
            }
            if (targetPages.length === 0) {
                showError('Please select at least one page to recognize.');
                return;
            }
            await runOcrPipeline(targetPages);
        });

        // --- Quick Current-Page OCR Action ---
        ocrQuickPageBtn?.addEventListener('click', async () => {
            const target = Math.max(1, Math.min(totalPages, currentPreviewPage));
            await runOcrPipeline([target]);
        });

        // Copy Text to Clipboard
        copyTextBtn?.addEventListener('click', async () => {
            if (!extractedTextArea.value) return;
            try {
                await navigator.clipboard.writeText(extractedTextArea.value);
                copyBtnText.textContent = 'Copied!';
                copyTextBtn.classList.add('bg-emerald-50', 'text-emerald-700', 'border-emerald-300');
                setTimeout(() => {
                    copyBtnText.textContent = 'Copy All Text';
                    copyTextBtn.classList.remove('bg-emerald-50', 'text-emerald-700', 'border-emerald-300');
                }, 2000);
            } catch (e) {
                extractedTextArea.select();
                document.execCommand('copy');
            }
        });

        // Download Searchable PDF
        downloadSearchablePdfBtn?.addEventListener('click', () => {
            if (!lastSearchablePdfBytes || !originalFile) return;
            const originalBase = originalFile.name.replace(/\.[^/.]+$/, '');
            const exportName = `${originalBase}-ocr.pdf`;
            PDFCore.downloadBlob(lastSearchablePdfBytes, exportName, 'application/pdf');
        });

        // Download Plain Text
        downloadTextBtn?.addEventListener('click', () => {
            if (!originalFile) return;
            const originalBase = originalFile.name.replace(/\.[^/.]+$/, '');
            const exportName = `${originalBase}-ocr.txt`;
            const blob = new Blob([lastFullExtractedText || ''], { type: 'text/plain;charset=utf-8' });
            PDFCore.downloadBlob(blob, exportName, 'text/plain');
        });

        // Reset
        ocrChangeFileBtn?.addEventListener('click', resetAll);
        ocrResetBtn?.addEventListener('click', resetAll);

        async function resetAll() {
            ++renderSeq;
            if (pdfDocProxy) {
                await PDFRender.destroyDoc(pdfDocProxy);
                pdfDocProxy = null;
            }
            originalFile = null;
            originalArrayBuffer = null;
            currentPreviewPage = 1;
            lastSearchablePdfBytes = null;
            lastFullExtractedText = '';
            if (pdfFileInput) pdfFileInput.value = '';
            if (extractedTextArea) extractedTextArea.value = '';
            if (ocrPreviewCanvas) {
                ocrPreviewCanvas.width = 0;
                ocrPreviewCanvas.height = 0;
            }
            if (ocrLangSearch) {
                ocrLangSearch.value = '';
                applyLanguageFilter('');
            }
            if (ocrLanguageSelect) ocrLanguageSelect.value = 'eng';
            if (ocrExportPdfChk) ocrExportPdfChk.checked = true;
            if (ocrExportTxtChk) ocrExportTxtChk.checked = true;
            const scopeAll = document.getElementById('ocr-scope-all');
            if (scopeAll) scopeAll.checked = true;
            if (ocrCustomRangeInput) {
                ocrCustomRangeInput.value = '';
                ocrCustomRangeInput.classList.add('hidden');
            }
            ocrConfigPanel.classList.add('hidden');
            ocrResultPanel.classList.add('hidden');
            ocrProgressPanel.classList.add('hidden');
            uploadPanel.classList.remove('hidden');
        }
    });
})(window, document);
