/**
 * NoPayPDF - Flip PDF Controller
 * Vector page mirroring using pdf-lib CTM reflection + PDFRender.drawEmbeddedPageInVisualRect
 * with live CSS scaleX/scaleY thumbnail previews and per-page toggles.
 */

(function (window, document) {
    'use strict';

    document.addEventListener('DOMContentLoaded', () => {
        const dropzone = document.getElementById('flip-dropzone');
        const fileInput = document.getElementById('flip-file-input');
        const workspace = document.getElementById('flip-workspace');
        const fileNameLabel = document.getElementById('file-name-label');
        const fileMetaLabel = document.getElementById('file-meta-label');
        const flipCountBadge = document.getElementById('flip-count-badge');
        const changeFileBtn = document.getElementById('change-file-btn');

        const dirRadios = document.querySelectorAll('input[name="flip-direction"]');
        const scopeRadios = document.querySelectorAll('input[name="flip-scope"]');
        const customRangeInput = document.getElementById('flip-custom-range');
        const gridEl = document.getElementById('flip-grid');

        const submitBtn = document.getElementById('flip-submit-btn');
        const progressContainer = document.getElementById('flip-progress-container');
        const progress = PDFCore.createProgress(progressContainer);

        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-flip-btn');
        const resetBtn = document.getElementById('flip-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        let currentFile = null;
        let currentBytes = null;
        let totalPages = 0;
        let pdfDocProxy = null;
        let renderAbortCtrl = null;
        let selectedPages = new Set();
        let resultBlob = null;
        let resultFilename = 'document-flipped.pdf';

        function showError(msg) {
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function hideError() {
            errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', hideError);

        function readDirection() {
            return document.querySelector('input[name="flip-direction"]:checked')?.value || 'horizontal';
        }

        function applyScopeToSet() {
            selectedPages.clear();
            const scope = document.querySelector('input[name="flip-scope"]:checked')?.value || 'all';
            for (let p = 1; p <= totalPages; p++) {
                if (scope === 'all') selectedPages.add(p);
                else if (scope === 'odd' && p % 2 === 1) selectedPages.add(p);
                else if (scope === 'even' && p % 2 === 0) selectedPages.add(p);
            }
            if (scope === 'custom') {
                const parsed = PDFRender.parsePageRanges(customRangeInput.value.trim(), totalPages);
                if (parsed.valid) {
                    parsed.flatPages.forEach((p) => selectedPages.add(p));
                }
            }
        }

        function updateCardVisualStates() {
            const dir = readDirection();
            const flipH = dir === 'horizontal' || dir === 'both';
            const flipV = dir === 'vertical' || dir === 'both';
            const cssTransform = `scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1})`;

            flipCountBadge.textContent = `${selectedPages.size} of ${totalPages} page${totalPages === 1 ? '' : 's'} flipped`;

            const cards = gridEl.querySelectorAll('.flip-page-card');
            cards.forEach((card) => {
                const p = parseInt(card.dataset.page, 10);
                const active = selectedPages.has(p);
                const canvas = card.querySelector('.flip-thumb-canvas');
                const badge = card.querySelector('.flip-status-badge');
                if (canvas) {
                    canvas.style.transform = active ? cssTransform : 'none';
                }
                if (badge) {
                    badge.textContent = active ? (dir === 'vertical' ? 'Flipped V' : (dir === 'both' ? 'Flipped H+V' : 'Flipped H')) : 'Original';
                    badge.className = active
                        ? 'flip-status-badge text-[10px] font-bold px-2 py-0.5 rounded bg-blue-600 text-white'
                        : 'flip-status-badge text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-200 text-slate-600';
                }
                card.classList.toggle('border-blue-500', active);
                card.classList.toggle('ring-2', active);
                card.classList.toggle('ring-blue-100', active);
                card.classList.toggle('border-slate-200', !active);
            });
        }

        async function renderThumbnailGrid() {
            if (renderAbortCtrl) {
                renderAbortCtrl.abort();
            }
            renderAbortCtrl = new AbortController();
            const signal = renderAbortCtrl.signal;

            gridEl.innerHTML = '';
            const dir = readDirection();

            for (let p = 1; p <= totalPages; p++) {
                const card = document.createElement('button');
                card.type = 'button';
                card.dataset.page = String(p);
                card.setAttribute('aria-label', `Toggle flip for page ${p}`);
                card.className = 'flip-page-card bg-white rounded-2xl border p-3 flex flex-col items-center gap-2 text-left transition-all hover:shadow-sm cursor-pointer';

                const stage = document.createElement('div');
                stage.className = 'w-full aspect-[3/4] bg-slate-100 rounded-xl overflow-hidden flex items-center justify-center p-2';

                const canvas = document.createElement('canvas');
                canvas.className = 'flip-thumb-canvas max-w-full max-h-full bg-white shadow-xs transition-transform duration-200';
                stage.appendChild(canvas);

                const footer = document.createElement('div');
                footer.className = 'w-full flex items-center justify-between gap-2 pt-1';

                const numSpan = document.createElement('span');
                numSpan.className = 'text-xs font-bold text-slate-700';
                numSpan.textContent = `Page ${p}`;

                const badgeSpan = document.createElement('span');
                badgeSpan.className = 'flip-status-badge';
                badgeSpan.textContent = dir === 'vertical' ? 'Flipped V' : 'Flipped H';

                footer.appendChild(numSpan);
                footer.appendChild(badgeSpan);
                card.appendChild(stage);
                card.appendChild(footer);

                card.addEventListener('click', () => {
                    if (selectedPages.has(p)) selectedPages.delete(p);
                    else selectedPages.add(p);
                    updateCardVisualStates();
                });

                gridEl.appendChild(card);
            }

            updateCardVisualStates();

            for (let p = 1; p <= totalPages; p++) {
                if (signal.aborted || !pdfDocProxy) return;
                const canvas = gridEl.querySelector(`.flip-page-card[data-page="${p}"] .flip-thumb-canvas`);
                if (!canvas) continue;
                try {
                    await PDFRender.renderPageToCanvas(pdfDocProxy, p, { maxWidth: 200, targetCanvas: canvas });
                } catch (_) {}
            }
        }

        async function loadFile(files) {
            hideError();
            const file = files[0];
            if (!file) return;
            const { valid, errors } = PDFCore.validateFiles([file], { maxFiles: 1, maxSizeBytes: 250 * 1024 * 1024 });
            if (!valid.length) {
                showError(errors[0] || 'Please select a valid PDF file.');
                return;
            }

            try {
                if (renderAbortCtrl) renderAbortCtrl.abort();
                await PDFRender.destroyDoc(pdfDocProxy);
                pdfDocProxy = null;

                const bytes = new Uint8Array(await PDFCore.readFileAsArrayBuffer(valid[0]));
                const loaded = await PDFRender.loadPreviewDoc(bytes);
                pdfDocProxy = loaded.pdfProxy;
                totalPages = loaded.numPages;
                currentFile = valid[0];
                currentBytes = bytes;
                resultBlob = null;

                fileNameLabel.textContent = currentFile.name;
                fileMetaLabel.textContent = `${PDFCore.formatBytes(currentFile.size)} \u2022 ${totalPages} page${totalPages === 1 ? '' : 's'}`;

                dropzone.classList.add('hidden');
                workspace.classList.remove('hidden');
                resultView.classList.add('hidden');
                progress.reset();

                applyScopeToSet();
                await renderThumbnailGrid();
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

        dirRadios.forEach((r) => r?.addEventListener('change', updateCardVisualStates));

        scopeRadios.forEach((r) => {
            r?.addEventListener('change', () => {
                const scope = document.querySelector('input[name="flip-scope"]:checked')?.value || 'all';
                customRangeInput.classList.toggle('hidden', scope !== 'custom');
                applyScopeToSet();
                updateCardVisualStates();
            });
        });

        customRangeInput?.addEventListener('input', () => {
            applyScopeToSet();
            updateCardVisualStates();
        });

        submitBtn?.addEventListener('click', async () => {
            if (!currentBytes || !totalPages) return;
            hideError();
            if (!selectedPages.size) {
                showError('Please select at least one page to flip.');
                return;
            }

            resultView.classList.add('hidden');
            submitBtn.disabled = true;

            try {
                const {
                    PDFDocument,
                    pushGraphicsState,
                    popGraphicsState,
                    concatTransformationMatrix,
                } = window.PDFLib;

                const dir = readDirection();
                const flipH = dir === 'horizontal' || dir === 'both';
                const flipV = dir === 'vertical' || dir === 'both';

                progress.update(10, 'Loading source PDF...');
                const srcDoc = await PDFDocument.load(currentBytes, { ignoreEncryption: false });
                const outDoc = await PDFDocument.create();
                const srcPages = srcDoc.getPages();

                for (let i = 0; i < srcPages.length; i++) {
                    const pageNum = i + 1;
                    if (!selectedPages.has(pageNum)) {
                        const [copied] = await outDoc.copyPages(srcDoc, [i]);
                        outDoc.addPage(copied);
                    } else {
                        const srcPage = srcPages[i];
                        const box = PDFRender.getEffectivePageBox(srcPage);
                        const outPage = outDoc.addPage([box.visualWidth, box.visualHeight]);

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
                            const sx = flipH ? -1 : 1;
                            const sy = flipV ? -1 : 1;
                            const tx = flipH ? box.visualWidth : 0;
                            const ty = flipV ? box.visualHeight : 0;

                            outPage.pushOperators(
                                pushGraphicsState(),
                                concatTransformationMatrix(sx, 0, 0, sy, tx, ty)
                            );
                            PDFRender.drawEmbeddedPageInVisualRect(
                                outPage,
                                embedded,
                                box,
                                { x: 0, y: 0, width: box.visualWidth, height: box.visualHeight },
                                box.visualHeight,
                                { scaleMode: 'fit' }
                            );
                            outPage.pushOperators(popGraphicsState());
                        }
                    }

                    const pct = 15 + Math.round(((i + 1) / srcPages.length) * 75);
                    progress.update(pct, `Flipping page ${pageNum} of ${srcPages.length}...`);
                }

                progress.update(95, 'Saving mirrored PDF...');
                const outBytes = await outDoc.save({ useObjectStreams: true });
                resultBlob = new Blob([outBytes], { type: 'application/pdf' });
                const base = currentFile.name.replace(/\.[^/.]+$/, '');
                resultFilename = PDFCore.sanitizeFilename(`${base}-flipped.pdf`, '.pdf');

                progress.complete('Flipped PDF ready!');
                resultSummary.textContent = `${selectedPages.size} of ${srcPages.length} page${srcPages.length === 1 ? '' : 's'} mirrored (${dir}) (${PDFCore.formatBytes(resultBlob.size)}).`;
                resultView.classList.remove('hidden');
            } catch (err) {
                progress.reset();
                showError(PDFCore.formatPdfError(err, 'Failed to flip PDF pages.'));
            } finally {
                submitBtn.disabled = false;
            }
        });

        downloadBtn?.addEventListener('click', () => {
            if (!resultBlob) return;
            PDFCore.downloadBlob(resultBlob, resultFilename, 'application/pdf');
        });

        function resetTool() {
            if (renderAbortCtrl) renderAbortCtrl.abort();
            PDFRender.destroyDoc(pdfDocProxy);
            pdfDocProxy = null;
            currentFile = null;
            currentBytes = null;
            totalPages = 0;
            selectedPages.clear();
            resultBlob = null;
            fileInput.value = '';
            gridEl.innerHTML = '';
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
            if (renderAbortCtrl) renderAbortCtrl.abort();
            PDFRender.destroyDoc(pdfDocProxy);
            pdfDocProxy = null;
        });
    });
})(window, document);
