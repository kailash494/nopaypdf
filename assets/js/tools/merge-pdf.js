/**
 * NoPayPDF - Merge PDF Tool
 * 100% Client-Side Multi-PDF + Image Merging, Pages View, Normalization & Outlines
 */

document.addEventListener('DOMContentLoaded', () => {
    const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'];
    const ACCEPTED_EXTS = ['pdf', ...IMAGE_EXTS];
    const ACCEPTED_MIMES = [
        'application/pdf',
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif',
        'image/bmp',
        'image/avif',
    ];
    const NORMALIZE_SIZES = {
        a4: [595.28, 841.89],
        letter: [612, 792],
    };

    const dropzoneView = document.getElementById('dropzone-view');
    const mergeDropzone = document.getElementById('merge-dropzone');
    const mergeFileInput = document.getElementById('merge-file-input');
    const workspaceView = document.getElementById('workspace-view');
    const queueCountEl = document.getElementById('queue-count');
    const queueTotalPagesEl = document.getElementById('queue-total-pages');

    const viewTabFiles = document.getElementById('merge-view-tab-files');
    const viewTabPages = document.getElementById('merge-view-tab-pages');
    const fileQueueList = document.getElementById('file-queue-list');
    const pagesPanel = document.getElementById('merge-pages-panel');
    const pagesGrid = document.getElementById('merge-pages-grid');
    const resetPagesBtn = document.getElementById('merge-reset-pages-btn');

    const addMoreBtn = document.getElementById('add-more-btn');
    const addMoreInput = document.getElementById('add-more-input');
    const sortAzBtn = document.getElementById('sort-az-btn');
    const sortReverseBtn = document.getElementById('sort-reverse-btn');
    const clearAllBtn = document.getElementById('clear-all-btn');

    const moreOptionsToggle = document.getElementById('merge-more-options-toggle');
    const moreOptionsPanel = document.getElementById('merge-more-options-panel');
    const moreOptionsChevron = document.getElementById('merge-more-options-chevron');
    const optionsBadge = document.getElementById('merge-options-badge');
    const normalizeSizeSelect = document.getElementById('merge-normalize-size');
    const bookmarksModeSelect = document.getElementById('merge-bookmarks-mode');
    const doubleSidedCheckbox = document.getElementById('merge-double-sided');
    const flattenFormsCheckbox = document.getElementById('merge-flatten-forms');
    const footerFilenameCheckbox = document.getElementById('merge-footer-filename');

    const outputFilenameInput = document.getElementById('output-filename');
    const mergeActionBtn = document.getElementById('merge-action-btn');
    const progressContainer = document.getElementById('merge-progress-container');
    const resultView = document.getElementById('result-view');
    const resultSummaryEl = document.getElementById('result-summary');
    const downloadMergedBtn = document.getElementById('download-merged-btn');
    const mergeResetBtn = document.getElementById('merge-reset-btn');

    const errorAlert = document.getElementById('error-alert');
    const errorMessage = document.getElementById('error-message');
    const errorDismissBtn = document.getElementById('error-dismiss-btn');

    if (!mergeDropzone || !fileQueueList || !window.PDFLib) return;

    let fileSeq = 0;
    let pageSeq = 0;
    let activeView = 'files';
    let renderGeneration = 0;
    let fileEntries = [];
    let pageEntries = [];
    const proxyCache = new Map();
    const thumbCache = new Map();
    let dragFileId = null;
    let dragPageUid = null;
    let mergedPdfBytes = null;
    let mergedOutputName = 'merged.pdf';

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

    function isImageFile(file) {
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        return IMAGE_EXTS.includes(ext) || (file.type && file.type.startsWith('image/'));
    }

    function getExifOrientation(bytes) {
        if (bytes.length < 12 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return 1;
        let offset = 2;
        while (offset + 4 < bytes.length) {
            if (bytes[offset] !== 0xFF) break;
            const marker = bytes[offset + 1];
            offset += 2;
            if (marker === 0xE1) {
                if (offset + 8 < bytes.length
                    && bytes[offset + 2] === 0x45 && bytes[offset + 3] === 0x78
                    && bytes[offset + 4] === 0x69 && bytes[offset + 5] === 0x66) {
                    const tiffStart = offset + 8;
                    const little = bytes[tiffStart] === 0x49;
                    const read16 = (pos) => little
                        ? (bytes[pos] | (bytes[pos + 1] << 8))
                        : ((bytes[pos] << 8) | bytes[pos + 1]);
                    const read32 = (pos) => little
                        ? (bytes[pos] | (bytes[pos + 1] << 8) | (bytes[pos + 2] << 16) | (bytes[pos + 3] << 24)) >>> 0
                        : ((bytes[pos] << 24) | (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3]) >>> 0;
                    const ifdOffset = read32(tiffStart + 4);
                    const dirStart = tiffStart + ifdOffset;
                    if (dirStart + 2 < bytes.length) {
                        const entries = read16(dirStart);
                        for (let i = 0; i < entries; i++) {
                            const entryOffset = dirStart + 2 + i * 12;
                            if (entryOffset + 12 <= bytes.length && read16(entryOffset) === 0x0112) {
                                return read16(entryOffset + 8) || 1;
                            }
                        }
                    }
                }
                break;
            }
            const segLen = (bytes[offset] << 8) | bytes[offset + 1];
            if (segLen < 2) break;
            offset += segLen;
        }
        return 1;
    }

    function loadImageElement(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                URL.revokeObjectURL(url);
                resolve(img);
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error(`Unable to decode image "${file.name}".`));
            };
            img.src = url;
        });
    }

    async function inspectFile(file) {
        const id = `file-${++fileSeq}`;
        if (isImageFile(file)) {
            const img = await loadImageElement(file);
            const w = img.naturalWidth || img.width || 100;
            const h = img.naturalHeight || img.height || 100;
            const thumbCanvas = document.createElement('canvas');
            const scale = Math.min(1, 220 / Math.max(w, h));
            thumbCanvas.width = Math.max(1, Math.round(w * scale));
            thumbCanvas.height = Math.max(1, Math.round(h * scale));
            const tctx = thumbCanvas.getContext('2d');
            tctx.fillStyle = '#ffffff';
            tctx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
            tctx.drawImage(img, 0, 0, thumbCanvas.width, thumbCanvas.height);
            const entry = {
                id,
                file,
                name: file.name,
                size: file.size,
                kind: 'image',
                pageCount: 1,
                width: w,
                height: h,
                thumbDataUrl: thumbCanvas.toDataURL('image/png'),
            };
            thumbCache.set(`${id}:1`, thumbCanvas);
            return entry;
        }

        const bytes = await file.arrayBuffer();
        let pdfDoc;
        try {
            pdfDoc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: false });
        } catch (err) {
            const msg = String(err && err.message || '');
            if (msg.toLowerCase().includes('encrypt')) {
                throw new Error(`"${file.name}" is password-protected. Please unlock it first in Unlock PDF.`);
            }
            throw new Error(`"${file.name}" could not be read as a valid PDF.`);
        }

        return {
            id,
            file,
            name: file.name,
            size: file.size,
            kind: 'pdf',
            pageCount: pdfDoc.getPageCount(),
            width: 0,
            height: 0,
            thumbDataUrl: null,
        };
    }

    async function getPdfProxy(entry) {
        if (proxyCache.has(entry.id)) {
            return proxyCache.get(entry.id);
        }
        const bytes = await entry.file.arrayBuffer();
        const { pdfProxy } = await window.PDFRender.loadPreviewDocument(bytes);
        proxyCache.set(entry.id, pdfProxy);
        return pdfProxy;
    }

    function cleanupFileResources(fileId) {
        if (proxyCache.has(fileId)) {
            window.PDFRender.destroyDoc(proxyCache.get(fileId));
            proxyCache.delete(fileId);
        }
        for (const key of Array.from(thumbCache.keys())) {
            if (key.startsWith(`${fileId}:`)) {
                thumbCache.delete(key);
            }
        }
    }

    function cleanupAllResources() {
        for (const proxy of proxyCache.values()) {
            window.PDFRender.destroyDoc(proxy);
        }
        proxyCache.clear();
        thumbCache.clear();
    }

    function rebuildPagesInFileOrder() {
        const existingByFile = new Map();
        for (const pg of pageEntries) {
            if (!existingByFile.has(pg.fileId)) existingByFile.set(pg.fileId, []);
            existingByFile.get(pg.fileId).push(pg);
        }
        const reordered = [];
        for (const f of fileEntries) {
            const group = existingByFile.get(f.id) || [];
            reordered.push(...group);
        }
        pageEntries = reordered;
    }

    function resetPagesToFiles() {
        pageEntries = [];
        for (const f of fileEntries) {
            for (let p = 1; p <= f.pageCount; p++) {
                pageEntries.push({
                    uid: `pg-${++pageSeq}`,
                    fileId: f.id,
                    sourcePageIndex: p,
                    rotationDelta: 0,
                });
            }
        }
    }

    async function addIncomingFiles(validFiles) {
        hideError();
        if (!validFiles || validFiles.length === 0) return;

        const errors = [];
        for (const file of validFiles) {
            try {
                const entry = await inspectFile(file);
                fileEntries.push(entry);
                for (let p = 1; p <= entry.pageCount; p++) {
                    pageEntries.push({
                        uid: `pg-${++pageSeq}`,
                        fileId: entry.id,
                        sourcePageIndex: p,
                        rotationDelta: 0,
                    });
                }
            } catch (err) {
                errors.push(err.message || `Failed to load ${file.name}`);
            }
        }

        if (errors.length > 0) {
            showError(errors.join(' '));
        }

        if (fileEntries.length > 0) {
            dropzoneView.classList.add('hidden');
            workspaceView.classList.remove('hidden');
            resultView.classList.add('hidden');
        }
        syncWorkspaceUI();
    }

    function syncOptionsBadge() {
        const active = (normalizeSizeSelect && normalizeSizeSelect.value !== 'none')
            || (bookmarksModeSelect && bookmarksModeSelect.value !== 'keep')
            || (doubleSidedCheckbox && doubleSidedCheckbox.checked)
            || (flattenFormsCheckbox && flattenFormsCheckbox.checked)
            || (footerFilenameCheckbox && footerFilenameCheckbox.checked);
        if (optionsBadge) {
            optionsBadge.classList.toggle('hidden', !active);
        }
    }

    function syncWorkspaceUI() {
        queueCountEl.textContent = String(fileEntries.length);
        queueTotalPagesEl.textContent = String(pageEntries.length);

        if (fileEntries.length === 0) {
            workspaceView.classList.add('hidden');
            dropzoneView.classList.remove('hidden');
            resultView.classList.add('hidden');
            fileQueueList.innerHTML = '';
            pagesGrid.innerHTML = '';
            return;
        }

        renderFileQueue();
        if (activeView === 'pages') {
            renderPagesView();
        }
        syncOptionsBadge();
    }

    function renderFileQueue() {
        const pageCountsByFile = new Map();
        for (const pg of pageEntries) {
            pageCountsByFile.set(pg.fileId, (pageCountsByFile.get(pg.fileId) || 0) + 1);
        }

        fileQueueList.innerHTML = fileEntries.map((entry, idx) => {
            const activePages = pageCountsByFile.get(entry.id) || 0;
            const kindBadge = entry.kind === 'image'
                ? '<span class="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-bold uppercase tracking-wider">Image</span>'
                : '<span class="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold uppercase tracking-wider">PDF</span>';
            const metaText = entry.kind === 'image'
                ? `${entry.width}×${entry.height} px · ${formatBytes(entry.size)} · ${activePages} pg in merge`
                : `${entry.pageCount} ${entry.pageCount === 1 ? 'page' : 'pages'} (${activePages} included) · ${formatBytes(entry.size)}`;

            return `
                <div class="file-queue-item bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 flex items-center justify-between gap-3 shadow-xs hover:border-blue-300 transition-colors cursor-grab" draggable="true" data-file-id="${escapeHtml(entry.id)}">
                    <div class="flex items-center gap-3 min-w-0">
                        <span class="text-slate-400 flex-shrink-0" aria-hidden="true">
                            <i data-lucide="grip-vertical" class="w-4 h-4"></i>
                        </span>
                        <span class="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center flex-shrink-0">${idx + 1}</span>
                        <div class="min-w-0">
                            <div class="flex items-center gap-2 flex-wrap">
                                <p class="text-sm font-semibold text-slate-900 truncate max-w-[220px] sm:max-w-sm">${escapeHtml(entry.name)}</p>
                                ${kindBadge}
                            </div>
                            <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(metaText)}</p>
                        </div>
                    </div>
                    <div class="flex items-center gap-1 flex-shrink-0">
                        <button type="button" data-file-action="up" data-file-id="${escapeHtml(entry.id)}" ${idx === 0 ? 'disabled' : ''} aria-label="Move ${escapeHtml(entry.name)} up" class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30">
                            <i data-lucide="chevron-up" class="w-4 h-4"></i>
                        </button>
                        <button type="button" data-file-action="down" data-file-id="${escapeHtml(entry.id)}" ${idx === fileEntries.length - 1 ? 'disabled' : ''} aria-label="Move ${escapeHtml(entry.name)} down" class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30">
                            <i data-lucide="chevron-down" class="w-4 h-4"></i>
                        </button>
                        <button type="button" data-file-action="duplicate" data-file-id="${escapeHtml(entry.id)}" aria-label="Duplicate ${escapeHtml(entry.name)}" title="Duplicate file" class="p-1.5 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-blue-600">
                            <i data-lucide="copy-plus" class="w-4 h-4"></i>
                        </button>
                        <button type="button" data-file-action="remove" data-file-id="${escapeHtml(entry.id)}" aria-label="Remove ${escapeHtml(entry.name)}" title="Remove file" class="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600">
                            <i data-lucide="trash-2" class="w-4 h-4"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        refreshIcons();
    }

    async function renderPagesView() {
        const myGen = ++renderGeneration;
        const fileMap = new Map(fileEntries.map(f => [f.id, f]));

        pagesGrid.innerHTML = pageEntries.map((pg, idx) => {
            const srcFile = fileMap.get(pg.fileId);
            const srcName = srcFile ? srcFile.name : 'Document';
            const subLabel = srcFile && srcFile.kind === 'image' ? 'Image' : `p.${pg.sourcePageIndex}`;
            return `
                <div class="page-thumbnail-card bg-white border border-slate-200 rounded-xl p-2.5 flex flex-col justify-between gap-2 shadow-xs cursor-grab" draggable="true" data-page-uid="${escapeHtml(pg.uid)}">
                    <div class="flex items-center justify-between text-[11px] font-semibold text-slate-500 px-0.5">
                        <span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800">#${idx + 1}</span>
                        <span class="truncate max-w-[110px]" title="${escapeHtml(srcName)}">${escapeHtml(srcName)} · ${escapeHtml(subLabel)}</span>
                    </div>
                    <div class="h-44 bg-slate-50 rounded-lg border border-slate-100 flex items-center justify-center overflow-hidden p-1.5">
                        <canvas class="page-thumbnail-canvas max-w-full max-h-full rounded shadow-2xs" data-thumb-key="${escapeHtml(pg.fileId)}:${pg.sourcePageIndex}" style="transform: rotate(${pg.rotationDelta}deg);"></canvas>
                    </div>
                    <div class="flex items-center justify-between gap-1 pt-0.5 border-t border-slate-100">
                        <button type="button" data-page-action="rotate" data-page-uid="${escapeHtml(pg.uid)}" aria-label="Rotate page ${idx + 1} right" title="Rotate 90°" class="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900">
                            <i data-lucide="rotate-cw" class="w-3.5 h-3.5"></i>
                        </button>
                        <button type="button" data-page-action="duplicate" data-page-uid="${escapeHtml(pg.uid)}" aria-label="Duplicate page ${idx + 1}" title="Duplicate page" class="p-1.5 rounded-lg text-slate-600 hover:bg-blue-50 hover:text-blue-600">
                            <i data-lucide="copy-plus" class="w-3.5 h-3.5"></i>
                        </button>
                        <button type="button" data-page-action="delete" data-page-uid="${escapeHtml(pg.uid)}" aria-label="Remove page ${idx + 1}" title="Remove page" class="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600">
                            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        refreshIcons();

        const canvases = Array.from(pagesGrid.querySelectorAll('canvas[data-thumb-key]'));
        for (const canvas of canvases) {
            if (myGen !== renderGeneration) return;
            const key = canvas.getAttribute('data-thumb-key');
            const [fileId, pgStr] = key.split(':');
            const pageNum = parseInt(pgStr, 10) || 1;
            let cached = thumbCache.get(key);
            if (!cached) {
                const entry = fileMap.get(fileId);
                if (!entry || entry.kind !== 'pdf') continue;
                try {
                    const proxy = await getPdfProxy(entry);
                    if (myGen !== renderGeneration) return;
                    const offscreen = await window.PDFRender.renderPageToCanvas(proxy, pageNum, { maxWidth: 220 });
                    thumbCache.set(key, offscreen);
                    cached = offscreen;
                } catch (_) {
                    continue;
                }
            }
            if (myGen !== renderGeneration) return;
            canvas.width = cached.width;
            canvas.height = cached.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(cached, 0, 0);
        }
    }

    function setActiveView(view) {
        activeView = view === 'pages' ? 'pages' : 'files';
        const isFiles = activeView === 'files';

        viewTabFiles.setAttribute('aria-selected', String(isFiles));
        viewTabFiles.tabIndex = isFiles ? 0 : -1;
        viewTabFiles.className = isFiles
            ? 'px-3 py-1.5 rounded-md text-xs font-semibold bg-white text-slate-900 shadow-xs transition-all'
            : 'px-3 py-1.5 rounded-md text-xs font-semibold text-slate-600 hover:text-slate-900 transition-all';

        viewTabPages.setAttribute('aria-selected', String(!isFiles));
        viewTabPages.tabIndex = !isFiles ? 0 : -1;
        viewTabPages.className = !isFiles
            ? 'px-3 py-1.5 rounded-md text-xs font-semibold bg-white text-slate-900 shadow-xs transition-all'
            : 'px-3 py-1.5 rounded-md text-xs font-semibold text-slate-600 hover:text-slate-900 transition-all';

        fileQueueList.classList.toggle('hidden', !isFiles);
        pagesPanel.classList.toggle('hidden', isFiles);

        if (!isFiles && fileEntries.length > 0) {
            renderPagesView();
        }
    }

    async function buildImageSourceDoc(entry) {
        const imgDoc = await PDFLib.PDFDocument.create();
        const bytes = new Uint8Array(await entry.file.arrayBuffer());
        const ext = (entry.name.split('.').pop() || '').toLowerCase();
        const isJpeg = ext === 'jpg' || ext === 'jpeg' || entry.file.type === 'image/jpeg';

        let embeddedImg;
        if (isJpeg && getExifOrientation(bytes) === 1) {
            embeddedImg = await imgDoc.embedJpg(bytes);
        } else {
            const img = await loadImageElement(entry.file);
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth || img.width || 100;
            canvas.height = img.naturalHeight || img.height || 100;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            const pngBlob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
            const pngBytes = await pngBlob.arrayBuffer();
            embeddedImg = await imgDoc.embedPng(pngBytes);
        }

        const wPt = Math.max(36, (embeddedImg.width || entry.width || 100) * (72 / 96));
        const hPt = Math.max(36, (embeddedImg.height || entry.height || 100) * (72 / 96));
        const page = imgDoc.addPage([wPt, hPt]);
        page.drawImage(embeddedImg, { x: 0, y: 0, width: wPt, height: hPt });
        return imgDoc;
    }

    async function extractOutlineItemsForFile(entry, srcPdfDoc, mappedPagesBySrcPage) {
        if (entry.kind !== 'pdf') return [];
        const hasOutlines = srcPdfDoc.catalog.has(PDFLib.PDFName.of('Outlines'));
        if (!hasOutlines) return [];

        const proxy = await getPdfProxy(entry);
        const rawOutline = await proxy.getOutline();
        if (!rawOutline || rawOutline.length === 0) return [];

        const fallbackOutIdx = Array.from(mappedPagesBySrcPage.values()).find((arr) => arr.length > 0)?.[0];
        if (fallbackOutIdx === undefined) return [];

        const resolveDestOutIndex = async (dest) => {
            if (!dest) return fallbackOutIdx;
            try {
                let resolved = dest;
                if (typeof resolved === 'string') {
                    resolved = await proxy.getDestination(resolved);
                }
                if (Array.isArray(resolved) && resolved.length > 0) {
                    const ref = resolved[0];
                    const idx0 = typeof ref === 'number' ? ref : await proxy.getPageIndex(ref);
                    const mapped = mappedPagesBySrcPage.get(idx0 + 1);
                    if (mapped && mapped.length > 0) return mapped[0];
                }
            } catch (_) {
                // ignore broken outline dest
            }
            return fallbackOutIdx;
        };

        const convertNodes = async (nodes) => {
            const out = [];
            for (const node of nodes || []) {
                const title = String(node.title || 'Bookmark').trim() || 'Bookmark';
                const outPageIndex = await resolveDestOutIndex(node.dest);
                const children = node.items && node.items.length > 0
                    ? await convertNodes(node.items)
                    : [];
                out.push({ title, outPageIndex, children });
            }
            return out;
        };

        return convertNodes(rawOutline);
    }

    function writeOutlinesToCatalog(mergedDoc, items, outputPages) {
        if (!items || items.length === 0 || !outputPages || outputPages.length === 0) return;
        const ctx = mergedDoc.context;
        const rootRef = ctx.nextRef();

        const buildLevel = (siblings, parentRef) => {
            const refs = siblings.map(() => ctx.nextRef());
            let totalVisible = 0;

            for (let i = 0; i < siblings.length; i++) {
                const item = siblings[i];
                const myRef = refs[i];
                const page = outputPages[item.outPageIndex] || outputPages[0];
                const safeTitle = String(item.title || 'Section').replace(/[^\x20-\x7E]/g, '?');
                const dict = ctx.obj({
                    Title: PDFLib.PDFString.of(safeTitle),
                    Parent: parentRef,
                    Dest: [page.ref, PDFLib.PDFName.of('XYZ'), null, null, null],
                });
                if (i > 0) dict.set(PDFLib.PDFName.of('Prev'), refs[i - 1]);
                if (i < siblings.length - 1) dict.set(PDFLib.PDFName.of('Next'), refs[i + 1]);

                let childCount = 0;
                if (item.children && item.children.length > 0) {
                    const builtChildren = buildLevel(item.children, myRef);
                    dict.set(PDFLib.PDFName.of('First'), builtChildren.first);
                    dict.set(PDFLib.PDFName.of('Last'), builtChildren.last);
                    dict.set(PDFLib.PDFName.of('Count'), PDFLib.PDFNumber.of(builtChildren.count));
                    childCount = builtChildren.count;
                }
                totalVisible += 1 + childCount;
                ctx.assign(myRef, dict);
            }

            return {
                first: refs[0],
                last: refs[refs.length - 1],
                count: totalVisible,
            };
        };

        const builtRoot = buildLevel(items, rootRef);
        const rootDict = ctx.obj({
            Type: PDFLib.PDFName.of('Outlines'),
            First: builtRoot.first,
            Last: builtRoot.last,
            Count: PDFLib.PDFNumber.of(builtRoot.count),
        });
        ctx.assign(rootRef, rootDict);
        mergedDoc.catalog.set(PDFLib.PDFName.of('Outlines'), rootRef);
        mergedDoc.catalog.set(PDFLib.PDFName.of('PageMode'), PDFLib.PDFName.of('UseOutlines'));
    }

    async function executeMerge() {
        hideError();
        if (fileEntries.length === 0 || pageEntries.length === 0) {
            showError('Please keep at least one page in the queue to merge.');
            return;
        }

        mergeActionBtn.disabled = true;
        resultView.classList.add('hidden');
        renderProgress(5, 'Loading source documents...');

        try {
            const normalizeMode = normalizeSizeSelect ? normalizeSizeSelect.value : 'none';
            const bookmarksMode = bookmarksModeSelect ? bookmarksModeSelect.value : 'keep';
            const doubleSided = !!(doubleSidedCheckbox && doubleSidedCheckbox.checked);
            const flattenForms = !!(flattenFormsCheckbox && flattenFormsCheckbox.checked);
            const footerFilename = !!(footerFilenameCheckbox && footerFilenameCheckbox.checked);

            const fileMap = new Map(fileEntries.map(f => [f.id, f]));
            const srcDocs = new Map();

            const usedFileIds = new Set(pageEntries.map(p => p.fileId));
            let loadedIdx = 0;
            for (const fid of usedFileIds) {
                const entry = fileMap.get(fid);
                if (!entry) continue;
                loadedIdx++;
                renderProgress(5 + Math.round((loadedIdx / usedFileIds.size) * 20), `Reading ${entry.name}...`);
                if (entry.kind === 'image') {
                    srcDocs.set(fid, await buildImageSourceDoc(entry));
                } else {
                    const bytes = await entry.file.arrayBuffer();
                    const doc = await PDFLib.PDFDocument.load(bytes);
                    if (flattenForms) {
                        try {
                            doc.getForm().flatten();
                        } catch (_) {
                            // no AcroForm or un-flattenable field
                        }
                    }
                    srcDocs.set(fid, doc);
                }
            }

            let targetDims = NORMALIZE_SIZES[normalizeMode] || null;
            if (normalizeMode === 'first') {
                const firstPg = pageEntries[0];
                const firstSrcDoc = srcDocs.get(firstPg.fileId);
                const firstSrcPage = firstSrcDoc.getPage(firstPg.sourcePageIndex - 1);
                const firstBox = window.PDFRender.getEffectivePageBox(firstSrcPage);
                const swapped = (firstPg.rotationDelta % 180) !== 0;
                targetDims = [
                    swapped ? firstBox.visualHeight : firstBox.visualWidth,
                    swapped ? firstBox.visualWidth : firstBox.visualHeight,
                ];
            }

            const mergedDoc = await PDFLib.PDFDocument.create();
            const helvFont = footerFilename ? await mergedDoc.embedFont(PDFLib.StandardFonts.Helvetica) : null;

            const emittedPdfPages = [];
            const mappedPagesByFileAndSrc = new Map();
            const firstOutIndexByFile = new Map();

            const appendBlankPageAfter = (refOutPage) => {
                const refBox = window.PDFRender.getEffectivePageBox(refOutPage);
                const bw = targetDims ? targetDims[0] : refBox.visualWidth;
                const bh = targetDims ? targetDims[1] : refBox.visualHeight;
                const blank = mergedDoc.addPage([Math.max(36, bw), Math.max(36, bh)]);
                emittedPdfPages.push(blank);
            };

            let currentRunFileId = null;
            let currentRunCount = 0;
            let lastRunPage = null;

            for (let i = 0; i < pageEntries.length; i++) {
                const pg = pageEntries[i];
                const entry = fileMap.get(pg.fileId);
                const srcDoc = srcDocs.get(pg.fileId);
                if (!entry || !srcDoc) continue;

                if (currentRunFileId !== null && pg.fileId !== currentRunFileId) {
                    if (doubleSided && currentRunCount % 2 === 1 && lastRunPage) {
                        appendBlankPageAfter(lastRunPage);
                    }
                    currentRunCount = 0;
                }
                currentRunFileId = pg.fileId;

                const srcPage = srcDoc.getPage(pg.sourcePageIndex - 1);
                const srcBox = window.PDFRender.getEffectivePageBox(srcPage);
                const extraRot = ((pg.rotationDelta % 360) + 360) % 360;
                const swapped = (extraRot % 180) !== 0;
                const preNormW = swapped ? srcBox.visualHeight : srcBox.visualWidth;
                const preNormH = swapped ? srcBox.visualWidth : srcBox.visualHeight;

                let outPage;
                if (
                    !targetDims
                    || (extraRot === 0 && Math.abs(preNormW - targetDims[0]) <= 1 && Math.abs(preNormH - targetDims[1]) <= 1)
                ) {
                    const [copied] = await mergedDoc.copyPages(srcDoc, [pg.sourcePageIndex - 1]);
                    if (extraRot !== 0) {
                        const baseRot = copied.getRotation()?.angle || 0;
                        copied.setRotation(PDFLib.degrees((baseRot + extraRot) % 360));
                    }
                    mergedDoc.addPage(copied);
                    outPage = copied;
                } else {
                    const [targetW, targetH] = targetDims;
                    outPage = mergedDoc.addPage([targetW, targetH]);
                    const embedded = await mergedDoc.embedPage(srcPage);
                    const scale = Math.min(targetW / Math.max(1, preNormW), targetH / Math.max(1, preNormH));
                    const w = embedded.width * scale;
                    const h = embedded.height * scale;
                    const cwTotal = ((srcBox.rotation + extraRot) % 360 + 360) % 360;

                    let drawX = (targetW - w) / 2;
                    let drawY = (targetH - h) / 2;
                    let pdfRotate = 0;

                    if (cwTotal === 90) {
                        drawX = (targetW - h) / 2;
                        drawY = (targetH + w) / 2;
                        pdfRotate = -90;
                    } else if (cwTotal === 180) {
                        drawX = (targetW + w) / 2;
                        drawY = (targetH + h) / 2;
                        pdfRotate = 180;
                    } else if (cwTotal === 270) {
                        drawX = (targetW + h) / 2;
                        drawY = (targetH - w) / 2;
                        pdfRotate = 90;
                    }

                    outPage.drawPage(embedded, {
                        x: drawX,
                        y: drawY,
                        width: w,
                        height: h,
                        rotate: PDFLib.degrees(pdfRotate),
                    });
                }

                if (footerFilename && helvFont) {
                    const label = entry.name.replace(/[^\x20-\x7E]/g, '_');
                    const fontSize = 9;
                    const textW = helvFont.widthOfTextAtSize(label, fontSize);
                    const outBox = window.PDFRender.getEffectivePageBox(outPage);
                    const pos = window.PDFRender.visualCenterRectToPdfDraw(
                        outBox.visualWidth / 2,
                        Math.max(16, outBox.visualHeight - 16),
                        textW,
                        fontSize,
                        0,
                        outBox
                    );
                    outPage.drawText(label, {
                        x: pos.x,
                        y: pos.y,
                        size: fontSize,
                        font: helvFont,
                        color: PDFLib.rgb(0.28, 0.33, 0.41),
                        rotate: PDFLib.degrees(pos.rotateDeg),
                    });
                }

                const outIdx = emittedPdfPages.length;
                emittedPdfPages.push(outPage);
                currentRunCount++;
                lastRunPage = outPage;

                if (!firstOutIndexByFile.has(pg.fileId)) {
                    firstOutIndexByFile.set(pg.fileId, outIdx);
                }
                if (!mappedPagesByFileAndSrc.has(pg.fileId)) {
                    mappedPagesByFileAndSrc.set(pg.fileId, new Map());
                }
                const fMap = mappedPagesByFileAndSrc.get(pg.fileId);
                if (!fMap.has(pg.sourcePageIndex)) fMap.set(pg.sourcePageIndex, []);
                fMap.get(pg.sourcePageIndex).push(outIdx);

                renderProgress(25 + Math.round(((i + 1) / pageEntries.length) * 55), `Merging page ${i + 1} of ${pageEntries.length}...`);
            }

            if (doubleSided && currentRunCount % 2 === 1 && lastRunPage) {
                appendBlankPageAfter(lastRunPage);
            }

            if (bookmarksMode === 'per-file') {
                const items = [];
                for (const entry of fileEntries) {
                    const outIdx = firstOutIndexByFile.get(entry.id);
                    if (outIdx !== undefined) {
                        const cleanTitle = entry.name.replace(/\.[a-z0-9]+$/i, '') || entry.name;
                        items.push({ title: cleanTitle, outPageIndex: outIdx, children: [] });
                    }
                }
                writeOutlinesToCatalog(mergedDoc, items, emittedPdfPages);
            } else if (bookmarksMode === 'keep') {
                const items = [];
                for (const entry of fileEntries) {
                    const srcDoc = srcDocs.get(entry.id);
                    const fMap = mappedPagesByFileAndSrc.get(entry.id);
                    if (!srcDoc || !fMap) continue;
                    try {
                        const extracted = await extractOutlineItemsForFile(entry, srcDoc, fMap);
                        items.push(...extracted);
                    } catch (_) {
                        // ignore malformed source outlines
                    }
                }
                writeOutlinesToCatalog(mergedDoc, items, emittedPdfPages);
            }

            renderProgress(90, 'Finalizing PDF...');
            mergedPdfBytes = await mergedDoc.save({ useObjectStreams: true });
            const rawName = ((outputFilenameInput && outputFilenameInput.value) || '').trim() || 'merged.pdf';
            const withPdfExt = /\.pdf$/i.test(rawName) ? rawName : `${rawName}.pdf`;
            mergedOutputName = window.PDFCore.sanitizeFilename(withPdfExt, 'pdf');

            renderProgress(100, 'Complete!');
            resultSummaryEl.textContent = `Merged ${fileEntries.length} file${fileEntries.length === 1 ? '' : 's'} into ${emittedPdfPages.length} pages (${formatBytes(mergedPdfBytes.byteLength)}).`;
            resultView.classList.remove('hidden');

            window.PDFCore.downloadBlob(mergedPdfBytes, mergedOutputName, 'application/pdf');
        } catch (err) {
            showError(err && err.message ? err.message : 'An unexpected error occurred while merging files.');
            renderProgress(null);
        } finally {
            mergeActionBtn.disabled = false;
        }
    }

    // Wire Dropzone & Add More
    window.PDFCore.initDropzone({
        dropzoneEl: mergeDropzone,
        inputEl: mergeFileInput,
        accept: ACCEPTED_EXTS.map(e => `.${e}`).join(',') + ',' + ACCEPTED_MIMES.join(','),
        multiple: true,
        acceptExtensions: ACCEPTED_EXTS,
        acceptMimeTypes: ACCEPTED_MIMES,
        onFilesAdded: addIncomingFiles,
        onError: (errs) => showError(errs.join(' ')),
    });

    if (addMoreBtn && addMoreInput) {
        addMoreBtn.addEventListener('click', () => addMoreInput.click());
        addMoreInput.addEventListener('change', (e) => {
            const { valid, errors } = window.PDFCore.validateFiles(e.target.files, {
                acceptExtensions: ACCEPTED_EXTS,
                acceptMimeTypes: ACCEPTED_MIMES,
            });
            if (errors.length > 0) showError(errors.join(' '));
            addIncomingFiles(valid);
            addMoreInput.value = '';
        });
    }

    // Allow dropping files directly onto active workspace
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
                acceptExtensions: ACCEPTED_EXTS,
                acceptMimeTypes: ACCEPTED_MIMES,
            });
            if (errors.length > 0) showError(errors.join(' '));
            addIncomingFiles(valid);
        }
    });

    // Files Queue actions + Drag-reorder
    fileQueueList.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-file-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-file-action');
        const fileId = btn.getAttribute('data-file-id');
        const idx = fileEntries.findIndex(f => f.id === fileId);
        if (idx === -1) return;

        if (action === 'up' && idx > 0) {
            [fileEntries[idx - 1], fileEntries[idx]] = [fileEntries[idx], fileEntries[idx - 1]];
            rebuildPagesInFileOrder();
        } else if (action === 'down' && idx < fileEntries.length - 1) {
            [fileEntries[idx], fileEntries[idx + 1]] = [fileEntries[idx + 1], fileEntries[idx]];
            rebuildPagesInFileOrder();
        } else if (action === 'duplicate') {
            const orig = fileEntries[idx];
            const dupId = `file-${++fileSeq}`;
            const dup = { ...orig, id: dupId };
            fileEntries.splice(idx + 1, 0, dup);
            if (orig.kind === 'image' && thumbCache.has(`${orig.id}:1`)) {
                thumbCache.set(`${dupId}:1`, thumbCache.get(`${orig.id}:1`));
            }
            const origPages = pageEntries.filter(p => p.fileId === orig.id);
            const dupPages = origPages.map(p => ({
                uid: `pg-${++pageSeq}`,
                fileId: dupId,
                sourcePageIndex: p.sourcePageIndex,
                rotationDelta: p.rotationDelta,
            }));
            const lastOrigIdx = pageEntries.map(p => p.fileId).lastIndexOf(orig.id);
            if (lastOrigIdx !== -1) {
                pageEntries.splice(lastOrigIdx + 1, 0, ...dupPages);
            } else {
                pageEntries.push(...dupPages);
            }
        } else if (action === 'remove') {
            fileEntries.splice(idx, 1);
            pageEntries = pageEntries.filter(p => p.fileId !== fileId);
            cleanupFileResources(fileId);
        }
        syncWorkspaceUI();
    });

    fileQueueList.addEventListener('dragstart', (e) => {
        const item = e.target.closest('.file-queue-item');
        if (!item) return;
        dragFileId = item.getAttribute('data-file-id');
        item.classList.add('dragging');
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    });
    fileQueueList.addEventListener('dragend', () => {
        dragFileId = null;
        fileQueueList.querySelectorAll('.file-queue-item').forEach(el => el.classList.remove('dragging', 'drag-over-item'));
    });
    fileQueueList.addEventListener('dragover', (e) => {
        if (!dragFileId) return;
        const item = e.target.closest('.file-queue-item');
        if (!item) return;
        e.preventDefault();
        item.classList.add('drag-over-item');
    });
    fileQueueList.addEventListener('dragleave', (e) => {
        const item = e.target.closest('.file-queue-item');
        if (item) item.classList.remove('drag-over-item');
    });
    fileQueueList.addEventListener('drop', (e) => {
        const target = e.target.closest('.file-queue-item');
        if (!dragFileId || !target) return;
        e.preventDefault();
        const targetId = target.getAttribute('data-file-id');
        if (targetId && targetId !== dragFileId) {
            const fromIdx = fileEntries.findIndex(f => f.id === dragFileId);
            const toIdx = fileEntries.findIndex(f => f.id === targetId);
            if (fromIdx !== -1 && toIdx !== -1) {
                const [moved] = fileEntries.splice(fromIdx, 1);
                fileEntries.splice(toIdx, 0, moved);
                rebuildPagesInFileOrder();
                syncWorkspaceUI();
            }
        }
    });

    // Pages Grid actions + Drag-reorder
    pagesGrid.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-page-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-page-action');
        const uid = btn.getAttribute('data-page-uid');
        const idx = pageEntries.findIndex(p => p.uid === uid);
        if (idx === -1) return;

        if (action === 'rotate') {
            pageEntries[idx].rotationDelta = (pageEntries[idx].rotationDelta + 90) % 360;
        } else if (action === 'duplicate') {
            const orig = pageEntries[idx];
            pageEntries.splice(idx + 1, 0, {
                uid: `pg-${++pageSeq}`,
                fileId: orig.fileId,
                sourcePageIndex: orig.sourcePageIndex,
                rotationDelta: orig.rotationDelta,
            });
        } else if (action === 'delete') {
            pageEntries.splice(idx, 1);
            if (pageEntries.length === 0) {
                showError('All pages were removed. Add files or click Reset Page Order to restore.');
            }
        }
        syncWorkspaceUI();
    });

    pagesGrid.addEventListener('dragstart', (e) => {
        const card = e.target.closest('.page-thumbnail-card');
        if (!card) return;
        dragPageUid = card.getAttribute('data-page-uid');
        card.classList.add('dragging');
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    });
    pagesGrid.addEventListener('dragend', () => {
        dragPageUid = null;
        pagesGrid.querySelectorAll('.page-thumbnail-card').forEach(el => el.classList.remove('dragging', 'drag-over-card'));
    });
    pagesGrid.addEventListener('dragover', (e) => {
        if (!dragPageUid) return;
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
        if (!dragPageUid || !target) return;
        e.preventDefault();
        const targetUid = target.getAttribute('data-page-uid');
        if (targetUid && targetUid !== dragPageUid) {
            const fromIdx = pageEntries.findIndex(p => p.uid === dragPageUid);
            const toIdx = pageEntries.findIndex(p => p.uid === targetUid);
            if (fromIdx !== -1 && toIdx !== -1) {
                const [moved] = pageEntries.splice(fromIdx, 1);
                pageEntries.splice(toIdx, 0, moved);
                syncWorkspaceUI();
            }
        }
    });

    // View tabs + keyboard navigation
    viewTabFiles.addEventListener('click', () => setActiveView('files'));
    viewTabPages.addEventListener('click', () => setActiveView('pages'));
    [viewTabFiles, viewTabPages].forEach((tab) => {
        tab.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                const next = activeView === 'files' ? 'pages' : 'files';
                setActiveView(next);
                (next === 'files' ? viewTabFiles : viewTabPages).focus();
            }
        });
    });

    if (resetPagesBtn) {
        resetPagesBtn.addEventListener('click', () => {
            hideError();
            resetPagesToFiles();
            syncWorkspaceUI();
        });
    }

    if (sortAzBtn) {
        sortAzBtn.addEventListener('click', () => {
            fileEntries.sort((a, b) => a.name.localeCompare(b.name));
            rebuildPagesInFileOrder();
            syncWorkspaceUI();
        });
    }

    if (sortReverseBtn) {
        sortReverseBtn.addEventListener('click', () => {
            fileEntries.reverse();
            rebuildPagesInFileOrder();
            syncWorkspaceUI();
        });
    }

    const resetWorkspace = () => {
        hideError();
        renderProgress(null);
        fileEntries = [];
        pageEntries = [];
        mergedPdfBytes = null;
        cleanupAllResources();
        setActiveView('files');
        syncWorkspaceUI();
    };

    if (clearAllBtn) clearAllBtn.addEventListener('click', resetWorkspace);
    if (mergeResetBtn) mergeResetBtn.addEventListener('click', resetWorkspace);
    if (errorDismissBtn) errorDismissBtn.addEventListener('click', hideError);

    if (moreOptionsToggle && moreOptionsPanel) {
        moreOptionsToggle.addEventListener('click', () => {
            const expanded = moreOptionsToggle.getAttribute('aria-expanded') === 'true';
            moreOptionsToggle.setAttribute('aria-expanded', String(!expanded));
            moreOptionsPanel.classList.toggle('hidden', expanded);
            if (moreOptionsChevron) {
                moreOptionsChevron.classList.toggle('rotate-180', !expanded);
            }
        });
    }

    [normalizeSizeSelect, bookmarksModeSelect, doubleSidedCheckbox, flattenFormsCheckbox, footerFilenameCheckbox]
        .filter(Boolean)
        .forEach(el => el.addEventListener('change', syncOptionsBadge));

    mergeActionBtn.addEventListener('click', executeMerge);
    if (downloadMergedBtn) {
        downloadMergedBtn.addEventListener('click', () => {
            if (mergedPdfBytes) {
                window.PDFCore.downloadBlob(mergedPdfBytes, mergedOutputName, 'application/pdf');
            }
        });
    }

    window.addEventListener('pagehide', cleanupAllResources);
});
