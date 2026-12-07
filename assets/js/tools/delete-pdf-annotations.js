/**
 * NoPayPDF - Remove PDF Annotations Controller
 * Scans page /Annots arrays by subtype and losslessly removes checked subtypes
 * while leaving interactive form Widgets untouched and Link annotations preserved by default.
 */

(function (window, document) {
    'use strict';

    const KNOWN_SUBTYPES = new Set([
        'Highlight',
        'Underline',
        'StrikeOut',
        'Text',
        'FreeText',
        'Ink',
        'Stamp',
        'Popup',
        'Link',
    ]);

    function getPdfNameStr(nameObj) {
        if (!nameObj) return '';
        if (typeof nameObj.decodeText === 'function') return nameObj.decodeText();
        const encoded = nameObj.encodedName || String(nameObj);
        return encoded.startsWith('/') ? encoded.slice(1) : encoded;
    }

    document.addEventListener('DOMContentLoaded', () => {
        const dropzoneView = document.getElementById('dropzone-view');
        const annotsDropzone = document.getElementById('annots-dropzone');
        const annotsFileInput = document.getElementById('annots-file-input');
        const workspaceView = document.getElementById('workspace-view');

        const docNameEl = document.getElementById('doc-name');
        const docSizeEl = document.getElementById('doc-size');
        const docPageCountEl = document.getElementById('doc-page-count');
        const docAnnotTotalEl = document.getElementById('doc-annot-total');
        const changeFileBtn = document.getElementById('change-file-btn');

        const noAnnotsNotice = document.getElementById('no-annots-notice');
        const subtypeCheckboxes = Array.from(document.querySelectorAll('.annot-subtype-chk'));
        const selectMarkupBtn = document.getElementById('annot-select-markup-btn');
        const selectAllBtn = document.getElementById('annot-select-all-btn');
        const clearBtn = document.getElementById('annot-clear-btn');

        const scopeRadios = document.querySelectorAll('input[name="annot-scope"]');
        const customRangeInput = document.getElementById('annot-custom-range');
        const submitBtn = document.getElementById('annots-submit-btn');
        const progressContainer = document.getElementById('annots-progress-container');
        const progress = PDFCore.createProgress(progressContainer);

        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-cleaned-btn');
        const resetBtn = document.getElementById('annots-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        if (!annotsDropzone || !window.PDFLib) return;

        let currentFile = null;
        let currentBuffer = null;
        let totalPages = 0;
        let outputBytes = null;
        let outputFilename = 'cleaned.pdf';

        function showError(msg) {
            if (!errorAlert || !errorMessage) return;
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function clearError() {
            if (errorAlert) errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', clearError);

        function classifyAnnotSubtype(rawSubtype) {
            if (rawSubtype === 'Widget') return null; // Preserve AcroForm widgets
            return KNOWN_SUBTYPES.has(rawSubtype) ? rawSubtype : 'Other';
        }

        function updateCountBadges(countsMap, totalCount) {
            if (docAnnotTotalEl) {
                docAnnotTotalEl.textContent = `${totalCount} annotation${totalCount === 1 ? '' : 's'} detected`;
            }
            if (noAnnotsNotice) {
                noAnnotsNotice.classList.toggle('hidden', totalCount > 0);
            }
            subtypeCheckboxes.forEach((chk) => {
                const sub = chk.dataset.subtype || '';
                const badgeEl = document.getElementById(`annot-count-${sub.toLowerCase()}`);
                const cnt = countsMap.get(sub) || 0;
                if (badgeEl) {
                    badgeEl.textContent = String(cnt);
                    badgeEl.className = cnt > 0
                        ? 'px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 border border-blue-200 text-blue-700 tabular-nums shrink-0'
                        : 'px-2 py-0.5 rounded-full text-[11px] font-bold bg-white border border-slate-200 text-slate-400 tabular-nums shrink-0';
                }
            });
        }

        async function loadFile(file) {
            clearError();
            try {
                const ab = await PDFCore.readFileAsArrayBuffer(file);
                const { PDFDocument, PDFName, PDFArray, PDFDict } = window.PDFLib;
                const doc = await PDFDocument.load(ab.slice(0), { ignoreEncryption: false });
                const pages = doc.getPages();

                const counts = new Map();
                let totalCount = 0;

                for (const page of pages) {
                    const annotsVal = doc.context.lookup(page.node.get(PDFName.of('Annots')));
                    if (!(annotsVal instanceof PDFArray)) continue;
                    for (let i = 0; i < annotsVal.size(); i++) {
                        const entry = doc.context.lookup(annotsVal.get(i));
                        if (!(entry instanceof PDFDict)) continue;
                        const subRaw = getPdfNameStr(doc.context.lookup(entry.get(PDFName.of('Subtype'))));
                        const bucket = classifyAnnotSubtype(subRaw);
                        if (!bucket) continue;
                        counts.set(bucket, (counts.get(bucket) || 0) + 1);
                        totalCount++;
                    }
                }

                currentFile = file;
                currentBuffer = ab;
                totalPages = pages.length;
                outputBytes = null;

                if (docNameEl) docNameEl.textContent = file.name;
                if (docSizeEl) docSizeEl.textContent = PDFCore.formatBytes(file.size);
                if (docPageCountEl) docPageCountEl.textContent = String(totalPages);
                updateCountBadges(counts, totalCount);

                dropzoneView?.classList.add('hidden');
                resultView?.classList.add('hidden');
                workspaceView?.classList.remove('hidden');
                progress.reset();

                if (typeof lucide !== 'undefined') lucide.createIcons();
            } catch (err) {
                console.error('Annotations inspect error:', err);
                showError(PDFCore.formatPdfError(err));
            }
        }

        PDFCore.initDropzone({
            dropzoneEl: annotsDropzone,
            inputEl: annotsFileInput,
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
            if (annotsFileInput) {
                annotsFileInput.value = '';
                annotsFileInput.click();
            }
        });

        selectMarkupBtn?.addEventListener('click', () => {
            subtypeCheckboxes.forEach((c) => { c.checked = c.dataset.subtype !== 'Link'; });
        });
        selectAllBtn?.addEventListener('click', () => {
            subtypeCheckboxes.forEach((c) => { c.checked = true; });
        });
        clearBtn?.addEventListener('click', () => {
            subtypeCheckboxes.forEach((c) => { c.checked = false; });
        });

        scopeRadios.forEach((r) => {
            r.addEventListener('change', () => {
                if (r.value === 'custom') {
                    customRangeInput?.classList.remove('hidden');
                    customRangeInput?.focus();
                } else {
                    customRangeInput?.classList.add('hidden');
                }
            });
        });

        submitBtn?.addEventListener('click', async () => {
            if (!currentBuffer || !currentFile) return;
            clearError();
            resultView?.classList.add('hidden');

            const removeBuckets = new Set(
                subtypeCheckboxes.filter((c) => c.checked).map((c) => c.dataset.subtype)
            );
            if (removeBuckets.size === 0) {
                showError('Select at least one annotation subtype to remove.');
                return;
            }

            const scope = document.querySelector('input[name="annot-scope"]:checked')?.value || 'all';
            let targetPages = [];
            if (scope === 'all') {
                for (let i = 1; i <= totalPages; i++) targetPages.push(i);
            } else {
                const parsed = PDFRender.parsePageRanges(customRangeInput?.value || '', totalPages);
                if (!parsed.valid) {
                    showError(parsed.error || 'Please enter a valid page range.');
                    return;
                }
                targetPages = parsed.flatPages;
            }
            const targetSet = new Set(targetPages);

            submitBtn.disabled = true;
            submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
            progress.start('Stripping selected annotations...');

            try {
                const { PDFDocument, PDFName, PDFArray, PDFDict } = window.PDFLib;
                const doc = await PDFDocument.load(currentBuffer.slice(0));
                const pages = doc.getPages();

                let removedCount = 0;
                let keptCount = 0;
                const stripPopups = removeBuckets.has('Popup');

                for (let idx = 0; idx < pages.length; idx++) {
                    const pageNum = idx + 1;
                    if (!targetSet.has(pageNum)) continue;

                    const page = pages[idx];
                    const annotsVal = doc.context.lookup(page.node.get(PDFName.of('Annots')));
                    if (!(annotsVal instanceof PDFArray)) continue;

                    const keptRefs = [];
                    for (let a = 0; a < annotsVal.size(); a++) {
                        const rawRef = annotsVal.get(a);
                        const entry = doc.context.lookup(rawRef);
                        if (!(entry instanceof PDFDict)) {
                            keptRefs.push(rawRef);
                            continue;
                        }
                        const subRaw = getPdfNameStr(doc.context.lookup(entry.get(PDFName.of('Subtype'))));
                        const bucket = classifyAnnotSubtype(subRaw);
                        if (bucket && removeBuckets.has(bucket)) {
                            removedCount++;
                        } else {
                            if (stripPopups) {
                                entry.delete(PDFName.of('Popup'));
                            }
                            keptRefs.push(rawRef);
                            if (bucket) keptCount++;
                        }
                    }

                    if (keptRefs.length === 0) {
                        page.node.delete(PDFName.of('Annots'));
                    } else {
                        const newArr = PDFArray.withContext(doc.context);
                        for (const r of keptRefs) newArr.push(r);
                        page.node.set(PDFName.of('Annots'), newArr);
                    }
                }

                progress.update(85, 'Saving cleaned PDF...');
                outputBytes = await doc.save();
                const base = currentFile.name.replace(/\.pdf$/i, '') || 'document';
                outputFilename = `${base}-no-annotations.pdf`;

                progress.complete('Cleanup complete!');
                if (resultSummary) {
                    resultSummary.textContent = `Removed ${removedCount} annotation${removedCount === 1 ? '' : 's'} cleanly (${keptCount} preserved, ${PDFCore.formatBytes(outputBytes.byteLength)}).`;
                }
                resultView?.classList.remove('hidden');
                resultView?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (err) {
                console.error('Remove annotations error:', err);
                progress.reset();
                showError(err.message || 'Failed to remove annotations.');
            } finally {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
            }
        });

        downloadBtn?.addEventListener('click', () => {
            if (!outputBytes) return;
            PDFCore.downloadBlob(outputBytes, outputFilename, 'application/pdf');
        });

        function resetAll() {
            currentFile = null;
            currentBuffer = null;
            totalPages = 0;
            outputBytes = null;
            if (annotsFileInput) annotsFileInput.value = '';
            subtypeCheckboxes.forEach((c) => { c.checked = c.dataset.subtype !== 'Link'; });
            const scopeAll = document.getElementById('annot-scope-all');
            if (scopeAll) scopeAll.checked = true;
            if (customRangeInput) {
                customRangeInput.value = '';
                customRangeInput.classList.add('hidden');
            }
            clearError();
            progress.reset();
            resultView?.classList.add('hidden');
            workspaceView?.classList.add('hidden');
            dropzoneView?.classList.remove('hidden');
        }

        resetBtn?.addEventListener('click', resetAll);
    });
})(window, document);
