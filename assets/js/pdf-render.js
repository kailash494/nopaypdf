/**
 * NoPayPDF - Shared Client-Side PDF Rendering & ZIP Suite (window.PDFRender)
 *
 * Utilizes PDF.js (v3.11.174) for non-blocking canvas thumbnail rendering,
 * and JSZip (v3.10.1) for client-side archive packaging.
 * Permissive MIT/Apache 2.0 compatible.
 */

(function (window) {
    'use strict';

    let workerInitialized = false;

    const PDFRender = {
        /**
         * Initialize the PDF.js Web Worker once safely.
         */
        initPdfJsWorker() {
            if (workerInitialized) return;
            if (typeof pdfjsLib !== 'undefined') {
                pdfjsLib.GlobalWorkerOptions.workerSrc =
                    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
                workerInitialized = true;
            } else {
                console.warn('pdfjsLib is not loaded on the page');
            }
        },

        /**
         * Load a PDF document for previewing without detaching the caller's ArrayBuffer.
         * Clones the ArrayBuffer before passing it to PDF.js worker.
         * @param {ArrayBuffer} arrayBuffer
         * @returns {Promise<{ pdfProxy: Object, numPages: number }>}
         */
        async loadPreviewDocument(arrayBuffer) {
            this.initPdfJsWorker();
            if (!arrayBuffer) {
                throw new Error('No ArrayBuffer provided to loadPreviewDocument');
            }

            // CRITICAL: Clone the buffer so PDF.js Web Worker transfer never detaches the original
            const clonedBytes = new Uint8Array(arrayBuffer).slice();

            const loadingTask = pdfjsLib.getDocument({
                data: clonedBytes,
                cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
                cMapPacked: true,
            });

            const pdfProxy = await loadingTask.promise;
            return {
                pdfProxy,
                pdfDoc: pdfProxy,
                numPages: pdfProxy.numPages,
                pageCount: pdfProxy.numPages,
            };
        },

        /**
         * Convenience alias for loadPreviewDocument
         */
        async loadPreviewDoc(arrayBuffer) {
            return this.loadPreviewDocument(arrayBuffer);
        },

        /**
         * Safely destroy a PDFDocumentProxy instance
         */
        async destroyDoc(pdfDoc) {
            if (pdfDoc && typeof pdfDoc.destroy === 'function') {
                try {
                    await pdfDoc.destroy();
                } catch (e) {}
            }
        },

        /**
         * Render a specific page of a PDFDocumentProxy onto a <canvas>.
         * @param {Object} pdfProxy
         * @param {number} pageNum 1-based page number
         * @param {Object} options { maxWidth: number, rotationDelta: number, targetCanvas: HTMLCanvasElement }
         * @returns {Promise<HTMLCanvasElement>}
         */
        async renderPageToCanvas(pdfProxy, pageNum, options = {}) {
            const {
                maxWidth = 220,
                rotationDelta = 0,
                targetCanvas = null,
            } = options;

            const page = await pdfProxy.getPage(pageNum);

            // Compute cumulative rotation (page intrinsic rotation + user rotation)
            const intrinsicRotation = page.rotate || 0;
            const effectiveRotation = ((intrinsicRotation + rotationDelta) % 360 + 360) % 360;

            // Compute viewport for scaling
            const unscaledViewport = page.getViewport({ scale: 1.0, rotation: effectiveRotation });
            const scale = maxWidth / unscaledViewport.width;
            const viewport = page.getViewport({ scale, rotation: effectiveRotation });

            const canvas = targetCanvas || document.createElement('canvas');
            canvas.width = Math.floor(viewport.width);
            canvas.height = Math.floor(viewport.height);

            const ctx = canvas.getContext('2d', { alpha: false });
            // Fill crisp white background before rendering
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            const renderContext = {
                canvasContext: ctx,
                viewport,
            };

            await page.render(renderContext).promise;
            return canvas;
        },

        /**
         * Render thumbnails across pages in small async batches to preserve tab responsiveness.
         * Supports AbortSignal to immediately cancel obsolete renders if a file changes.
         * @param {Object} pdfProxy
         * @param {HTMLElement} containerEl
         * @param {Object} options { onPageRendered, batchSize, signal, maxWidth, rotationGetter }
         */
        async renderThumbnailsBatched(pdfProxy, containerEl, options = {}) {
            const {
                onPageRendered = () => {},
                batchSize = 6,
                signal = null,
                maxWidth = 200,
                rotationGetter = () => 0,
            } = options;

            const numPages = pdfProxy.numPages;

            for (let pageNum = 1; pageNum <= numPages; pageNum++) {
                if (signal && signal.aborted) {
                    return;
                }

                try {
                    const rotDelta = typeof rotationGetter === 'function' ? rotationGetter(pageNum) : 0;
                    const canvas = await this.renderPageToCanvas(pdfProxy, pageNum, {
                        maxWidth,
                        rotationDelta: rotDelta,
                    });

                    if (signal && signal.aborted) return;

                    onPageRendered(pageNum, canvas);
                } catch (err) {
                    if (signal && signal.aborted) return;
                    console.error(`Failed rendering thumbnail for page ${pageNum}:`, err);
                }

                // Yield control to the browser every batchSize pages
                if (pageNum % batchSize === 0) {
                    await new Promise(resolve => setTimeout(resolve, 0));
                }
            }
        },

        /**
         * Parse custom range expressions like "1-3, 5, 8-10" into structured validated page numbers.
         * @param {string} rangeString
         * @param {number} totalPages
         * @returns {{ valid: boolean, groups: number[][], flatPages: number[], error?: string }}
         */
        parsePageRanges(rangeString, totalPages) {
            if (!rangeString || typeof rangeString !== 'string' || !rangeString.trim()) {
                return { valid: false, groups: [], flatPages: [], error: 'Please enter at least one page or range.' };
            }

            const rawTokens = rangeString.split(',').map(t => t.trim()).filter(Boolean);
            if (rawTokens.length === 0) {
                return { valid: false, groups: [], flatPages: [], error: 'Range expression cannot be empty.' };
            }

            const groups = [];
            const flatSet = new Set();
            const flatPages = [];

            for (const token of rawTokens) {
                if (token.includes('-')) {
                    const parts = token.split('-');
                    if (parts.length !== 2) {
                        return { valid: false, groups: [], flatPages: [], error: `Invalid range format: "${token}"` };
                    }

                    const partZero = parts[0].trim();
                    const partOne = parts[1].trim();
                    if (!/^\d+$/.test(partZero) || !/^\d+$/.test(partOne)) {
                        return { valid: false, groups: [], flatPages: [], error: `Invalid range syntax: "${token}"` };
                    }
                    const start = parseInt(partZero, 10);
                    const end = parseInt(partOne, 10);

                    if (isNaN(start) || isNaN(end)) {
                        return { valid: false, groups: [], flatPages: [], error: `Non-numeric values in range: "${token}"` };
                    }
                    if (start < 1) {
                        return { valid: false, groups: [], flatPages: [], error: `Page number must be 1 or greater: "${token}"` };
                    }
                    if (end > totalPages) {
                        return { valid: false, groups: [], flatPages: [], error: `Page ${end} exceeds total document pages (${totalPages}).` };
                    }
                    if (start > end) {
                        return { valid: false, groups: [], flatPages: [], error: `Start page cannot be greater than end page: "${token}"` };
                    }

                    const group = [];
                    for (let p = start; p <= end; p++) {
                        group.push(p);
                        if (!flatSet.has(p)) {
                            flatSet.add(p);
                            flatPages.push(p);
                        }
                    }
                    groups.push(group);
                } else {
                    if (!/^\d+$/.test(token)) {
                        return { valid: false, groups: [], flatPages: [], error: `Invalid page number: "${token}"` };
                    }
                    const page = parseInt(token, 10);
                    if (isNaN(page)) {
                        return { valid: false, groups: [], flatPages: [], error: `Invalid page number: "${token}"` };
                    }
                    if (page < 1 || page > totalPages) {
                        return { valid: false, groups: [], flatPages: [], error: `Page ${page} is out of bounds (document has ${totalPages} pages).` };
                    }

                    groups.push([page]);
                    if (!flatSet.has(page)) {
                        flatSet.add(page);
                        flatPages.push(page);
                    }
                }
            }

            return {
                valid: true,
                groups,
                flatPages,
            };
        },

        /**
         * Pack multiple files into a ZIP archive and trigger download.
         * @param {Array<{ name: string, bytes: Uint8Array }>} entries
         * @param {string} zipFilename
         * @param {Function} onProgress
         */
        async buildAndDownloadZip(entries, zipFilename = 'documents.zip', onProgress = () => {}) {
            if (typeof JSZip === 'undefined') {
                throw new Error('JSZip library is not loaded on the page');
            }

            const zip = new JSZip();
            for (const entry of entries) {
                zip.file(entry.name, entry.bytes, { binary: true });
            }

            const blob = await zip.generateAsync(
                {
                    type: 'blob',
                    compression: 'DEFLATE',
                    compressionOptions: { level: 6 }
                },
                (metadata) => {
                    onProgress(metadata.percent);
                }
            );

            PDFCore.downloadBlob(blob, zipFilename, 'application/zip');
        },

        /**
         * Return the visible effective boundary box (MediaBox intersected with CropBox)
         * and normalized clockwise /Rotate degrees (0, 90, 180, 270) for a pdf-lib PDFPage.
         * Matches PDF.js viewport bounds and visual dimensions.
         */
        getEffectivePageBox(pdfPage) {
            const media = pdfPage.getMediaBox();
            const crop = pdfPage.getCropBox() || media;
            const x = Math.max(media.x, crop.x);
            const y = Math.max(media.y, crop.y);
            const right = Math.min(media.x + media.width, crop.x + crop.width);
            const top = Math.min(media.y + media.height, crop.y + crop.height);
            const width = Math.max(1, right - x);
            const height = Math.max(1, top - y);
            const rawAngle = (typeof pdfPage.getRotation === 'function' ? pdfPage.getRotation()?.angle : 0) || 0;
            const rotation = ((rawAngle % 360) + 360) % 360;
            const visualWidth = (rotation === 90 || rotation === 270) ? height : width;
            const visualHeight = (rotation === 90 || rotation === 270) ? width : height;
            return { x, y, width, height, rotation, visualWidth, visualHeight };
        },

        /**
         * Map a visual upright coordinate (top-left origin, +vx right, +vy down) into
         * unrotated pdf-lib user space within pageBox = getEffectivePageBox(pdfPage).
         */
        visualPointToPdfPoint(vx, vy, pageBox) {
            const { x: ox, y: oy, width: pw, height: ph, rotation } = pageBox;
            if (rotation === 90) {
                return { x: ox + vy, y: oy + vx };
            }
            if (rotation === 180) {
                return { x: ox + pw - vx, y: oy + vy };
            }
            if (rotation === 270) {
                return { x: ox + pw - vy, y: oy + ph - vx };
            }
            return { x: ox + vx, y: oy + ph - vy };
        },

        /**
         * Map a centered object of size (w, h) rotated clockwise by thetaDeg on the visual canvas
         * to pdf-lib { x, y, rotateDeg } compensating for page /Rotate and Y-up axes.
         */
        visualCenterRectToPdfDraw(vcx, vcy, w, h, thetaDeg, pageBox) {
            const center = this.visualPointToPdfPoint(vcx, vcy, pageBox);
            const pdfRotateDeg = pageBox.rotation - (thetaDeg || 0);
            const beta = (pdfRotateDeg * Math.PI) / 180;
            const halfW = w / 2;
            const halfH = h / 2;
            const dx = halfW * Math.cos(beta) - halfH * Math.sin(beta);
            const dy = halfW * Math.sin(beta) + halfH * Math.cos(beta);
            return {
                x: center.x - dx,
                y: center.y - dy,
                rotateDeg: pdfRotateDeg,
            };
        },

        /**
         * Cache fetched TTF fonts across multi-file stamping jobs cleanly.
         */
        _fontBytesCache: new Map(),

        sanitizeWinAnsi(str) {
            if (!str) return '';
            return String(str)
                .replace(/[\u2018\u2019]/g, "'")
                .replace(/[\u201C\u201D]/g, '"')
                .replace(/[\u2013\u2014]/g, '-')
                .replace(/\u2022/g, '*')
                .replace(/\u2026/g, '...')
                .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
        },

        async embedPdfFont(doc, fontChoice = 'Helvetica', forceUnicode = false) {
            const { StandardFonts } = window.PDFLib;
            const wantsLiberation = String(fontChoice).startsWith('Liberation') || forceUnicode;

            if (wantsLiberation && window.fontkit && typeof doc.registerFontkit === 'function') {
                try {
                    doc.registerFontkit(window.fontkit);
                    const ttfPath = (fontChoice === 'LiberationSerif' || fontChoice === 'TimesRoman')
                        ? '/assets/fonts/liberation/LiberationSerif-Regular.ttf'
                        : ((fontChoice === 'LiberationMono' || fontChoice === 'Courier')
                            ? '/assets/fonts/liberation/LiberationMono-Regular.ttf'
                            : '/assets/fonts/liberation/LiberationSans-Regular.ttf');
                    let bytes = this._fontBytesCache.get(ttfPath);
                    if (!bytes) {
                        const resp = await fetch(ttfPath);
                        if (resp.ok) {
                            bytes = await resp.arrayBuffer();
                            this._fontBytesCache.set(ttfPath, bytes);
                        }
                    }
                    if (bytes) {
                        const embedded = await doc.embedFont(bytes.slice(0), { subset: true });
                        return { font: embedded, unicodeCapable: true };
                    }
                } catch (_) {}
            }

            const stdMap = {
                Helvetica: StandardFonts.Helvetica,
                LiberationSans: StandardFonts.Helvetica,
                TimesRoman: StandardFonts.TimesRoman,
                LiberationSerif: StandardFonts.TimesRoman,
                Courier: StandardFonts.Courier,
                LiberationMono: StandardFonts.Courier,
            };
            const stdFont = await doc.embedFont(stdMap[fontChoice] || StandardFonts.Helvetica);
            return { font: stdFont, unicodeCapable: false };
        },

        filterEncodableText(str, font, unicodeCapable) {
            if (!str) return '';
            if (!unicodeCapable) return this.sanitizeWinAnsi(str);
            let safe = '';
            for (const ch of str) {
                try {
                    font.widthOfTextAtSize(ch, 10);
                    safe += ch;
                } catch (_) {}
            }
            return safe;
        },

        /**
         * Draw an embedded source PDFPage into an upright visual target box
         * (dx, dy from top-left of output page) while compensating for srcBox.rotation.
         */
        drawEmbeddedPageInVisualRect(outPage, embeddedSrc, srcBox, destRect, outPageHeight, options = {}) {
            const { degrees } = window.PDFLib;
            const outH = outPageHeight ?? outPage.getHeight();
            const dx = destRect.x || 0;
            const dy = destRect.y || 0;
            const dw = Math.max(1, destRect.width);
            const dh = Math.max(1, destRect.height);

            const srcVW = Math.max(1, srcBox.visualWidth);
            const srcVH = Math.max(1, srcBox.visualHeight);
            const mode = options.scaleMode || 'fit';
            const scale = mode === 'center' ? 1.0 : Math.min(dw / srcVW, dh / srcVH);

            const w = embeddedSrc.width * scale;
            const h = embeddedSrc.height * scale;
            const cwRot = srcBox.rotation || 0;
            const visDrawW = (cwRot === 90 || cwRot === 270) ? h : w;
            const visDrawH = (cwRot === 90 || cwRot === 270) ? w : h;

            const leftVis = dx + (dw - visDrawW) / 2;
            const topVis = dy + (dh - visDrawH) / 2;
            const botPdfY = outH - topVis - visDrawH;

            let x = leftVis;
            let y = botPdfY;
            let pdfRot = 0;

            if (cwRot === 90) {
                x = leftVis;
                y = botPdfY + visDrawH;
                pdfRot = -90;
            } else if (cwRot === 180) {
                x = leftVis + visDrawW;
                y = botPdfY + visDrawH;
                pdfRot = 180;
            } else if (cwRot === 270) {
                x = leftVis + visDrawW;
                y = botPdfY;
                pdfRot = 90;
            }

            outPage.drawPage(embeddedSrc, {
                x,
                y,
                width: w,
                height: h,
                rotate: degrees(pdfRot),
            });
        },
    };

    window.PDFRender = PDFRender;

})(window);
