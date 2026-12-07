/**
 * NoPayPDF - Alternate & Mix PDF Controller
 * Interleaves pages from 2+ PDFs with step configuration & per-file Reverse Order.
 */

(function (window, document) {
    'use strict';

    document.addEventListener('DOMContentLoaded', () => {
        const dropzoneView = document.getElementById('dropzone-view');
        const mixDropzone = document.getElementById('mix-dropzone');
        const mixFileInput = document.getElementById('mix-file-input');
        const workspaceView = document.getElementById('workspace-view');

        const mixFileCount = document.getElementById('mix-file-count');
        const mixTotalPages = document.getElementById('mix-total-pages');
        const addMoreBtn = document.getElementById('add-more-mix-btn');
        const addMoreInput = document.getElementById('add-more-mix-input');
        const fileListEl = document.getElementById('mix-file-list');

        const stepInput = document.getElementById('mix-step-input');
        const seqPreviewEl = document.getElementById('mix-sequence-preview');
        const submitBtn = document.getElementById('mix-submit-btn');
        const progressContainer = document.getElementById('mix-progress-container');
        const progress = PDFCore.createProgress(progressContainer);

        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-mixed-btn');
        const resetBtn = document.getElementById('mix-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        if (!mixDropzone || !fileListEl || !window.PDFLib) return;

        let idSeq = 0;
        let queue = []; // { id, name, size, buffer, pageCount, reversed }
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

        function computeInterleaveSchedule() {
            const step = Math.max(1, parseInt(stepInput?.value || '1', 10) || 1);
            const streams = queue.map((item, fIdx) => {
                const indices = [];
                if (item.reversed) {
                    for (let i = item.pageCount - 1; i >= 0; i--) indices.push(i);
                } else {
                    for (let i = 0; i < item.pageCount; i++) indices.push(i);
                }
                return { item, fIdx, indices, cursor: 0 };
            });

            const plan = []; // { fileIndex, pageZeroIndex, label }
            let remaining = true;
            while (remaining) {
                remaining = false;
                for (const s of streams) {
                    if (s.cursor < s.indices.length) {
                        remaining = true;
                        const slice = s.indices.slice(s.cursor, s.cursor + step);
                        for (const pIdx of slice) {
                            plan.push({
                                fileIndex: s.fIdx,
                                pageZeroIndex: pIdx,
                                label: `F${s.fIdx + 1}:p${pIdx + 1}`,
                            });
                        }
                        s.cursor += slice.length;
                    }
                }
            }
            return plan;
        }

        function updateSummaryAndPreview() {
            const total = queue.reduce((sum, q) => sum + q.pageCount, 0);
            if (mixFileCount) mixFileCount.textContent = String(queue.length);
            if (mixTotalPages) mixTotalPages.textContent = String(total);

            if (!seqPreviewEl) return;
            if (queue.length < 2) {
                seqPreviewEl.textContent = 'Add at least 2 PDF files to interleave their pages.';
                return;
            }
            const plan = computeInterleaveSchedule();
            const sample = plan.slice(0, 10).map((x) => x.label).join(' -> ');
            seqPreviewEl.textContent = plan.length > 10 ? `${sample} ... (${plan.length} pages total)` : sample;
        }

        function renderQueueUi() {
            if (!fileListEl) return;
            if (queue.length === 0) {
                workspaceView?.classList.add('hidden');
                dropzoneView?.classList.remove('hidden');
                return;
            }

            fileListEl.innerHTML = queue.map((item, idx) => {
                const safeName = PDFCore.escapeHtml(item.name);
                const revId = `mix-rev-${item.id}`;
                return `
                    <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div class="flex items-center gap-3 min-w-0">
                            <span class="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0">F${idx + 1}</span>
                            <div class="min-w-0">
                                <p class="text-xs sm:text-sm font-bold text-slate-900 truncate">${safeName}</p>
                                <p class="text-[11px] text-slate-500">${item.pageCount} page${item.pageCount === 1 ? '' : 's'} &bull; ${PDFCore.formatBytes(item.size)}</p>
                            </div>
                        </div>

                        <div class="flex flex-wrap items-center gap-2 sm:justify-end">
                            <label for="${revId}" class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-blue-300 text-xs font-semibold text-slate-700 cursor-pointer">
                                <input type="checkbox" id="${revId}" name="mix_rev_${item.id}" data-rev-id="${item.id}" ${item.reversed ? 'checked' : ''} class="rounded accent-blue-600">
                                <span>Reverse Page Order</span>
                            </label>
                            <button type="button" data-up-id="${item.id}" ${idx === 0 ? 'disabled' : ''} aria-label="Move ${safeName} up" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold disabled:opacity-40 cursor-pointer">Up</button>
                            <button type="button" data-down-id="${item.id}" ${idx === queue.length - 1 ? 'disabled' : ''} aria-label="Move ${safeName} down" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold disabled:opacity-40 cursor-pointer">Down</button>
                            <button type="button" data-remove-id="${item.id}" aria-label="Remove ${safeName}" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer">
                                <i data-lucide="x" class="w-4 h-4"></i>
                            </button>
                        </div>
                    </div>
                `;
            }).join('');

            updateSummaryAndPreview();
            if (typeof lucide !== 'undefined') lucide.createIcons();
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
                        reversed: false,
                    });
                }
                outputBytes = null;
                dropzoneView?.classList.add('hidden');
                resultView?.classList.add('hidden');
                workspaceView?.classList.remove('hidden');
                progress.reset();
                renderQueueUi();
            } catch (err) {
                console.error('Alternate mix load error:', err);
                showError(PDFCore.formatPdfError(err));
            }
        }

        PDFCore.initDropzone({
            dropzoneEl: mixDropzone,
            inputEl: mixFileInput,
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

        fileListEl.addEventListener('change', (e) => {
            const revChk = e.target.closest('input[data-rev-id]');
            if (!revChk) return;
            const id = parseInt(revChk.dataset.revId || '0', 10);
            const item = queue.find((x) => x.id === id);
            if (item) {
                item.reversed = revChk.checked;
                updateSummaryAndPreview();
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

        stepInput?.addEventListener('input', updateSummaryAndPreview);

        submitBtn?.addEventListener('click', async () => {
            clearError();
            if (queue.length < 2) {
                showError('Please upload at least 2 PDF files to interleave.');
                return;
            }
            resultView?.classList.add('hidden');
            submitBtn.disabled = true;
            submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
            progress.start('Loading source documents for interleaving...');

            try {
                const { PDFDocument } = window.PDFLib;
                const srcDocs = [];
                for (let i = 0; i < queue.length; i++) {
                    srcDocs.push(await PDFDocument.load(queue[i].buffer.slice(0)));
                }

                const plan = computeInterleaveSchedule();
                const outDoc = await PDFDocument.create();

                for (let i = 0; i < plan.length; i++) {
                    const stepItem = plan[i];
                    if (i % 10 === 0) {
                        progress.update(Math.round(15 + (i / Math.max(1, plan.length)) * 75), `Interleaving page ${i + 1} of ${plan.length}...`);
                    }
                    const [copied] = await outDoc.copyPages(srcDocs[stepItem.fileIndex], [stepItem.pageZeroIndex]);
                    outDoc.addPage(copied);
                }

                progress.update(95, 'Finalizing interleaved PDF...');
                outputBytes = await outDoc.save();
                progress.complete('Interleave complete!');
                if (resultSummary) {
                    resultSummary.textContent = `Interleaved ${plan.length} total pages from ${queue.length} PDF files (${PDFCore.formatBytes(outputBytes.byteLength)}).`;
                }
                resultView?.classList.remove('hidden');
                resultView?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (err) {
                console.error('Alternate mix error:', err);
                progress.reset();
                showError(err.message || 'Failed to mix PDF documents.');
            } finally {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
            }
        });

        downloadBtn?.addEventListener('click', () => {
            if (!outputBytes) return;
            PDFCore.downloadBlob(outputBytes, 'mixed-alternated.pdf', 'application/pdf');
        });

        resetBtn?.addEventListener('click', () => {
            queue = [];
            outputBytes = null;
            if (mixFileInput) mixFileInput.value = '';
            if (addMoreInput) addMoreInput.value = '';
            if (stepInput) stepInput.value = '1';
            clearError();
            progress.reset();
            resultView?.classList.add('hidden');
            renderQueueUi();
        });
    });
})(window, document);
