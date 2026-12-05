/**
 * NoPayPDF - Organize PDF Tool
 * 100% Client-Side Page Sorting, Rotation, Multi-Select Bulk Ops, Blank Insertion & Magnifier
 */

document.addEventListener('DOMContentLoaded', () => {
    const MAX_HISTORY = 20;

    const dropzoneView = document.getElementById('dropzone-view');
    const organizeDropzone = document.getElementById('organize-dropzone');
    const organizeFileInput = document.getElementById('organize-file-input');
    const workspaceView = document.getElementById('workspace-view');
    const totalPagesBadge = document.getElementById('total-pages-badge');

    const addMoreBtn = document.getElementById('add-more-pdf-btn');
    const addMoreInput = document.getElementById('add-more-pdf-input');
    const insertBlankBtn = document.getElementById('insert-blank-btn');
    const rotateAllLeftBtn = document.getElementById('rotate-all-left-btn');
    const rotateAllRightBtn = document.getElementById('rotate-all-right-btn');
    const reverseAllBtn = document.getElementById('reverse-all-btn');
    const zoomButtons = Array.from(document.querySelectorAll('[data-org-zoom]'));
    const undoBtn = document.getElementById('undo-btn');
    const resetOriginalBtn = document.getElementById('reset-original-btn');

    const orgSelectAll = document.getElementById('org-select-all');
    const orgSelectOdd = document.getElementById('org-select-odd');
    const orgSelectEven = document.getElementById('org-select-even');
    const orgSelectInvert = document.getElementById('org-select-invert');
    const orgSelectClear = document.getElementById('org-select-clear');
    const orgSelectedCount = document.getElementById('org-selected-count');

    const bulkRotateLeft = document.getElementById('org-bulk-rotate-left');
    const bulkRotateRight = document.getElementById('org-bulk-rotate-right');
    const bulkRotate180 = document.getElementById('org-bulk-rotate-180');
    const bulkDuplicate = document.getElementById('org-bulk-duplicate');
    const bulkDelete = document.getElementById('org-bulk-delete');
    const extractSelectedBtn = document.getElementById('org-extract-selected-btn');

    const pagesGrid = document.getElementById('pages-grid');
    const outputNameInput = document.getElementById('organize-output-name');
    const savePdfBtn = document.getElementById('save-pdf-btn');
    const progressContainer = document.getElementById('organize-progress-container');
    const resultView = document.getElementById('result-view');
    const resultSummary = document.getElementById('result-summary');
    const downloadOrganizedBtn = document.getElementById('download-organized-btn');
    const organizeResetBtn = document.getElementById('organize-reset-btn');

    const magnifierModal = document.getElementById('organize-magnifier-modal');
    const magnifierTitle = document.getElementById('magnifier-title');
    const magnifierPrevBtn = document.getElementById('magnifier-prev-btn');
    const magnifierNextBtn = document.getElementById('magnifier-next-btn');
    const magnifierCloseBtn = document.getElementById('magnifier-close-btn');
    const magnifierCanvas = document.getElementById('magnifier-canvas');

    const errorAlert = document.getElementById('error-alert');
    const errorMessage = document.getElementById('error-message');
    const errorDismissBtn = document.getElementById('error-dismiss-btn');

    if (!organizeDropzone || !pagesGrid || !window.PDFLib) return;

    let uidSeq = 0;
    let renderGen = 0;
    let sourceFiles = []; // { file, name, bytes, pdfProxy, pageSizes: [{w, h}] }
    let pages = []; // { uid, sourceFileIndex, sourcePageIndex, isBlank, widthPt, heightPt, rotationDelta, selected }
    let historyStack = [];
    let initialSnapshot = [];
    const thumbCache = new Map();

    let zoomDensity = 'md';
    let dragSourceUid = null;
    let lastClickedIndex = null;
    let magnifiedIndex = -1;
    let lastFocusTrigger = null;

    let lastExportBytes = null;
    let lastExportName = 'organized.pdf';

    function formatBytes(bytes) {
        if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
        const units = ['B', 'KB', 'MB', 'GB'];
        const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
        return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function showError(msg) {
        if (!errorAlert || !errorMessage) return;
        errorMessage.textContent = msg;
        errorAlert.classList.remove('hidden');
    }

    function hideError() {
        if (errorAlert) errorAlert.classList.add('hidden');
    }

    function renderProgress(pct, label) {
        if (!progressContainer) return;
        if (pct === null) {
            progressContainer.innerHTML = '';
            return;
        }
        const safePct = Math.max(0, Math.min(100, Math.round(pct)));
        progressContainer.innerHTML = `
            <div class="space-y-1.5 pt-2">
                <div class="flex items-center justify-between text-xs font-semibold text-slate-600">
                    <span>${escapeHtml(label || 'Processing...')}</span>
                    <span>${safePct}%</span>
                </div>
                <div class="w-full h-2 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuenow="${safePct}" aria-valuemin="0" aria-valuemax="100">
                    <div class="h-full bg-blue-600 transition-all duration-200" style="width:${safePct}%"></div>
                </div>
            </div>
        `;
    }

    function refreshIcons() {
        if (window.lucide && typeof window.lucide.createIcons === 'function') {
            window.lucide.createIcons();
        }
    }

    function clonePages(list) {
        return list.map(p => ({ ...p }));
    }

    function pushHistory() {
        historyStack.push(clonePages(pages));
        if (historyStack.length > MAX_HISTORY) {
            historyStack.shift();
        }
        if (undoBtn) {
            undoBtn.disabled = historyStack.length === 0;
        }
    }

    function destroyAllResources() {
        renderGen++;
        for (const sf of sourceFiles) {
            if (sf && sf.pdfProxy) {
                window.PDFRender.destroyDoc(sf.pdfProxy);
            }
        }
        sourceFiles = [];
        pages = [];
        historyStack = [];
        initialSnapshot = [];
        thumbCache.clear();
    }

    async function loadIncomingPdfFiles(validFiles) {
        hideError();
        if (!validFiles || validFiles.length === 0) return;
        const errors = [];

        for (const file of validFiles) {
            try {
                const buf = await file.arrayBuffer();
                const bytes = new Uint8Array(buf);
                let pdfDoc;
                try {
                    pdfDoc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: false });
                } catch (err) {
                    const msg = String(err && err.message || '');
                    if (msg.toLowerCase().includes('encrypt')) {
                        throw new Error(`"${file.name}" is password-protected. Unlock it first in Unlock PDF.`);
                    }
                    throw new Error(`"${file.name}" is not a valid PDF file.`);
                }

                const { pdfProxy, numPages } = await window.PDFRender.loadPreviewDocument(bytes);
                const pageSizes = [];
                for (let i = 0; i < pdfDoc.getPageCount(); i++) {
                    const box = window.PDFRender.getEffectivePageBox(pdfDoc.getPage(i));
                    pageSizes.push({ w: box.visualWidth, h: box.visualHeight });
                }

                if (sourceFiles.length > 0 && pages.length > 0) {
                    pushHistory();
                }

                const fileIdx = sourceFiles.length;
                sourceFiles.push({
                    file,
                    name: file.name,
                    bytes,
                    pdfProxy,
                    pageSizes,
                });

                for (let p = 1; p <= numPages; p++) {
                    const sz = pageSizes[p - 1] || { w: 595.28, h: 841.89 };
                    pages.push({
                        uid: `org-pg-${++uidSeq}`,
                        sourceFileIndex: fileIdx,
                        sourcePageIndex: p,
                        isBlank: false,
                        widthPt: sz.w,
                        heightPt: sz.h,
                        rotationDelta: 0,
                        selected: false,
                    });
                }
            } catch (err) {
                errors.push(err.message || `Failed to load ${file.name}`);
            }
        }

        if (initialSnapshot.length === 0 && pages.length > 0) {
            initialSnapshot = clonePages(pages);
        }

        if (errors.length > 0) {
            showError(errors.join(' '));
        }

        if (pages.length > 0) {
            dropzoneView.classList.add('hidden');
            workspaceView.classList.remove('hidden');
            resultView.classList.add('hidden');
            syncGrid();
        }
    }

    function updateBulkControls() {
        const selectedCount = pages.filter(p => p.selected).length;
        if (orgSelectedCount) orgSelectedCount.textContent = String(selectedCount);
        const noneSelected = selectedCount === 0;
        [
            bulkRotateLeft,
            bulkRotateRight,
            bulkRotate180,
            bulkDuplicate,
            bulkDelete,
            extractSelectedBtn,
        ].filter(Boolean).forEach((btn) => {
            btn.disabled = noneSelected;
        });

        if (savePdfBtn) savePdfBtn.disabled = pages.length === 0;
        if (undoBtn) undoBtn.disabled = historyStack.length === 0;
        if (totalPagesBadge) totalPagesBadge.textContent = String(pages.length);
    }

    function setZoomDensity(density) {
        zoomDensity = ['sm', 'md', 'lg'].includes(density) ? density : 'md';
        pagesGrid.classList.remove('organize-grid-sm', 'organize-grid-md', 'organize-grid-lg');
        pagesGrid.classList.add(`organize-grid-${zoomDensity}`);

        zoomButtons.forEach((btn) => {
            const active = btn.getAttribute('data-org-zoom') === zoomDensity;
            btn.setAttribute('aria-pressed', String(active));
            btn.className = active
                ? 'px-2 py-1 rounded-md bg-white text-slate-900 shadow-2xs'
                : 'px-2 py-1 rounded-md text-slate-600 hover:text-slate-900';
        });
    }

    async function paintCardThumbnails() {
        const myGen = ++renderGen;
        const canvases = Array.from(pagesGrid.querySelectorAll('canvas[data-org-thumb]'));
        for (const canvas of canvases) {
            if (myGen !== renderGen) return;
            const key = canvas.getAttribute('data-org-thumb');
            const [fileIdxStr, pageNumStr] = key.split(':');
            const fileIdx = parseInt(fileIdxStr, 10);
            const pageNum = parseInt(pageNumStr, 10);
            let cached = thumbCache.get(key);
            if (!cached) {
                const sf = sourceFiles[fileIdx];
                if (!sf || !sf.pdfProxy) continue;
                try {
                    cached = await window.PDFRender.renderPageToCanvas(sf.pdfProxy, pageNum, { maxWidth: 240 });
                    if (myGen !== renderGen) return;
                    thumbCache.set(key, cached);
                } catch (_) {
                    continue;
                }
            }
            if (!cached || myGen !== renderGen) continue;
            canvas.width = cached.width;
            canvas.height = cached.height;
            canvas.getContext('2d').drawImage(cached, 0, 0);
        }
    }

    function syncGrid() {
        updateBulkControls();

        if (pages.length === 0) {
            pagesGrid.innerHTML = '<div class="col-span-full py-12 text-center text-xs text-slate-500">All pages deleted. Click Undo or Reset to restore pages.</div>';
            return;
        }

        pagesGrid.innerHTML = pages.map((pg, idx) => {
            const sf = !pg.isBlank ? sourceFiles[pg.sourceFileIndex] : null;
            const originLabel = pg.isBlank
                ? 'Blank Page'
                : `${sf ? sf.name : 'PDF'} · p.${pg.sourcePageIndex}`;
            const thumbVisual = pg.isBlank
                ? `<div class="w-full h-40 bg-white rounded-lg border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-slate-400 text-[11px] font-medium gap-1" style="transform: rotate(${pg.rotationDelta}deg);">
                        <i data-lucide="file" class="w-6 h-6 text-slate-300"></i>
                        <span>Blank</span>
                   </div>`
                : `<div class="w-full h-40 bg-white rounded-lg border border-slate-100 flex items-center justify-center overflow-hidden p-1.5">
                        <canvas class="page-thumbnail-canvas max-w-full max-h-full rounded shadow-2xs" data-org-thumb="${pg.sourceFileIndex}:${pg.sourcePageIndex}" style="transform: rotate(${pg.rotationDelta}deg);"></canvas>
                   </div>`;

            return `
                <div
                    class="page-thumbnail-card ${pg.selected ? 'selected' : ''} bg-white border border-slate-200 rounded-xl p-2.5 flex flex-col gap-2 shadow-xs cursor-grab select-none"
                    draggable="true"
                    data-org-uid="${escapeHtml(pg.uid)}"
                    data-org-index="${idx}"
                >
                    <div class="flex items-center justify-between gap-1 text-[11px]">
                        <label class="inline-flex items-center gap-1.5 cursor-pointer font-bold text-slate-800">
                            <input type="checkbox" data-org-select-box="${idx}" ${pg.selected ? 'checked' : ''} aria-label="Select page ${idx + 1}" class="rounded border-slate-300 text-blue-600 focus:ring-blue-500">
                            <span>#${idx + 1}</span>
                        </label>
                        <div class="flex items-center gap-1 min-w-0">
                            <span class="truncate max-w-[75px] text-[10px] text-slate-500" title="${escapeHtml(originLabel)}">${escapeHtml(originLabel)}</span>
                            <button type="button" data-org-action="magnify" data-org-uid="${escapeHtml(pg.uid)}" aria-label="Inspect page ${idx + 1} full size" title="Magnify page" class="p-1 rounded text-slate-500 hover:bg-blue-50 hover:text-blue-600">
                                <i data-lucide="zoom-in" class="w-3.5 h-3.5"></i>
                            </button>
                        </div>
                    </div>

                    ${thumbVisual}

                    <div class="flex items-center justify-between gap-0.5 pt-1 border-t border-slate-100">
                        <button type="button" data-org-action="rotate-left" data-org-uid="${escapeHtml(pg.uid)}" aria-label="Rotate page ${idx + 1} left" title="Rotate -90°" class="p-1 rounded text-slate-600 hover:bg-slate-100">
                            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                        </button>
                        <button type="button" data-org-action="rotate-right" data-org-uid="${escapeHtml(pg.uid)}" aria-label="Rotate page ${idx + 1} right" title="Rotate +90°" class="btn-rotate-right p-1 rounded text-slate-600 hover:bg-slate-100">
                            <i data-lucide="rotate-cw" class="w-3.5 h-3.5"></i>
                        </button>
                        <button type="button" data-org-action="duplicate" data-org-uid="${escapeHtml(pg.uid)}" aria-label="Duplicate page ${idx + 1}" title="Duplicate page" class="p-1 rounded text-slate-600 hover:bg-blue-50 hover:text-blue-600">
                            <i data-lucide="copy-plus" class="w-3.5 h-3.5"></i>
                        </button>
                        <button type="button" data-org-action="insert-after" data-org-uid="${escapeHtml(pg.uid)}" aria-label="Insert blank page after page ${idx + 1}" title="Insert blank page after" class="p-1 rounded text-slate-600 hover:bg-emerald-50 hover:text-emerald-700">
                            <i data-lucide="file-plus" class="w-3.5 h-3.5"></i>
                        </button>
                        <button type="button" data-org-action="delete" data-org-uid="${escapeHtml(pg.uid)}" aria-label="Delete page ${idx + 1}" title="Delete page" class="p-1 rounded text-slate-400 hover:bg-red-50 hover:text-red-600">
                            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        refreshIcons();
        paintCardThumbnails();
    }

    function makeBlankPageAfter(refPage) {
        const isRotSwap = refPage && (refPage.rotationDelta % 180) !== 0;
        const w = refPage ? (isRotSwap ? refPage.heightPt : refPage.widthPt) : 595.28;
        const h = refPage ? (isRotSwap ? refPage.widthPt : refPage.heightPt) : 841.89;
        return {
            uid: `org-pg-${++uidSeq}`,
            sourceFileIndex: -1,
            sourcePageIndex: -1,
            isBlank: true,
            widthPt: w || 595.28,
            heightPt: h || 841.89,
            rotationDelta: 0,
            selected: false,
        };
    }

    async function renderMagnifierPage(index) {
        if (index < 0 || index >= pages.length || !magnifierCanvas) return;
        magnifiedIndex = index;
        const pg = pages[index];
        const sf = !pg.isBlank ? sourceFiles[pg.sourceFileIndex] : null;
        if (magnifierTitle) {
            magnifierTitle.textContent = pg.isBlank
                ? `Page ${index + 1} of ${pages.length} · Blank Page (${Math.round(pg.widthPt)}×${Math.round(pg.heightPt)} pt)`
                : `Page ${index + 1} of ${pages.length} · ${sf ? sf.name : 'Document'} (source p.${pg.sourcePageIndex})`;
        }
        if (magnifierPrevBtn) magnifierPrevBtn.disabled = index === 0;
        if (magnifierNextBtn) magnifierNextBtn.disabled = index === pages.length - 1;

        if (pg.isBlank) {
            magnifierCanvas.width = 520;
            magnifierCanvas.height = Math.round(520 * ((pg.heightPt || 841.89) / (pg.widthPt || 595.28)));
            const ctx = magnifierCanvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, magnifierCanvas.width, magnifierCanvas.height);
            ctx.fillStyle = '#94a3b8';
            ctx.font = 'bold 20px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Blank Page', magnifierCanvas.width / 2, magnifierCanvas.height / 2);
            return;
        }

        if (sf && sf.pdfProxy) {
            await window.PDFRender.renderPageToCanvas(sf.pdfProxy, pg.sourcePageIndex, {
                maxWidth: 1100,
                rotationDelta: pg.rotationDelta,
                targetCanvas: magnifierCanvas,
            });
        }
    }

    function openMagnifier(index, triggerEl) {
        if (!magnifierModal || index < 0 || index >= pages.length) return;
        lastFocusTrigger = triggerEl || document.activeElement;
        magnifierModal.classList.remove('hidden');
        renderMagnifierPage(index);
        if (magnifierCloseBtn) magnifierCloseBtn.focus();
    }

    function closeMagnifier() {
        if (!magnifierModal || magnifierModal.classList.contains('hidden')) return;
        magnifierModal.classList.add('hidden');
        magnifiedIndex = -1;
        if (lastFocusTrigger && typeof lastFocusTrigger.focus === 'function') {
            lastFocusTrigger.focus();
        }
    }

    async function exportPageSubset(targetPages, rawFilename) {
        hideError();
        if (!targetPages || targetPages.length === 0) {
            showError('Please select or keep at least one page to export.');
            return;
        }

        if (savePdfBtn) savePdfBtn.disabled = true;
        if (extractSelectedBtn) extractSelectedBtn.disabled = true;
        resultView.classList.add('hidden');
        renderProgress(10, 'Loading source PDFs...');

        try {
            const loadedDocs = new Map();
            const neededFileIndices = new Set(targetPages.filter(p => !p.isBlank).map(p => p.sourceFileIndex));
            for (const fIdx of neededFileIndices) {
                const sf = sourceFiles[fIdx];
                if (sf) loadedDocs.set(fIdx, await PDFLib.PDFDocument.load(sf.bytes));
            }

            const outDoc = await PDFLib.PDFDocument.create();
            for (let i = 0; i < targetPages.length; i++) {
                const pg = targetPages[i];
                if (pg.isBlank) {
                    const swap = (pg.rotationDelta % 180) !== 0;
                    const bw = swap ? pg.heightPt : pg.widthPt;
                    const bh = swap ? pg.widthPt : pg.heightPt;
                    outDoc.addPage([Math.max(36, bw), Math.max(36, bh)]);
                } else {
                    const srcDoc = loadedDocs.get(pg.sourceFileIndex);
                    const [copied] = await outDoc.copyPages(srcDoc, [pg.sourcePageIndex - 1]);
                    if (pg.rotationDelta !== 0) {
                        const baseRot = copied.getRotation()?.angle || 0;
                        copied.setRotation(PDFLib.degrees((baseRot + pg.rotationDelta + 360) % 360));
                    }
                    outDoc.addPage(copied);
                }

                if (i === targetPages.length - 1 || i % 4 === 0) {
                    renderProgress(20 + Math.round(((i + 1) / targetPages.length) * 65), `Processing page ${i + 1} of ${targetPages.length}...`);
                }
            }

            renderProgress(90, 'Finalizing PDF...');
            lastExportBytes = await outDoc.save({ useObjectStreams: true });
            const trimmed = String(rawFilename || '').trim() || 'organized.pdf';
            const withExt = /\.pdf$/i.test(trimmed) ? trimmed : `${trimmed}.pdf`;
            lastExportName = window.PDFCore.sanitizeFilename(withExt, 'pdf');

            renderProgress(100, 'Complete!');
            resultSummary.textContent = `Saved ${targetPages.length} page${targetPages.length === 1 ? '' : 's'} into "${lastExportName}" (${formatBytes(lastExportBytes.byteLength)}).`;
            resultView.classList.remove('hidden');
            window.PDFCore.downloadBlob(lastExportBytes, lastExportName, 'application/pdf');
        } catch (err) {
            renderProgress(null);
            showError(err && err.message ? err.message : 'An unexpected error occurred while saving the organized PDF.');
        } finally {
            updateBulkControls();
        }
    }

    // Dropzone & Workspace Drop Wiring
    window.PDFCore.initDropzone({
        dropzoneEl: organizeDropzone,
        inputEl: organizeFileInput,
        accept: '.pdf,application/pdf',
        multiple: true,
        acceptExtensions: ['pdf'],
        acceptMimeTypes: ['application/pdf'],
        onFilesAdded: loadIncomingPdfFiles,
        onError: (errs) => showError(errs.join(' ')),
    });

    if (addMoreBtn && addMoreInput) {
        addMoreBtn.addEventListener('click', () => addMoreInput.click());
        addMoreInput.addEventListener('change', (e) => {
            const { valid, errors } = window.PDFCore.validateFiles(e.target.files, {
                acceptExtensions: ['pdf'],
                acceptMimeTypes: ['application/pdf'],
            });
            if (errors.length > 0) showError(errors.join(' '));
            loadIncomingPdfFiles(valid);
            addMoreInput.value = '';
        });
    }

    workspaceView.addEventListener('dragover', (e) => {
        if (e.dataTransfer && e.dataTransfer.types && Array.from(e.dataTransfer.types).includes('Files')) {
            e.preventDefault();
            workspaceView.classList.add('ring-2', 'ring-blue-400', 'rounded-2xl');
        }
    });
    workspaceView.addEventListener('dragleave', (e) => {
        if (!workspaceView.contains(e.relatedTarget)) {
            workspaceView.classList.remove('ring-2', 'ring-blue-400', 'rounded-2xl');
        }
    });
    workspaceView.addEventListener('drop', (e) => {
        workspaceView.classList.remove('ring-2', 'ring-blue-400', 'rounded-2xl');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            const { valid, errors } = window.PDFCore.validateFiles(e.dataTransfer.files, {
                acceptExtensions: ['pdf'],
                acceptMimeTypes: ['application/pdf'],
            });
            if (errors.length > 0) showError(errors.join(' '));
            loadIncomingPdfFiles(valid);
        }
    });

    // Global toolbar actions
    if (insertBlankBtn) {
        insertBlankBtn.addEventListener('click', () => {
            pushHistory();
            let insertPos = pages.length;
            const lastSel = pages.map(p => p.selected).lastIndexOf(true);
            if (lastSel !== -1) insertPos = lastSel + 1;
            const ref = pages[Math.max(0, insertPos - 1)];
            pages.splice(insertPos, 0, makeBlankPageAfter(ref));
            syncGrid();
        });
    }
    if (rotateAllLeftBtn) {
        rotateAllLeftBtn.addEventListener('click', () => {
            if (pages.length === 0) return;
            pushHistory();
            pages.forEach(p => { p.rotationDelta = (p.rotationDelta + 270) % 360; });
            syncGrid();
        });
    }
    if (rotateAllRightBtn) {
        rotateAllRightBtn.addEventListener('click', () => {
            if (pages.length === 0) return;
            pushHistory();
            pages.forEach(p => { p.rotationDelta = (p.rotationDelta + 90) % 360; });
            syncGrid();
        });
    }
    if (reverseAllBtn) {
        reverseAllBtn.addEventListener('click', () => {
            if (pages.length < 2) return;
            pushHistory();
            pages.reverse();
            syncGrid();
        });
    }
    if (undoBtn) {
        undoBtn.addEventListener('click', () => {
            if (historyStack.length === 0) return;
            pages = historyStack.pop();
            syncGrid();
        });
    }
    if (resetOriginalBtn) {
        resetOriginalBtn.addEventListener('click', () => {
            if (initialSnapshot.length === 0) return;
            pushHistory();
            pages = clonePages(initialSnapshot);
            syncGrid();
        });
    }
    zoomButtons.forEach(btn => btn.addEventListener('click', () => setZoomDensity(btn.getAttribute('data-org-zoom'))));

    // Selection helpers & bulk actions
    if (orgSelectAll) orgSelectAll.addEventListener('click', () => { pages.forEach(p => { p.selected = true; }); syncGrid(); });
    if (orgSelectOdd) orgSelectOdd.addEventListener('click', () => { pages.forEach((p, i) => { p.selected = i % 2 === 0; }); syncGrid(); });
    if (orgSelectEven) orgSelectEven.addEventListener('click', () => { pages.forEach((p, i) => { p.selected = i % 2 === 1; }); syncGrid(); });
    if (orgSelectInvert) orgSelectInvert.addEventListener('click', () => { pages.forEach(p => { p.selected = !p.selected; }); syncGrid(); });
    if (orgSelectClear) orgSelectClear.addEventListener('click', () => { pages.forEach(p => { p.selected = false; }); syncGrid(); });

    const rotateSelected = (delta) => {
        if (!pages.some(p => p.selected)) return;
        pushHistory();
        pages.forEach(p => {
            if (p.selected) p.rotationDelta = (p.rotationDelta + delta + 360) % 360;
        });
        syncGrid();
    };
    if (bulkRotateLeft) bulkRotateLeft.addEventListener('click', () => rotateSelected(270));
    if (bulkRotateRight) bulkRotateRight.addEventListener('click', () => rotateSelected(90));
    if (bulkRotate180) bulkRotate180.addEventListener('click', () => rotateSelected(180));
    if (bulkDuplicate) {
        bulkDuplicate.addEventListener('click', () => {
            if (!pages.some(p => p.selected)) return;
            pushHistory();
            const next = [];
            for (const pg of pages) {
                next.push(pg);
                if (pg.selected) {
                    next.push({ ...pg, uid: `org-pg-${++uidSeq}`, selected: false });
                }
            }
            pages = next;
            syncGrid();
        });
    }
    if (bulkDelete) {
        bulkDelete.addEventListener('click', () => {
            if (!pages.some(p => p.selected)) return;
            pushHistory();
            pages = pages.filter(p => !p.selected);
            syncGrid();
        });
    }
    if (extractSelectedBtn) {
        extractSelectedBtn.addEventListener('click', () => {
            const picked = pages.filter(p => p.selected);
            const rawName = ((outputNameInput && outputNameInput.value) || 'organized.pdf').replace(/\.pdf$/i, '') + '-selected.pdf';
            exportPageSubset(picked, rawName);
        });
    }

    // Grid Card Actions, Checkbox Selection & Drag-and-Drop Reorder
    pagesGrid.addEventListener('click', (e) => {
        const actionBtn = e.target.closest('button[data-org-action]');
        if (actionBtn) {
            const action = actionBtn.getAttribute('data-org-action');
            const uid = actionBtn.getAttribute('data-org-uid');
            const idx = pages.findIndex(p => p.uid === uid);
            if (idx === -1) return;

            if (action === 'magnify') {
                openMagnifier(idx, actionBtn);
                return;
            }
            pushHistory();
            if (action === 'rotate-left') {
                pages[idx].rotationDelta = (pages[idx].rotationDelta + 270) % 360;
            } else if (action === 'rotate-right') {
                pages[idx].rotationDelta = (pages[idx].rotationDelta + 90) % 360;
            } else if (action === 'duplicate') {
                pages.splice(idx + 1, 0, { ...pages[idx], uid: `org-pg-${++uidSeq}`, selected: false });
            } else if (action === 'insert-after') {
                pages.splice(idx + 1, 0, makeBlankPageAfter(pages[idx]));
            } else if (action === 'delete') {
                pages.splice(idx, 1);
            }
            syncGrid();
            return;
        }

        const checkbox = e.target.closest('input[data-org-select-box]');
        const card = e.target.closest('.page-thumbnail-card');
        if (!card) return;
        const idx = parseInt(card.getAttribute('data-org-index'), 10);
        if (!Number.isFinite(idx) || idx < 0 || idx >= pages.length) return;

        if (e.shiftKey && lastClickedIndex !== null) {
            const start = Math.min(lastClickedIndex, idx);
            const end = Math.max(lastClickedIndex, idx);
            const targetState = checkbox ? checkbox.checked : !pages[idx].selected;
            for (let i = start; i <= end; i++) pages[i].selected = targetState;
        } else {
            pages[idx].selected = checkbox ? checkbox.checked : !pages[idx].selected;
        }
        lastClickedIndex = idx;
        syncGrid();
    });

    pagesGrid.addEventListener('dragstart', (e) => {
        const card = e.target.closest('.page-thumbnail-card');
        if (!card) return;
        dragSourceUid = card.getAttribute('data-org-uid');
        card.classList.add('dragging');
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    });
    pagesGrid.addEventListener('dragend', () => {
        dragSourceUid = null;
        pagesGrid.querySelectorAll('.page-thumbnail-card').forEach(el => el.classList.remove('dragging', 'drag-over-card'));
    });
    pagesGrid.addEventListener('dragover', (e) => {
        if (!dragSourceUid) return;
        const card = e.target.closest('.page-thumbnail-card');
        if (!card) return;
        e.preventDefault();
        card.classList.add('drag-over-card');
    });
    pagesGrid.addEventListener('dragleave', (e) => {
        const card = e.target.closest('.page-thumbnail-card');
        if (card) card.classList.remove('drag-over-card');
    });
    pagesGrid.addEventListener('drop', (e) => {
        const target = e.target.closest('.page-thumbnail-card');
        if (!dragSourceUid || !target) return;
        e.preventDefault();
        const targetUid = target.getAttribute('data-org-uid');
        if (targetUid && targetUid !== dragSourceUid) {
            const fromIdx = pages.findIndex(p => p.uid === dragSourceUid);
            const toIdx = pages.findIndex(p => p.uid === targetUid);
            if (fromIdx !== -1 && toIdx !== -1) {
                pushHistory();
                const [moved] = pages.splice(fromIdx, 1);
                pages.splice(toIdx, 0, moved);
                syncGrid();
            }
        }
    });

    // Magnifier modal listeners
    if (magnifierPrevBtn) magnifierPrevBtn.addEventListener('click', () => { if (magnifiedIndex > 0) renderMagnifierPage(magnifiedIndex - 1); });
    if (magnifierNextBtn) magnifierNextBtn.addEventListener('click', () => { if (magnifiedIndex < pages.length - 1) renderMagnifierPage(magnifiedIndex + 1); });
    if (magnifierCloseBtn) magnifierCloseBtn.addEventListener('click', closeMagnifier);
    if (magnifierModal) {
        magnifierModal.addEventListener('click', (e) => {
            if (e.target === magnifierModal) closeMagnifier();
        });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && magnifierModal && !magnifierModal.classList.contains('hidden')) {
            e.preventDefault();
            closeMagnifier();
        }
    });

    // Save & Reset listeners
    if (savePdfBtn) {
        savePdfBtn.addEventListener('click', () => {
            exportPageSubset(pages, (outputNameInput && outputNameInput.value) || 'organized.pdf');
        });
    }
    if (downloadOrganizedBtn) {
        downloadOrganizedBtn.addEventListener('click', () => {
            if (lastExportBytes) {
                window.PDFCore.downloadBlob(lastExportBytes, lastExportName, 'application/pdf');
            }
        });
    }
    if (organizeResetBtn) {
        organizeResetBtn.addEventListener('click', () => {
            hideError();
            renderProgress(null);
            closeMagnifier();
            destroyAllResources();
            lastExportBytes = null;
            workspaceView.classList.add('hidden');
            resultView.classList.add('hidden');
            dropzoneView.classList.remove('hidden');
            pagesGrid.innerHTML = '';
        });
    }
    if (errorDismissBtn) errorDismissBtn.addEventListener('click', hideError);

    window.addEventListener('pagehide', destroyAllResources);
});
