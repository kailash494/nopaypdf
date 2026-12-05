/**
 * NoPayPDF - Protect PDF Controller
 * Single & Batch Client-Side AES-256 / AES-128 / RC4-128 Encryption + 7 Granular Permissions
 */

(function () {
    'use strict';

    const dropzone = document.getElementById('protect-dropzone');
    const fileInput = document.getElementById('protect-file-input');
    const workspace = document.getElementById('protect-workspace');
    const fileNameLabel = document.getElementById('file-name-label');
    const fileMetaLabel = document.getElementById('file-meta-label');
    const batchList = document.getElementById('protect-batch-list');
    const addMoreBtn = document.getElementById('add-more-protect-btn');
    const addMoreInput = document.getElementById('add-more-protect-input');
    const changeFileBtn = document.getElementById('change-file-btn');
    const alreadyEncryptedBanner = document.getElementById('already-encrypted-banner');

    const encBadge = document.getElementById('protect-enc-badge');
    const userPwInput = document.getElementById('user-password-input');
    const confirmPwInput = document.getElementById('confirm-password-input');
    const ownerPwInput = document.getElementById('owner-password-input');
    const encLevelSelect = document.getElementById('protect-encryption-level');
    const pwStrengthBar = document.getElementById('password-strength-bar');
    const pwStrengthLabel = document.getElementById('password-strength-label');
    const pwMatchLabel = document.getElementById('confirm-password-match-label');

    const permPrintLow = document.getElementById('perm-print-low');
    const permPrintHigh = document.getElementById('perm-print-high');
    const permExtract = document.getElementById('perm-extract');
    const permForm = document.getElementById('perm-form');
    const permAnnotate = document.getElementById('perm-annotate');
    const permAssemble = document.getElementById('perm-assemble');
    const permModifyOther = document.getElementById('perm-modify-other');

    const submitBtn = document.getElementById('protect-submit-btn');
    const progressContainer = document.getElementById('protect-progress-container');
    const resultView = document.getElementById('result-view');
    const resultSummary = document.getElementById('result-summary');
    const resultEncLabel = document.getElementById('protect-result-enc-label');
    const autoOwnerPwCard = document.getElementById('auto-owner-pw-card');
    const copyOwnerPwBtn = document.getElementById('copy-owner-pw-btn');
    const autoOwnerPwValue = document.getElementById('auto-owner-pw-value');
    const downloadBtn = document.getElementById('download-protected-btn');
    const resetBtn = document.getElementById('protect-reset-btn');
    const errorAlert = document.getElementById('error-alert');
    const errorMessage = document.getElementById('error-message');
    const errorDismissBtn = document.getElementById('error-dismiss-btn');

    const progress = PDFCore.createProgress(progressContainer);
    let fileSeq = 0;
    let queueEntries = []; // { id, file, name, size, buffer, encrypted }
    let outputPayload = null;
    let outputFilename = 'protected.pdf';
    let outputMime = 'application/pdf';

    function generateMasterKey(length = 20) {
        const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
        const values = new Uint8Array(length);
        window.crypto.getRandomValues(values);
        let res = '';
        for (let i = 0; i < length; i++) {
            res += charset[values[i] % charset.length];
        }
        return res;
    }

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

    function updateEncBadge() {
        const level = encLevelSelect?.value || 'aes-256';
        const labels = {
            'aes-256': 'AES-256',
            'aes-128': 'AES-128',
            'rc4-128': 'RC4-128',
        };
        const text = labels[level] || 'AES-256';
        if (encBadge) {
            const span = encBadge.querySelector('span');
            if (span) span.textContent = text;
        }
    }

    if (encLevelSelect) {
        encLevelSelect.addEventListener('change', updateEncBadge);
    }

    if (permPrintHigh && permPrintLow) {
        permPrintHigh.addEventListener('change', () => {
            if (permPrintHigh.checked) permPrintLow.checked = true;
        });
        permPrintLow.addEventListener('change', () => {
            if (!permPrintLow.checked) permPrintHigh.checked = false;
        });
    }

    document.querySelectorAll('.btn-toggle-pw').forEach((btn) => {
        btn.addEventListener('click', () => {
            const targetId = btn.dataset.target;
            const input = document.getElementById(targetId);
            if (!input) return;
            const isPw = input.type === 'password';
            input.type = isPw ? 'text' : 'password';
            btn.innerHTML = `<i data-lucide="${isPw ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>`;
            if (typeof lucide !== 'undefined') lucide.createIcons();
        });
    });

    function evaluatePasswordStrength(pw) {
        if (!pw) return { score: 0, label: 'Enter at least 4 characters', color: 'bg-slate-200', width: '0%' };
        if (pw.length < 4) return { score: 1, label: 'Too short (min 4 characters)', color: 'bg-rose-500', width: '20%' };

        let pts = 0;
        if (pw.length >= 8) pts += 1;
        if (pw.length >= 12) pts += 1;
        if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) pts += 1;
        if (/[0-9]/.test(pw)) pts += 1;
        if (/[^A-Za-z0-9]/.test(pw)) pts += 1;

        if (pts <= 1) return { score: 2, label: 'Weak password', color: 'bg-orange-500', width: '40%' };
        if (pts <= 3) return { score: 3, label: 'Medium security', color: 'bg-amber-500', width: '68%' };
        return { score: 4, label: 'Strong protection', color: 'bg-emerald-500', width: '100%' };
    }

    function updateStrength() {
        const res = evaluatePasswordStrength(userPwInput?.value || '');
        if (pwStrengthBar) {
            pwStrengthBar.style.width = res.width;
            pwStrengthBar.className = `h-full transition-all duration-300 ${res.color}`;
        }
        if (pwStrengthLabel) {
            pwStrengthLabel.textContent = res.label;
        }
    }

    function checkMatch() {
        if (!pwMatchLabel) return;
        const p1 = userPwInput?.value || '';
        const p2 = confirmPwInput?.value || '';
        if (!p2) {
            pwMatchLabel.textContent = 'Passwords must match';
            pwMatchLabel.className = 'text-[11px] text-slate-400 font-medium mt-1 block';
            return;
        }
        if (p1 === p2) {
            pwMatchLabel.textContent = 'Passwords match cleanly';
            pwMatchLabel.className = 'text-[11px] text-emerald-600 font-semibold mt-1 block';
        } else {
            pwMatchLabel.textContent = 'Passwords do not match';
            pwMatchLabel.className = 'text-[11px] text-rose-600 font-semibold mt-1 block';
        }
    }

    if (userPwInput) userPwInput.addEventListener('input', () => { updateStrength(); checkMatch(); });
    if (confirmPwInput) confirmPwInput.addEventListener('input', checkMatch);

    function renderQueueUI() {
        if (queueEntries.length === 0) {
            workspace.classList.add('hidden');
            dropzone.classList.remove('hidden');
            if (alreadyEncryptedBanner) alreadyEncryptedBanner.classList.add('hidden');
            return;
        }

        const totalBytes = queueEntries.reduce((s, e) => s + e.size, 0);
        const alreadyCount = queueEntries.filter(e => e.encrypted).length;
        const readyCount = queueEntries.length - alreadyCount;

        if (queueEntries.length === 1) {
            fileNameLabel.textContent = queueEntries[0].name;
            fileMetaLabel.textContent = `${PDFCore.formatBytes(totalBytes)} • ${alreadyCount ? 'Already password-protected' : 'Ready to encrypt'}`;
            if (batchList) batchList.classList.add('hidden');
        } else {
            fileNameLabel.textContent = `${queueEntries.length} PDF files queued`;
            fileMetaLabel.textContent = `${PDFCore.formatBytes(totalBytes)} total • ${readyCount} ready to encrypt`;
            if (batchList) {
                batchList.classList.remove('hidden');
                batchList.innerHTML = queueEntries.map((entry) => `
                    <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                        <div class="min-w-0 flex items-center gap-2">
                            <span class="font-semibold text-slate-800 truncate max-w-[260px]">${PDFCore.escapeHtml(entry.name)}</span>
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${entry.encrypted ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}">
                                ${entry.encrypted ? 'Already Protected' : 'Ready'}
                            </span>
                        </div>
                        <button type="button" data-remove-id="${PDFCore.escapeHtml(entry.id)}" aria-label="Remove ${PDFCore.escapeHtml(entry.name)}" class="text-slate-400 hover:text-rose-600 p-1">
                            <i data-lucide="x" class="w-3.5 h-3.5"></i>
                        </button>
                    </div>
                `).join('');
            }
        }

        if (alreadyEncryptedBanner) {
            alreadyEncryptedBanner.classList.toggle('hidden', alreadyCount === 0);
        }
        if (submitBtn) {
            submitBtn.disabled = readyCount === 0;
        }
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    async function ingestFiles(files, replace = false) {
        clearError();
        if (resultView) resultView.classList.add('hidden');
        if (!files || files.length === 0) return;

        try {
            progress.start('Inspecting PDF document(s)...');
            await QPDFClient.init((msg) => progress.update(20, msg));

            if (replace) {
                queueEntries = [];
            }

            const errs = [];
            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                try {
                    const buf = await PDFCore.readFileAsArrayBuffer(file);
                    const status = await QPDFClient.checkPasswordStatus(buf);
                    queueEntries.push({
                        id: `prot-${++fileSeq}`,
                        file,
                        name: file.name,
                        size: file.size,
                        buffer: buf,
                        encrypted: Boolean(status.encrypted),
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
            renderQueueUI();
            progress.reset();
        } catch (err) {
            console.error('Protect ingest error:', err);
            showError(err.message || 'Failed to inspect PDF security.');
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
            renderQueueUI();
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
            if (resultView) resultView.classList.add('hidden');

            const readyFiles = queueEntries.filter(e => !e.encrypted);
            if (queueEntries.length === 0 || readyFiles.length === 0) {
                showError('At least one unencrypted PDF is required. Unlock already-protected PDFs first.');
                return;
            }

            const userPassword = userPwInput?.value || '';
            const confirmPassword = confirmPwInput?.value || '';
            const rawOwnerPassword = ownerPwInput?.value?.trim() || '';

            if (userPassword.length < 4) {
                showError('Please enter an open password of at least 4 characters.');
                userPwInput?.focus();
                return;
            }
            if (userPassword.startsWith('-') || rawOwnerPassword.startsWith('-')) {
                showError('Passwords cannot start with a hyphen (-).');
                return;
            }
            if (userPassword !== confirmPassword) {
                showError('The confirmation password does not match your open password.');
                confirmPwInput?.focus();
                return;
            }

            const autoGenerated = !rawOwnerPassword;
            const resolvedOwnerPassword = autoGenerated ? generateMasterKey(20) : rawOwnerPassword;
            const encryptionLevel = encLevelSelect?.value || 'aes-256';
            const encOptions = {
                userPassword,
                ownerPassword: resolvedOwnerPassword,
                encryptionLevel,
                allowPrintLow: Boolean(permPrintLow?.checked),
                allowPrintHigh: Boolean(permPrintHigh?.checked),
                allowExtract: Boolean(permExtract?.checked),
                allowForm: Boolean(permForm?.checked),
                allowAnnotate: Boolean(permAnnotate?.checked),
                allowAssemble: Boolean(permAssemble?.checked),
                allowModifyOther: Boolean(permModifyOther?.checked),
            };

            try {
                submitBtn.disabled = true;
                submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
                progress.start('Applying encryption...');

                const skippedCount = queueEntries.length - readyFiles.length;
                if (readyFiles.length === 1) {
                    const item = readyFiles[0];
                    progress.update(55, `Encrypting ${item.name}...`);
                    const res = await QPDFClient.encryptPdf(item.buffer, encOptions);
                    outputPayload = new Uint8Array(res.outputBytes);
                    const base = item.name.replace(/\.pdf$/i, '') || 'document';
                    outputFilename = `${base}-protected.pdf`;
                    outputMime = 'application/pdf';
                } else {
                    const zip = new window.JSZip();
                    const usedNames = new Set();
                    for (let i = 0; i < readyFiles.length; i++) {
                        const item = readyFiles[i];
                        progress.update(15 + Math.round((i / readyFiles.length) * 70), `Encrypting ${i + 1} of ${readyFiles.length}...`);
                        const res = await QPDFClient.encryptPdf(item.buffer, encOptions);
                        const base = item.name.replace(/\.pdf$/i, '').replace(/[^\w.\-]+/g, '_') || `document-${i + 1}`;
                        let zipEntryName = `${base}-protected.pdf`;
                        let suffix = 2;
                        while (usedNames.has(zipEntryName.toLowerCase())) {
                            zipEntryName = `${base}-protected-${suffix++}.pdf`;
                        }
                        usedNames.add(zipEntryName.toLowerCase());
                        zip.file(zipEntryName, res.outputBytes);
                    }
                    progress.update(90, 'Bundling encrypted ZIP archive...');
                    outputPayload = await zip.generateAsync({ type: 'blob' });
                    outputFilename = 'protected-pdfs.zip';
                    outputMime = 'application/zip';
                }

                progress.complete('Encryption complete!');

                const labelMap = { 'aes-256': 'AES-256 Bit', 'aes-128': 'AES-128 Bit', 'rc4-128': 'RC4-128 Bit' };
                if (resultEncLabel) resultEncLabel.textContent = labelMap[encryptionLevel] || 'AES-256 Bit';

                const skipNote = skippedCount > 0 ? ` (${skippedCount} already-encrypted file${skippedCount === 1 ? '' : 's'} skipped.)` : '';
                const outBytesLen = outputPayload instanceof Blob ? outputPayload.size : outputPayload.byteLength;
                if (resultSummary) {
                    resultSummary.textContent = readyFiles.length === 1
                        ? `Secured "${outputFilename}" (${PDFCore.formatBytes(outBytesLen)}) with ${labelMap[encryptionLevel] || 'AES-256'}.${skipNote}`
                        : `Secured ${readyFiles.length} PDF files in "${outputFilename}" (${PDFCore.formatBytes(outBytesLen)}).${skipNote}`;
                }

                if (downloadBtn) {
                    const span = downloadBtn.querySelector('span');
                    if (span) span.textContent = readyFiles.length === 1 ? 'Download Protected PDF' : `Download Protected ZIP (${readyFiles.length} PDFs)`;
                }

                if (autoOwnerPwCard && autoOwnerPwValue) {
                    if (autoGenerated) {
                        autoOwnerPwValue.textContent = resolvedOwnerPassword;
                        autoOwnerPwCard.classList.remove('hidden');
                    } else {
                        autoOwnerPwCard.classList.add('hidden');
                        autoOwnerPwValue.textContent = '';
                    }
                }

                if (resultView) {
                    resultView.classList.remove('hidden');
                    resultView.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            } catch (err) {
                console.error('Protection error:', err);
                showError(err.message || 'Encryption failed while locking PDF.');
                progress.reset();
            } finally {
                submitBtn.disabled = false;
                submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
            }
        });
    }

    if (copyOwnerPwBtn && autoOwnerPwValue) {
        copyOwnerPwBtn.addEventListener('click', async () => {
            const val = autoOwnerPwValue.textContent.trim();
            if (!val) return;
            try {
                await navigator.clipboard.writeText(val);
                copyOwnerPwBtn.textContent = 'Copied!';
                setTimeout(() => { copyOwnerPwBtn.textContent = 'Copy Key'; }, 2000);
            } catch (_) {}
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

            if (userPwInput) { userPwInput.value = ''; userPwInput.type = 'password'; }
            if (confirmPwInput) { confirmPwInput.value = ''; confirmPwInput.type = 'password'; }
            if (ownerPwInput) { ownerPwInput.value = ''; ownerPwInput.type = 'password'; }
            if (encLevelSelect) encLevelSelect.value = 'aes-256';
            updateEncBadge();

            [permPrintLow, permPrintHigh, permExtract, permForm, permAnnotate, permAssemble, permModifyOther]
                .filter(Boolean).forEach((chk) => { chk.checked = true; });

            if (autoOwnerPwCard) autoOwnerPwCard.classList.add('hidden');
            if (autoOwnerPwValue) autoOwnerPwValue.textContent = '';

            updateStrength();
            checkMatch();
            clearError();
            progress.reset();

            if (alreadyEncryptedBanner) alreadyEncryptedBanner.classList.add('hidden');
            if (resultView) resultView.classList.add('hidden');
            if (workspace) workspace.classList.add('hidden');
            if (dropzone) dropzone.classList.remove('hidden');
        });
    }
})();
