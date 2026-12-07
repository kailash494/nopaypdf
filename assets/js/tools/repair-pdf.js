/**
 * NoPayPDF - Repair PDF Controller
 * Multi-tier browser PDF structural recovery:
 * 1) QPDF --check diagnostics
 * 2) QPDF structural rewrite
 * 3) Bounded JS byte-level XRef / Catalog / Trailer rebuilder + QPDF rewrite
 * 4) Lenient pdf-lib parse fallback + PDF.js page verification
 */

(function (window, document) {
    'use strict';

    function bytesToBinaryString(bytes) {
        const chunkSize = 0x8000;
        const parts = [];
        for (let i = 0; i < bytes.length; i += chunkSize) {
            parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
        }
        return parts.join('');
    }

    function binaryStringToBytes(str) {
        const out = new Uint8Array(str.length);
        for (let i = 0; i < str.length; i++) {
            out[i] = str.charCodeAt(i) & 0xff;
        }
        return out;
    }

    /**
     * Scan raw PDF bytes to reconstruct a valid xref table, Root catalog reference,
     * trailer dictionary, and startxref pointer when trailer/xref tables are corrupted.
     */
    function reconstructXrefAndTrailer(rawBytes) {
        let str = bytesToBinaryString(rawBytes);

        // Trim leading junk before %PDF- header if present
        const pdfHdrIdx = str.indexOf('%PDF-');
        if (pdfHdrIdx > 0) {
            str = str.slice(pdfHdrIdx);
        } else if (pdfHdrIdx === -1) {
            str = '%PDF-1.4\n' + str;
        }

        // Remove corrupted trailing xref/startxref/%%EOF tail strictly after the final endobj
        const lastEndObj = str.lastIndexOf('endobj');
        if (lastEndObj !== -1) {
            const afterEndObj = str.slice(lastEndObj + 6);
            if (/(?:\bxref\b|startxref|%%EOF)/.test(afterEndObj)) {
                const tailCut = afterEndObj.search(/(?:\bxref\b|startxref)/);
                if (tailCut !== -1) {
                    str = str.slice(0, lastEndObj + 6 + tailCut).trimEnd() + '\n';
                }
            }
        }

        const objRegex = /(?:^|[\r\n])\s*(\d+)\s+(\d+)\s+obj\b/g;
        const entries = new Map();
        let maxObjNum = 0;
        let rootRef = null;
        let infoRef = null;
        let pagesFallbackRef = null;

        let match;
        while ((match = objRegex.exec(str)) !== null) {
            const fullMatch = match[0];
            const digitsOffset = fullMatch.search(/\d/);
            const offset = match.index + digitsOffset;
            const objNum = parseInt(match[1], 10);
            const gen = parseInt(match[2], 10);
            if (!Number.isFinite(objNum) || objNum <= 0) continue;

            entries.set(objNum, { offset, gen });
            if (objNum > maxObjNum) maxObjNum = objNum;

            // Strictly bound object inspection at this object's endobj so adjacent objects never leak
            const endObjIdx = str.indexOf('endobj', offset);
            const bodyEnd = endObjIdx !== -1 ? Math.min(offset + 1200, endObjIdx) : Math.min(offset + 600, str.length);
            const bodySlice = str.slice(offset, bodyEnd);

            if (!rootRef && /\/Type\s*\/Catalog\b/.test(bodySlice)) {
                rootRef = `${objNum} ${gen} R`;
            } else if (!infoRef && !/\/Type\b/.test(bodySlice) && /(?:\/Title\b|\/Author\b|\/Producer\b|\/Creator\b)/.test(bodySlice)) {
                infoRef = `${objNum} ${gen} R`;
            } else if (!pagesFallbackRef && /\/Type\s*\/Pages\b/.test(bodySlice) && /\/Kids\b/.test(bodySlice)) {
                pagesFallbackRef = `${objNum} ${gen} R`;
            }
        }

        if (maxObjNum === 0) {
            return null;
        }

        let syntheticCatalog = '';
        if (!rootRef && pagesFallbackRef) {
            maxObjNum += 1;
            const catOffset = str.length;
            syntheticCatalog = `${maxObjNum} 0 obj\n<< /Type /Catalog /Pages ${pagesFallbackRef} >>\nendobj\n`;
            str += syntheticCatalog;
            entries.set(maxObjNum, { offset: catOffset, gen: 0 });
            rootRef = `${maxObjNum} 0 R`;
        }

        if (!rootRef) {
            return null;
        }

        if (!str.endsWith('\n')) str += '\n';
        const xrefOffset = str.length;
        const size = maxObjNum + 1;
        let xrefStr = `xref\n0 ${size}\n0000000000 65535 f \n`;
        for (let i = 1; i < size; i++) {
            const entry = entries.get(i);
            if (entry) {
                const offPad = String(entry.offset).padStart(10, '0');
                const genPad = String(entry.gen).padStart(5, '0');
                xrefStr += `${offPad} ${genPad} n \n`;
            } else {
                xrefStr += `0000000000 65535 f \n`;
            }
        }

        const infoLine = infoRef ? ` /Info ${infoRef}` : '';
        const trailerStr = `trailer\n<< /Size ${size} /Root ${rootRef}${infoLine} >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
        return binaryStringToBytes(str + xrefStr + trailerStr);
    }

    document.addEventListener('DOMContentLoaded', () => {
        const dropzone = document.getElementById('repair-dropzone');
        const fileInput = document.getElementById('repair-file-input');
        const workspace = document.getElementById('repair-workspace');
        const fileNameLabel = document.getElementById('file-name-label');
        const fileMetaLabel = document.getElementById('file-meta-label');
        const changeFileBtn = document.getElementById('change-file-btn');

        const submitBtn = document.getElementById('repair-submit-btn');
        const progressContainer = document.getElementById('repair-progress-container');
        const progress = PDFCore.createProgress(progressContainer);

        const diagnosticsPanel = document.getElementById('repair-diagnostics');
        const diagInitial = document.getElementById('diag-initial-status');
        const diagMethod = document.getElementById('diag-method');
        const diagPages = document.getElementById('diag-pages');
        const diagSize = document.getElementById('diag-size');
        const diagLog = document.getElementById('repair-log-output');
        const previewCanvas = document.getElementById('repair-preview-canvas');

        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-repair-btn');
        const resetBtn = document.getElementById('repair-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        let currentFile = null;
        let currentBytes = null;
        let pdfDocProxy = null;
        let resultBlob = null;
        let resultFilename = 'repaired.pdf';

        function showError(msg) {
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function hideError() {
            errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', hideError);

        async function loadFile(files) {
            hideError();
            const file = files[0];
            if (!file) return;
            const { valid, errors } = PDFCore.validateFiles([file], { maxFiles: 1, maxSizeBytes: 250 * 1024 * 1024 });
            if (!valid.length) {
                showError(errors[0] || 'Please choose a PDF file to inspect and repair.');
                return;
            }

            await PDFRender.destroyDoc(pdfDocProxy);
            pdfDocProxy = null;
            currentFile = valid[0];
            currentBytes = new Uint8Array(await PDFCore.readFileAsArrayBuffer(currentFile));
            resultBlob = null;

            fileNameLabel.textContent = currentFile.name;
            fileMetaLabel.textContent = PDFCore.formatBytes(currentFile.size);

            dropzone.classList.add('hidden');
            workspace.classList.remove('hidden');
            diagnosticsPanel.classList.add('hidden');
            resultView.classList.add('hidden');
            progress.reset();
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

        submitBtn?.addEventListener('click', async () => {
            if (!currentBytes || !currentFile) return;
            hideError();
            resultView.classList.add('hidden');
            diagnosticsPanel.classList.add('hidden');
            submitBtn.disabled = true;

            const logs = [];
            try {
                progress.update(15, 'Inspecting PDF cross-reference table and trailers...');
                const checkRes = await window.QPDFClient.checkPdf(currentBytes);
                const checkNotes = [checkRes.stdout, checkRes.stderr].filter(Boolean).join('\n').trim();
                logs.push(`--- Initial qpdf --check (exitCode ${checkRes.exitCode}) ---`);
                if (checkNotes) logs.push(checkNotes);

                diagInitial.textContent = checkRes.exitCode === 0
                    ? 'Valid (normalized)'
                    : (checkRes.exitCode === 3 ? 'Warnings detected' : 'Structural errors found');

                let recoveredBytes = null;
                let recoveryMethod = '';

                // Tier 1: QPDF direct structural repair
                progress.update(40, 'Attempting QPDF WASM structural repair...');
                const qpdfDirect = await window.QPDFClient.repairPdf(currentBytes);
                if (qpdfDirect.ok && qpdfDirect.outputBytes) {
                    recoveredBytes = new Uint8Array(qpdfDirect.outputBytes);
                    recoveryMethod = 'QPDF Structural Rewrite';
                    logs.push(`--- QPDF direct rewrite succeeded (exitCode ${qpdfDirect.exitCode}) ---`);
                } else {
                    const directMsg = [qpdfDirect.stderr, qpdfDirect.stdout].filter(Boolean).join(' ').trim();
                    logs.push(`--- QPDF direct rewrite exitCode ${qpdfDirect.exitCode}: ${directMsg || 'failed'} ---`);

                    // Tier 2: JS XRef/Catalog/Trailer reconstruction -> QPDF rewrite
                    progress.update(60, 'Scanning objects to rebuild XRef table & startxref...');
                    const rebuiltBytes = reconstructXrefAndTrailer(currentBytes);
                    if (rebuiltBytes) {
                        logs.push('--- Synthesized fresh XRef table & trailer; running QPDF rewrite ---');
                        const qpdfAfterJs = await window.QPDFClient.repairPdf(rebuiltBytes);
                        if (qpdfAfterJs.ok && qpdfAfterJs.outputBytes) {
                            recoveredBytes = new Uint8Array(qpdfAfterJs.outputBytes);
                            recoveryMethod = 'XRef Rebuild + QPDF Normalize';
                        } else {
                            recoveredBytes = rebuiltBytes;
                            recoveryMethod = 'JS XRef / Trailer Rebuild';
                        }
                    }
                }

                // Tier 3: Lenient pdf-lib salvage if still missing
                if (!recoveredBytes) {
                    progress.update(75, 'Attempting lenient object recovery...');
                    const { PDFDocument } = window.PDFLib;
                    const doc = await PDFDocument.load(currentBytes, {
                        throwOnInvalidObject: false,
                        ignoreEncryption: true,
                    });
                    if (doc.getPageCount() > 0) {
                        recoveredBytes = await doc.save({ useObjectStreams: true });
                        recoveryMethod = 'Lenient Object Salvage';
                        logs.push('--- Lenient pdf-lib object salvage succeeded ---');
                    }
                }

                if (!recoveredBytes || recoveredBytes.byteLength === 0) {
                    throw new Error('This file is too severely corrupted or truncated to reconstruct valid PDF pages.');
                }

                progress.update(88, 'Verifying recovered pages via PDF.js...');
                await PDFRender.destroyDoc(pdfDocProxy);
                const loaded = await PDFRender.loadPreviewDoc(recoveredBytes);
                pdfDocProxy = loaded.pdfProxy;
                const pageCount = loaded.numPages;

                try {
                    await PDFRender.renderPageToCanvas(pdfDocProxy, 1, { maxWidth: 360, targetCanvas: previewCanvas });
                } catch (_) {}

                resultBlob = new Blob([recoveredBytes], { type: 'application/pdf' });
                const base = currentFile.name.replace(/\.[^/.]+$/, '');
                resultFilename = PDFCore.sanitizeFilename(`${base}-repaired.pdf`, '.pdf');

                diagMethod.textContent = recoveryMethod;
                diagPages.textContent = `${pageCount} page${pageCount === 1 ? '' : 's'} intact`;
                diagSize.textContent = `${PDFCore.formatBytes(currentFile.size)} → ${PDFCore.formatBytes(resultBlob.size)}`;
                diagLog.value = logs.join('\n');
                diagnosticsPanel.classList.remove('hidden');

                progress.complete('PDF structure recovered!');
                resultSummary.textContent = `Recovered ${pageCount} page${pageCount === 1 ? '' : 's'} using ${recoveryMethod} (${PDFCore.formatBytes(resultBlob.size)}).`;
                resultView.classList.remove('hidden');
            } catch (err) {
                progress.reset();
                showError(PDFCore.formatPdfError(err, 'Could not recover readable PDF pages from this damaged file.'));
                if (logs.length) {
                    diagMethod.textContent = 'Unrecoverable';
                    diagPages.textContent = '0 pages';
                    diagSize.textContent = PDFCore.formatBytes(currentFile.size);
                    diagLog.value = logs.join('\n');
                    diagnosticsPanel.classList.remove('hidden');
                }
            } finally {
                submitBtn.disabled = false;
            }
        });

        downloadBtn?.addEventListener('click', () => {
            if (!resultBlob) return;
            PDFCore.downloadBlob(resultBlob, resultFilename, 'application/pdf');
        });

        function resetTool() {
            PDFRender.destroyDoc(pdfDocProxy);
            pdfDocProxy = null;
            currentFile = null;
            currentBytes = null;
            resultBlob = null;
            fileInput.value = '';
            diagLog.value = '';
            progress.reset();
            hideError();
            diagnosticsPanel.classList.add('hidden');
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
            PDFRender.destroyDoc(pdfDocProxy);
            pdfDocProxy = null;
        });
    });
})(window, document);
