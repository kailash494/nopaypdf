/**
 * NoPayPDF - PDF to Text Converter Controller
 * Reconstructs natural reading-order lines & paragraphs via PDF.js getTextContent()
 * transformed into upright visual page coordinates.
 */

(function (window, document) {
    'use strict';

    function reconstructPageText(textItems, viewport) {
        if (!Array.isArray(textItems) || textItems.length === 0 || !window.pdfjsLib?.Util) {
            return '';
        }

        const positioned = [];
        for (const item of textItems) {
            if (!item || typeof item.str !== 'string') continue;
            if (!item.str.trim() && !item.hasEOL) continue;

            const tx = window.pdfjsLib.Util.transform(viewport.transform, item.transform);
            const vx = tx[4];
            const vy = tx[5];
            const fontH = Math.max(6, Math.hypot(tx[0], tx[1]) || item.height || 10);
            const width = Math.max(0, (item.width || 0) * (viewport.scale || 1));

            positioned.push({
                str: item.str,
                vx,
                vy,
                fontH,
                width,
                hasEOL: Boolean(item.hasEOL),
            });
        }

        if (positioned.length === 0) return '';

        // Sort visual top-to-bottom first, then cluster into reading lines
        positioned.sort((a, b) => a.vy - b.vy || a.vx - b.vx);

        const lines = [];
        for (const pt of positioned) {
            const lastLine = lines[lines.length - 1];
            const tol = lastLine ? Math.max(pt.fontH, lastLine.avgH) * 0.48 : 0;
            if (lastLine && Math.abs(pt.vy - lastLine.vy) <= tol) {
                lastLine.items.push(pt);
                lastLine.vy = (lastLine.vy * (lastLine.items.length - 1) + pt.vy) / lastLine.items.length;
                lastLine.avgH = Math.max(lastLine.avgH, pt.fontH);
            } else {
                lines.push({ vy: pt.vy, avgH: pt.fontH, items: [pt] });
            }
        }

        const outLines = [];
        let prevVy = null;
        let prevH = 10;

        for (const line of lines) {
            line.items.sort((a, b) => a.vx - b.vx);
            let lineStr = '';
            let prevEndX = null;

            for (const run of line.items) {
                const text = run.str;
                if (prevEndX !== null && lineStr.length > 0 && !lineStr.endsWith(' ') && !text.startsWith(' ')) {
                    const gap = run.vx - prevEndX;
                    if (gap > run.fontH * 0.16) {
                        lineStr += ' ';
                    }
                }
                lineStr += text;
                prevEndX = Math.max(prevEndX ?? run.vx, run.vx + run.width);
            }

            const cleaned = lineStr.replace(/\s+$/g, '');
            if (cleaned.trim().length > 0) {
                if (prevVy !== null && (line.vy - prevVy) > Math.max(prevH, line.avgH) * 1.75) {
                    outLines.push('');
                }
                outLines.push(cleaned);
                prevVy = line.vy;
                prevH = line.avgH;
            }
        }

        return outLines.join('\n').trim();
    }

    document.addEventListener('DOMContentLoaded', () => {
        const dropzoneView = document.getElementById('dropzone-view');
        const txtDropzone = document.getElementById('txt-dropzone');
        const txtFileInput = document.getElementById('txt-file-input');
        const workspaceView = document.getElementById('workspace-view');

        const docNameEl = document.getElementById('doc-name');
        const docSizeEl = document.getElementById('doc-size');
        const docPageCountEl = document.getElementById('doc-page-count');
        const changeFileBtn = document.getElementById('change-file-btn');

        const includeHeadersChk = document.getElementById('txt-include-headers');
        const scopeRadios = document.querySelectorAll('input[name="txt-scope"]');
        const customRangeInput = document.getElementById('txt-custom-range');
        const extractBtn = document.getElementById('extract-text-btn');

        const emptyNotice = document.getElementById('txt-empty-notice');
        const wordCountEl = document.getElementById('txt-word-count');
        const charCountEl = document.getElementById('txt-char-count');
        const previewArea = document.getElementById('txt-preview-area');
        const copyBtn = document.getElementById('copy-txt-btn');
        const copyBtnLabel = document.getElementById('copy-txt-label');
        const downloadBtn = document.getElementById('download-txt-btn');
        const resetBtn = document.getElementById('txt-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        if (!txtDropzone || !previewArea) return;

        let currentFile = null;
        let pdfProxy = null;
        let totalPages = 0;

        PDFRender.initPdfJsWorker();

        function showError(msg) {
            if (!errorAlert || !errorMessage) return;
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function clearError() {
            if (errorAlert) errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', clearError);

        function updateTextMetrics() {
            const val = previewArea.value || '';
            const trimmed = val.trim();
            const words = trimmed ? trimmed.split(/\s+/).length : 0;
            if (wordCountEl) wordCountEl.textContent = words.toLocaleString();
            if (charCountEl) charCountEl.textContent = val.length.toLocaleString();
        }

        async function runTextExtraction() {
            if (!pdfProxy) return;
            clearError();

            const scope = document.querySelector('input[name="txt-scope"]:checked')?.value || 'all';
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

            const withHeaders = Boolean(includeHeadersChk?.checked);
            if (extractBtn) extractBtn.disabled = true;

            try {
                const chunks = [];
                let foundAnyText = false;

                for (const pageNum of targetPages) {
                    const page = await pdfProxy.getPage(pageNum);
                    const vp = page.getViewport({ scale: 1.0, rotation: page.rotate || 0 });
                    const tc = await page.getTextContent();
                    const pageText = reconstructPageText(tc.items, vp);
                    if (pageText.length > 0) foundAnyText = true;
                    if (withHeaders) {
                        chunks.push(`--- Page ${pageNum} ---\n${pageText}`);
                    } else if (pageText) {
                        chunks.push(pageText);
                    }
                }

                previewArea.value = chunks.join('\n\n').trim();
                updateTextMetrics();
                if (emptyNotice) emptyNotice.classList.toggle('hidden', foundAnyText);
            } catch (err) {
                console.error('Text extraction error:', err);
                showError(err.message || 'Failed to extract text from PDF.');
            } finally {
                if (extractBtn) extractBtn.disabled = false;
            }
        }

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
                pdfProxy = loaded.pdfProxy;
                totalPages = loaded.numPages;

                if (docNameEl) docNameEl.textContent = file.name;
                if (docSizeEl) docSizeEl.textContent = PDFCore.formatBytes(file.size);
                if (docPageCountEl) docPageCountEl.textContent = String(totalPages);

                dropzoneView?.classList.add('hidden');
                workspaceView?.classList.remove('hidden');

                await runTextExtraction();
                if (typeof lucide !== 'undefined') lucide.createIcons();
            } catch (err) {
                console.error('PDF to text load error:', err);
                showError(PDFCore.formatPdfError(err));
            }
        }

        PDFCore.initDropzone({
            dropzoneEl: txtDropzone,
            inputEl: txtFileInput,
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
            if (txtFileInput) {
                txtFileInput.value = '';
                txtFileInput.click();
            }
        });

        scopeRadios.forEach((r) => {
            r.addEventListener('change', () => {
                if (r.value === 'custom') {
                    customRangeInput?.classList.remove('hidden');
                    customRangeInput?.focus();
                } else {
                    customRangeInput?.classList.add('hidden');
                    runTextExtraction();
                }
            });
        });

        includeHeadersChk?.addEventListener('change', runTextExtraction);
        extractBtn?.addEventListener('click', runTextExtraction);
        previewArea.addEventListener('input', updateTextMetrics);

        copyBtn?.addEventListener('click', async () => {
            if (!previewArea.value) return;
            try {
                await navigator.clipboard.writeText(previewArea.value);
            } catch (_) {
                previewArea.select();
                document.execCommand('copy');
            }
            if (copyBtnLabel) copyBtnLabel.textContent = 'Copied!';
            setTimeout(() => {
                if (copyBtnLabel) copyBtnLabel.textContent = 'Copy All Text';
            }, 1800);
        });

        downloadBtn?.addEventListener('click', () => {
            if (!currentFile) return;
            const base = currentFile.name.replace(/\.[^/.]+$/, '') || 'document';
            const blob = new Blob([previewArea.value || ''], { type: 'text/plain;charset=utf-8' });
            PDFCore.downloadBlob(blob, `${base}.txt`, 'text/plain');
        });

        async function resetAll() {
            if (pdfProxy) {
                await PDFRender.destroyDoc(pdfProxy);
                pdfProxy = null;
            }
            currentFile = null;
            totalPages = 0;
            previewArea.value = '';
            updateTextMetrics();
            if (txtFileInput) txtFileInput.value = '';
            const scopeAll = document.getElementById('txt-scope-all');
            if (scopeAll) scopeAll.checked = true;
            if (customRangeInput) {
                customRangeInput.value = '';
                customRangeInput.classList.add('hidden');
            }
            emptyNotice?.classList.add('hidden');
            clearError();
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
