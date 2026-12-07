/**
 * NoPayPDF - Automated Multi-Tool Headless Verification Suite (CDP)
 * Serves static dist/ with exact _headers CSP rules and runs real E2E workflows
 * across all 16 non-editor tools.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');
const { spawn } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_ROOT = path.join(REPO_ROOT, 'dist');
const PORT = 8126;
const DEBUG_PORT = 9238;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ttf': 'font/ttf',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.wasm': 'application/wasm',
    '.xml': 'application/xml; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
};

function readDistCsp() {
    const headersFile = path.join(DIST_ROOT, '_headers');
    if (!fs.existsSync(headersFile)) {
        throw new Error(`Missing ${headersFile}. Run build-static.php before running tests.`);
    }
    const txt = fs.readFileSync(headersFile, 'utf8');
    const match = txt.match(/Content-Security-Policy:\s*(.+)/);
    return match ? match[1].trim() : '';
}

function startStaticServer(cspPolicy) {
    const server = http.createServer((req, res) => {
        const reqUrl = new URL(req.url || '/', BASE_URL);
        let pathname = decodeURIComponent(reqUrl.pathname);
        if (pathname.endsWith('/')) pathname += 'index.html';

        let localPath = path.join(DIST_ROOT, pathname.replace(/^\/+/, ''));
        if (fs.existsSync(localPath) && fs.statSync(localPath).isDirectory()) {
            localPath = path.join(localPath, 'index.html');
        }

        if (!fs.existsSync(localPath) || !localPath.startsWith(DIST_ROOT)) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Not Found');
            return;
        }

        const ext = path.extname(localPath).toLowerCase();
        const headers = {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Cache-Control': 'no-store',
        };
        if (ext === '.html' && cspPolicy) {
            headers['Content-Security-Policy'] = cspPolicy;
        }
        res.writeHead(200, headers);
        fs.createReadStream(localPath).pipe(res);
    });

    return new Promise((resolve, reject) => {
        server.on('error', reject);
        server.listen(PORT, '127.0.0.1', () => resolve(server));
    });
}

async function connectCDP() {
    for (let i = 0; i < 45; i++) {
        await new Promise((r) => setTimeout(r, 150));
        try {
            const raw = await new Promise((resolve, reject) => {
                http.get(`http://127.0.0.1:${DEBUG_PORT}/json/list`, (res) => {
                    let d = '';
                    res.on('data', (c) => { d += c; });
                    res.on('end', () => resolve(d));
                }).on('error', reject);
            });
            const targets = JSON.parse(raw);
            const target = targets.find((x) => x.type === 'page' && x.webSocketDebuggerUrl);
            if (!target) continue;
            const ws = new WebSocket(target.webSocketDebuggerUrl);
            await new Promise((resolve, reject) => {
                ws.addEventListener('open', resolve, { once: true });
                ws.addEventListener('error', reject, { once: true });
            });
            return ws;
        } catch (_) {}
    }
    throw new Error('Could not connect to Chromium CDP endpoint.');
}

function makeCDP(ws) {
    let idCounter = 1;
    const pending = new Map();
    const listeners = new Map();

    ws.addEventListener('message', (evt) => {
        const msg = JSON.parse(typeof evt.data === 'string' ? evt.data : evt.data.toString());
        if (msg.id && pending.has(msg.id)) {
            const p = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) p.reject(new Error(`${msg.error.message} (${msg.error.code})`));
            else p.resolve(msg.result);
        } else if (msg.method) {
            const arr = listeners.get(msg.method) || [];
            for (const fn of arr) fn(msg.params);
        }
    });

    function send(method, params = {}, timeoutMs = 30000) {
        return new Promise((resolve, reject) => {
            const id = idCounter++;
            const timer = setTimeout(() => {
                if (pending.has(id)) {
                    pending.delete(id);
                    reject(new Error(`CDP timeout on ${method}`));
                }
            }, timeoutMs);
            pending.set(id, {
                resolve: (v) => { clearTimeout(timer); resolve(v); },
                reject: (e) => { clearTimeout(timer); reject(e); },
            });
            ws.send(JSON.stringify({ id, method, params }));
        });
    }

    function on(method, fn) {
        if (!listeners.has(method)) listeners.set(method, []);
        listeners.get(method).push(fn);
    }

    return { send, on };
}

const PAGE_HELPERS = `
(() => {
    window.__testDownloads = [];
    window.__nativeDialogCalls = [];

    window.alert = (msg) => { window.__nativeDialogCalls.push({ type: 'alert', msg: String(msg) }); };
    window.confirm = (msg) => { window.__nativeDialogCalls.push({ type: 'confirm', msg: String(msg) }); return true; };
    window.prompt = (msg) => { window.__nativeDialogCalls.push({ type: 'prompt', msg: String(msg) }); return ''; };

    const origCreateObjectURL = URL.createObjectURL.bind(URL);
    window.__objectUrlBlobs = new Map();
    URL.createObjectURL = (obj) => {
        const u = origCreateObjectURL(obj);
        if (obj instanceof Blob) window.__objectUrlBlobs.set(u, obj);
        return u;
    };

    const origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
        if (this.hasAttribute('download')) {
            const blob = window.__objectUrlBlobs.get(this.href) || null;
            window.__testDownloads.push({
                downloadAttr: this.getAttribute('download'),
                href: this.href,
                size: blob ? blob.size : 0,
                type: blob ? blob.type : '',
                blob,
            });
            return;
        }
        return origClick.apply(this, arguments);
    };

    window.__readLastDownload = async () => {
        const last = window.__testDownloads[window.__testDownloads.length - 1];
        if (!last) return null;
        let headerHex = '';
        let ascii = '';
        let fullBytes = null;
        if (last.blob) {
            const ab = await last.blob.arrayBuffer();
            const buf = new Uint8Array(ab);
            fullBytes = buf;
            const head = buf.slice(0, 16);
            headerHex = Array.from(head).map((b) => b.toString(16).padStart(2, '0')).join(' ');
            ascii = Array.from(head).map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
        }
        return { filename: last.downloadAttr, size: last.size, mime: last.type, headerHex, ascii, bytes: fullBytes };
    };

    window.__makeSamplePdfFile = async (filename = 'sample.pdf', pageCount = 2, opts = {}) => {
        if (window.PDFLib) {
            const doc = await window.PDFLib.PDFDocument.create();
            for (let i = 0; i < pageCount; i++) {
                const p = doc.addPage([opts.width || 612, opts.height || 792]);
                if (opts.rotateDeg) p.setRotation(window.PDFLib.degrees(opts.rotateDeg));
                p.drawRectangle({ x: 40, y: 650, width: 200, height: 60, color: window.PDFLib.rgb(0.2, 0.4, 0.8) });
                p.drawText(opts.text || ('TEST PAGE ' + (i + 1)), {
                    x: 50,
                    y: 500,
                    size: opts.fontSize || 24,
                    color: window.PDFLib.rgb(0, 0, 0),
                });
            }
            const bytes = await doc.save();
            return new File([bytes], filename, { type: 'application/pdf' });
        }
        if (window.jspdf && window.jspdf.jsPDF) {
            const pdf = new window.jspdf.jsPDF();
            pdf.text(opts.text || 'TEST PAGE 1', 20, 30);
            return new File([pdf.output('arraybuffer')], filename, { type: 'application/pdf' });
        }
        // Dependency-free valid PDF generator for pages that omit PDFLib
        const enc = new TextEncoder();
        const kids = [];
        const pageObjs = [];
        const contentObjs = [];
        for (let i = 0; i < pageCount; i++) {
            const pObjNum = 3 + i * 2;
            const cObjNum = 4 + i * 2;
            kids.push(pObjNum + ' 0 R');
            const label = (opts.text || ('TEST PAGE ' + (i + 1))).replace(/[()\\\\]/g, ' ');
            const stream = 'BT /F1 24 Tf 50 700 Td (' + label + ') Tj ET\\n0.2 0.4 0.8 rg 40 600 200 60 re f';
            pageObjs.push(
                pObjNum + ' 0 obj\\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + (opts.width || 612) + ' ' + (opts.height || 792) +
                '] /Resources << /Font << /F1 ' + (3 + pageCount * 2) + ' 0 R >> >> /Contents ' + cObjNum + ' 0 R >>\\nendobj\\n'
            );
            contentObjs.push(
                cObjNum + ' 0 obj\\n<< /Length ' + stream.length + ' >>\\nstream\\n' + stream + '\\nendstream\\nendobj\\n'
            );
        }
        const fontObjNum = 3 + pageCount * 2;
        const objs = [
            '1 0 obj\\n<< /Type /Catalog /Pages 2 0 R >>\\nendobj\\n',
            '2 0 obj\\n<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + pageCount + ' >>\\nendobj\\n',
        ];
        for (let i = 0; i < pageCount; i++) {
            objs.push(pageObjs[i], contentObjs[i]);
        }
        objs.push(fontObjNum + ' 0 obj\\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\\nendobj\\n');
        let body = '%PDF-1.4\\n';
        const offsets = [0];
        for (const o of objs) {
            offsets.push(body.length);
            body += o;
        }
        const xrefOffset = body.length;
        body += 'xref\\n0 ' + offsets.length + '\\n0000000000 65535 f \\n';
        for (let i = 1; i < offsets.length; i++) {
            body += String(offsets[i]).padStart(10, '0') + ' 00000 n \\n';
        }
        body += 'trailer\\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\\nstartxref\\n' + xrefOffset + '\\n%%EOF\\n';
        return new File([enc.encode(body)], filename, { type: 'application/pdf' });
    };

    window.__makeSamplePngFile = async (filename = 'sample.png', w = 320, h = 160, label = 'SAMPLE PNG') => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#000000';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText(label, 20, Math.round(h / 2));
        const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
        return new File([blob], filename, { type: 'image/png' });
    };

    // Minimal stored PKZIP builder for generating a valid .docx test fixture in-browser
    window.__makeSampleDocxFile = (filename = 'sample.docx', bodyText = 'Hello World Document Check') => {
        const enc = new TextEncoder();
        const crcTable = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
            crcTable[n] = c >>> 0;
        }
        const crc32 = (u8) => {
            let c = 0xffffffff;
            for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
            return (c ^ 0xffffffff) >>> 0;
        };

        const files = [
            {
                name: '[Content_Types].xml',
                data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
            },
            {
                name: '_rels/.rels',
                data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
            },
            {
                name: 'word/document.xml',
                data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>' + bodyText + '</w:t></w:r></w:p></w:body></w:document>'),
            },
        ];

        const localParts = [];
        const centralParts = [];
        let offset = 0;

        for (const f of files) {
            const nameBytes = enc.encode(f.name);
            const crc = crc32(f.data);
            const lfh = new ArrayBuffer(30 + nameBytes.length);
            const lv = new DataView(lfh);
            lv.setUint32(0, 0x04034b50, true);
            lv.setUint16(4, 20, true);
            lv.setUint16(6, 0, true);
            lv.setUint16(8, 0, true);
            lv.setUint16(10, 0, true);
            lv.setUint16(12, 0x5421, true);
            lv.setUint32(14, crc, true);
            lv.setUint32(18, f.data.length, true);
            lv.setUint32(22, f.data.length, true);
            lv.setUint16(26, nameBytes.length, true);
            lv.setUint16(28, 0, true);
            new Uint8Array(lfh, 30).set(nameBytes);

            const cdh = new ArrayBuffer(46 + nameBytes.length);
            const cv = new DataView(cdh);
            cv.setUint32(0, 0x02014b50, true);
            cv.setUint16(4, 20, true);
            cv.setUint16(6, 20, true);
            cv.setUint16(8, 0, true);
            cv.setUint16(10, 0, true);
            cv.setUint16(12, 0, true);
            cv.setUint16(14, 0x5421, true);
            cv.setUint32(16, crc, true);
            cv.setUint32(20, f.data.length, true);
            cv.setUint32(24, f.data.length, true);
            cv.setUint16(28, nameBytes.length, true);
            cv.setUint16(30, 0, true);
            cv.setUint16(32, 0, true);
            cv.setUint16(34, 0, true);
            cv.setUint16(36, 0, true);
            cv.setUint32(38, 0, true);
            cv.setUint32(42, offset, true);
            new Uint8Array(cdh, 46).set(nameBytes);

            localParts.push(new Uint8Array(lfh), f.data);
            centralParts.push(new Uint8Array(cdh));
            offset += 30 + nameBytes.length + f.data.length;
        }

        const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
        const eocd = new ArrayBuffer(22);
        const ev = new DataView(eocd);
        ev.setUint32(0, 0x06054b50, true);
        ev.setUint16(4, 0, true);
        ev.setUint16(6, 0, true);
        ev.setUint16(8, files.length, true);
        ev.setUint16(10, files.length, true);
        ev.setUint32(12, centralSize, true);
        ev.setUint32(16, offset, true);
        ev.setUint16(20, 0, true);

        const blob = new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        });
        return new File([blob], filename, { type: blob.type });
    };

    window.__feedFiles = (inputSelector, files) => {
        const el = document.querySelector(inputSelector);
        if (!el) throw new Error('Input not found: ' + inputSelector);
        const dt = new DataTransfer();
        for (const f of files) dt.items.add(f);
        el.files = dt.files;
        el.dispatchEvent(new Event('change', { bubbles: true }));
    };

    window.__waitForVisible = async (sel, timeoutMs = 20000, ignoreErrorBanner = false) => {
        const t0 = Date.now();
        while (Date.now() - t0 < timeoutMs) {
            const el = document.querySelector(sel);
            if (el && !el.classList.contains('hidden')) {
                const st = getComputedStyle(el);
                if (st.display !== 'none' && st.visibility !== 'hidden') return el;
            }
            if (!ignoreErrorBanner) {
                const err = document.querySelector('#error-alert');
                if (err && !err.classList.contains('hidden')) {
                    const msg = document.querySelector('#error-message')?.textContent?.trim();
                    throw new Error('Unexpected error alert: ' + msg);
                }
            }
            await new Promise((r) => setTimeout(r, 100));
        }
        throw new Error('Timed out waiting visible: ' + sel);
    };
})();
`;

const TOOL_SPECS = [
    {
        slug: 'merge-pdf',
        run: () => `
            window.__xssTriggered = false;
            const xssName = 'Alpha<img src=x onerror="window.__xssTriggered=true">.pdf';
            const f1 = await window.__makeSamplePdfFile(xssName, 1, { text: 'Alpha Page 1' });
            const f2 = await window.__makeSamplePdfFile('Beta-Doc.pdf', 2, { text: 'Beta Page' });
            const imgFile = await window.__makeSamplePngFile('Annex.png', 240, 160, 'ANNEX');
            window.__feedFiles('#merge-file-input', [f1, f2, imgFile]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 400));
            if (window.__xssTriggered) throw new Error('XSS executed in filename rendering');

            // Switch to Pages view, rotate & delete, then reset page order
            document.getElementById('merge-view-tab-pages').click();
            await new Promise((r) => setTimeout(r, 450));
            const tilesBefore = document.querySelectorAll('#merge-pages-grid .page-thumbnail-card').length;
            if (tilesBefore !== 4) throw new Error('Expected 4 page tiles in Pages view, got: ' + tilesBefore);
            document.querySelector('#merge-pages-grid button[data-page-action="rotate"]').click();
            document.querySelectorAll('#merge-pages-grid button[data-page-action="delete"]')[3].click();
            if (document.querySelectorAll('#merge-pages-grid .page-thumbnail-card').length !== 3) {
                throw new Error('Expected 3 tiles after page delete');
            }
            document.getElementById('merge-reset-pages-btn').click();
            if (document.querySelectorAll('#merge-pages-grid .page-thumbnail-card').length !== 4) {
                throw new Error('Reset Page Order did not restore 4 tiles');
            }
            document.getElementById('merge-view-tab-files').click();
            document.getElementById('sort-reverse-btn').click();
            document.getElementById('sort-az-btn').click();

            // Open More Options: A4 Normalize + Double-Sided + Flatten + Per-File Outlines + Footer
            document.getElementById('merge-more-options-toggle').click();
            document.getElementById('merge-normalize-size').value = 'a4';
            document.getElementById('merge-bookmarks-mode').value = 'per-file';
            document.getElementById('merge-double-sided').checked = true;
            document.getElementById('merge-flatten-forms').checked = true;
            document.getElementById('merge-footer-filename').checked = true;

            document.getElementById('merge-action-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-merged-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid merge export: ' + JSON.stringify(dl));
            }
            const mergedDoc = await window.PDFLib.PDFDocument.load(dl.bytes);
            if (mergedDoc.getPageCount() !== 6) {
                throw new Error('Expected 6 pages with Double-Sided odd padding (1->2, 1->2, 2), got: ' + mergedDoc.getPageCount());
            }
            const sz0 = mergedDoc.getPage(0).getSize();
            if (Math.round(sz0.width) !== 595 || Math.round(sz0.height) !== 842) {
                throw new Error('Expected A4 normalized dimensions 595x842, got: ' + JSON.stringify(sz0));
            }
            if (!mergedDoc.catalog.has(window.PDFLib.PDFName.of('Outlines'))) {
                throw new Error('Expected /Outlines catalog entry for per-file bookmarks');
            }
            return { filename: dl.filename, pages: mergedDoc.getPageCount(), sz0 };
        `,
    },
    {
        slug: 'split-pdf',
        run: () => `
            const f = await window.__makeSamplePdfFile('SplitTest.pdf', 5);
            window.__feedFiles('#split-file-input', [f]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 500));

            // 1. Custom ranges collision check
            document.querySelector('.split-mode-tab[data-mode="ranges"]').click();
            const rangeInput = document.getElementById('range-input');
            rangeInput.value = '1, 1';
            rangeInput.dispatchEvent(new Event('input', { bubbles: true }));
            document.getElementById('split-action-btn').click();
            await window.__waitForVisible('#result-view', 20000);
            document.getElementById('download-split-btn').click();
            const dlDupZip = await window.__readLastDownload();
            if (!dlDupZip || !dlDupZip.filename.endsWith('.zip') || !dlDupZip.ascii.startsWith('PK')) {
                throw new Error('Invalid split ZIP export: ' + JSON.stringify(dlDupZip));
            }
            const loadedZip = await window.JSZip.loadAsync(dlDupZip.bytes);
            const zipNames = Object.keys(loadedZip.files).filter((k) => !loadedZip.files[k].dir);
            if (zipNames.length !== 2) {
                throw new Error('Duplicate range names collided in ZIP: ' + JSON.stringify(zipNames));
            }

            // 2. Every X Pages tab (5 pages / 2 -> 3 PDFs)
            document.querySelector('.split-mode-tab[data-mode="every-x"]').click();
            const everyX = document.getElementById('every-x-input');
            everyX.value = '2';
            everyX.dispatchEvent(new Event('input', { bubbles: true }));
            document.getElementById('split-action-btn').click();
            await window.__waitForVisible('#result-view', 20000);
            document.getElementById('download-split-btn').click();
            const dlEveryZip = await window.__readLastDownload();
            const everyZip = await window.JSZip.loadAsync(dlEveryZip.bytes);
            const everyNames = Object.keys(everyZip.files).filter((k) => !everyZip.files[k].dir);
            if (everyNames.length !== 3) {
                throw new Error('Every 2 pages of 5 should yield 3 PDFs, got: ' + JSON.stringify(everyNames));
            }

            // 3. Visual Split Points dividers (cut after p1 & p3 -> 3 PDFs)
            document.querySelector('.split-mode-tab[data-mode="visual"]').click();
            document.getElementById('visual-mode-dividers-btn').click();
            await new Promise((r) => setTimeout(r, 250));
            document.querySelector('#visual-grid button[data-cut-after="1"]').click();
            document.querySelector('#visual-grid button[data-cut-after="3"]').click();
            document.getElementById('split-action-btn').click();
            await window.__waitForVisible('#result-view', 20000);
            document.getElementById('download-split-btn').click();
            const dlDivZip = await window.__readLastDownload();
            const divZip = await window.JSZip.loadAsync(dlDivZip.bytes);
            const divNames = Object.keys(divZip.files).filter((k) => !divZip.files[k].dir);
            if (divNames.length !== 3) {
                throw new Error('Split Points with 2 cuts should yield 3 PDFs, got: ' + JSON.stringify(divNames));
            }

            // 4. Split Every Page
            document.querySelector('.split-mode-tab[data-mode="all"]').click();
            document.getElementById('split-action-btn').click();
            await window.__waitForVisible('#result-view', 20000);
            document.getElementById('download-split-btn').click();
            const dlAllZip = await window.__readLastDownload();
            if (!dlAllZip || !dlAllZip.filename.endsWith('.zip') || !dlAllZip.ascii.startsWith('PK')) {
                throw new Error('Invalid split-all ZIP export: ' + JSON.stringify(dlAllZip));
            }
            return { zipNames, everyCount: everyNames.length, divCount: divNames.length };
        `,
    },
    {
        slug: 'organize-pdf',
        run: () => `
            const f = await window.__makeSamplePdfFile('Organize<script>Test.pdf', 2);
            window.__feedFiles('#organize-file-input', [f]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 600));
            if (!document.getElementById('undo-btn').disabled) {
                throw new Error('Undo button should be disabled initially');
            }
            document.querySelector('#pages-grid .btn-rotate-right').click();
            await new Promise((r) => setTimeout(r, 250));
            const thumbTransform = document.querySelector('#pages-grid .page-thumbnail-canvas')?.style?.transform || '';
            if (thumbTransform !== 'rotate(90deg)') {
                throw new Error('Expected CSS thumbnail rotation rotate(90deg), got: ' + thumbTransform);
            }

            // Magnifier modal open + Escape close
            document.querySelector('#pages-grid button[data-org-action="magnify"]').click();
            await window.__waitForVisible('#organize-magnifier-modal', 5000);
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            if (!document.getElementById('organize-magnifier-modal').classList.contains('hidden')) {
                throw new Error('Escape key did not close Organize Magnifier modal');
            }

            // Insert blank page & select Odd -> Bulk Rotate 180 + Extract Selected
            document.getElementById('insert-blank-btn').click();
            if (document.getElementById('total-pages-badge').textContent.trim() !== '3') {
                throw new Error('Insert Blank did not increment total pages to 3');
            }
            document.getElementById('org-select-odd').click();
            document.getElementById('org-bulk-rotate-180').click();
            document.getElementById('org-extract-selected-btn').click();
            await window.__waitForVisible('#result-view', 20000);
            const dlSel = await window.__readLastDownload();
            const selDoc = await window.PDFLib.PDFDocument.load(dlSel.bytes);
            if (selDoc.getPageCount() !== 2) {
                throw new Error('Expected 2 odd pages in Extract Selected export, got: ' + selDoc.getPageCount());
            }

            document.getElementById('save-pdf-btn').click();
            await window.__waitForVisible('#result-view', 20000);
            document.getElementById('download-organized-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid organize export: ' + JSON.stringify(dl));
            }
            return { filename: dl.filename, totalPages: 3, extractedPages: selDoc.getPageCount(), thumbTransform };
        `,
    },
    {
        slug: 'pdf-to-jpg',
        run: () => `
            const f = await window.__makeSamplePdfFile('PagesToImg.pdf', 3);
            window.__feedFiles('#pdf-to-jpg-file-input', [f]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 500));

            // 1. Standard JPG + ZIP
            document.getElementById('convert-action-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-zip-btn').click();
            await new Promise((r) => setTimeout(r, 400));
            const dlZip = await window.__readLastDownload();
            if (!dlZip || !dlZip.filename.endsWith('.zip') || !dlZip.ascii.startsWith('PK')) {
                throw new Error('Invalid pdf-to-jpg ZIP export: ' + JSON.stringify(dlZip));
            }
            document.querySelector('#converted-images-grid .btn-download-single').click();
            await new Promise((r) => setTimeout(r, 150));
            const dlJpg = await window.__readLastDownload();
            if (!dlJpg || !dlJpg.filename.endsWith('.jpg') || !dlJpg.headerHex.startsWith('ff d8 ff')) {
                throw new Error('Invalid pdf-to-jpg JPEG export: ' + JSON.stringify(dlJpg));
            }

            // Zoom modal open + close
            document.querySelector('#converted-images-grid .btn-zoom-entry').click();
            await window.__waitForVisible('#p2j-preview-modal', 5000);
            document.getElementById('p2j-modal-close-btn').click();
            if (!document.getElementById('p2j-preview-modal').classList.contains('hidden')) {
                throw new Error('Close button did not dismiss PDF-to-JPG preview modal');
            }

            // 2. Odd pages + WebP format -> RIFF....WEBP
            document.getElementById('p2j-select-odd').click();
            const webpRadio = document.querySelector('input[name="image-format"][value="webp"]');
            webpRadio.checked = true;
            webpRadio.dispatchEvent(new Event('change', { bubbles: true }));
            document.getElementById('convert-action-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            if (document.querySelectorAll('#converted-images-grid .converted-image-card').length !== 2) {
                throw new Error('Odd filter on 3 pages should convert 2 pages');
            }
            document.querySelector('#converted-images-grid .btn-download-single').click();
            await new Promise((r) => setTimeout(r, 150));
            const dlWebp = await window.__readLastDownload();
            if (!dlWebp || !dlWebp.filename.endsWith('.webp') || !dlWebp.headerHex.startsWith('52 49 46 46')) {
                throw new Error('Invalid WebP export: ' + JSON.stringify(dlWebp));
            }

            // 3. Single page TIFF -> Baseline LE header 49 49 2a 00
            document.querySelector('#pages-preview-grid .page-thumbnail-card[data-page="3"]').click();
            const tifRadio = document.querySelector('input[name="image-format"][value="tif"]');
            tifRadio.checked = true;
            tifRadio.dispatchEvent(new Event('change', { bubbles: true }));
            document.getElementById('convert-action-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.querySelector('#converted-images-grid .btn-download-single').click();
            await new Promise((r) => setTimeout(r, 150));
            const dlTif = await window.__readLastDownload();
            if (!dlTif || !dlTif.filename.endsWith('.tif') || !dlTif.headerHex.startsWith('49 49 2a 00')) {
                throw new Error('Invalid Baseline TIFF export: ' + JSON.stringify(dlTif));
            }

            return { zipSize: dlZip.size, jpgHeader: dlJpg.headerHex.slice(0, 11), webpFile: dlWebp.filename, tifFile: dlTif.filename };
        `,
    },
    {
        slug: 'jpg-to-pdf',
        run: () => `
            const badPdf = await window.__makeSamplePdfFile('WrongType.pdf', 1);
            window.__feedFiles('#jpg-file-input', [badPdf]);
            await window.__waitForVisible('#error-alert', 5000, true);
            const rejectedMsg = document.getElementById('error-message')?.textContent?.trim() || '';
            if (!rejectedMsg) throw new Error('Expected .pdf rejection error message in jpg-to-pdf');
            document.getElementById('error-dismiss-btn').click();

            const img1 = await window.__makeSamplePngFile('ImgOne.png', 400, 200, 'PAGE 1');
            const img2 = await window.__makeSamplePngFile('ImgTwo.png', 200, 320, 'PAGE 2');
            window.__feedFiles('#jpg-file-input', [img1, img2]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 300));

            // Drag-and-drop third image directly onto active workspace
            const img3 = await window.__makeSamplePngFile('SmallThree.png', 80, 120, 'SMALL');
            const dt = new DataTransfer();
            dt.items.add(img3);
            document.getElementById('workspace-view').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
            await new Promise((r) => setTimeout(r, 350));
            if (document.getElementById('queue-count').textContent.trim() !== '3') {
                throw new Error('Workspace drop append failed, queue-count: ' + document.getElementById('queue-count').textContent);
            }

            const pageSizeSel = document.getElementById('page-size-select');
            pageSizeSel.value = 'fit';
            pageSizeSel.dispatchEvent(new Event('change', { bubbles: true }));
            const marginSel = document.getElementById('margin-select');
            if (marginSel.value !== '0' || !marginSel.disabled) {
                throw new Error('Fit mode did not force margin=0 and disable select');
            }
            document.getElementById('create-pdf-btn').click();
            await window.__waitForVisible('#result-view', 20000);
            document.getElementById('download-pdf-btn').click();
            const dlFit = await window.__readLastDownload();
            const fitDoc = await window.PDFLib.PDFDocument.load(dlFit.bytes);
            const p0Size = fitDoc.getPage(0).getSize();
            if (Math.abs(p0Size.width - 300) > 1 || Math.abs(p0Size.height - 150) > 1) {
                throw new Error('Fit mode page dimensions mismatch: ' + JSON.stringify(p0Size));
            }

            // Now verify US Legal (612 x 1008 pt) + Scale small image up option
            pageSizeSel.value = 'legal';
            pageSizeSel.dispatchEvent(new Event('change', { bubbles: true }));
            document.getElementById('orientation-select').value = 'portrait';
            document.getElementById('scale-up-checkbox').checked = true;
            document.getElementById('create-pdf-btn').click();
            await window.__waitForVisible('#result-view', 20000);
            document.getElementById('download-pdf-btn').click();
            const dlLegal = await window.__readLastDownload();
            const legalDoc = await window.PDFLib.PDFDocument.load(dlLegal.bytes);
            const legalSize = legalDoc.getPage(2).getSize();
            if (legalDoc.getPageCount() !== 3 || Math.round(legalSize.width) !== 612 || Math.round(legalSize.height) !== 1008) {
                throw new Error('Legal portrait dimensions mismatch: ' + JSON.stringify(legalSize));
            }
            return { filename: dlLegal.filename, p0FitSize: p0Size, legalSize };
        `,
    },
    {
        slug: 'html-to-pdf',
        run: () => `
            document.getElementById('load-sample-txt-btn').click();
            await new Promise((r) => setTimeout(r, 150));
            document.getElementById('convert-submit-btn').click();
            await window.__waitForVisible('#result-view', 20000);
            document.getElementById('download-doc-btn').click();
            const dlText = await window.__readLastDownload();
            if (!dlText || !dlText.filename.endsWith('.pdf') || !dlText.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid html-to-pdf text export: ' + JSON.stringify(dlText));
            }

            document.querySelector('.converter-mode-tab[data-mode="html"]').click();
            document.getElementById('load-sample-html-btn').click();
            await new Promise((r) => setTimeout(r, 400));
            const leakedBg = getComputedStyle(document.body).backgroundColor;
            document.getElementById('convert-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-doc-btn').click();
            const dlHtml = await window.__readLastDownload();
            if (!dlHtml || !dlHtml.filename.endsWith('.pdf') || !dlHtml.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid html-to-pdf HTML invoice export: ' + JSON.stringify(dlHtml));
            }
            return { textSize: dlText.size, htmlSize: dlHtml.size, leakedBg };
        `,
    },
    {
        slug: 'compress-pdf',
        run: () => `
            // Build PDF with selectable vector text + high-res 1200x800 JPEG photo (over 144 DPI)
            const c = document.createElement('canvas');
            c.width = 1200; c.height = 800;
            const ctx = c.getContext('2d');
            for (let y = 0; y < 800; y += 20) {
                for (let x = 0; x < 1200; x += 20) {
                    ctx.fillStyle = 'rgb(' + ((x * 3) % 255) + ',' + ((y * 5) % 255) + ',' + (((x + y) * 7) % 255) + ')';
                    ctx.fillRect(x, y, 20, 20);
                }
            }
            const hiBlob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.96));
            const doc = await window.PDFLib.PDFDocument.create();
            const p = doc.addPage([612, 792]);
            const emb = await doc.embedJpg(await hiBlob.arrayBuffer());
            p.drawImage(emb, { x: 50, y: 380, width: 200, height: 133 });
            p.drawText('SHARP VECTOR TEXT 2026', { x: 50, y: 300, size: 22, color: window.PDFLib.rgb(0, 0, 0) });
            const srcBytes = await doc.save();
            const f = new File([srcBytes], 'CompressPhotoAndVector.pdf', { type: 'application/pdf' });

            window.__feedFiles('#compress-file-input', [f]);
            await window.__waitForVisible('#compress-workspace');
            await new Promise((r) => setTimeout(r, 350));

            // 1. Default Smart Hybrid Compress (keeps vector text + downsamples image)
            document.getElementById('compress-submit-btn').click();
            await window.__waitForVisible('#result-view', 30000);
            document.getElementById('download-compressed-btn').click();
            const dlHybrid = await window.__readLastDownload();
            if (!dlHybrid || !dlHybrid.filename.endsWith('.pdf') || !dlHybrid.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid compress hybrid export: ' + JSON.stringify(dlHybrid));
            }
            if (dlHybrid.size >= srcBytes.byteLength) {
                throw new Error('Smart Hybrid did not shrink high-DPI JPEG PDF (' + dlHybrid.size + ' vs ' + srcBytes.byteLength + ')');
            }
            const pdfJsDoc = await window.pdfjsLib.getDocument({ data: dlHybrid.bytes.slice(0) }).promise;
            const tc = await (await pdfJsDoc.getPage(1)).getTextContent();
            const extractedStr = tc.items.map((it) => it.str).join(' ');
            await pdfJsDoc.destroy();
            if (!extractedStr.includes('SHARP VECTOR TEXT 2026')) {
                throw new Error('Smart Hybrid lost selectable vector text: ' + extractedStr);
            }

            // 2. Flatten preset check + original fallback presence
            document.querySelector('input[name="compression-preset"][value="balanced"]').click();
            document.getElementById('compress-submit-btn').click();
            await window.__waitForVisible('#result-view', 30000);
            document.getElementById('download-compressed-btn').click();
            const dlBalanced = await window.__readLastDownload();
            if (!dlBalanced || !dlBalanced.filename.endsWith('.pdf') || !dlBalanced.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid compress balanced export: ' + JSON.stringify(dlBalanced));
            }
            return {
                origSize: srcBytes.byteLength,
                hybridSize: dlHybrid.size,
                balancedSize: dlBalanced.size,
                hasOrigBtn: Boolean(document.getElementById('download-original-btn')),
            };
        `,
    },
    {
        slug: 'protect-pdf',
        run: () => `
            const f1 = await window.__makeSamplePdfFile('SecretOne.pdf', 1);
            window.__feedFiles('#protect-file-input', [f1]);
            await window.__waitForVisible('#protect-workspace', 25000);

            document.getElementById('user-password-input').value = 'Pass1234!';
            document.getElementById('user-password-input').dispatchEvent(new Event('input'));
            document.getElementById('confirm-password-input').value = 'Pass1234!';
            document.getElementById('confirm-password-input').dispatchEvent(new Event('input'));

            // Configure AES-128 + custom granular permissions
            const encSel = document.getElementById('protect-encryption-level');
            encSel.value = 'aes-128';
            encSel.dispatchEvent(new Event('change'));
            document.getElementById('perm-extract').checked = false;
            document.getElementById('perm-form').checked = false;

            document.getElementById('protect-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            const ownerCard = document.getElementById('auto-owner-pw-card');
            const autoKey = document.getElementById('auto-owner-pw-value')?.textContent?.trim() || '';
            if (!ownerCard || ownerCard.classList.contains('hidden') || autoKey.length < 12) {
                throw new Error('Auto-generated owner key card did not display properly');
            }
            document.getElementById('download-protected-btn').click();
            const dlSingle = await window.__readLastDownload();
            if (!dlSingle || !dlSingle.filename.endsWith('.pdf') || !dlSingle.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid protect-pdf single export: ' + JSON.stringify(dlSingle));
            }

            // Add 2nd file for multi-file batch .zip protection under AES-256
            const f2 = await window.__makeSamplePdfFile('SecretTwo.pdf', 1);
            encSel.value = 'aes-256';
            encSel.dispatchEvent(new Event('change'));
            window.__feedFiles('#add-more-protect-input', [f2]);
            await new Promise((r) => setTimeout(r, 350));
            document.getElementById('protect-submit-btn').click();
            await window.__waitForVisible('#result-view', 30000);
            document.getElementById('download-protected-btn').click();
            const dlZip = await window.__readLastDownload();
            if (!dlZip || !dlZip.filename.endsWith('.zip') || !dlZip.ascii.startsWith('PK')) {
                throw new Error('Invalid protect-pdf batch ZIP export: ' + JSON.stringify(dlZip));
            }
            const loadedZip = await window.JSZip.loadAsync(dlZip.bytes);
            const zipNames = Object.keys(loadedZip.files).filter((k) => !loadedZip.files[k].dir && k.endsWith('.pdf'));
            if (zipNames.length !== 2) {
                throw new Error('Expected 2 encrypted PDFs in batch ZIP, got: ' + JSON.stringify(zipNames));
            }
            return { singleSize: dlSingle.size, batchZipCount: zipNames.length, autoKeyLen: autoKey.length };
        `,
    },
    {
        slug: 'unlock-pdf',
        run: () => `
            const f = await window.__makeSamplePdfFile('PlainSrc.pdf', 1);
            const ab = await f.arrayBuffer();

            // Verify unencrypted PDF is detected accurately as already unlocked
            window.__feedFiles('#unlock-file-input', [f]);
            await window.__waitForVisible('#status-not-encrypted', 25000);

            // Create two encrypted PDFs with granular restrictions enabled
            const enc1 = await window.QPDFClient.encryptPdf(ab, {
                userPassword: 'UnlockMe99',
                ownerPassword: 'Owner99',
                encryptionLevel: 'aes-256',
                allowPrintHigh: false,
                allowExtract: false,
                allowForm: false,
            });
            const enc2 = await window.QPDFClient.encryptPdf(ab, {
                userPassword: 'UnlockMe99',
                ownerPassword: 'Owner99',
                encryptionLevel: 'aes-128',
                allowAnnotate: false,
            });
            const encFile1 = new File([enc1.outputBytes], 'LockedOne.pdf', { type: 'application/pdf' });
            const encFile2 = new File([enc2.outputBytes], 'LockedTwo.pdf', { type: 'application/pdf' });

            window.__feedFiles('#unlock-file-input', [encFile1]);
            await window.__waitForVisible('#status-password-required', 25000);

            // Wrong password check
            document.getElementById('unlock-password-input').value = 'WrongPw123';
            document.getElementById('unlock-submit-btn').click();
            await window.__waitForVisible('#unlock-input-error', 15000);

            // Single unlock + verify restrictions removed card
            document.getElementById('unlock-password-input').value = 'UnlockMe99';
            document.getElementById('unlock-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            const badgesCount = document.querySelectorAll('#restrictions-removed-badges > *').length;
            if (badgesCount < 3) {
                throw new Error('Expected restrictions-removed-badges to list cleared flags, got: ' + badgesCount);
            }
            document.getElementById('download-unlocked-btn').click();
            const dlSingle = await window.__readLastDownload();
            if (!dlSingle || !dlSingle.filename.endsWith('.pdf') || !dlSingle.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid unlock-pdf single export: ' + JSON.stringify(dlSingle));
            }

            // Batch queue unlock -> ZIP export with 2 unlocked PDFs
            window.__feedFiles('#add-more-unlock-input', [encFile2]);
            await new Promise((r) => setTimeout(r, 350));
            document.getElementById('unlock-password-input').value = 'UnlockMe99';
            document.getElementById('unlock-submit-btn').click();
            await window.__waitForVisible('#result-view', 30000);
            document.getElementById('download-unlocked-btn').click();
            const dlZip = await window.__readLastDownload();
            if (!dlZip || !dlZip.filename.endsWith('.zip') || !dlZip.ascii.startsWith('PK')) {
                throw new Error('Invalid unlock-pdf batch ZIP export: ' + JSON.stringify(dlZip));
            }
            const loadedZip = await window.JSZip.loadAsync(dlZip.bytes);
            const zipNames = Object.keys(loadedZip.files).filter((k) => !loadedZip.files[k].dir && k.endsWith('.pdf'));
            if (zipNames.length !== 2) {
                throw new Error('Expected 2 unlocked PDFs in ZIP, got: ' + JSON.stringify(zipNames));
            }
            return { badgesCount, singleSize: dlSingle.size, batchZipCount: zipNames.length };
        `,
    },
    {
        slug: 'watermark-pdf',
        run: () => `
            const f = await window.__makeSamplePdfFile('WatermarkMe.pdf', 1, { rotateDeg: 90 });
            window.__feedFiles('#watermark-file-input', [f]);
            await window.__waitForVisible('#watermark-workspace');
            await new Promise((r) => setTimeout(r, 400));

            // 1. Saved templates roundtrip via localStorage
            document.getElementById('wm-template-name').value = 'E2EDraft';
            document.getElementById('wm-save-template-btn').click();
            const savedRaw = localStorage.getItem('nopaypdf_wm_templates_v1') || '';
            if (!savedRaw.includes('E2EDraft')) {
                throw new Error('Saved watermark template not persisted to localStorage');
            }

            // 2. Unicode watermark + Behind Content underlay + rotation
            const txtInput = document.getElementById('wm-text-input');
            txtInput.value = 'CONFIDENTIAL • Zażółć';
            txtInput.dispatchEvent(new Event('input', { bubbles: true }));
            document.getElementById('wm-layer-order').value = 'behind';
            const rotInput = document.getElementById('wm-rotation');
            if (rotInput) {
                rotInput.value = '-45';
                rotInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
            document.getElementById('watermark-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-watermarked-btn').click();
            const dlSingle = await window.__readLastDownload();
            if (!dlSingle || !dlSingle.filename.endsWith('.pdf') || !dlSingle.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid watermark-pdf underlay export: ' + JSON.stringify(dlSingle));
            }

            // 3. Batch Personalized Watermarks ZIP (2 recipients)
            document.getElementById('wm-batch-toggle').click();
            const batchArea = document.getElementById('wm-batch-textarea');
            batchArea.value = 'Copy 1 - Alice\\nCopy 2 - Bob';
            document.getElementById('watermark-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-watermarked-btn').click();
            const dlZip = await window.__readLastDownload();
            if (!dlZip || !dlZip.filename.endsWith('.zip') || !dlZip.ascii.startsWith('PK')) {
                throw new Error('Invalid watermark-pdf batch ZIP export: ' + JSON.stringify(dlZip));
            }
            const loadedZip = await window.JSZip.loadAsync(dlZip.bytes);
            const zipNames = Object.keys(loadedZip.files).filter((k) => !loadedZip.files[k].dir && k.endsWith('.pdf'));
            if (zipNames.length !== 2) {
                throw new Error('Expected 2 personalized watermarked PDFs in ZIP, got: ' + JSON.stringify(zipNames));
            }
            document.getElementById('wm-delete-template-btn').click();
            return { singleSize: dlSingle.size, batchZipCount: zipNames.length };
        `,
    },
    {
        slug: 'page-numbers',
        run: () => `
            const f = await window.__makeSamplePdfFile('NumberMe.pdf', 3, { rotateDeg: 90 });
            window.__feedFiles('#page-numbers-file-input', [f]);
            await window.__waitForVisible('#page-numbers-workspace');
            await new Promise((r) => setTimeout(r, 400));

            // 1. Roman Uppercase + Skip First Page (Title Page) + Increase Margins + Mirror Even Pages
            const fmtSel = document.getElementById('pn-format');
            fmtSel.value = 'roman-upper';
            fmtSel.dispatchEvent(new Event('change'));
            document.getElementById('pn-skip-first-page').checked = true;
            document.getElementById('pn-mirror-even').checked = true;
            document.getElementById('pn-increase-margins').checked = true;
            document.getElementById('hdr-left').value = 'Draft Copy';
            document.getElementById('hdr-left').dispatchEvent(new Event('input', { bubbles: true }));
            document.getElementById('page-numbers-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-numbered-btn').click();
            const dlRoman = await window.__readLastDownload();
            if (!dlRoman || !dlRoman.filename.endsWith('.pdf') || !dlRoman.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid page-numbers Roman export: ' + JSON.stringify(dlRoman));
            }
            const pDocRoman = await window.pdfjsLib.getDocument({ data: dlRoman.bytes.slice(0) }).promise;
            const p1Text = (await (await pDocRoman.getPage(1)).getTextContent()).items.map((it) => it.str).join(' ');
            const p2Text = (await (await pDocRoman.getPage(2)).getTextContent()).items.map((it) => it.str).join(' ');
            const p3Text = (await (await pDocRoman.getPage(3)).getTextContent()).items.map((it) => it.str).join(' ');
            await pDocRoman.destroy();
            if (p1Text.includes('Page I')) {
                throw new Error('Expected Page 1 to skip page numbering, got: ' + p1Text);
            }
            if (!p2Text.includes('Page I') || !p3Text.includes('Page II')) {
                throw new Error('Expected Page I on p2 and Page II on p3, got: ' + JSON.stringify({ p2Text, p3Text }));
            }

            // 2. Bates Stamping (EXH-000001)
            fmtSel.value = 'bates';
            fmtSel.dispatchEvent(new Event('change'));
            document.getElementById('pn-skip-first-page').checked = false;
            document.getElementById('hdr-left').value = '';
            document.getElementById('page-numbers-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-numbered-btn').click();
            const dlBates = await window.__readLastDownload();
            const pDocBates = await window.pdfjsLib.getDocument({ data: dlBates.bytes.slice(0) }).promise;
            const b1Text = (await (await pDocBates.getPage(1)).getTextContent()).items.map((it) => it.str).join(' ');
            await pDocBates.destroy();
            if (!b1Text.includes('EXH-000001')) {
                throw new Error('Expected Bates stamp EXH-000001 on page 1, got: ' + b1Text);
            }
            return { romanSize: dlRoman.size, batesTextFound: true };
        `,
    },
    {
        slug: 'sign-annotate-pdf',
        run: () => `
            const f = await window.__makeSamplePdfFile('SignMe.pdf', 1, { rotateDeg: 90 });
            window.__feedFiles('#pdf-file-input', [f]);
            await window.__waitForVisible('#editor-panel');
            await new Promise((r) => setTimeout(r, 500));
            const baseCanvas = document.getElementById('pdf-base-canvas');
            if (!baseCanvas || baseCanvas.width < 100) {
                throw new Error('Base PDF canvas did not render cleanly');
            }
            // Zoom bar must remain visible on mobile too (no hidden sm:flex regression)
            const zoomOutBtn = document.getElementById('zoom-out-btn');
            if (!zoomOutBtn || zoomOutBtn.closest('.hidden')) {
                throw new Error('Zoom controls are hidden by utility class');
            }

            // 1. Test 1st-step Undo
            document.querySelector('.tool-btn[data-tool="highlight"]').click();
            await new Promise((r) => setTimeout(r, 150));
            const undoBtn = document.getElementById('undo-btn');
            if (undoBtn.disabled) {
                throw new Error('1st annotation should immediately enable Undo');
            }
            undoBtn.click();
            await new Promise((r) => setTimeout(r, 150));

            // 2. Test Type Signature (6 cursive choices + Backspace safety)
            document.getElementById('open-signature-modal-btn').click();
            await window.__waitForVisible('#signature-modal');
            const fontCount = document.querySelectorAll('.sig-font-choice').length;
            if (fontCount < 6) {
                throw new Error('Expected 6 cursive signature font presets, found ' + fontCount);
            }
            document.getElementById('sig-tab-type-btn').click();
            const typeInput = document.getElementById('sig-type-input');
            typeInput.value = 'Jane Doe Signed';
            typeInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
            if (document.getElementById('signature-modal').classList.contains('hidden')) {
                throw new Error('Modal unexpectedly closed on Backspace');
            }
            document.getElementById('apply-signature-btn').click();
            await new Promise((r) => setTimeout(r, 250));

            // 3. Test Upload Signature + Transparent Background Removal
            document.getElementById('open-signature-modal-btn').click();
            await window.__waitForVisible('#signature-modal');
            document.getElementById('sig-tab-upload-btn').click();
            const sigPng = await window.__makeSamplePngFile('sig-paper.png', 200, 80, 'SIGN');
            window.__feedFiles('#sig-file-input', [sigPng]);
            await window.__waitForVisible('#sig-upload-preview-wrap', 10000);
            await new Promise((r) => setTimeout(r, 250));
            document.getElementById('apply-signature-btn').click();
            await new Promise((r) => setTimeout(r, 250));

            // 4. Stamp vector Date (IText) and assert vector text layer survives export
            document.getElementById('stamp-date-btn').click();
            await new Promise((r) => setTimeout(r, 200));
            const todayYear = String(new Date().getFullYear());

            document.getElementById('export-pdf-btn').click();
            await window.__waitForVisible('#result-panel', 25000);
            document.getElementById('download-signed-pdf-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid sign-annotate-pdf export: ' + JSON.stringify(dl));
            }
            const pDoc = await window.pdfjsLib.getDocument({ data: dl.bytes.slice(0) }).promise;
            const signedText = (await (await pDoc.getPage(1)).getTextContent()).items.map((it) => it.str).join(' ');
            await pDoc.destroy();
            if (!signedText.includes(todayYear)) {
                throw new Error('Signed PDF missing vector stamped date text (' + todayYear + '): ' + signedText);
            }
            return { filename: dl.filename, size: dl.size, fontCount, vectorDateFound: true };
        `,
    },
    {
        slug: 'grayscale-pdf',
        run: () => `
            const f = await window.__makeSamplePdfFile('ColorMe.pdf', 1, { rotateDeg: 90, text: 'VECTOR GRAYSCALE 2026' });
            window.__feedFiles('#pdf-file-input', [f]);
            await window.__waitForVisible('#config-panel');
            await new Promise((r) => setTimeout(r, 400));

            // 1. Default Smart Vector Grayscale: preserves selectable text + rewrites content stream rg -> g
            document.getElementById('convert-grayscale-btn').click();
            await window.__waitForVisible('#result-panel', 25000);
            document.getElementById('download-grayscale-pdf-btn').click();
            const dlVector = await window.__readLastDownload();
            if (!dlVector || !dlVector.filename.endsWith('.pdf') || !dlVector.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid grayscale-pdf vector export: ' + JSON.stringify(dlVector));
            }
            const gDoc = await window.pdfjsLib.getDocument({ data: dlVector.bytes.slice(0) }).promise;
            const gPage = await gDoc.getPage(1);
            const gText = (await gPage.getTextContent()).items.map((it) => it.str).join(' ');
            // Use alpha:true canvas so Windows DirectWrite ClearType doesn't add RGB subpixel fringes to black text
            const vp = gPage.getViewport({ scale: 0.5 });
            const c = document.createElement('canvas');
            c.width = Math.max(10, Math.floor(vp.width));
            c.height = Math.max(10, Math.floor(vp.height));
            const ctx = c.getContext('2d', { alpha: true });
            await gPage.render({ canvasContext: ctx, viewport: vp }).promise;
            const px = ctx.getImageData(0, 0, c.width, c.height).data;
            await gDoc.destroy();
            if (!gText.includes('VECTOR GRAYSCALE 2026')) {
                throw new Error('Vector Grayscale lost selectable text: ' + gText);
            }
            let foundShadedGray = false;
            for (let idx = 0; idx < px.length; idx += 4) {
                if (px[idx + 3] < 240) continue;
                if (px[idx] > 40 && px[idx] < 200) foundShadedGray = true;
                if (Math.abs(px[idx] - px[idx + 1]) > 4 || Math.abs(px[idx + 1] - px[idx + 2]) > 4) {
                    throw new Error('Color pixel remained after vector grayscale conversion at ' + idx + ': ' + [px[idx], px[idx+1], px[idx+2]]);
                }
            }
            if (!foundShadedGray) {
                throw new Error('Expected neutral gray rectangle fill (40..200 luminance) in rendered page');
            }
            // Also verify decompressed content streams contain rewritten g operator and zero blue rg
            const libDoc = await window.PDFLib.PDFDocument.load(dlVector.bytes.slice(0));
            const contentsArr = libDoc.getPages()[0].node.Contents();
            const streamRefs = contentsArr && typeof contentsArr.size === 'function'
                ? Array.from({ length: contentsArr.size() }, (_, idx) => contentsArr.get(idx))
                : [contentsArr];
            const parts = [];
            for (const sRef of streamRefs) {
                const sObj = libDoc.context.lookup(sRef);
                if (!sObj || !sObj.contents) continue;
                const flt = sObj.dict.get(window.PDFLib.PDFName.of('Filter'));
                if (flt === window.PDFLib.PDFName.of('FlateDecode')) {
                    const ds = new DecompressionStream('deflate');
                    const w = ds.writable.getWriter();
                    const rp = new Response(ds.readable).arrayBuffer();
                    await w.write(sObj.contents);
                    await w.close();
                    parts.push(new TextDecoder('latin1').decode(await rp));
                } else {
                    parts.push(new TextDecoder('latin1').decode(sObj.contents));
                }
            }
            const streamTxt = parts.join('\\n');
            if (streamTxt.includes('0.2 0.4 0.8 rg') || !streamTxt.includes('0.3858 g') || !streamTxt.includes('0 g')) {
                throw new Error('Expected rewritten 0.3858 g / 0 g operators in content stream: ' + streamTxt);
            }

            // 2. Flatten 1-Bit Binary PNG mode compactness check
            document.getElementById('tone-threshold').click();
            document.getElementById('convert-grayscale-btn').click();
            await window.__waitForVisible('#result-panel', 25000);
            document.getElementById('download-grayscale-pdf-btn').click();
            const dlBin = await window.__readLastDownload();
            if (!dlBin || !dlBin.ascii.startsWith('%PDF-') || dlBin.size > 300000) {
                throw new Error('1-bit binary grayscale PDF unexpected or bloated: ' + JSON.stringify({ size: dlBin?.size }));
            }
            return { vectorSize: dlVector.size, binarySize: dlBin.size, selectableVectorText: true };
        `,
    },
    {
        slug: 'crop-pdf',
        run: () => `
            // Test swapped 90 deg / 270 deg Top Margin coordinate mapping
            const f90 = await window.__makeSamplePdfFile('Crop90.pdf', 1, { rotateDeg: 90 });
            window.__feedFiles('#pdf-file-input', [f90]);
            await window.__waitForVisible('#crop-workspace-panel');
            await new Promise((r) => setTimeout(r, 450));
            const topInput = document.getElementById('margin-top');
            topInput.value = '50';
            topInput.dispatchEvent(new Event('change', { bubbles: true }));
            document.getElementById('apply-crop-btn').click();
            await window.__waitForVisible('#result-panel', 20000);
            document.getElementById('download-cropped-pdf-btn').click();
            const dl90 = await window.__readLastDownload();
            if (!dl90 || !dl90.filename.endsWith('.pdf') || !dl90.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid crop90 export: ' + JSON.stringify(dl90));
            }
            const doc90 = await window.PDFLib.PDFDocument.load(dl90.bytes);
            const crop90 = doc90.getPage(0).getCropBox();
            if (Math.round(crop90.x) !== 50 || Math.round(crop90.width) !== 562) {
                throw new Error('90deg Top crop mismatch: ' + JSON.stringify(crop90));
            }

            // Now test 270 deg page with Top Margin = 50 -> crop.x=0, crop.width=562
            document.getElementById('crop-reset-btn').click();
            const f270 = await window.__makeSamplePdfFile('Crop270.pdf', 1, { rotateDeg: 270 });
            window.__feedFiles('#pdf-file-input', [f270]);
            await window.__waitForVisible('#crop-workspace-panel');
            await new Promise((r) => setTimeout(r, 450));
            topInput.value = '50';
            topInput.dispatchEvent(new Event('change', { bubbles: true }));
            document.getElementById('apply-crop-btn').click();
            await window.__waitForVisible('#result-panel', 20000);
            document.getElementById('download-cropped-pdf-btn').click();
            const dl270 = await window.__readLastDownload();
            const doc270 = await window.PDFLib.PDFDocument.load(dl270.bytes);
            const crop270 = doc270.getPage(0).getCropBox();
            if (Math.round(crop270.x) !== 0 || Math.round(crop270.width) !== 562) {
                throw new Error('270deg Top crop mismatch: ' + JSON.stringify(crop270));
            }

            // Test Auto-Crop + Blended Multi-Page Preview + Per-Page Individual Crop
            document.getElementById('crop-reset-btn').click();
            const f2p = await window.__makeSamplePdfFile('CropMulti.pdf', 2, { text: 'CENTERED INK LINE' });
            window.__feedFiles('#pdf-file-input', [f2p]);
            await window.__waitForVisible('#crop-workspace-panel');
            await new Promise((r) => setTimeout(r, 450));
            document.getElementById('blend-all-pages-toggle').click();
            await new Promise((r) => setTimeout(r, 350));
            document.getElementById('auto-crop-btn').click();
            const autoTop = parseFloat(document.getElementById('margin-top').value || '0');
            if (autoTop <= 0) {
                throw new Error('Auto-Crop did not detect non-zero white margin on sample page');
            }
            // Reset margins cleanly before testing exact per-page heights
            document.querySelector('.preset-btn[data-preset="reset"]').click();
            const scopeSel = document.getElementById('crop-scope-select');
            scopeSel.value = 'per-page';
            scopeSel.dispatchEvent(new Event('change', { bubbles: true }));
            topInput.value = '40';
            topInput.dispatchEvent(new Event('change', { bubbles: true }));
            document.getElementById('crop-next-page-btn').click();
            await new Promise((r) => setTimeout(r, 300));
            topInput.value = '20';
            topInput.dispatchEvent(new Event('change', { bubbles: true }));
            document.getElementById('apply-crop-btn').click();
            await window.__waitForVisible('#result-panel', 20000);
            document.getElementById('download-cropped-pdf-btn').click();
            const dlPer = await window.__readLastDownload();
            const docPer = await window.PDFLib.PDFDocument.load(dlPer.bytes);
            const h1 = docPer.getPage(0).getCropBox().height;
            const h2 = docPer.getPage(1).getCropBox().height;
            if (Math.round(h1) !== 752 || Math.round(h2) !== 772) {
                throw new Error('Per-page crop mismatch (expected 752 & 772): ' + JSON.stringify({ h1, h2 }));
            }
            return { crop90, crop270, autoTop, perPageHeights: [h1, h2] };
        `,
    },
    {
        slug: 'ocr-pdf',
        run: () => `
            const pngFile = await window.__makeSamplePngFile('ocr-src.png', 360, 140, 'HELLO 2026');
            const pngAb = await pngFile.arrayBuffer();
            const doc = await window.PDFLib.PDFDocument.create();
            const p = doc.addPage([360, 140]);
            const img = await doc.embedPng(pngAb);
            p.drawImage(img, { x: 0, y: 0, width: 360, height: 140 });
            const f = new File([await doc.save()], 'ScanMe.pdf', { type: 'application/pdf' });
            window.__feedFiles('#pdf-file-input', [f]);
            await window.__waitForVisible('#ocr-config-panel');

            const langSel = document.getElementById('ocr-language-select');
            const initialLangCount = langSel.options.length;
            if (initialLangCount < 60) {
                throw new Error('Expected >= 60 OCR languages, got ' + initialLangCount);
            }
            const searchInput = document.getElementById('ocr-lang-search');
            searchInput.value = 'Japanese';
            searchInput.dispatchEvent(new Event('input'));
            if (langSel.options.length !== 1 || langSel.value !== 'jpn') {
                throw new Error('Language filter failed for Japanese: ' + langSel.options.length + ' / ' + langSel.value);
            }
            searchInput.value = '';
            searchInput.dispatchEvent(new Event('input'));
            langSel.value = 'eng';

            document.getElementById('ocr-dpi-select').value = '180';
            document.getElementById('ocr-quick-page-btn').click();
            await window.__waitForVisible('#ocr-result-panel', 45000);
            document.getElementById('download-searchable-pdf-btn').click();
            const dlPdf = await window.__readLastDownload();
            document.getElementById('download-text-btn').click();
            const dlTxt = await window.__readLastDownload();
            if (!dlPdf || !dlPdf.filename.endsWith('.pdf') || !dlPdf.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid ocr-pdf searchable PDF export: ' + JSON.stringify(dlPdf));
            }
            if (!dlTxt || !dlTxt.filename.endsWith('.txt') || !dlTxt.size) {
                throw new Error('Invalid ocr-pdf TXT export: ' + JSON.stringify(dlTxt));
            }
            const oDoc = await window.pdfjsLib.getDocument({ data: dlPdf.bytes.slice(0) }).promise;
            const oText = (await (await oDoc.getPage(1)).getTextContent()).items.map((it) => it.str).join(' ');
            await oDoc.destroy();
            if (!oText.includes('HELLO') && !oText.includes('2026')) {
                throw new Error('Searchable PDF overlay missing recognized text HELLO 2026: ' + oText);
            }
            return { initialLangCount, pdfSize: dlPdf.size, txtFile: dlTxt.filename, ocrOverlayText: oText.trim() };
        `,
    },
    {
        slug: 'word-to-pdf',
        run: () => `
            const docxFile = window.__makeSampleDocxFile('ContractDraft.docx', 'Client Side DOCX Export Verification');
            window.__feedFiles('#docx-file-input', [docxFile]);
            await window.__waitForVisible('#workspace-view', 15000);
            await new Promise((r) => setTimeout(r, 350));
            const leakedBg = getComputedStyle(document.body).backgroundColor;
            document.getElementById('convert-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-doc-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid word-to-pdf export: ' + JSON.stringify(dl));
            }
            return { filename: dl.filename, size: dl.size, leakedBg };
        `,
    },
    {
        slug: 'flatten-pdf',
        run: () => `
            const { PDFDocument, rgb } = window.PDFLib;
            const doc = await PDFDocument.create();
            const page = doc.addPage([612, 792]);
            page.drawText('VECTOR FORM LABEL 2026', { x: 50, y: 700, size: 18, color: rgb(0, 0, 0) });
            const form = doc.getForm();
            const tf = form.createTextField('applicant_name');
            tf.setText('Jane Applicant');
            tf.addToPage(page, { x: 50, y: 630, width: 220, height: 28 });
            const srcFile = new File([await doc.save()], 'AcroFormSrc.pdf', { type: 'application/pdf' });

            window.__feedFiles('#flatten-file-input', [srcFile]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 250));

            // 1. Vector Form Flatten (default)
            document.getElementById('flatten-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-flattened-btn').click();
            const dlVec = await window.__readLastDownload();
            if (!dlVec || !dlVec.filename.endsWith('.pdf') || !dlVec.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid flatten-pdf vector export: ' + JSON.stringify(dlVec));
            }
            const vecDoc = await PDFDocument.load(dlVec.bytes.slice(0));
            const remainingFields = vecDoc.getForm().getFields().length;
            if (remainingFields !== 0) {
                throw new Error('Expected 0 interactive form fields after vector flatten, found: ' + remainingFields);
            }
            const pJs = await window.pdfjsLib.getDocument({ data: dlVec.bytes.slice(0) }).promise;
            const txt = (await (await pJs.getPage(1)).getTextContent()).items.map((it) => it.str).join(' ');
            await pJs.destroy();
            if (!txt.includes('VECTOR FORM LABEL 2026')) {
                throw new Error('Vector flatten lost selectable text: ' + txt);
            }

            // 2. Read-Only Raster Flatten
            document.getElementById('flatten-mode-raster').click();
            document.getElementById('flatten-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-flattened-btn').click();
            const dlRaster = await window.__readLastDownload();
            if (!dlRaster || !dlRaster.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid flatten-pdf read-only export');
            }
            return { vecSize: dlVec.size, rasterSize: dlRaster.size, remainingFields };
        `,
    },
    {
        slug: 'extract-pdf-pages',
        run: () => `
            const f = await window.__makeSamplePdfFile('ExtractSrc.pdf', 4);
            window.__feedFiles('#extract-file-input', [f]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 400));

            document.getElementById('ext-select-odd').click();
            if (document.getElementById('ext-range-input').value !== '1, 3') {
                throw new Error('Expected synced range "1, 3", got: ' + document.getElementById('ext-range-input').value);
            }
            document.getElementById('extract-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-extracted-btn').click();
            const dlMerged = await window.__readLastDownload();
            if (!dlMerged || !dlMerged.filename.endsWith('.pdf') || !dlMerged.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid extract merged PDF: ' + JSON.stringify(dlMerged));
            }
            const mDoc = await window.PDFLib.PDFDocument.load(dlMerged.bytes.slice(0));
            if (mDoc.getPageCount() !== 2) {
                throw new Error('Expected 2 extracted odd pages, got: ' + mDoc.getPageCount());
            }

            // Separate PDFs (.zip)
            document.getElementById('ext-out-zip').click();
            document.getElementById('extract-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-extracted-btn').click();
            const dlZip = await window.__readLastDownload();
            if (!dlZip || !dlZip.filename.endsWith('.zip') || !dlZip.ascii.startsWith('PK')) {
                throw new Error('Invalid extract ZIP export: ' + JSON.stringify(dlZip));
            }
            const loadedZip = await window.JSZip.loadAsync(dlZip.bytes);
            const zipNames = Object.keys(loadedZip.files).filter((k) => !loadedZip.files[k].dir && k.endsWith('.pdf'));
            if (zipNames.length !== 2) {
                throw new Error('Expected 2 PDFs inside extract ZIP, got: ' + JSON.stringify(zipNames));
            }
            return { mergedPages: mDoc.getPageCount(), zipFiles: zipNames };
        `,
    },
    {
        slug: 'delete-pdf-pages',
        run: () => `
            const doc = await window.PDFLib.PDFDocument.create();
            ['KEEP ONE', 'DROP TWO', 'KEEP THREE'].forEach((lbl) => {
                const p = doc.addPage([612, 792]);
                p.drawText(lbl, { x: 60, y: 600, size: 22 });
            });
            const f = new File([await doc.save()], 'DeleteSrc.pdf', { type: 'application/pdf' });
            window.__feedFiles('#delete-file-input', [f]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 400));

            // Magnifier open & Escape close check
            document.querySelector('.del-mag-btn[data-page="1"]').click();
            await window.__waitForVisible('#del-magnifier-modal', 10000);
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            if (!document.getElementById('del-magnifier-modal').classList.contains('hidden')) {
                throw new Error('Delete magnifier did not close on Escape');
            }

            // Mark page 2 for deletion & export
            document.querySelector('.del-page-card[data-page="2"]').click();
            document.getElementById('delete-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-deleted-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid delete-pdf-pages export: ' + JSON.stringify(dl));
            }
            const pJs = await window.pdfjsLib.getDocument({ data: dl.bytes.slice(0) }).promise;
            if (pJs.numPages !== 2) {
                throw new Error('Expected 2 remaining pages after deleting page 2, got: ' + pJs.numPages);
            }
            const t1 = (await (await pJs.getPage(1)).getTextContent()).items.map((it) => it.str).join(' ');
            const t2 = (await (await pJs.getPage(2)).getTextContent()).items.map((it) => it.str).join(' ');
            await pJs.destroy();
            if (!t1.includes('KEEP ONE') || !t2.includes('KEEP THREE')) {
                throw new Error('Unexpected remaining pages text: ' + JSON.stringify({ t1, t2 }));
            }
            return { remainingPages: pJs.numPages, t1, t2 };
        `,
    },
    {
        slug: 'rotate-pdf-pages',
        run: () => `
            const f = await window.__makeSamplePdfFile('RotateSrc.pdf', 3, { width: 612, height: 792 });
            window.__feedFiles('#rotate-file-input', [f]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 400));

            const scopeSel = document.getElementById('rot-batch-scope');
            scopeSel.value = 'odd';
            document.getElementById('rot-batch-cw-btn').click();

            document.getElementById('rotate-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-rotated-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid rotate-pdf-pages export: ' + JSON.stringify(dl));
            }
            const rDoc = await window.PDFLib.PDFDocument.load(dl.bytes.slice(0));
            const angles = rDoc.getPages().map((p) => p.getRotation().angle);
            if (angles[0] !== 90 || angles[1] !== 0 || angles[2] !== 90) {
                throw new Error('Expected [90, 0, 90] angles for Odd +90 CW, got: ' + JSON.stringify(angles));
            }
            return { angles, size: dl.size };
        `,
    },
    {
        slug: 'alternate-mix-pdf',
        run: () => `
            const makeDoc = async (name, labels) => {
                const d = await window.PDFLib.PDFDocument.create();
                labels.forEach((lbl) => {
                    const p = d.addPage([400, 400]);
                    p.drawText(lbl, { x: 50, y: 200, size: 22 });
                });
                return new File([await d.save()], name, { type: 'application/pdf' });
            };
            const fA = await makeDoc('Front.pdf', ['A1', 'A2']);
            const fB = await makeDoc('BackReversed.pdf', ['B2', 'B1']);
            window.__feedFiles('#mix-file-input', [fA, fB]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 250));

            // Check Reverse Page Order on the 2nd queued PDF (BackReversed.pdf)
            const revChks = document.querySelectorAll('#mix-file-list input[data-rev-id]');
            if (revChks.length !== 2) throw new Error('Expected 2 queued PDFs in mix queue');
            revChks[1].click();

            document.getElementById('mix-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-mixed-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid alternate-mix-pdf export: ' + JSON.stringify(dl));
            }
            const pJs = await window.pdfjsLib.getDocument({ data: dl.bytes.slice(0) }).promise;
            const outTexts = [];
            for (let p = 1; p <= pJs.numPages; p++) {
                const tc = await (await pJs.getPage(p)).getTextContent();
                outTexts.push(tc.items.map((it) => it.str).join(' ').trim());
            }
            await pJs.destroy();
            if (JSON.stringify(outTexts) !== JSON.stringify(['A1', 'B1', 'A2', 'B2'])) {
                throw new Error('Expected interleaved sequence [A1, B1, A2, B2], got: ' + JSON.stringify(outTexts));
            }
            return { sequence: outTexts, size: dl.size };
        `,
    },
    {
        slug: 'split-pdf-down-the-middle',
        run: () => `
            const doc = await window.PDFLib.PDFDocument.create();
            const s1 = doc.addPage([1000, 600]);
            s1.drawText('LEFT SIDE 1', { x: 100, y: 300, size: 22 });
            s1.drawText('RIGHT SIDE 2', { x: 650, y: 300, size: 22 });
            const f = new File([await doc.save()], 'Spread1000x600.pdf', { type: 'application/pdf' });

            window.__feedFiles('#split-mid-file-input', [f]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 400));

            if (!document.getElementById('split-axis-vertical').checked) {
                throw new Error('Expected automatic vertical cut selection on 1000x600 landscape spread');
            }
            document.getElementById('split-mid-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-split-mid-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid split-pdf-down-the-middle export: ' + JSON.stringify(dl));
            }
            const outDoc = await window.PDFLib.PDFDocument.load(dl.bytes.slice(0));
            if (outDoc.getPageCount() !== 2) {
                throw new Error('Expected 2 split pages, got: ' + outDoc.getPageCount());
            }
            const sz0 = outDoc.getPage(0).getCropBox();
            const sz1 = outDoc.getPage(1).getCropBox();
            if (Math.round(sz0.width) !== 500 || Math.round(sz0.height) !== 600 || Math.round(sz1.width) !== 500) {
                throw new Error('Expected 500x600 cut dimensions, got: ' + JSON.stringify({ sz0, sz1 }));
            }

            // Booklet Scan Repagination check ([P4, P1], [P2, P3] -> [P1, P2, P3, P4])
            const bDoc = await window.PDFLib.PDFDocument.create();
            const bs1 = bDoc.addPage([1000, 600]);
            bs1.drawText('BK PAGE 4', { x: 100, y: 300, size: 20 });
            bs1.drawText('BK PAGE 1', { x: 650, y: 300, size: 20 });
            const bs2 = bDoc.addPage([1000, 600]);
            bs2.drawText('BK PAGE 2', { x: 100, y: 300, size: 20 });
            bs2.drawText('BK PAGE 3', { x: 650, y: 300, size: 20 });
            const bf = new File([await bDoc.save()], 'BookletScan.pdf', { type: 'application/pdf' });
            window.__feedFiles('#split-mid-file-input', [bf]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 350));
            document.getElementById('split-mid-booklet').checked = true;
            document.getElementById('split-mid-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-split-mid-btn').click();
            const dlBk = await window.__readLastDownload();
            const pJs = await window.pdfjsLib.getDocument({ data: dlBk.bytes.slice(0) }).promise;
            const firstPageTxt = (await (await pJs.getPage(1)).getTextContent()).items.map((it) => it.str).join(' ');
            const lastPageTxt = (await (await pJs.getPage(4)).getTextContent()).items.map((it) => it.str).join(' ');
            await pJs.destroy();
            if (!firstPageTxt.includes('BK PAGE 1') || !lastPageTxt.includes('BK PAGE 4')) {
                throw new Error('Booklet repagination order mismatch: ' + JSON.stringify({ firstPageTxt, lastPageTxt }));
            }
            return { halfWidth: Math.round(sz0.width), halfHeight: Math.round(sz0.height), bookletRepaginated: true };
        `,
    },
    {
        slug: 'delete-pdf-annotations',
        run: () => `
            const { PDFDocument, PDFName, PDFArray } = window.PDFLib;
            const doc = await PDFDocument.create();
            const page = doc.addPage([612, 792]);
            page.drawText('Document with Highlight, Note and Link', { x: 50, y: 700, size: 16 });
            const aHighlight = doc.context.obj({ Type: 'Annot', Subtype: 'Highlight', Rect: [50, 690, 180, 720] });
            const aText = doc.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [200, 690, 224, 714], Contents: 'Sticky note' });
            const aLink = doc.context.obj({
                Type: 'Annot',
                Subtype: 'Link',
                Rect: [50, 650, 180, 675],
                A: { S: 'URI', URI: 'https://nopaypdf.com/' },
            });
            page.node.set(PDFName.of('Annots'), doc.context.obj([
                doc.context.register(aHighlight),
                doc.context.register(aText),
                doc.context.register(aLink),
            ]));
            const f = new File([await doc.save()], 'Annotated.pdf', { type: 'application/pdf' });

            window.__feedFiles('#annots-file-input', [f]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 200));

            if (document.getElementById('annot-chk-link').checked) {
                throw new Error('Expected Link checkbox to be unchecked (preserved) by default');
            }
            const totalTxt = document.getElementById('doc-annot-total').textContent || '';
            if (!totalTxt.includes('3')) {
                throw new Error('Expected 3 detected annotations, got: ' + totalTxt);
            }

            document.getElementById('annots-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-cleaned-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid delete-pdf-annotations export');
            }
            const cleanDoc = await PDFDocument.load(dl.bytes.slice(0));
            const cleanAnnots = cleanDoc.context.lookup(cleanDoc.getPage(0).node.get(PDFName.of('Annots')));
            if (!(cleanAnnots instanceof PDFArray) || cleanAnnots.size() !== 1) {
                throw new Error('Expected exactly 1 preserved Link annotation, got size=' + (cleanAnnots?.size?.() ?? 0));
            }
            const keptDict = cleanDoc.context.lookup(cleanAnnots.get(0));
            const keptSub = cleanDoc.context.lookup(keptDict.get(PDFName.of('Subtype')))?.encodedName;
            if (keptSub !== '/Link') {
                throw new Error('Expected remaining annotation to be /Link, got: ' + keptSub);
            }
            return { detected: totalTxt, preservedSubtype: keptSub };
        `,
    },
    {
        slug: 'extract-text-from-pdf',
        run: () => `
            const f = await window.__makeSamplePdfFile('TextSource.pdf', 2);

            window.__feedFiles('#txt-file-input', [f]);
            await window.__waitForVisible('#workspace-view');
            await new Promise((r) => setTimeout(r, 400));

            const area = document.getElementById('txt-preview-area');
            if (!area.value.includes('--- Page 1 ---') || !area.value.includes('TEST PAGE 1') || !area.value.includes('TEST PAGE 2')) {
                throw new Error('Extracted text preview missing expected lines: ' + area.value);
            }

            // Toggle page headers off & verify
            document.getElementById('txt-include-headers').click();
            await new Promise((r) => setTimeout(r, 250));
            if (area.value.includes('--- Page 1 ---')) {
                throw new Error('Expected page headers removed when unchecked');
            }

            document.getElementById('download-txt-btn').click();
            const dlTxt = await window.__readLastDownload();
            if (!dlTxt || !dlTxt.filename.endsWith('.txt') || !dlTxt.mime.includes('text/plain')) {
                throw new Error('Invalid extract-text-from-pdf .txt export: ' + JSON.stringify(dlTxt));
            }
            const decoded = new TextDecoder().decode(dlTxt.bytes);
            if (!decoded.includes('TEST PAGE 1') || !decoded.includes('TEST PAGE 2')) {
                throw new Error('Downloaded .txt file missing expected content: ' + decoded);
            }
            return { filename: dlTxt.filename, size: dlTxt.size, words: document.getElementById('txt-word-count').textContent };
        `,
    },
    {
        slug: 'header-footer-pdf',
        run: () => `
            const f = await window.__makeSamplePdfFile('Brief.pdf', 3);
            window.__feedFiles('#hf-file-input', [f]);
            await window.__waitForVisible('#hf-workspace');
            await new Promise((r) => setTimeout(r, 250));

            document.getElementById('hf-hdr-left').value = '{filename}';
            document.getElementById('hf-hdr-right').value = '{date}';
            document.getElementById('hf-ftr-center').value = 'Page {n} of {total}';
            document.getElementById('hf-skip-first').checked = true;
            document.getElementById('hf-mirror-even').checked = true;
            document.getElementById('hf-increase-margins').checked = true;
            document.getElementById('hf-hdr-left').dispatchEvent(new Event('input', { bubbles: true }));

            document.getElementById('hf-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-hf-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid header-footer-pdf export: ' + JSON.stringify(dl));
            }
            const outDoc = await window.PDFLib.PDFDocument.load(dl.bytes.slice(0));
            if (outDoc.getPageCount() !== 3) {
                throw new Error('Expected 3 pages after header/footer stamp, got ' + outDoc.getPageCount());
            }
            return { filename: dl.filename, pages: outDoc.getPageCount(), summary: document.getElementById('result-summary').textContent };
        `,
    },
    {
        slug: 'bates-numbering-pdf',
        run: () => `
            const f1 = await window.__makeSamplePdfFile('ExhibitA.pdf', 2);
            const f2 = await window.__makeSamplePdfFile('ExhibitB.pdf', 3);
            window.__feedFiles('#bates-file-input', [f1, f2]);
            await window.__waitForVisible('#bates-workspace');
            await new Promise((r) => setTimeout(r, 300));

            const prefix = document.getElementById('bates-prefix');
            const startNum = document.getElementById('bates-start-number');
            const digits = document.getElementById('bates-digits');
            const caseHdr = document.getElementById('bates-case-header');
            prefix.value = 'LIT-';
            startNum.value = '100';
            digits.value = '5';
            caseHdr.value = 'CONFIDENTIAL DISCOVERY';
            prefix.dispatchEvent(new Event('input', { bubbles: true }));

            const spanText = document.getElementById('bates-span-badge').textContent || '';
            if (!spanText.includes('LIT-00100') || !spanText.includes('LIT-00104')) {
                throw new Error('Expected continuous Bates span LIT-00100..LIT-00104, got: ' + spanText);
            }

            document.getElementById('bates-submit-btn').click();
            await window.__waitForVisible('#result-view', 30000);
            document.getElementById('download-bates-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.zip') || !dl.mime.includes('zip')) {
                throw new Error('Expected ZIP archive for multi-file Bates export, got: ' + JSON.stringify(dl));
            }
            const zip = await window.JSZip.loadAsync(dl.bytes.slice(0));
            const names = Object.keys(zip.files).filter((n) => n.endsWith('.pdf'));
            if (names.length !== 2) {
                throw new Error('Expected 2 Bates PDFs inside ZIP, got: ' + JSON.stringify(names));
            }
            return { zipName: dl.filename, entries: names, spanText };
        `,
    },
    {
        slug: 'n-up-pdf',
        run: () => `
            const f = await window.__makeSamplePdfFile('Slides.pdf', 5);
            window.__feedFiles('#nup-file-input', [f]);
            await window.__waitForVisible('#nup-workspace');
            await new Promise((r) => setTimeout(r, 250));

            document.getElementById('nup-grid-4').click();
            document.getElementById('nup-draw-borders').click();
            await new Promise((r) => setTimeout(r, 150));

            document.getElementById('nup-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-nup-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid n-up-pdf export');
            }
            const outDoc = await window.PDFLib.PDFDocument.load(dl.bytes.slice(0));
            if (outDoc.getPageCount() !== 2) {
                throw new Error('Expected 5 pages at 4-up to impose onto 2 sheets, got ' + outDoc.getPageCount());
            }
            return { filename: dl.filename, sheets: outDoc.getPageCount() };
        `,
    },
    {
        slug: 'resize-pdf',
        run: () => `
            const f = await window.__makeSamplePdfFile('LetterSized.pdf', 2);
            window.__feedFiles('#resize-file-input', [f]);
            await window.__waitForVisible('#resize-workspace');
            await new Promise((r) => setTimeout(r, 250));

            // Switch to Add Margins mode and apply asymmetric margins on all pages
            document.getElementById('resize-mode-margins').click();
            await window.__waitForVisible('#resize-margins-panel');
            document.getElementById('margin-top').value = '50';
            document.getElementById('margin-left').value = '40';
            document.getElementById('margin-top').dispatchEvent(new Event('input', { bubbles: true }));

            document.getElementById('resize-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-resize-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid resize-pdf export');
            }
            const outDoc = await window.PDFLib.PDFDocument.load(dl.bytes.slice(0));
            const sz = outDoc.getPage(0).getSize();
            if (outDoc.getPageCount() !== 2 || sz.width < 650 || sz.height < 850) {
                throw new Error('Expected expanded page dimensions with added margins, got: ' + JSON.stringify(sz));
            }
            return { filename: dl.filename, width: Math.round(sz.width), height: Math.round(sz.height) };
        `,
    },
    {
        slug: 'flip-pdf',
        run: () => `
            const f = await window.__makeSamplePdfFile('MirrorMe.pdf', 3);
            window.__feedFiles('#flip-file-input', [f]);
            await window.__waitForVisible('#flip-workspace');
            await new Promise((r) => setTimeout(r, 300));

            document.getElementById('flip-scope-odd').click();
            await new Promise((r) => setTimeout(r, 150));
            const countTxt = document.getElementById('flip-count-badge').textContent || '';
            if (!countTxt.includes('2 of 3')) {
                throw new Error('Expected odd scope to select 2 of 3 pages, got: ' + countTxt);
            }

            document.getElementById('flip-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-flip-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid flip-pdf export');
            }
            const outDoc = await window.PDFLib.PDFDocument.load(dl.bytes.slice(0));
            if (outDoc.getPageCount() !== 3) {
                throw new Error('Expected 3 pages after flipping odd pages, got ' + outDoc.getPageCount());
            }
            return { filename: dl.filename, countTxt };
        `,
    },
    {
        slug: 'edit-pdf-metadata',
        run: () => `
            const { PDFDocument, PDFName } = window.PDFLib;
            const srcDoc = await PDFDocument.create();
            srcDoc.addPage([400, 500]);
            srcDoc.setTitle('Confidential Draft');
            srcDoc.setAuthor('Jordan Lee');
            srcDoc.setSubject('Board Review');
            srcDoc.setKeywords(['board', 'private']);
            srcDoc.setCreator('Custom Editor');
            srcDoc.setProducer('LegacyProducer 1.0');
            srcDoc.catalog.set(PDFName.of('Metadata'), srcDoc.context.stream('<x:xmpmeta/>'));
            const srcBytes = await srcDoc.save({ updateMetadata: false });
            const f = new File([srcBytes], 'PrivateDoc.pdf', { type: 'application/pdf' });

            window.__feedFiles('#meta-file-input', [f]);
            await window.__waitForVisible('#meta-workspace');
            await new Promise((r) => setTimeout(r, 150));

            if (document.getElementById('meta-producer').value !== 'LegacyProducer 1.0') {
                throw new Error('Expected preserved Producer field, got: ' + document.getElementById('meta-producer').value);
            }
            if (!(document.getElementById('meta-diag-xmp').textContent || '').includes('Present')) {
                throw new Error('Expected XMP Metadata indicator to show Present');
            }

            document.getElementById('meta-strip-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-meta-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid edit-pdf-metadata export');
            }
            const cleanDoc = await PDFDocument.load(dl.bytes.slice(0), { updateMetadata: false });
            if (cleanDoc.getTitle() !== undefined || cleanDoc.getAuthor() !== undefined || cleanDoc.getProducer() !== undefined) {
                throw new Error('Expected all Info metadata fields stripped');
            }
            if (cleanDoc.catalog.has(PDFName.of('Metadata'))) {
                throw new Error('Expected XMP Metadata stream deleted from catalog');
            }
            return { filename: dl.filename, titleAfter: cleanDoc.getTitle() ?? null, producerAfter: cleanDoc.getProducer() ?? null };
        `,
    },
    {
        slug: 'pdf-bookmarks',
        run: () => `
            const { PDFDocument, PDFName } = window.PDFLib;
            const f = await window.__makeSamplePdfFile('Handbook.pdf', 3);
            window.__feedFiles('#bm-file-input', [f]);
            await window.__waitForVisible('#bm-workspace');
            await new Promise((r) => setTimeout(r, 250));

            document.getElementById('bm-add-top-btn').click();
            document.getElementById('bm-add-top-btn').click();
            await new Promise((r) => setTimeout(r, 100));

            const titles = document.querySelectorAll('.bm-title-input');
            const pages = document.querySelectorAll('.bm-page-input');
            if (titles.length < 2 || pages.length < 2) {
                throw new Error('Expected 2 newly added bookmark rows');
            }
            titles[0].value = 'Overview \u2014 Intro';
            titles[0].dispatchEvent(new Event('input', { bubbles: true }));
            titles[1].value = 'Section 2 Appendix';
            titles[1].dispatchEvent(new Event('input', { bubbles: true }));
            pages[1].value = '3';
            pages[1].dispatchEvent(new Event('change', { bubbles: true }));

            document.getElementById('bm-submit-btn').click();
            await window.__waitForVisible('#result-view', 25000);
            document.getElementById('download-bm-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid pdf-bookmarks export');
            }
            const outDoc = await PDFDocument.load(dl.bytes.slice(0));
            if (!outDoc.catalog.has(PDFName.of('Outlines'))) {
                throw new Error('Expected saved catalog to contain /Outlines');
            }
            const pageMode = outDoc.catalog.get(PDFName.of('PageMode'));
            if (!pageMode || pageMode.encodedName !== '/UseOutlines') {
                throw new Error('Expected /PageMode /UseOutlines, got: ' + pageMode?.encodedName);
            }
            return { filename: dl.filename, outlinesCount: document.getElementById('bm-count-badge').textContent };
        `,
    },
    {
        slug: 'repair-pdf',
        run: () => `
            const cleanFile = await window.__makeSamplePdfFile('Healthy.pdf', 2);
            const rawBuf = new Uint8Array(await cleanFile.arrayBuffer());
            const nl = String.fromCharCode(10);
            let rawAscii = '';
            for (let i = 0; i < rawBuf.length; i++) rawAscii += String.fromCharCode(rawBuf[i]);
            const cutIdx = rawAscii.lastIndexOf('xref');
            const truncated = cutIdx > 0 ? rawAscii.slice(0, cutIdx) : rawAscii;
            const corruptedStr = truncated + 'xref' + nl + '0 1' + nl + 'startxref' + nl + '9999999' + nl + '%%EOF' + nl;
            const corruptBytes = new Uint8Array(corruptedStr.length);
            for (let i = 0; i < corruptedStr.length; i++) corruptBytes[i] = corruptedStr.charCodeAt(i) & 0xff;
            const brokenFile = new File([corruptBytes], 'CorruptXref.pdf', { type: 'application/pdf' });

            window.__feedFiles('#repair-file-input', [brokenFile]);
            await window.__waitForVisible('#repair-workspace');
            await new Promise((r) => setTimeout(r, 150));

            document.getElementById('repair-submit-btn').click();
            await window.__waitForVisible('#result-view', 40000);
            document.getElementById('download-repair-btn').click();
            const dl = await window.__readLastDownload();
            if (!dl || !dl.filename.endsWith('.pdf') || !dl.ascii.startsWith('%PDF-')) {
                throw new Error('Invalid repair-pdf export');
            }
            const outDoc = await window.PDFLib.PDFDocument.load(dl.bytes.slice(0));
            if (outDoc.getPageCount() !== 2) {
                throw new Error('Expected 2 recovered pages from damaged XRef PDF, got ' + outDoc.getPageCount());
            }
            return { filename: dl.filename, method: document.getElementById('diag-method').textContent, pages: outDoc.getPageCount() };
        `,
    },
];

async function run() {
    const cspPolicy = readDistCsp();
    const server = await startStaticServer(cspPolicy);
    let browserProc = null;

    try {
        const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
        const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
        const useEdge = process.env.E2E_BROWSER === 'edge' || !fs.existsSync(chromePath);
        const browserExe = useEdge ? edgePath : chromePath;
        if (!fs.existsSync(browserExe)) {
            throw new Error('No Chromium executable found.');
        }

        browserProc = spawn(browserExe, [
            '--headless=new',
            '--disable-gpu',
            '--window-size=1400,900',
            `--remote-debugging-port=${DEBUG_PORT}`,
            '--remote-allow-origins=*',
            '--no-first-run',
            '--no-default-browser-check',
            '--user-data-dir=' + path.join(os.tmpdir(), 'nopaypdf-alltools-' + Date.now()),
            'about:blank',
        ]);

        const ws = await connectCDP();
        const cdp = makeCDP(ws);

        await cdp.send('Page.enable');
        await cdp.send('Runtime.enable');
        await cdp.send('Network.enable');
        await cdp.send('Log.enable');
        await cdp.send('Audits.enable');

        const docStatuses = new Map();
        const consoleErrors = [];
        const cspViolations = [];
        const failedRequests = [];
        const nativeDialogs = [];
        const auditIssues = [];

        cdp.on('Runtime.consoleAPICalled', (ev) => {
            if (ev.type === 'error') {
                const txt = (ev.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
                consoleErrors.push(txt);
            }
        });
        cdp.on('Runtime.exceptionThrown', (ev) => {
            const desc = ev.exceptionDetails?.exception?.description || ev.exceptionDetails?.text || 'Uncaught exception';
            consoleErrors.push(desc);
        });
        cdp.on('Log.entryAdded', (ev) => {
            const e = ev.entry;
            if (!e) return;
            if (e.source === 'security' || (e.text && e.text.includes('Content Security Policy'))) {
                cspViolations.push(`${e.source}: ${e.text}`);
            } else if (e.level === 'error' && (!e.url || e.url.startsWith(BASE_URL))) {
                consoleErrors.push(`[Log:${e.source}] ${e.text}`);
            }
        });
        cdp.on('Network.responseReceived', (ev) => {
            if (ev.type === 'Document') {
                docStatuses.set(ev.response.url, ev.response.status);
            }
            if (ev.response.url.startsWith(BASE_URL) && ev.response.status >= 400 && !ev.response.url.includes('favicon')) {
                failedRequests.push(`HTTP ${ev.response.status} ${ev.response.url}`);
            }
        });
        cdp.on('Page.javascriptDialogOpening', async (ev) => {
            nativeDialogs.push(`${ev.type}: ${ev.message}`);
            try { await cdp.send('Page.handleJavaScriptDialog', { accept: true }); } catch (_) {}
        });
        cdp.on('Audits.issueAdded', (ev) => {
            const code = ev.issue?.code || '';
            const srcUrl = ev.issue?.details?.genericIssueDetails?.request?.url
                || ev.issue?.details?.cookieIssueDetails?.request?.url
                || '';
            if (srcUrl && !srcUrl.startsWith(BASE_URL)) return;
            if (code === 'GenericIssue' || code === 'FormIssue') {
                auditIssues.push({ code, details: ev.issue?.details });
            }
        });

        let failures = 0;
        console.log(`Running ${TOOL_SPECS.length}-tool CDP suite against ${BASE_URL} (CSP enforced)...`);

        for (const spec of TOOL_SPECS) {
            consoleErrors.length = 0;
            cspViolations.length = 0;
            failedRequests.length = 0;
            nativeDialogs.length = 0;
            auditIssues.length = 0;

            const url = `${BASE_URL}/${spec.slug}/`;
            await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
            const loadPromise = new Promise((resolve) => {
                cdp.on('Page.loadEventFired', () => resolve());
                setTimeout(resolve, 15000);
            });
            await cdp.send('Page.navigate', { url });
            await loadPromise;
            await new Promise((r) => setTimeout(r, 350));

            const httpStatus = docStatuses.get(url) || null;
            const formsRes = await cdp.send('Audits.checkFormsIssues').catch(() => ({ formIssues: [] }));

            const desktopCheck = (await cdp.send('Runtime.evaluate', {
                expression: `({
                    overflowDesktop: document.documentElement.scrollWidth > window.innerWidth,
                    hiddenRadios: Array.from(document.querySelectorAll('input[type="radio"].hidden')).length,
                })`,
                returnByValue: true,
            }))?.result?.value || {};

            await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
            await new Promise((r) => setTimeout(r, 80));
            const mobileOverflow = (await cdp.send('Runtime.evaluate', {
                expression: 'document.documentElement.scrollWidth > window.innerWidth',
                returnByValue: true,
            }))?.result?.value;
            await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });

            await cdp.send('Runtime.evaluate', { expression: PAGE_HELPERS });
            const evalRes = await cdp.send('Runtime.evaluate', {
                expression: `(async () => {
                    try {
                        const data = await (async () => { ${spec.run()} })();
                        return { ok: true, data, dialogs: window.__nativeDialogCalls };
                    } catch (e) {
                        return { ok: false, error: e.message || String(e), dialogs: window.__nativeDialogCalls };
                    }
                })()`,
                awaitPromise: true,
                returnByValue: true,
            }, 55000);

            const outcome = evalRes?.result?.value || { ok: false, error: 'Empty CDP eval', dialogs: [] };
            const toolErrors = [];
            if (httpStatus !== 200) toolErrors.push(`HTTP=${httpStatus}`);
            if (!outcome.ok) toolErrors.push(`E2E=${outcome.error}`);
            if (consoleErrors.length) toolErrors.push(`consoleErrors=${JSON.stringify(consoleErrors)}`);
            if (cspViolations.length) toolErrors.push(`cspViolations=${JSON.stringify(cspViolations)}`);
            if (failedRequests.length) toolErrors.push(`failedRequests=${JSON.stringify(failedRequests)}`);
            if (nativeDialogs.length || (outcome.dialogs && outcome.dialogs.length)) {
                toolErrors.push(`nativeDialogs=${JSON.stringify([...nativeDialogs, ...(outcome.dialogs || [])])}`);
            }
            if (auditIssues.length) toolErrors.push(`auditIssues=${JSON.stringify(auditIssues)}`);
            if (formsRes?.formIssues?.length) toolErrors.push(`formIssues=${JSON.stringify(formsRes.formIssues)}`);
            if (desktopCheck.overflowDesktop) toolErrors.push('desktopOverflow=true');
            if (mobileOverflow) toolErrors.push('mobileOverflow=true');
            if (desktopCheck.hiddenRadios > 0) toolErrors.push(`hiddenRadios=${desktopCheck.hiddenRadios}`);

            if (toolErrors.length === 0) {
                console.log(`  PASS [${spec.slug}] ${JSON.stringify(outcome.data)}`);
            } else {
                failures++;
                console.error(`  FAIL [${spec.slug}] ${toolErrors.join(' | ')}`);
            }
        }

        if (failures > 0) {
            console.error(`\nMulti-tool CDP suite FAILED (${failures}/${TOOL_SPECS.length} tools failed).`);
            process.exitCode = 1;
        } else {
            console.log(`\nMulti-tool CDP suite PASSED (${TOOL_SPECS.length}/${TOOL_SPECS.length} tools, 0 errors/CSP/Audits/overflow).`);
        }
    } finally {
        if (browserProc) try { browserProc.kill(); } catch (_) {}
        if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
        server.close();
    }
}

run().catch((err) => {
    console.error('Fatal suite error:', err);
    process.exit(1);
});
