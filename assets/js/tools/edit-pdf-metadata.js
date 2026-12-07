/**
 * NoPayPDF - Edit & Strip PDF Metadata Controller
 * Inspects Info dictionary & XMP metadata via pdf-lib with { updateMetadata: false },
 * edits standard metadata keys, or performs deep privacy stripping cleanly in-browser.
 */

(function (window, document) {
    'use strict';

    function detectPdfVersion(bytes) {
        try {
            const header = new TextDecoder('ascii').decode(bytes.slice(0, 32));
            const m = header.match(/%PDF-(\d+\.\d+)/);
            return m ? `PDF ${m[1]}` : 'Unknown';
        } catch (_) {
            return 'Unknown';
        }
    }

    function getInfoDictionary(doc) {
        const infoRef = doc.context.trailerInfo.Info;
        if (!infoRef) return null;
        const lookedUp = doc.context.lookup(infoRef);
        return lookedUp && typeof lookedUp.keys === 'function' ? lookedUp : null;
    }

    document.addEventListener('DOMContentLoaded', () => {
        const dropzone = document.getElementById('meta-dropzone');
        const fileInput = document.getElementById('meta-file-input');
        const workspace = document.getElementById('meta-workspace');
        const fileNameLabel = document.getElementById('file-name-label');
        const fileMetaLabel = document.getElementById('file-meta-label');
        const changeFileBtn = document.getElementById('change-file-btn');

        const diagPages = document.getElementById('meta-diag-pages');
        const diagVersion = document.getElementById('meta-diag-version');
        const diagInfoCount = document.getElementById('meta-diag-info-count');
        const diagXmp = document.getElementById('meta-diag-xmp');

        const titleInput = document.getElementById('meta-title');
        const authorInput = document.getElementById('meta-author');
        const subjectInput = document.getElementById('meta-subject');
        const keywordsInput = document.getElementById('meta-keywords');
        const creatorInput = document.getElementById('meta-creator');
        const producerInput = document.getElementById('meta-producer');
        const removeXmpChk = document.getElementById('meta-remove-xmp');

        const stripBtn = document.getElementById('meta-strip-btn');
        const saveBtn = document.getElementById('meta-save-btn');
        const progressContainer = document.getElementById('meta-progress-container');
        const progress = PDFCore.createProgress(progressContainer);

        const resultView = document.getElementById('result-view');
        const resultTitle = document.getElementById('result-title');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-meta-btn');
        const resetBtn = document.getElementById('meta-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        let currentFile = null;
        let currentBytes = null;
        let resultBlob = null;
        let resultFilename = 'document-metadata.pdf';

        function showError(msg) {
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function hideError() {
            errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', hideError);

        function refreshDiagnostics(doc, bytes) {
            const infoDict = getInfoDictionary(doc);
            const infoCount = infoDict ? Array.from(infoDict.keys()).length : 0;
            const hasXmp = doc.catalog.has(window.PDFLib.PDFName.of('Metadata'));

            diagPages.textContent = String(doc.getPageCount());
            diagVersion.textContent = detectPdfVersion(bytes);
            diagInfoCount.textContent = `${infoCount} key${infoCount === 1 ? '' : 's'}`;
            diagXmp.textContent = hasXmp ? 'Present (XML)' : 'None';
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
                const bytes = new Uint8Array(await PDFCore.readFileAsArrayBuffer(valid[0]));
                const { PDFDocument } = window.PDFLib;
                const doc = await PDFDocument.load(bytes, { updateMetadata: false });

                currentFile = valid[0];
                currentBytes = bytes;
                resultBlob = null;

                const pageCount = doc.getPageCount();
                fileNameLabel.textContent = currentFile.name;
                fileMetaLabel.textContent = `${PDFCore.formatBytes(currentFile.size)} \u2022 ${pageCount} page${pageCount === 1 ? '' : 's'}`;

                titleInput.value = doc.getTitle() || '';
                authorInput.value = doc.getAuthor() || '';
                subjectInput.value = doc.getSubject() || '';
                const kw = doc.getKeywords();
                keywordsInput.value = Array.isArray(kw) ? kw.join(', ') : (kw || '');
                creatorInput.value = doc.getCreator() || '';
                producerInput.value = doc.getProducer() || '';
                removeXmpChk.checked = false;

                refreshDiagnostics(doc, bytes);

                dropzone.classList.add('hidden');
                workspace.classList.remove('hidden');
                resultView.classList.add('hidden');
                progress.reset();
            } catch (err) {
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

        async function exportMetadata(stripAll) {
            if (!currentBytes || !currentFile) return;
            hideError();
            resultView.classList.add('hidden');
            saveBtn.disabled = true;
            stripBtn.disabled = true;

            try {
                const { PDFDocument, PDFName } = window.PDFLib;
                progress.update(20, stripAll ? 'Stripping Info & XMP metadata...' : 'Updating PDF metadata...');

                const doc = await PDFDocument.load(currentBytes, { updateMetadata: false });

                if (stripAll) {
                    const infoDict = getInfoDictionary(doc);
                    if (infoDict) {
                        for (const k of Array.from(infoDict.keys())) {
                            infoDict.delete(k);
                        }
                    }
                    delete doc.context.trailerInfo.Info;
                    doc.catalog.delete(PDFName.of('Metadata'));

                    titleInput.value = '';
                    authorInput.value = '';
                    subjectInput.value = '';
                    keywordsInput.value = '';
                    creatorInput.value = '';
                    producerInput.value = '';
                    removeXmpChk.checked = true;
                } else {
                    const infoDict = getInfoDictionary(doc);
                    const applyOrDelete = (setter, keyName, rawVal) => {
                        const val = String(rawVal || '').trim();
                        if (val) {
                            setter(val);
                        } else if (infoDict) {
                            infoDict.delete(PDFName.of(keyName));
                        }
                    };

                    applyOrDelete((v) => doc.setTitle(v), 'Title', titleInput.value);
                    applyOrDelete((v) => doc.setAuthor(v), 'Author', authorInput.value);
                    applyOrDelete((v) => doc.setSubject(v), 'Subject', subjectInput.value);
                    applyOrDelete((v) => doc.setCreator(v), 'Creator', creatorInput.value);
                    applyOrDelete((v) => doc.setProducer(v), 'Producer', producerInput.value);

                    const kwParts = String(keywordsInput.value || '')
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean);
                    if (kwParts.length > 0) {
                        doc.setKeywords(kwParts);
                    } else if (infoDict) {
                        infoDict.delete(PDFName.of('Keywords'));
                    }

                    if (removeXmpChk.checked) {
                        doc.catalog.delete(PDFName.of('Metadata'));
                    }
                }

                progress.update(75, 'Saving PDF...');
                const outBytes = await doc.save({ updateMetadata: false, useObjectStreams: true });
                resultBlob = new Blob([outBytes], { type: 'application/pdf' });
                const base = currentFile.name.replace(/\.[^/.]+$/, '');
                resultFilename = PDFCore.sanitizeFilename(
                    stripAll ? `${base}-clean.pdf` : `${base}-metadata.pdf`,
                    '.pdf'
                );

                // Re-inspect written document to display verified post-save diagnostics
                const verifyDoc = await PDFDocument.load(outBytes, { updateMetadata: false });
                refreshDiagnostics(verifyDoc, outBytes);

                progress.complete(stripAll ? 'All metadata stripped cleanly!' : 'Metadata saved!');
                resultTitle.textContent = stripAll ? 'All Metadata Stripped!' : 'Metadata Updated!';
                resultSummary.textContent = stripAll
                    ? `All PDF Info keys and XMP catalog metadata removed (${PDFCore.formatBytes(resultBlob.size)}).`
                    : `Document properties updated and saved (${PDFCore.formatBytes(resultBlob.size)}).`;
                resultView.classList.remove('hidden');
            } catch (err) {
                progress.reset();
                showError(PDFCore.formatPdfError(err, 'Failed to update PDF metadata.'));
            } finally {
                saveBtn.disabled = false;
                stripBtn.disabled = false;
            }
        }

        saveBtn?.addEventListener('click', () => exportMetadata(false));
        stripBtn?.addEventListener('click', () => exportMetadata(true));

        downloadBtn?.addEventListener('click', () => {
            if (!resultBlob) return;
            PDFCore.downloadBlob(resultBlob, resultFilename, 'application/pdf');
        });

        function resetTool() {
            currentFile = null;
            currentBytes = null;
            resultBlob = null;
            fileInput.value = '';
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
    });
})(window, document);
