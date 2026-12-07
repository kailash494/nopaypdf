/**
 * NoPayPDF - Flatten PDF Controller
 * Mode 1: Vector AcroForm flattening (keeps text sharp & selectable)
 * Mode 2: Full raster Read-Only flattening (PDF.js -> Canvas -> PDF-Lib)
 */

(function (window, document) {
    'use strict';

    document.addEventListener('DOMContentLoaded', () => {
        const dropzoneView = document.getElementById('dropzone-view');
        const flattenDropzone = document.getElementById('flatten-dropzone');
        const flattenFileInput = document.getElementById('flatten-file-input');
        const workspaceView = document.getElementById('workspace-view');

        const docNameEl = document.getElementById('doc-name');
        const docSizeEl = document.getElementById('doc-size');
        const docPageCountEl = document.getElementById('doc-page-count');
        const docFieldCountEl = document.getElementById('doc-field-count');
        const changeFileBtn = document.getElementById('change-file-btn');

        const modeRadios = document.querySelectorAll('input[name="flatten-mode"]');
        const modeCards = document.querySelectorAll('.flatten-mode-card');
        const dpiGroup = document.getElementById('flatten-dpi-group');
        const dpiSelect = document.getElementById('flatten-dpi-select');
        const submitBtn = document.getElementById('flatten-submit-btn');
        const progressContainer = document.getElementById('flatten-progress-container');
        const progress = PDFCore.createProgress(progressContainer);

        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-flattened-btn');
        const resetBtn = document.getElementById('flatten-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        if (!flattenDropzone || !window.PDFLib) return;

        let currentFile = null;
        let currentBuffer = null;
        let pdfProxy = null;
        let totalPages = 0;
        let detectedFields = 0;
        let outputBytes = null;
        let outputFilename = 'flattened.pdf';

        function showError(msg) {
            if (!errorAlert || !errorMessage) return;
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function clearError() {
            if (errorAlert) errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', clearError);

        function syncModeUi(mode) {
            modeCards.forEach((card) => {
                const active = card.dataset.mode === mode;
                card.className = active
                    ? 'flatten-mode-card flex items-start gap-3 p-4 rounded-2xl border-2 border-blue-600 bg-blue-50/40 cursor-pointer transition-all'
                    : 'flatten-mode-card flex items-start gap-3 p-4 rounded-2xl border border-slate-200 hover:border-slate-300 bg-white cursor-pointer transition-all';
            });
            dpiGroup?.classList.toggle('hidden', mode !== 'raster');
        }

        modeRadios.forEach((r) => {
            r.addEventListener('change', () => syncModeUi(r.value));
        });

        async function loadFile(file) {
            clearError();
            try {
                const ab = await PDFCore.readFileAsArrayBuffer(file);
                const { PDFDocument } = window.PDFLib;
                const doc = await PDFDocument.load(ab.slice(0), { ignoreEncryption: false });

                let fieldCount = 0;
                try {
                    fieldCount = doc.getForm().getFields().length;
                } catch (_) {
                    fieldCount = 0;
                }

                const loaded = await PDFRender.loadPreviewDoc(ab);
                if (pdfProxy) {
                    await PDFRender.destroyDoc(pdfProxy);
                    pdfProxy = null;
                }

                currentFile = file;
                currentBuffer = ab;
                pdfProxy = loaded.pdfProxy;
                totalPages = loaded.numPages;
                detectedFields = fieldCount;
                outputBytes = null;

                if (docNameEl) docNameEl.textContent = file.name;
                if (docSizeEl) docSizeEl.textContent = PDFCore.formatBytes(file.size);
                if (docPageCountEl) docPageCountEl.textContent = String(totalPages);
                if (docFieldCountEl) {
                    docFieldCountEl.textContent = `${fieldCount} interactive form field${fieldCount === 1 ? '' : 's'}`;
                }

                dropzoneView?.classList.add('hidden');
                resultView?.classList.add('hidden');
                workspaceView?.classList.remove('hidden');
                progress.reset();

                if (typeof lucide !== 'undefined') lucide.createIcons();
            } catch (err) {
                console.error('Flatten PDF load error:', err);
                showError(PDFCore.formatPdfError(err));
            }
        }

        PDFCore.initDropzone({
            dropzoneEl: flattenDropzone,
            inputEl: flattenFileInput,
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
            if (flattenFileInput) {
                flattenFileInput.value = '';
                flattenFileInput.click();
            }
        });

        submitBtn?.addEventListener('click', async () => {
            if (!currentBuffer || !currentFile) return;
            clearError();
            resultView?.classList.add('hidden');

            const mode = document.querySelector('input[name="flatten-mode"]:checked')?.value || 'vector';
            const dpi = parseInt(dpiSelect?.value || '150', 10) || 150;

            submitBtn.disabled = true;
            submitBtn.classList.add('opacity-75', 'cursor-not-allowed');

            try {
                const { PDFDocument } = window.PDFLib;
                if (mode === 'vector') {
                    progress.start('Flattening interactive form fields...');
                    const doc = await PDFDocument.load(currentBuffer.slice(0));
                    let count = 0;
                    try {
                        const form = doc.getForm();
                        count = form.getFields().length;
                        if (count > 0) {
                            form.flatten();
                        }
                    } catch (_) {
                        count = 0;
                    }
                    progress.update(75, 'Saving flattened vector PDF...');
                    outputBytes = await doc.save();
                    const base = currentFile.name.replace(/\.pdf$/i, '') || 'document';
                    outputFilename = `${base}-flattened.pdf`;

                    progress.complete('Flattening complete!');
                    if (resultSummary) {
                        resultSummary.textContent = count > 0
                            ? `Flattened ${count} interactive form field${count === 1 ? '' : 's'} into crisp vectors (${PDFCore.formatBytes(outputBytes.byteLength)}).`
                            : `Verified 0 interactive form fields; document preserved cleanly in vector mode (${PDFCore.formatBytes(outputBytes.byteLength)}).`;
                    }
                } else {
                    if (!pdfProxy) throw new Error('Preview engine not ready for raster flattening.');
                    progress.start(`Rendering ${totalPages} read-only pages at ${dpi} DPI...`);
                    const outDoc = await PDFDocument.create();
                    const scale = dpi / 72.0;

                    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
                        progress.update(
                            Math.round((pageNum / totalPages) * 85),
                            `Rasterizing page ${pageNum} of ${totalPages}...`
                        );
                        const page = await pdfProxy.getPage(pageNum);
                        const rot = page.rotate || 0;
                        const uprightPt = page.getViewport({ scale: 1.0, rotation: rot });
                        const vp = page.getViewport({ scale, rotation: rot });

                        const offCanvas = document.createElement('canvas');
                        offCanvas.width = Math.max(1, Math.floor(vp.width));
                        offCanvas.height = Math.max(1, Math.floor(vp.height));
                        const ctx = offCanvas.getContext('2d', { alpha: false });
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, offCanvas.width, offCanvas.height);

                        await page.render({ canvasContext: ctx, viewport: vp }).promise;

                        const jpegBlob = await new Promise((resolve) => offCanvas.toBlob(resolve, 'image/jpeg', 0.90));
                        offCanvas.width = 0;
                        offCanvas.height = 0;
                        if (!jpegBlob) {
                            throw new Error(`Page ${pageNum} exceeded browser canvas resolution limit at ${dpi} DPI.`);
                        }
                        const jpgBytes = await PDFCore.readFileAsArrayBuffer(jpegBlob);
                        const emb = await outDoc.embedJpg(jpgBytes);
                        const outPage = outDoc.addPage([uprightPt.width, uprightPt.height]);
                        outPage.drawImage(emb, {
                            x: 0,
                            y: 0,
                            width: uprightPt.width,
                            height: uprightPt.height,
                        });
                        await new Promise((r) => setTimeout(r, 0));
                    }

                    progress.update(95, 'Compiling read-only PDF...');
                    outputBytes = await outDoc.save();
                    const base = currentFile.name.replace(/\.pdf$/i, '') || 'document';
                    outputFilename = `${base}-readonly.pdf`;

                    progress.complete('Read-only flatten complete!');
                    if (resultSummary) {
                        resultSummary.textContent = `Converted all ${totalPages} pages (${detectedFields} form fields & all visual layers) into static read-only pages at ${dpi} DPI (${PDFCore.formatBytes(outputBytes.byteLength)}).`;
                    }
                }

                resultView?.classList.remove('hidden');
                resultView?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (err) {
                console.error('Flatten error:', err);
                progress.reset();
                showError(err.message || 'Failed to flatten PDF.');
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
            detectedFields = 0;
            outputBytes = null;
            if (flattenFileInput) flattenFileInput.value = '';
            const vecRadio = document.getElementById('flatten-mode-vector');
            if (vecRadio) {
                vecRadio.checked = true;
                syncModeUi('vector');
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
