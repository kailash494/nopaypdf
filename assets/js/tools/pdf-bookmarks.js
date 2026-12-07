/**
 * NoPayPDF - PDF Bookmarks Controller
 * Extracts existing outlines via PDF.js and manages an interactive hierarchical
 * outline editor + Unicode /Outlines serializer using pdf-lib PDFHexString.
 */

(function (window, document) {
    'use strict';

    document.addEventListener('DOMContentLoaded', () => {
        const dropzone = document.getElementById('bm-dropzone');
        const fileInput = document.getElementById('bm-file-input');
        const workspace = document.getElementById('bm-workspace');
        const fileNameLabel = document.getElementById('file-name-label');
        const fileMetaLabel = document.getElementById('file-meta-label');
        const changeFileBtn = document.getElementById('change-file-btn');

        const countBadge = document.getElementById('bm-count-badge');
        const addTopBtn = document.getElementById('bm-add-top-btn');
        const clearAllBtn = document.getElementById('bm-clear-all-btn');
        const emptyState = document.getElementById('bm-empty-state');
        const treeList = document.getElementById('bm-tree-list');
        const openPanelChk = document.getElementById('bm-open-panel');

        const submitBtn = document.getElementById('bm-submit-btn');
        const progressContainer = document.getElementById('bm-progress-container');
        const progress = PDFCore.createProgress(progressContainer);

        const prevPageBtn = document.getElementById('bm-prev-page-btn');
        const nextPageBtn = document.getElementById('bm-next-page-btn');
        const previewPageLabel = document.getElementById('bm-preview-page-label');
        const bookmarkCurrentBtn = document.getElementById('bm-bookmark-current-btn');
        const previewCanvas = document.getElementById('bm-preview-canvas');

        const resultView = document.getElementById('result-view');
        const resultSummary = document.getElementById('result-summary');
        const downloadBtn = document.getElementById('download-bm-btn');
        const resetBtn = document.getElementById('bm-reset-btn');

        const errorAlert = document.getElementById('error-alert');
        const errorMessage = document.getElementById('error-message');
        const errorDismissBtn = document.getElementById('error-dismiss-btn');

        let currentFile = null;
        let currentBytes = null;
        let totalPages = 0;
        let currentPage = 1;
        let pdfDocProxy = null;
        let outlineTree = [];
        let nodeIdSeq = 1;
        let resultBlob = null;
        let resultFilename = 'document-bookmarked.pdf';

        function showError(msg) {
            errorMessage.textContent = msg;
            errorAlert.classList.remove('hidden');
        }

        function hideError() {
            errorAlert.classList.add('hidden');
        }

        errorDismissBtn?.addEventListener('click', hideError);

        function countNodes(nodes) {
            let total = 0;
            for (const n of nodes) {
                total += 1 + countNodes(n.children || []);
            }
            return total;
        }

        function clampPage(p) {
            const num = parseInt(p, 10) || 1;
            return Math.max(1, Math.min(totalPages || 1, num));
        }

        async function renderPreviewPage(pageNum) {
            if (!pdfDocProxy || !totalPages) return;
            currentPage = clampPage(pageNum);
            previewPageLabel.textContent = `Page ${currentPage} of ${totalPages}`;
            bookmarkCurrentBtn.textContent = `+ Bookmark Current Page (Page ${currentPage})`;
            prevPageBtn.disabled = currentPage <= 1;
            nextPageBtn.disabled = currentPage >= totalPages;
            try {
                await PDFRender.renderPageToCanvas(pdfDocProxy, currentPage, { maxWidth: 420, targetCanvas: previewCanvas });
            } catch (_) {}
        }

        function findNodeContext(id, list = outlineTree, parentList = null, parentNode = null) {
            for (let i = 0; i < list.length; i++) {
                if (list[i].id === id) {
                    return { node: list[i], list, index: i, parentList, parentNode };
                }
                const found = findNodeContext(id, list[i].children, list, list[i]);
                if (found) return found;
            }
            return null;
        }

        function renderTree() {
            const total = countNodes(outlineTree);
            countBadge.textContent = `${total} bookmark${total === 1 ? '' : 's'}`;
            emptyState.classList.toggle('hidden', total > 0);
            treeList.innerHTML = '';

            const appendLevel = (nodes, depth) => {
                nodes.forEach((node, idx) => {
                    const row = document.createElement('div');
                    row.className = 'bm-item-row flex flex-wrap sm:flex-nowrap items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-blue-300';
                    row.style.marginLeft = `${Math.min(depth * 20, 100)}px`;

                    const previewJumpBtn = document.createElement('button');
                    previewJumpBtn.type = 'button';
                    previewJumpBtn.className = 'px-2 py-1 rounded-lg bg-white border border-slate-200 hover:bg-blue-50 text-[11px] font-mono font-bold text-blue-700 shrink-0 cursor-pointer';
                    previewJumpBtn.textContent = `P.${node.page}`;
                    previewJumpBtn.setAttribute('aria-label', `Preview target page ${node.page}`);
                    previewJumpBtn.addEventListener('click', () => renderPreviewPage(node.page));

                    const titleInp = document.createElement('input');
                    titleInp.type = 'text';
                    titleInp.id = `bm-title-${node.id}`;
                    titleInp.name = `bm_title_${node.id}`;
                    titleInp.value = node.title;
                    titleInp.setAttribute('aria-label', `Bookmark title for item ${node.id}`);
                    titleInp.className = 'bm-title-input flex-1 min-w-[140px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500';
                    titleInp.addEventListener('input', (e) => {
                        node.title = e.target.value;
                    });
                    titleInp.addEventListener('focus', () => renderPreviewPage(node.page));

                    const pageInp = document.createElement('input');
                    pageInp.type = 'number';
                    pageInp.id = `bm-page-${node.id}`;
                    pageInp.name = `bm_page_${node.id}`;
                    pageInp.min = '1';
                    pageInp.max = String(totalPages || 1);
                    pageInp.value = String(node.page);
                    pageInp.setAttribute('aria-label', `Target page for bookmark ${node.title || node.id}`);
                    pageInp.className = 'bm-page-input w-16 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-center font-semibold';
                    pageInp.addEventListener('change', (e) => {
                        node.page = clampPage(e.target.value);
                        e.target.value = String(node.page);
                        previewJumpBtn.textContent = `P.${node.page}`;
                        renderPreviewPage(node.page);
                    });

                    const btnGroup = document.createElement('div');
                    btnGroup.className = 'flex items-center gap-1 shrink-0';

                    const makeBtn = (label, aria, onClick, disabled = false, extraCls = '') => {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.textContent = label;
                        b.setAttribute('aria-label', aria);
                        b.title = aria;
                        b.disabled = disabled;
                        b.className = `px-2 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-35 cursor-pointer ${extraCls}`;
                        b.addEventListener('click', onClick);
                        return b;
                    };

                    btnGroup.appendChild(makeBtn('+Sub', 'Add nested child bookmark', () => {
                        node.children.push({
                            id: nodeIdSeq++,
                            title: `Sub-section (Page ${node.page})`,
                            page: node.page,
                            children: [],
                        });
                        renderTree();
                    }, false, 'text-blue-700'));

                    btnGroup.appendChild(makeBtn('↑', 'Move bookmark up', () => {
                        if (idx > 0) {
                            const tmp = nodes[idx - 1];
                            nodes[idx - 1] = nodes[idx];
                            nodes[idx] = tmp;
                            renderTree();
                        }
                    }, idx === 0));

                    btnGroup.appendChild(makeBtn('↓', 'Move bookmark down', () => {
                        if (idx < nodes.length - 1) {
                            const tmp = nodes[idx + 1];
                            nodes[idx + 1] = nodes[idx];
                            nodes[idx] = tmp;
                            renderTree();
                        }
                    }, idx === nodes.length - 1));

                    btnGroup.appendChild(makeBtn('→', 'Indent under previous sibling', () => {
                        if (idx > 0) {
                            const moved = nodes.splice(idx, 1)[0];
                            nodes[idx - 1].children.push(moved);
                            renderTree();
                        }
                    }, idx === 0));

                    btnGroup.appendChild(makeBtn('←', 'Outdent bookmark level', () => {
                        const ctx = findNodeContext(node.id);
                        if (ctx && ctx.parentList && ctx.parentNode) {
                            const moved = ctx.list.splice(ctx.index, 1)[0];
                            const pIdx = ctx.parentList.indexOf(ctx.parentNode);
                            ctx.parentList.splice(pIdx + 1, 0, moved);
                            renderTree();
                        }
                    }, depth === 0));

                    btnGroup.appendChild(makeBtn('×', 'Delete bookmark', () => {
                        nodes.splice(idx, 1);
                        renderTree();
                    }, false, 'text-rose-600 hover:bg-rose-50'));

                    row.appendChild(previewJumpBtn);
                    row.appendChild(titleInp);
                    row.appendChild(pageInp);
                    row.appendChild(btnGroup);
                    treeList.appendChild(row);

                    if (node.children && node.children.length > 0) {
                        appendLevel(node.children, depth + 1);
                    }
                });
            };

            appendLevel(outlineTree, 0);
        }

        async function extractOutlineFromProxy(proxy) {
            const raw = await proxy.getOutline();
            if (!raw || !raw.length) return [];

            const resolvePage = async (dest) => {
                if (!dest) return 1;
                try {
                    let resolved = dest;
                    if (typeof resolved === 'string') {
                        resolved = await proxy.getDestination(resolved);
                    }
                    if (Array.isArray(resolved) && resolved.length > 0) {
                        const ref = resolved[0];
                        const idx0 = typeof ref === 'number' ? ref : await proxy.getPageIndex(ref);
                        return clampPage(idx0 + 1);
                    }
                } catch (_) {}
                return 1;
            };

            const walk = async (items) => {
                const out = [];
                for (const item of items || []) {
                    const title = String(item.title || 'Bookmark').trim() || 'Bookmark';
                    const page = await resolvePage(item.dest);
                    const children = item.items && item.items.length > 0 ? await walk(item.items) : [];
                    out.push({ id: nodeIdSeq++, title, page, children });
                }
                return out;
            };

            return walk(raw);
        }

        function writeOutlines(doc, items, autoOpenPanel) {
            const { PDFName, PDFNumber, PDFHexString } = window.PDFLib;
            const pages = doc.getPages();

            if (!items || items.length === 0 || !pages.length) {
                doc.catalog.delete(PDFName.of('Outlines'));
                if (!autoOpenPanel) {
                    doc.catalog.delete(PDFName.of('PageMode'));
                }
                return;
            }

            const ctx = doc.context;
            const rootRef = ctx.nextRef();

            const buildLevel = (siblings, parentRef) => {
                const refs = siblings.map(() => ctx.nextRef());
                let totalVisible = 0;

                for (let i = 0; i < siblings.length; i++) {
                    const item = siblings[i];
                    const myRef = refs[i];
                    const targetIdx = Math.max(0, Math.min(pages.length - 1, (parseInt(item.page, 10) || 1) - 1));
                    const targetPage = pages[targetIdx];
                    const titleStr = String(item.title || 'Bookmark').trim() || 'Bookmark';

                    const dict = ctx.obj({
                        Title: PDFHexString.fromText(titleStr),
                        Parent: parentRef,
                        Dest: [targetPage.ref, PDFName.of('Fit')],
                    });

                    if (i > 0) dict.set(PDFName.of('Prev'), refs[i - 1]);
                    if (i < siblings.length - 1) dict.set(PDFName.of('Next'), refs[i + 1]);

                    let childCount = 0;
                    if (item.children && item.children.length > 0) {
                        const sub = buildLevel(item.children, myRef);
                        dict.set(PDFName.of('First'), sub.first);
                        dict.set(PDFName.of('Last'), sub.last);
                        dict.set(PDFName.of('Count'), PDFNumber.of(sub.count));
                        childCount = sub.count;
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

            const top = buildLevel(items, rootRef);
            const rootDict = ctx.obj({
                Type: PDFName.of('Outlines'),
                First: top.first,
                Last: top.last,
                Count: PDFNumber.of(top.count),
            });
            ctx.assign(rootRef, rootDict);
            doc.catalog.set(PDFName.of('Outlines'), rootRef);

            if (autoOpenPanel) {
                doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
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
                await PDFRender.destroyDoc(pdfDocProxy);
                pdfDocProxy = null;

                const bytes = new Uint8Array(await PDFCore.readFileAsArrayBuffer(valid[0]));
                const loaded = await PDFRender.loadPreviewDoc(bytes);
                pdfDocProxy = loaded.pdfProxy;
                totalPages = loaded.numPages;
                currentPage = 1;
                currentFile = valid[0];
                currentBytes = bytes;
                resultBlob = null;

                fileNameLabel.textContent = currentFile.name;
                fileMetaLabel.textContent = `${PDFCore.formatBytes(currentFile.size)} \u2022 ${totalPages} page${totalPages === 1 ? '' : 's'}`;

                outlineTree = await extractOutlineFromProxy(pdfDocProxy);
                renderTree();

                dropzone.classList.add('hidden');
                workspace.classList.remove('hidden');
                resultView.classList.add('hidden');
                progress.reset();

                await renderPreviewPage(1);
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

        addTopBtn?.addEventListener('click', () => {
            outlineTree.push({
                id: nodeIdSeq++,
                title: `Chapter ${outlineTree.length + 1}`,
                page: currentPage || 1,
                children: [],
            });
            renderTree();
        });

        bookmarkCurrentBtn?.addEventListener('click', () => {
            outlineTree.push({
                id: nodeIdSeq++,
                title: `Page ${currentPage}`,
                page: currentPage,
                children: [],
            });
            renderTree();
        });

        clearAllBtn?.addEventListener('click', () => {
            outlineTree = [];
            renderTree();
        });

        prevPageBtn?.addEventListener('click', () => {
            if (currentPage > 1) renderPreviewPage(currentPage - 1);
        });

        nextPageBtn?.addEventListener('click', () => {
            if (currentPage < totalPages) renderPreviewPage(currentPage + 1);
        });

        submitBtn?.addEventListener('click', async () => {
            if (!currentBytes || !currentFile) return;
            hideError();
            resultView.classList.add('hidden');
            submitBtn.disabled = true;

            try {
                const { PDFDocument } = window.PDFLib;
                progress.update(20, 'Loading PDF catalog...');
                const doc = await PDFDocument.load(currentBytes, { updateMetadata: false });

                progress.update(55, 'Writing Unicode /Outlines hierarchy...');
                writeOutlines(doc, outlineTree, Boolean(openPanelChk.checked));

                progress.update(85, 'Saving bookmarked PDF...');
                const outBytes = await doc.save({ updateMetadata: false, useObjectStreams: true });
                resultBlob = new Blob([outBytes], { type: 'application/pdf' });
                const base = currentFile.name.replace(/\.[^/.]+$/, '');
                resultFilename = PDFCore.sanitizeFilename(`${base}-bookmarked.pdf`, '.pdf');

                const totalWritten = countNodes(outlineTree);
                progress.complete('Bookmarks saved cleanly!');
                resultSummary.textContent = totalWritten > 0
                    ? `${totalWritten} bookmark${totalWritten === 1 ? '' : 's'} saved to ${resultFilename} (${PDFCore.formatBytes(resultBlob.size)}).`
                    : `Existing bookmarks cleared from ${resultFilename} (${PDFCore.formatBytes(resultBlob.size)}).`;
                resultView.classList.remove('hidden');
            } catch (err) {
                progress.reset();
                showError(PDFCore.formatPdfError(err, 'Failed to write PDF bookmarks.'));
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
            totalPages = 0;
            currentPage = 1;
            outlineTree = [];
            resultBlob = null;
            fileInput.value = '';
            treeList.innerHTML = '';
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
            PDFRender.destroyDoc(pdfDocProxy);
            pdfDocProxy = null;
        });
    });
})(window, document);
