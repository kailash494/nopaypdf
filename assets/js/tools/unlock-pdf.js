/**
 * NoPayPDF - Unlock PDF Controller
 * Single & Batch Client-Side QPDF Password Removal & Permissions Stripping
 */

(function () {
    'use strict';

    const dropzone = document.getElementById('unlock-dropzone');
    const fileInput = document.getElementById('unlock-file-input');
    const workspace = document.getElementById('unlock-workspace');
    const fileNameLabel = document.getElementById('file-name-label');
    const fileMetaLabel = document.getElementById('file-meta-label');
    const batchList = document.getElementById('unlock-batch-list');
    const addMoreBtn = document.getElementById('add-more-unlock-btn');
    const addMoreInput = document.getElementById('add-more-unlock-input');
    const changeFileBtn = document.getElementById('change-file-btn');

    const statusNotEncrypted = document.getElementById('status-not-encrypted');
    const statusOwnerRestricted = document.getElementById('status-owner-restricted');
    const statusPasswordRequired = document.getElementById('status-password-required');
    const unlockPasswordInput = document.getElementById('unlock-password-input');
    const toggleUnlockPwBtn = document.getElementById('btn-toggle-unlock-pw');
    const unlockInputError = document.getElementById('unlock-input-error');

    const submitBtn = document.getElementById('unlock-submit-btn');
    const progressContainer = document.getElementById('unlock-progress-container');
    const resultView = document.getElementById('result-view');
    const resultSummary = document.getElementById('result-summary');
    const restrictionsCard = document.getElementById('restrictions-removed-card');
    const restrictionsBadges = document.getElementById('restrictions-removed-badges');
    const downloadBtn = document.getElementById('download-unlocked-btn');
    const resetBtn = document.getElementById('unlock-reset-btn');
    const errorAlert = document.getElementById('error-alert');
    const errorMessage = document.getElementById('error-message');
    const errorDismissBtn = document.getElementById('error-dismiss-btn');

    const progress = PDFCore.createProgress(progressContainer);
    let fileSeq = 0;
    let queueEntries = []; // { id, file, name, size, buffer, exitCode }
    let outputPayload = null;
    let outputFilename = 'unlocked.pdf';
    let outputMime = 'application/pdf';

    function showError(msg) {
        if (!errorAlert || !errorMessage) return;
        errorMessage.textContent = msg;
        errorAlert.classList.remove('hidden');
    }

    function clearError() {
        if (errorAlert) errorAlert.classList.add('hidden');
    }

    function showInputError(msg) {
        if (!unlockInputError) return;
        unlockInputError.textContent = msg;
        unlockInputError.classList.remove('hidden');
        if (unlockPasswordInput) {
            unlockPasswordInput.classList.add('border-rose-500', 'ring-2', 'ring-rose-200');
        }
    }

    function clearInputError() {
        if (!unlockInputError) return;
        unlockInputError.classList.add('hidden');
        if (unlockPasswordInput) {
            unlockPasswordInput.classList.remove('border-rose-500', 'ring-2', 'ring-rose-200');
        }
    }

    if (errorDismissBtn) {
        errorDismissBtn.addEventListener('click', clearError);
    }

    if (toggleUnlockPwBtn && unlockPasswordInput) {
        toggleUnlockPwBtn.addEventListener('click', () => {
            const isPw = unlockPasswordInput.type === 'password';
            unlockPasswordInput.type = isPw ? 'text' : 'password';
            toggleUnlockPwBtn.innerHTML = `<i data-lucide="${isPw ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>`;
            if (typeof lucide !== 'undefined') lucide.createIcons();
        });
    }

    if (unlockPasswordInput) {
        unlockPasswordInput.addEventListener('input', clearInputError);
        unlockPasswordInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                submitBtn?.click();
            }
        });
    }

    function renderQueueStatusUI() {
        if (statusNotEncrypted) statusNotEncrypted.classList.add('hidden');
        if (statusOwnerRestricted) statusOwnerRestricted.classList.add('hidden');
        if (statusPasswordRequired) statusPasswordRequired.classList.add('hidden');
        if (submitBtn) submitBtn.classList.remove('hidden');

        if (queueEntries.length === 0) {
            workspace.classList.add('hidden');
            dropzone.classList.remove('hidden');
            return;
        }

        const totalBytes = queueEntries.reduce((s, e) => s + e.size, 0);
        const needPwCount = queueEntries.filter(e => e.exitCode === 0).length;
        const ownerOnlyCount = queueEntries.filter(e => e.exitCode === 3).length;
        const openCount = queueEntries.filter(e => e.exitCode === 2).length;
        const lockedCount = needPwCount + ownerOnlyCount;

        if (queueEntries.length === 1) {
            const item = queueEntries[0];
            fileNameLabel.textContent = item.name;
            fileMetaLabel.textContent = PDFCore.formatBytes(item.size);
            if (batchList) batchList.classList.add('hidden');

            if (item.exitCode === 2) {
                if (statusNotEncrypted) statusNotEncrypted.classList.remove('hidden');
                if (submitBtn) submitBtn.classList.add('hidden');
            } else if (item.exitCode === 3) {
                if (statusOwnerRestricted) statusOwnerRestricted.classList.remove('hidden');
                const span = submitBtn?.querySelector('span');
                if (span) span.textContent = 'Remove Restrictions Now';
            } else {
                if (statusPasswordRequired) statusPasswordRequired.classList.remove('hidden');
                const span = submitBtn?.querySelector('span');
                if (span) span.textContent = 'Unlock PDF Document';
                setTimeout(() => unlockPasswordInput?.focus(), 120);
            }
        } else {
            fileNameLabel.textContent = `${queueEntries.length} PDF files queued`;
            fileMetaLabel.textContent = `${PDFCore.formatBytes(totalBytes)} total • ${lockedCount} protected`;

            if (batchList) {
                batchList.classList.remove('hidden');
                batchList.innerHTML = queueEntries.map((entry) => {
                    const badge = entry.exitCode === 2
                        ? { text: 'Already Unlocked', cls: 'bg-emerald-100 text-emerald-800' }
                        : (entry.exitCode === 3
                            ? { text: 'Restrictions Only', cls: 'bg-blue-100 text-blue-800' }
                            : { text: 'Password Required', cls: 'bg-amber-100 text-amber-800' });
                    return `
                        <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                            <div class="min-w-0 flex items-center gap-2">
                                <span class="font-semibold text-slate-800 truncate max-w-[260px]">${PDFCore.escapeHtml(entry.name)}</span>
                                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.cls}">${badge.text}</span>
                            </div>
                            <button type="button" data-remove-id="${PDFCore.escapeHtml(entry.id)}" aria-label="Remove ${PDFCore.escapeHtml(entry.name)}" class="text-slate-400 hover:text-rose-600 p-1">
                                <i data-lucide="x" class="w-3.5 h-3.5"></i>
                            </button>
                        </div>
                    `;
                }).join('');
            }

            if (lockedCount === 0) {
                if (statusNotEncrypted) statusNotEncrypted.classList.remove('hidden');
                if (submitBtn) submitBtn.classList.add('hidden');
            } else {
                if (ownerOnlyCount > 0 && statusOwnerRestricted) {
                    statusOwnerRestricted.classList.remove('hidden');
                }
                if (needPwCount > 0 && statusPasswordRequired) {
                    statusPasswordRequired.classList.remove('hidden');
                }
                const span = submitBtn?.querySelector('span');
                if (span) span.textContent = `Unlock ${lockedCount} Protected PDF${lockedCount === 1 ? '' : 's'}`;
            }
        }

        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    async function ingestFiles(files, replace = false) {
        clearError();
        clearInputError();
        if (resultView) resultView.classList.add('hidden');
        if (restrictionsCard) restrictionsCard.classList.add('hidden');
        if (unlockPasswordInput) {
            unlockPasswordInput.value = '';
            unlockPasswordInput.type = 'password';
        }
        if (!files || files.length === 0) return;

        try {
            progress.start('Analyzing PDF encryption status...');
            await QPDFClient.init((msg) => progress.update(20, msg));

            if (replace) {
                queueEntries = [];
            }

            const errs = [];
            for (const file of files) {
                try {
                    const buf = await PDFCore.readFileAsArrayBuffer(file);
                    const head = new TextDecoder('latin1').decode(buf.slice(0, 1024));
                    if (!head.includes('%PDF-')) {
                        throw new Error('Not a valid PDF document.');
                    }
                    const status = await QPDFClient.checkPasswordStatus(buf);
                    queueEntries.push({
                        id: `unlk-${++fileSeq}`,
                        file,
                        name: file.name,
                        size: file.size,
                        buffer: buf,
                        exitCode: status.exitCode,
                    });
                } catch (err) {
                    errs.push(`"${file.name}": ${err.message || 'Unreadable PDF'}`);
                }
            }

            if (errs.length > 0) showError(errs.join(' '));

            if (queueEntries.length > 0) {
                dropzone.classList.add('hidden');
                workspace.classList.remove('hidden');
            }
            renderQueueStatusUI();
            progress.reset();
        } catch (err) {
            console.error('Unlock inspection error:', err);
            showError(err.message || 'Could not inspect this document.');
            progress.reset();
        }
    }

    PDFCore.initDropzone({
        dropzoneEl: dropzone,
        inputEl: fileInput,
        accept: '.pdf,application/pdf',
        acceptExtensions: ['pdf'],
        acceptMimeTypes: ['application/pdf'],
        multiple: true,
        onFilesAdded: (files) => ingestFiles(files, true),
        onError: (errs) => showError(errs.join(' ')),
    });

    if (addMoreBtn && addMoreInput) {
        addMoreBtn.addEventListener('click', () => {
            addMoreInput.value = '';
            addMoreInput.click();
        });
        addMoreInput.addEventListener('change', () => {
            if (addMoreInput.files && addMoreInput.files.length > 0) {
                const { valid, errors } = PDFCore.validateFiles(addMoreInput.files, {
                    acceptExtensions: ['pdf'],
                    acceptMimeTypes: ['application/pdf'],
                    multiple: true,
                });
                if (errors.length > 0) showError(errors.join(' '));
                if (valid.length > 0) ingestFiles(valid, false);
            }
        });
    }

    if (batchList) {
        batchList.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-remove-id]');
            if (!btn) return;
            const id = btn.getAttribute('data-remove-id');
            queueEntries = queueEntries.filter(entry => entry.id !== id);
            renderQueueStatusUI();
        });
    }

    if (changeFileBtn) {
        changeFileBtn.addEventListener('click', () => {
            if (fileInput) {
                fileInput.value = '';
                fileInput.click();
            }
        });
    }

    if (submitBtn) {
        submitBtn.addEventListener('click', async () => {
            clearError();
            clearInputError();
            if (resultView) resultView.classList.add('hidden');
            if (restrictionsCard) restrictionsCard.classList.add('hidden');

            const targets = queueEntries.filter(e => e.exitCode === 0 || e.exitCode === 3);
            if (targets.length === 0) {
                showError('No encrypted or restricted PDFs queued.');
                return;
            }

            const password = unlockPasswordInput?.value || '';
            const anyNeedsPw = targets.some(e => e.exitCode === 0);
            if (anyNeedsPw && !password) {
                showInputError('Please enter the document open password.');
                unlockPasswordInput?.focus();
                return;
            }

            try {
                submitBtn.disabled = true;
                submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
                progress.start('Decrypting PDF document(s)...');

                const decryptedResults = [];
                const removedSet = new Set();
                const failedMessages = [];

                for (let i = 0; i < targets.length; i++) {
                    const entry = targets[i];
                    const usedPw = entry.exitCode === 0 ? password : '';
                    progress.update(15 + Math.round((i / targets.length) * 70), `Decrypting ${entry.name}...`);

                    try {
                        const res = await QPDFClient.decryptPdf(entry.buffer, usedPw);
                        const encInfo = await QPDFClient.getEncryptionInfo(entry.buffer, usedPw);
                        (encInfo.restrictionsRemoved || []).forEach(r => removedSet.add(r));
                        decryptedResults.push({ entry, bytes: res.outputBytes });
                    } catch (err) {
                        if (targets.length === 1) {
                            throw err;
                        }
                        failedMessages.push(`${entry.name}: ${err.message}`);
                    }
                }

                if (decryptedResults.length === 0) {
                    throw new Error(failedMessages[0] || 'Decryption failed.');
                }

                if (decryptedResults.length === 1) {
                    const item = decryptedResults[0];
                    outputPayload = new Uint8Array(item.bytes);
                    const base = item.entry.name.replace(/\.pdf$/i, '') || 'document';
                    outputFilename = `${base}-unlocked.pdf`;
                    outputMime = 'application/pdf';
                } else {
                    const zip = new window.JSZip();
                    const usedNames = new Set();
                    for (let i = 0; i < decryptedResults.length; i++) {
                        const { entry, bytes } = decryptedResults[i];
                        const base = entry.name.replace(/\.pdf$/i, '').replace(/[^\w.\-]+/g, '_') || `document-${i + 1}`;
                        let entryName = `${base}-unlocked.pdf`;
                        let suffix = 2;
                        while (usedNames.has(entryName.toLowerCase())) {
                            entryName = `${base}-unlocked-${suffix++}.pdf`;
                        }
                        usedNames.add(entryName.toLowerCase());
                        zip.file(entryName, bytes);
                    }
                    progress.update(90, 'Bundling unlocked ZIP archive...');
                    outputPayload = await zip.generateAsync({ type: 'blob' });
                    outputFilename = 'unlocked-pdfs.zip';
                    outputMime = 'application/zip';
                }

                progress.complete('Decryption complete!');

                const outSize = outputPayload instanceof Blob ? outputPayload.size : outputPayload.byteLength;
                const partialWarn = failedMessages.length > 0 ? ` (${failedMessages.length} file could not be unlocked with the supplied password.)` : '';
                if (resultSummary) {
                    resultSummary.textContent = decryptedResults.length === 1
                        ? `Unlocked "${outputFilename}" (${PDFCore.formatBytes(outSize)}).${partialWarn}`
                        : `Unlocked ${decryptedResults.length} PDF files into "${outputFilename}" (${PDFCore.formatBytes(outSize)}).${partialWarn}`;
                }

                if (downloadBtn) {
                    const span = downloadBtn.querySelector('span');
                    if (span) span.textContent = decryptedResults.length === 1 ? 'Download Unlocked PDF' : `Download Unlocked ZIP (${decryptedResults.length} PDFs)`;
                }

                if (restrictionsCard && restrictionsBadges && removedSet.size > 0) {
                    restrictionsBadges.innerHTML = Array.from(removedSet).map(label => (
                        `<span class="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-semibold border border-emerald-200">${PDFCore.escapeHtml(label)} Removed</span>`
                    )).join('');
                    restrictionsCard.classList.remove('hidden');
                }

                if (failedMessages.length > 0) {
                    showError(failedMessages.join(' | '));
                }

                if (resultView) {
                    resultView.classList.remove('hidden');
                    resultView.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            } catch (err) {
                progress.reset();
                const msg = err.message || 'Decryption failed.';
                const lower = msg.toLowerCase();
                if (lower.includes('corrupt') || lower.includes('damaged') || lower.includes('valid pdf')) {
                    showError(msg);
                } else {
                    showInputError(msg);
                    unlockPasswordInput?.focus();
                    unlockPasswordInput?.select();
                }
            } finally {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
            }
        });
    }

    if (downloadBtn) {
        downloadBtn.addEventListener('click', () => {
            if (!outputPayload) return;
            PDFCore.downloadBlob(outputPayload, outputFilename, outputMime);
        });
    }

    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            queueEntries = [];
            outputPayload = null;
            if (fileInput) fileInput.value = '';
            if (addMoreInput) addMoreInput.value = '';
            if (unlockPasswordInput) {
                unlockPasswordInput.value = '';
                unlockPasswordInput.type = 'password';
            }
            if (restrictionsCard) restrictionsCard.classList.add('hidden');
            clearInputError();
            clearError();
            progress.reset();
            if (resultView) resultView.classList.add('hidden');
            if (workspace) workspace.classList.add('hidden');
            if (dropzone) dropzone.classList.remove('hidden');
        });
    }
})();
