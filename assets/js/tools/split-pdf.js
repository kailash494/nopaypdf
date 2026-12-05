/**
 * NoPayPDF - Split PDF Tool
 * 100% Client-Side Visual Selection, Split Points Dividers, Every-X & Range Splitting
 */

document.addEventListener('DOMContentLoaded', () => {
    const SEGMENT_STYLES = [
        { badge: 'bg-blue-100 text-blue-800', ring: 'border-blue-300 bg-blue-50/40' },
        { badge: 'bg-emerald-100 text-emerald-800', ring: 'border-emerald-300 bg-emerald-50/40' },
        { badge: 'bg-amber-100 text-amber-800', ring: 'border-amber-300 bg-amber-50/40' },
        { badge: 'bg-purple-100 text-purple-800', ring: 'border-purple-300 bg-purple-50/40' },
    ];

    const dropzoneView = document.getElementById('dropzone-view');
    const splitDropzone = document.getElementById('split-dropzone');
    const splitFileInput = document.getElementById('split-file-input');
    const workspaceView = document.getElementById('workspace-view');
    const docNameEl = document.getElementById('doc-name');
    const docSizeEl = document.getElementById('doc-size');
    const docPageCountEl = document.getElementById('doc-page-count');
    const changeFileBtn = document.getElementById('change-file-btn');

    const tabs = Array.from(document.querySelectorAll('.split-mode-tab'));
    const panels = Array.from(document.querySelectorAll('.mode-panel'));

    const visualModeSelectBtn = document.getElementById('visual-mode-select-btn');
    const visualModeDividersBtn = document.getElementById('visual-mode-dividers-btn');
    const visualModeHint = document.getElementById('visual-mode-hint');
    const visualSelectToolbar = document.getElementById('visual-select-toolbar');
    const splitPointsToolbar = document.getElementById('split-points-toolbar');
    const splitPointsSummary = document.getElementById('split-points-summary');
    const splitPointsResetBtn = document.getElementById('split-points-reset-btn');
    const visualOutputFormatBar = document.getElementById('visual-output-format-bar');

    const visSelectAll = document.getElementById('vis-select-all');
    const visSelectOdd = document.getElementById('vis-select-odd');
    const visSelectEven = document.getElementById('vis-select-even');
    const visSelectInvert = document.getElementById('vis-select-invert');
    const visSelectClear = document.getElementById('vis-select-clear');
    const visSelectedCountEl = document.getElementById('vis-selected-count');
    const visualGrid = document.getElementById('visual-grid');

    const rangeInput = document.getElementById('range-input');
    const rangePreviewFeedback = document.getElementById('range-preview-feedback');

    const everyXInput = document.getElementById('every-x-input');
    const everyXPreview = document.getElementById('every-x-preview');
    const everyXPresetBtns = Array.from(document.querySelectorAll('[data-every-x-preset]'));

    const splitActionBtn = document.getElementById('split-action-btn');
    const progressContainer = document.getElementById('split-progress-container');
    const resultView = document.getElementById('result-view');
    const resultSummary = document.getElementById('result-summary');
    const downloadSplitBtn = document.getElementById('download-split-btn');
    const downloadBtnLabel = document.getElementById('download-btn-label');
    const splitResetBtn = document.getElementById('split-reset-btn');

    const errorAlert = document.getElementById('error-alert');
    const errorMessage = document.getElementById('error-message');
    const errorDismissBtn = document.getElementById('error-dismiss-btn');

    if (!splitDropzone || !window.PDFLib || !window.JSZip) return;

    let currentFile = null;
    let sourceBytes = null;
    let totalPages = 0;
    let pdfProxy = null;
    let thumbCache = new Map();
    let renderGen = 0;

    let activeMode = 'visual';
    let visualSubMode = 'select'; // 'select' | 'dividers'
    let selectedPages = new Set();
    let splitPoints = new Set(); // page numbers 1..(totalPages-1) where a cut occurs after that page
    let lastClickedPage = null;

    let outputPayload = null;
    let outputFilename = 'split.zip';
    let outputMime = 'application/zip';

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

    function destroyActiveResources() {
        renderGen++;
        if (pdfProxy) {
            window.PDFRender.destroyDoc(pdfProxy);
            pdfProxy = null;
        }
        thumbCache.clear();
    }

    function parsePageRanges(str, maxPages) {
        const cleaned = String(str || '').trim();
        if (!cleaned) {
            return { groups: [], flatUnique: [], error: 'Enter at least one page number or range (e.g., 1-2, 4).' };
        }
        const parts = cleaned.split(',').map(p => p.trim()).filter(Boolean);
        const groups = [];
        const seen = new Set();
        const flatUnique = [];

        for (const part of parts) {
            const match = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
            if (!match) {
                return { groups: [], flatUnique: [], error: `Invalid range syntax: "${part}". Use numbers like 1-3, 5.` };
            }
            const start = parseInt(match[1], 10);
            const end = match[2] !== undefined ? parseInt(match[2], 10) : start;
            if (start < 1 || end < 1 || start > maxPages || end > maxPages) {
                return { groups: [], flatUnique: [], error: `Page numbers must be between 1 and ${maxPages}.` };
            }
            const pages = [];
            const step = start <= end ? 1 : -1;
            for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
                pages.push(p);
                if (!seen.has(p)) {
                    seen.add(p);
                    flatUnique.push(p);
                }
            }
            groups.push(pages);
        }
        return { groups, flatUnique, error: null };
    }

    function getDividerSegments() {
        if (totalPages <= 0) return [];
        const cuts = Array.from(splitPoints)
            .filter(p => p >= 1 && p < totalPages)
            .sort((a, b) => a - b);
        const segments = [];
        let start = 1;
        for (const cutAfter of cuts) {
            const group = [];
            for (let p = start; p <= cutAfter; p++) group.push(p);
            segments.push(group);
            start = cutAfter + 1;
        }
        if (start <= totalPages) {
            const last = [];
            for (let p = start; p <= totalPages; p++) last.push(p);
            segments.push(last);
        }
        return segments;
    }

    function getEveryXSegments() {
        if (totalPages <= 0) return { chunkSize: 1, segments: [] };
        const raw = parseInt(everyXInput ? everyXInput.value : '2', 10);
        if (!Number.isFinite(raw) || raw < 1) {
            return { chunkSize: 0, segments: [] };
        }
        const chunkSize = Math.min(raw, totalPages);
        const segments = [];
        for (let start = 1; start <= totalPages; start += chunkSize) {
            const group = [];
            for (let p = start; p < start + chunkSize && p <= totalPages; p++) {
                group.push(p);
            }
            segments.push(group);
        }
        return { chunkSize: raw, segments };
    }

    function formatSegmentLabels(segments) {
        return segments.slice(0, 8).map(seg => (
            seg.length === 1 ? `p.${seg[0]}` : `pp.${seg[0]}-${seg[seg.length - 1]}`
        )).join(', ') + (segments.length > 8 ? `, +${segments.length - 8} more` : '');
    }

    function updateEveryXPreview() {
        if (!everyXPreview) return;
        const { chunkSize, segments } = getEveryXSegments();
        if (chunkSize < 1) {
            everyXPreview.textContent = 'Enter a whole number of pages (1 or greater).';
            everyXPreview.className = 'text-xs text-red-700 bg-red-50 px-3.5 py-2.5 rounded-xl border border-red-200';
            return;
        }
        everyXPreview.textContent = `${totalPages} pages -> ${segments.length} output PDF${segments.length === 1 ? '' : 's'}: ${formatSegmentLabels(segments)}`;
        everyXPreview.className = 'text-xs text-slate-600 bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200';
    }

    function updateRangeFeedback() {
        if (!rangeInput || !rangePreviewFeedback || totalPages === 0) return;
        if (!rangeInput.value.trim()) {
            rangePreviewFeedback.textContent = `Document has ${totalPages} pages. Example: 1-${Math.min(2, totalPages)}${totalPages > 2 ? `, ${totalPages}` : ''}`;
            rangePreviewFeedback.className = 'text-xs text-slate-500 mt-1.5';
            return;
        }
        const parsed = parsePageRanges(rangeInput.value, totalPages);
        if (parsed.error) {
            rangePreviewFeedback.textContent = parsed.error;
            rangePreviewFeedback.className = 'text-xs text-red-600 mt-1.5';
        } else {
            rangePreviewFeedback.textContent = `Valid: ${parsed.groups.length} range segment${parsed.groups.length === 1 ? '' : 's'} (${parsed.flatUnique.length} total pages).`;
            rangePreviewFeedback.className = 'text-xs text-emerald-700 mt-1.5';
        }
    }

    function updateSplitPointsSummary() {
        if (!splitPointsSummary) return;
        const segments = getDividerSegments();
        splitPointsSummary.textContent = `${segments.length} output PDF${segments.length === 1 ? '' : 's'}: ${formatSegmentLabels(segments)}`;
    }

    function updateVisualSelectionCount() {
        if (visSelectedCountEl) {
            visSelectedCountEl.textContent = String(selectedPages.size);
        }
    }

    async function paintCachedThumbnails() {
        const myGen = ++renderGen;
        const canvases = Array.from(visualGrid.querySelectorAll('canvas[data-split-page]'));
        for (const canvas of canvases) {
            if (myGen !== renderGen) return;
            const p = parseInt(canvas.getAttribute('data-split-page'), 10);
            let cached = thumbCache.get(p);
            if (!cached && pdfProxy) {
                try {
                    cached = await window.PDFRender.renderPageToCanvas(pdfProxy, p, { maxWidth: 200 });
                    if (myGen !== renderGen) return;
                    thumbCache.set(p, cached);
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

    function renderVisualGrid() {
        if (totalPages <= 0) {
            visualGrid.innerHTML = '';
            return;
        }

        if (visualSubMode === 'select') {
            visualGrid.className = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4 max-h-[500px] overflow-y-auto p-2';
            const cards = [];
            for (let p = 1; p <= totalPages; p++) {
                const isSelected = selectedPages.has(p);
                cards.push(`
                    <button
                        type="button"
                        data-page-card="${p}"
                        aria-pressed="${isSelected ? 'true' : 'false'}"
                        aria-label="Page ${p}"
                        class="page-thumbnail-card ${isSelected ? 'selected' : ''} bg-white border border-slate-200 rounded-xl p-2 flex flex-col items-center gap-2 hover:border-blue-400 transition-all text-left"
                    >
                        <div class="w-full h-36 bg-slate-50 rounded-lg border border-slate-100 flex items-center justify-center overflow-hidden p-1">
                            <canvas class="page-thumbnail-canvas max-w-full max-h-full rounded" data-split-page="${p}"></canvas>
                        </div>
                        <div class="w-full flex items-center justify-between px-1 text-xs font-semibold ${isSelected ? 'text-blue-700' : 'text-slate-700'}">
                            <span>Page ${p}</span>
                            <span class="w-4 h-4 rounded border ${isSelected ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 bg-white'} flex items-center justify-center text-[10px]">
                                ${isSelected ? '✓' : ''}
                            </span>
                        </div>
                    </button>
                `);
            }
            visualGrid.innerHTML = cards.join('');
            updateVisualSelectionCount();
        } else {
            visualGrid.className = 'flex flex-wrap items-stretch gap-2 max-h-[500px] overflow-y-auto p-3 bg-slate-50/60 rounded-2xl border border-slate-200';
            const segments = getDividerSegments();
            const segmentByPage = new Map();
            segments.forEach((seg, segIdx) => {
                seg.forEach(p => segmentByPage.set(p, segIdx));
            });

            const chunks = [];
            for (let p = 1; p <= totalPages; p++) {
                const segIdx = segmentByPage.get(p) || 0;
                const style = SEGMENT_STYLES[segIdx % SEGMENT_STYLES.length];
                chunks.push(`
                    <div class="w-32 sm:w-36 flex-shrink-0 border-2 ${style.ring} rounded-xl p-2 flex flex-col items-center gap-1.5 shadow-2xs">
                        <div class="w-full flex items-center justify-between text-[10px] font-bold">
                            <span class="px-1.5 py-0.5 rounded ${style.badge}">Part ${segIdx + 1}</span>
                            <span class="text-slate-600">p.${p}</span>
                        </div>
                        <div class="w-full h-32 bg-white rounded-lg border border-slate-100 flex items-center justify-center overflow-hidden p-1">
                            <canvas class="page-thumbnail-canvas max-w-full max-h-full rounded" data-split-page="${p}"></canvas>
                        </div>
                    </div>
                `);

                if (p < totalPages) {
                    const isCut = splitPoints.has(p);
                    chunks.push(`
                        <button
                            type="button"
                            data-cut-after="${p}"
                            aria-pressed="${isCut ? 'true' : 'false'}"
                            aria-label="${isCut ? `Remove split point after page ${p}` : `Split after page ${p}`}"
                            title="${isCut ? `Cut active after page ${p} (click to remove)` : `Click to split after page ${p}`}"
                            class="split-divider-btn ${isCut ? 'active text-blue-700' : 'text-slate-400 hover:text-blue-600'}"
                        >
                            <span class="relative z-10 w-6 h-6 rounded-full border ${isCut ? 'bg-blue-600 border-blue-600 text-white shadow-sm' : 'bg-white border-slate-300'} flex items-center justify-center">
                                <i data-lucide="scissors" class="w-3 h-3"></i>
                            </span>
                        </button>
                    `);
                }
            }
            visualGrid.innerHTML = chunks.join('');
            updateSplitPointsSummary();
            refreshIcons();
        }

        paintCachedThumbnails();
    }

    function setVisualSubMode(nextSubMode) {
        visualSubMode = nextSubMode === 'dividers' ? 'dividers' : 'select';
        const isSelect = visualSubMode === 'select';

        visualModeSelectBtn.setAttribute('aria-pressed', String(isSelect));
        visualModeSelectBtn.className = isSelect
            ? 'px-3 py-1.5 rounded-md font-semibold bg-white text-slate-900 shadow-xs transition-all'
            : 'px-3 py-1.5 rounded-md font-semibold text-slate-600 hover:text-slate-900 transition-all';

        visualModeDividersBtn.setAttribute('aria-pressed', String(!isSelect));
        visualModeDividersBtn.className = !isSelect
            ? 'px-3 py-1.5 rounded-md font-semibold bg-white text-slate-900 shadow-xs transition-all'
            : 'px-3 py-1.5 rounded-md font-semibold text-slate-600 hover:text-slate-900 transition-all';

        visualSelectToolbar.classList.toggle('hidden', !isSelect);
        visualOutputFormatBar.classList.toggle('hidden', !isSelect);
        splitPointsToolbar.classList.toggle('hidden', isSelect);
        if (visualModeHint) {
            visualModeHint.textContent = isSelect
                ? 'Click pages to select or Shift+Click for ranges.'
                : 'Click scissors dividers between pages to define output PDF segments.';
        }

        renderVisualGrid();
    }

    function setActiveTab(mode) {
        activeMode = mode;
        tabs.forEach((t) => {
            const isMatch = t.getAttribute('data-mode') === mode;
            t.setAttribute('aria-selected', String(isMatch));
            t.tabIndex = isMatch ? 0 : -1;
            t.className = isMatch
                ? 'split-mode-tab flex-1 min-w-[130px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold bg-blue-600 text-white transition-all flex items-center justify-center gap-2'
                : 'split-mode-tab flex-1 min-w-[130px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold bg-transparent text-slate-600 hover:bg-slate-100 transition-all flex items-center justify-center gap-2';
        });

        panels.forEach((p) => {
            p.classList.toggle('hidden', p.id !== `mode-panel-${mode}`);
        });

        if (mode === 'every-x') updateEveryXPreview();
        if (mode === 'ranges') updateRangeFeedback();
    }

    async function handleFileSelected(files) {
        hideError();
        if (!files || files.length === 0) return;
        const file = files[0];

        destroyActiveResources();
        renderProgress(10, 'Loading PDF...');

        try {
            const buf = await file.arrayBuffer();
            sourceBytes = new Uint8Array(buf);

            let checkDoc;
            try {
                checkDoc = await PDFLib.PDFDocument.load(sourceBytes, { ignoreEncryption: false });
            } catch (err) {
                const msg = String(err && err.message || '');
                if (msg.toLowerCase().includes('encrypt')) {
                    throw new Error(`"${file.name}" is password-protected. Please unlock it first with Unlock PDF.`);
                }
                throw new Error(`"${file.name}" could not be parsed as a valid PDF.`);
            }

            currentFile = file;
            totalPages = checkDoc.getPageCount();
            selectedPages = new Set([1]);
            splitPoints = new Set();
            lastClickedPage = 1;
            outputPayload = null;

            const loaded = await window.PDFRender.loadPreviewDocument(sourceBytes);
            pdfProxy = loaded.pdfProxy;

            docNameEl.textContent = file.name;
            docSizeEl.textContent = formatBytes(file.size);
            docPageCountEl.textContent = String(totalPages);

            dropzoneView.classList.add('hidden');
            workspaceView.classList.remove('hidden');
            resultView.classList.add('hidden');
            renderProgress(null);

            updateRangeFeedback();
            updateEveryXPreview();
            setVisualSubMode('select');
        } catch (err) {
            sourceBytes = null;
            currentFile = null;
            totalPages = 0;
            renderProgress(null);
            showError(err && err.message ? err.message : 'Unable to read PDF file.');
        }
    }

    async function buildSubsetPdfBytes(srcDoc, pageNumbers) {
        const outDoc = await PDFLib.PDFDocument.create();
        const indices = pageNumbers.map(p => p - 1);
        const copied = await outDoc.copyPages(srcDoc, indices);
        for (const cp of copied) outDoc.addPage(cp);
        return outDoc.save({ useObjectStreams: true });
    }

    async function executeSplit() {
        hideError();
        if (!sourceBytes || totalPages === 0) {
            showError('Please upload a PDF document first.');
            return;
        }

        let groups = [];
        let combineIntoSingle = false;

        if (activeMode === 'visual') {
            if (visualSubMode === 'dividers') {
                groups = getDividerSegments();
            } else {
                const picked = Array.from(selectedPages).sort((a, b) => a - b);
                if (picked.length === 0) {
                    showError('Please select at least one page to split or extract.');
                    return;
                }
                const fmt = document.querySelector('input[name="visual-output-format"]:checked')?.value || 'merged';
                if (fmt === 'merged') {
                    groups = [picked];
                    combineIntoSingle = true;
                } else {
                    groups = picked.map(p => [p]);
                }
            }
        } else if (activeMode === 'ranges') {
            const parsed = parsePageRanges(rangeInput.value, totalPages);
            if (parsed.error) {
                showError(parsed.error);
                return;
            }
            const fmt = document.querySelector('input[name="range-output-format"]:checked')?.value || 'zip';
            if (fmt === 'merged') {
                groups = [parsed.flatUnique];
                combineIntoSingle = true;
            } else {
                groups = parsed.groups;
            }
        } else if (activeMode === 'every-x') {
            const { chunkSize, segments } = getEveryXSegments();
            if (chunkSize < 1 || segments.length === 0) {
                showError('Enter a valid positive integer for Pages Per Output File.');
                return;
            }
            groups = segments;
        } else {
            groups = Array.from({ length: totalPages }, (_, i) => [i + 1]);
        }

        splitActionBtn.disabled = true;
        resultView.classList.add('hidden');
        renderProgress(10, 'Preparing split output...');

        try {
            const srcDoc = await PDFLib.PDFDocument.load(sourceBytes);
            const baseName = (currentFile ? currentFile.name : 'document.pdf').replace(/\.pdf$/i, '') || 'document';

            if (groups.length === 1 || combineIntoSingle) {
                const targetPages = groups[0];
                renderProgress(55, 'Building output PDF...');
                const bytes = await buildSubsetPdfBytes(srcDoc, targetPages);
                outputPayload = bytes;
                outputFilename = `${baseName}-split.pdf`;
                outputMime = 'application/pdf';
                if (downloadBtnLabel) downloadBtnLabel.textContent = 'Download Split PDF';
                resultSummary.textContent = `Extracted ${targetPages.length} page${targetPages.length === 1 ? '' : 's'} into 1 PDF (${formatBytes(bytes.byteLength)}).`;
            } else {
                const zip = new JSZip();
                for (let i = 0; i < groups.length; i++) {
                    const seg = groups[i];
                    const partBytes = await buildSubsetPdfBytes(srcDoc, seg);
                    const label = seg.length === 1
                        ? `page-${seg[0]}`
                        : `pages-${seg[0]}-to-${seg[seg.length - 1]}`;
                    zip.file(`${baseName}-part-${String(i + 1).padStart(2, '0')}-${label}.pdf`, partBytes);
                    if (i === groups.length - 1 || i % 3 === 0) {
                        renderProgress(15 + Math.round(((i + 1) / groups.length) * 65), `Creating PDF ${i + 1} of ${groups.length}...`);
                    }
                }
                renderProgress(88, 'Compressing ZIP archive...');
                const zipBlob = await zip.generateAsync({ type: 'blob' });
                outputPayload = zipBlob;
                outputFilename = `${baseName}-split.zip`;
                outputMime = 'application/zip';
                if (downloadBtnLabel) downloadBtnLabel.textContent = 'Download ZIP Archive';
                resultSummary.textContent = `Created ${groups.length} PDF files bundled in ZIP (${formatBytes(zipBlob.size)}).`;
            }

            renderProgress(100, 'Complete!');
            resultView.classList.remove('hidden');
            window.PDFCore.downloadBlob(outputPayload, outputFilename, outputMime);
        } catch (err) {
            renderProgress(null);
            showError(err && err.message ? err.message : 'An unexpected error occurred while splitting the PDF.');
        } finally {
            splitActionBtn.disabled = false;
        }
    }

    function resetTool() {
        hideError();
        renderProgress(null);
        destroyActiveResources();
        currentFile = null;
        sourceBytes = null;
        totalPages = 0;
        selectedPages.clear();
        splitPoints.clear();
        outputPayload = null;
        if (rangeInput) rangeInput.value = '';
        workspaceView.classList.add('hidden');
        resultView.classList.add('hidden');
        dropzoneView.classList.remove('hidden');
        visualGrid.innerHTML = '';
        setActiveTab('visual');
    }

    // Dropzone wiring
    window.PDFCore.initDropzone({
        dropzoneEl: splitDropzone,
        inputEl: splitFileInput,
        accept: '.pdf,application/pdf',
        multiple: false,
        acceptExtensions: ['pdf'],
        acceptMimeTypes: ['application/pdf'],
        onFilesAdded: handleFileSelected,
        onError: (errs) => showError(errs.join(' ')),
    });

    // Tab clicks & keyboard navigation
    tabs.forEach((tab, idx) => {
        tab.addEventListener('click', () => setActiveTab(tab.getAttribute('data-mode')));
        tab.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                const dir = e.key === 'ArrowRight' ? 1 : -1;
                const next = tabs[(idx + dir + tabs.length) % tabs.length];
                setActiveTab(next.getAttribute('data-mode'));
                next.focus();
            }
        });
    });

    if (visualModeSelectBtn) visualModeSelectBtn.addEventListener('click', () => setVisualSubMode('select'));
    if (visualModeDividersBtn) visualModeDividersBtn.addEventListener('click', () => setVisualSubMode('dividers'));
    if (splitPointsResetBtn) {
        splitPointsResetBtn.addEventListener('click', () => {
            splitPoints.clear();
            renderVisualGrid();
        });
    }

    visualGrid.addEventListener('click', (e) => {
        const dividerBtn = e.target.closest('button[data-cut-after]');
        if (dividerBtn) {
            const cutAfter = parseInt(dividerBtn.getAttribute('data-cut-after'), 10);
            if (splitPoints.has(cutAfter)) {
                splitPoints.delete(cutAfter);
            } else {
                splitPoints.add(cutAfter);
            }
            renderVisualGrid();
            return;
        }

        const card = e.target.closest('button[data-page-card]');
        if (!card) return;
        const pageNum = parseInt(card.getAttribute('data-page-card'), 10);

        if (e.shiftKey && lastClickedPage !== null) {
            const start = Math.min(lastClickedPage, pageNum);
            const end = Math.max(lastClickedPage, pageNum);
            for (let p = start; p <= end; p++) selectedPages.add(p);
        } else if (selectedPages.has(pageNum)) {
            selectedPages.delete(pageNum);
        } else {
            selectedPages.add(pageNum);
        }
        lastClickedPage = pageNum;
        renderVisualGrid();
    });

    if (visSelectAll) {
        visSelectAll.addEventListener('click', () => {
            for (let p = 1; p <= totalPages; p++) selectedPages.add(p);
            renderVisualGrid();
        });
    }
    if (visSelectOdd) {
        visSelectOdd.addEventListener('click', () => {
            selectedPages.clear();
            for (let p = 1; p <= totalPages; p += 2) selectedPages.add(p);
            renderVisualGrid();
        });
    }
    if (visSelectEven) {
        visSelectEven.addEventListener('click', () => {
            selectedPages.clear();
            for (let p = 2; p <= totalPages; p += 2) selectedPages.add(p);
            renderVisualGrid();
        });
    }
    if (visSelectInvert) {
        visSelectInvert.addEventListener('click', () => {
            for (let p = 1; p <= totalPages; p++) {
                if (selectedPages.has(p)) selectedPages.delete(p);
                else selectedPages.add(p);
            }
            renderVisualGrid();
        });
    }
    if (visSelectClear) {
        visSelectClear.addEventListener('click', () => {
            selectedPages.clear();
            renderVisualGrid();
        });
    }

    if (rangeInput) rangeInput.addEventListener('input', updateRangeFeedback);
    if (everyXInput) everyXInput.addEventListener('input', updateEveryXPreview);
    everyXPresetBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
            const val = btn.getAttribute('data-every-x-preset');
            if (everyXInput && val) {
                everyXInput.value = val;
                updateEveryXPreview();
            }
        });
    });

    if (splitActionBtn) splitActionBtn.addEventListener('click', executeSplit);
    if (downloadSplitBtn) {
        downloadSplitBtn.addEventListener('click', () => {
            if (outputPayload) window.PDFCore.downloadBlob(outputPayload, outputFilename, outputMime);
        });
    }
    if (changeFileBtn) changeFileBtn.addEventListener('click', resetTool);
    if (splitResetBtn) splitResetBtn.addEventListener('click', resetTool);
    if (errorDismissBtn) errorDismissBtn.addEventListener('click', hideError);

    window.addEventListener('pagehide', destroyActiveResources);
});
