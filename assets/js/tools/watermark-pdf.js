/**
 * NoPayPDF - Add Watermark Controller
 * Text & Image Watermarking with On-Canvas Drag & Resize, Multi-Page Preview,
 * Front/Behind Layer Order, Unicode Font Embedding, Saved Templates & Batch Text Export
 * 100% Client-Side Processing via pdf-lib & PDF.js
 */

(function () {
    'use strict';

    const TEMPLATE_STORAGE_KEY = 'nopaypdf_wm_templates_v1';

    // DOM Elements
    const dropzone = document.getElementById('watermark-dropzone');
    const fileInput = document.getElementById('watermark-file-input');
    const workspace = document.getElementById('watermark-workspace');
    const fileNameLabel = document.getElementById('file-name-label');
    const fileMetaLabel = document.getElementById('file-meta-label');
    const changeFileBtn = document.getElementById('change-file-btn');

    // Templates
    const templateSelect = document.getElementById('wm-template-select');
    const templateNameInput = document.getElementById('wm-template-name');
    const saveTemplateBtn = document.getElementById('wm-save-template-btn');
    const deleteTemplateBtn = document.getElementById('wm-delete-template-btn');

    // Mode Tabs & Panels
    const typeTabs = document.querySelectorAll('.watermark-type-tab');
    const panelText = document.getElementById('panel-text-watermark');
    const panelImage = document.getElementById('panel-image-watermark');

    // Text Controls
    const wmTextInput = document.getElementById('wm-text-input');
    const wmFontFamily = document.getElementById('wm-font-family');
    const wmFontSize = document.getElementById('wm-font-size');
    const wmFontSizeLabel = document.getElementById('wm-font-size-label');
    const wmTextColor = document.getElementById('wm-text-color');
    const wmTextColorHex = document.getElementById('wm-text-color-hex');

    // Image Controls
    const wmImageInput = document.getElementById('wm-image-input');
    const wmImageScale = document.getElementById('wm-image-scale');
    const wmImageScaleLabel = document.getElementById('wm-image-scale-label');

    // Placement, Layer, Pages & Batch
    const wmOpacity = document.getElementById('wm-opacity');
    const wmOpacityLabel = document.getElementById('wm-opacity-label');
    const wmRotation = document.getElementById('wm-rotation');
    const wmRotationLabel = document.getElementById('wm-rotation-label');
    const rotPresets = document.querySelectorAll('.btn-rot-preset');
    const placementRadios = document.querySelectorAll('input[name="wm-placement-mode"]');
    const customDragHint = document.getElementById('custom-drag-hint');
    const wmLayerOrder = document.getElementById('wm-layer-order');
    const anchorGridContainer = document.getElementById('anchor-grid-container');
    const anchorBtns = document.querySelectorAll('.btn-anchor');
    const customRangeContainer = document.getElementById('custom-range-container');
    const pageRangesInput = document.getElementById('wm-page-ranges-input');
    const batchToggle = document.getElementById('wm-batch-toggle');
    const batchContainer = document.getElementById('wm-batch-container');
    const batchTextarea = document.getElementById('wm-batch-textarea');

    // Preview Canvases & Page Switcher
    const prevPageBtn = document.getElementById('wm-prev-page-btn');
    const nextPageBtn = document.getElementById('wm-next-page-btn');
    const previewPageLabel = document.getElementById('wm-preview-page-label');
    const previewPageCanvas = document.getElementById('preview-page-canvas');
    const previewWatermarkCanvas = document.getElementById('preview-watermark-canvas');

    // Actions & Result
    const submitBtn = document.getElementById('watermark-submit-btn');
    const progressContainer = document.getElementById('watermark-progress-container');
    const resultView = document.getElementById('result-view');
    const resultSummary = document.getElementById('result-summary');
    const downloadBtn = document.getElementById('download-watermarked-btn');
    const resetBtn = document.getElementById('watermark-reset-btn');
    const errorAlert = document.getElementById('error-alert');
    const errorMessage = document.getElementById('error-message');
    const errorDismissBtn = document.getElementById('error-dismiss-btn');

    // State
    const progress = PDFCore.createProgress(progressContainer);
    let currentFile = null;
    let currentBuffer = null;
    let currentPdfDoc = null;
    let totalPages = 0;
    let previewPageNum = 1;
    let previewPageViewport = null;
    let loadSeq = 0;

    let activeType = 'text'; // 'text' | 'image'
    let activeAnchor = 'center';
    let customFracX = 0.5;
    let customFracY = 0.5;
    let lastPreviewBox = null; // { cx, cy, halfW, halfH, handleX, handleY }

    let dragState = null; // { mode: 'move'|'resize', startX, startY, startFracX, startFracY, startSize }
    let uploadedImageElement = null;
    let uploadedImageBytes = null;
    let uploadedImageMime = null;

    let outputPayload = null;
    let outputFilename = 'watermarked.pdf';
    let outputMime = 'application/pdf';

    PDFRender.initPdfJsWorker();

    function showError(msg) {
        if (!errorAlert || !errorMessage) return;
        errorMessage.textContent = msg;
        errorAlert.classList.remove('hidden');
    }

    function clearError() {
        if (errorAlert) errorAlert.classList.add('hidden');
    }

    if (errorDismissBtn) errorDismissBtn.addEventListener('click', clearError);

    function invalidateResult() {
        outputPayload = null;
        if (resultView) resultView.classList.add('hidden');
    }

    // ----------------------------------------------------
    // SAVED TEMPLATES (localStorage)
    // ----------------------------------------------------
    function loadSavedTemplates() {
        try {
            const raw = localStorage.getItem(TEMPLATE_STORAGE_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    }

    function writeSavedTemplates(list) {
        try {
            localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(list.slice(0, 20)));
        } catch (_) {}
    }

    function refreshTemplateDropdown(selectedName = '') {
        if (!templateSelect) return;
        const list = loadSavedTemplates();
        templateSelect.innerHTML = '<option value="">Load saved template...</option>' + list.map((tpl) => (
            `<option value="${PDFCore.escapeHtml(tpl.name)}">${PDFCore.escapeHtml(tpl.name)}</option>`
        )).join('');
        if (selectedName && list.some(t => t.name === selectedName)) {
            templateSelect.value = selectedName;
        }
        if (deleteTemplateBtn) {
            deleteTemplateBtn.classList.toggle('hidden', !templateSelect.value);
        }
    }

    refreshTemplateDropdown();

    if (saveTemplateBtn) {
        saveTemplateBtn.addEventListener('click', () => {
            const name = (templateNameInput?.value || '').trim() || (wmTextInput?.value || 'Watermark').trim().slice(0, 24) || 'Preset';
            const placement = document.querySelector('input[name="wm-placement-mode"]:checked')?.value || 'single';
            const tpl = {
                name,
                activeType,
                text: wmTextInput?.value || 'CONFIDENTIAL',
                fontFamily: wmFontFamily?.value || 'HelveticaBold',
                fontSize: wmFontSize?.value || '48',
                textColor: wmTextColor?.value || '#ef4444',
                imageScale: wmImageScale?.value || '35',
                opacity: wmOpacity?.value || '35',
                rotation: wmRotation?.value || '-45',
                placement,
                activeAnchor,
                customFracX,
                customFracY,
                layerOrder: wmLayerOrder?.value || 'front',
            };
            const list = loadSavedTemplates().filter(t => t.name !== name);
            list.unshift(tpl);
            writeSavedTemplates(list);
            refreshTemplateDropdown(name);
        });
    }

    if (templateSelect) {
        templateSelect.addEventListener('change', () => {
            const name = templateSelect.value;
            if (deleteTemplateBtn) deleteTemplateBtn.classList.toggle('hidden', !name);
            if (!name) return;
            const tpl = loadSavedTemplates().find(t => t.name === name);
            if (!tpl) return;

            if (templateNameInput) templateNameInput.value = tpl.name;
            if (wmTextInput && tpl.text !== undefined) wmTextInput.value = tpl.text;
            if (wmFontFamily && tpl.fontFamily) wmFontFamily.value = tpl.fontFamily;
            if (wmFontSize && tpl.fontSize) {
                wmFontSize.value = tpl.fontSize;
                if (wmFontSizeLabel) wmFontSizeLabel.textContent = `${tpl.fontSize} px`;
            }
            if (wmTextColor && tpl.textColor) {
                wmTextColor.value = tpl.textColor;
                if (wmTextColorHex) wmTextColorHex.value = tpl.textColor;
            }
            if (wmImageScale && tpl.imageScale) {
                wmImageScale.value = tpl.imageScale;
                if (wmImageScaleLabel) wmImageScaleLabel.textContent = `${tpl.imageScale}%`;
            }
            if (wmOpacity && tpl.opacity) {
                wmOpacity.value = tpl.opacity;
                if (wmOpacityLabel) wmOpacityLabel.textContent = `${tpl.opacity}%`;
            }
            if (wmRotation && tpl.rotation !== undefined) {
                wmRotation.value = tpl.rotation;
                if (wmRotationLabel) wmRotationLabel.textContent = `${tpl.rotation}°`;
            }
            if (wmLayerOrder && tpl.layerOrder) wmLayerOrder.value = tpl.layerOrder;
            if (typeof tpl.customFracX === 'number') customFracX = tpl.customFracX;
            if (typeof tpl.customFracY === 'number') customFracY = tpl.customFracY;
            if (tpl.activeAnchor) setActiveAnchorUI(tpl.activeAnchor);
            setPlacementMode(tpl.placement || 'single');
            if (tpl.activeType) {
                const targetTab = Array.from(typeTabs).find(t => t.dataset.type === tpl.activeType);
                targetTab?.click();
            }
            invalidateResult();
            updateLivePreview();
        });
    }

    if (deleteTemplateBtn) {
        deleteTemplateBtn.addEventListener('click', () => {
            const name = templateSelect?.value;
            if (!name) return;
            const list = loadSavedTemplates().filter(t => t.name !== name);
            writeSavedTemplates(list);
            if (templateNameInput && templateNameInput.value === name) templateNameInput.value = '';
            refreshTemplateDropdown('');
        });
    }

    // ----------------------------------------------------
    // UI TABS & CONTROLS
    // ----------------------------------------------------
    typeTabs.forEach((tab) => {
        tab.addEventListener('click', () => {
            activeType = tab.dataset.type || 'text';
            typeTabs.forEach((t) => {
                const match = t === tab;
                t.setAttribute('aria-pressed', String(match));
                if (match) {
                    t.classList.add('bg-white', 'text-slate-900', 'shadow-xs');
                    t.classList.remove('text-slate-600');
                } else {
                    t.classList.remove('bg-white', 'text-slate-900', 'shadow-xs');
                    t.classList.add('text-slate-600');
                }
            });
            panelText?.classList.toggle('hidden', activeType !== 'text');
            panelImage?.classList.toggle('hidden', activeType !== 'image');
            invalidateResult();
            updateLivePreview();
        });
    });

    function syncLabelUpdate(slider, labelEl, suffix) {
        if (slider && labelEl) {
            slider.addEventListener('input', () => {
                labelEl.textContent = `${slider.value}${suffix}`;
                invalidateResult();
                updateLivePreview();
            });
        }
    }

    syncLabelUpdate(wmFontSize, wmFontSizeLabel, ' px');
    syncLabelUpdate(wmImageScale, wmImageScaleLabel, '%');
    syncLabelUpdate(wmOpacity, wmOpacityLabel, '%');
    syncLabelUpdate(wmRotation, wmRotationLabel, '°');

    if (wmTextInput) wmTextInput.addEventListener('input', () => { invalidateResult(); updateLivePreview(); });
    if (wmFontFamily) wmFontFamily.addEventListener('change', () => { invalidateResult(); updateLivePreview(); });
    if (wmLayerOrder) wmLayerOrder.addEventListener('change', invalidateResult);

    if (wmTextColor && wmTextColorHex) {
        wmTextColor.addEventListener('input', () => {
            wmTextColorHex.value = wmTextColor.value;
            invalidateResult();
            updateLivePreview();
        });
        wmTextColorHex.addEventListener('input', () => {
            if (/^#[0-9A-Fa-f]{6}$/.test(wmTextColorHex.value)) {
                wmTextColor.value = wmTextColorHex.value;
                invalidateResult();
                updateLivePreview();
            }
        });
    }

    rotPresets.forEach((btn) => {
        btn.addEventListener('click', () => {
            const deg = btn.dataset.deg;
            if (wmRotation && wmRotationLabel) {
                wmRotation.value = deg;
                wmRotationLabel.textContent = `${deg}°`;
                invalidateResult();
                updateLivePreview();
            }
        });
    });

    function setPlacementMode(mode) {
        const target = ['single', 'custom', 'tiled'].includes(mode) ? mode : 'single';
        placementRadios.forEach((radio) => {
            radio.checked = radio.value === target;
        });
        if (anchorGridContainer) anchorGridContainer.classList.toggle('hidden', target !== 'single');
        if (customDragHint) customDragHint.classList.toggle('hidden', target !== 'custom');
    }

    placementRadios.forEach((radio) => {
        radio.addEventListener('change', () => {
            setPlacementMode(radio.value);
            invalidateResult();
            updateLivePreview();
        });
    });

    function setActiveAnchorUI(pos) {
        activeAnchor = pos || 'center';
        anchorBtns.forEach((b) => {
            const match = b.dataset.pos === activeAnchor;
            b.setAttribute('aria-pressed', String(match));
            if (match) {
                b.classList.add('bg-blue-600', 'text-white');
                b.classList.remove('bg-white', 'text-slate-700');
            } else {
                b.classList.remove('bg-blue-600', 'text-white');
                b.classList.add('bg-white', 'text-slate-700');
            }
        });
    }

    anchorBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
            setActiveAnchorUI(btn.dataset.pos);
            setPlacementMode('single');
            invalidateResult();
            updateLivePreview();
        });
    });

    document.querySelectorAll('input[name="wm-page-target"]').forEach((radio) => {
        radio.addEventListener('change', () => {
            customRangeContainer?.classList.toggle('hidden', radio.value !== 'custom');
            invalidateResult();
        });
    });

    if (batchToggle && batchContainer) {
        batchToggle.addEventListener('change', () => {
            batchContainer.classList.toggle('hidden', !batchToggle.checked);
            if (batchToggle.checked && batchTextarea && !batchTextarea.value.trim()) {
                batchTextarea.value = `${wmTextInput?.value || 'CONFIDENTIAL'} - Copy 1\n${wmTextInput?.value || 'CONFIDENTIAL'} - Copy 2`;
            }
            invalidateResult();
        });
    }

    if (wmImageInput) {
        wmImageInput.addEventListener('change', (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            clearError();

            const readerBytes = new FileReader();
            readerBytes.onload = (ev) => {
                uploadedImageBytes = ev.target.result;
                uploadedImageMime = file.type;
            };
            readerBytes.readAsArrayBuffer(file);

            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                URL.revokeObjectURL(url);
                uploadedImageElement = img;
                invalidateResult();
                updateLivePreview();
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                showError('Unable to load the selected watermark image.');
            };
            img.src = url;
        });
    }

    // ----------------------------------------------------
    // GEOMETRY HELPERS & LIVE PREVIEW
    // ----------------------------------------------------
    function computeBoundedCenter(anchor, w, h, boxW, boxH, rotationRad, customXFrac, customYFrac, mode) {
        if (mode === 'custom') {
            return {
                cx: Math.max(12, Math.min(w - 12, customXFrac * w)),
                cy: Math.max(12, Math.min(h - 12, customYFrac * h)),
            };
        }
        const cos = Math.abs(Math.cos(rotationRad));
        const sin = Math.abs(Math.sin(rotationRad));
        const rotHalfW = Math.min(w * 0.42, (boxW * cos + boxH * sin) / 2);
        const rotHalfH = Math.min(h * 0.42, (boxW * sin + boxH * cos) / 2);
        const edgePad = 24;
        const leftX = Math.min(w / 2, edgePad + rotHalfW);
        const rightX = Math.max(w / 2, w - edgePad - rotHalfW);
        const topY = Math.min(h / 2, edgePad + rotHalfH);
        const bottomY = Math.max(h / 2, h - edgePad - rotHalfH);

        const map = {
            'top-left': { cx: leftX, cy: topY },
            'top-center': { cx: w / 2, cy: topY },
            'top-right': { cx: rightX, cy: topY },
            'middle-left': { cx: leftX, cy: h / 2 },
            'center': { cx: w / 2, cy: h / 2 },
            'middle-right': { cx: rightX, cy: h / 2 },
            'bottom-left': { cx: leftX, cy: bottomY },
            'bottom-center': { cx: w / 2, cy: bottomY },
            'bottom-right': { cx: rightX, cy: bottomY },
        };
        return map[anchor] || map.center;
    }

    function updateLivePreview() {
        if (!previewWatermarkCanvas || !previewPageViewport) return;
        const width = previewWatermarkCanvas.width;
        const height = previewWatermarkCanvas.height;
        const ctx = previewWatermarkCanvas.getContext('2d');
        ctx.clearRect(0, 0, width, height);
        lastPreviewBox = null;

        const opacity = parseInt(wmOpacity?.value || '35', 10) / 100;
        const rotationDeg = parseInt(wmRotation?.value || '-45', 10);
        const rotationRad = (rotationDeg * Math.PI) / 180;
        const placement = document.querySelector('input[name="wm-placement-mode"]:checked')?.value || 'single';
        const previewScale = width / Math.max(1, previewPageViewport.width);

        ctx.save();
        ctx.globalAlpha = opacity;

        if (activeType === 'text') {
            const text = wmTextInput?.value || 'CONFIDENTIAL';
            const fontSizePt = parseInt(wmFontSize?.value || '48', 10);
            const fontPx = Math.max(10, fontSizePt * previewScale);
            const fam = wmFontFamily?.value || 'HelveticaBold';
            const cssFam = fam.includes('Times')
                ? 'Times New Roman, serif'
                : (fam.includes('Courier') ? 'Courier New, monospace' : 'Arial, sans-serif');
            const fontWeight = fam.includes('Bold') ? 'bold' : 'normal';

            ctx.font = `${fontWeight} ${fontPx}px ${cssFam}`;
            ctx.fillStyle = wmTextColor?.value || '#ef4444';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            const textMetrics = ctx.measureText(text);
            const boxW = Math.max(24, textMetrics.width);
            const boxH = Math.max(16, fontPx * 0.9);

            if (placement === 'tiled') {
                const cols = 3;
                const rows = 4;
                for (let r = 0; r < rows; r++) {
                    for (let c = 0; c < cols; c++) {
                        const x = ((c + 0.5) / cols) * width;
                        const y = ((r + 0.5) / rows) * height;
                        ctx.save();
                        ctx.translate(x, y);
                        ctx.rotate(rotationRad);
                        ctx.fillText(text, 0, 0);
                        ctx.restore();
                    }
                }
            } else {
                const { cx, cy } = computeBoundedCenter(activeAnchor, width, height, boxW, boxH, rotationRad, customFracX, customFracY, placement);
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(rotationRad);
                ctx.fillText(text, 0, 0);
                ctx.restore();

                const hw = Math.max(20, (boxW * Math.abs(Math.cos(rotationRad)) + boxH * Math.abs(Math.sin(rotationRad))) / 2);
                const hh = Math.max(16, (boxW * Math.abs(Math.sin(rotationRad)) + boxH * Math.abs(Math.cos(rotationRad))) / 2);
                lastPreviewBox = { cx, cy, halfW: hw, halfH: hh, handleX: cx + hw, handleY: cy + hh };
            }
        } else if (activeType === 'image') {
            if (!uploadedImageElement) {
                ctx.font = '12px sans-serif';
                ctx.fillStyle = '#64748b';
                ctx.textAlign = 'center';
                ctx.fillText('[Select a watermark image]', width / 2, height / 2);
            } else {
                const scalePct = parseInt(wmImageScale?.value || '35', 10) / 100;
                const targetW = width * scalePct;
                const aspect = uploadedImageElement.width / Math.max(1, uploadedImageElement.height);
                const targetH = targetW / aspect;

                if (placement === 'tiled') {
                    const cols = 3;
                    const rows = 4;
                    const tileW = targetW * 0.6;
                    const tileH = targetH * 0.6;
                    for (let r = 0; r < rows; r++) {
                        for (let c = 0; c < cols; c++) {
                            const x = ((c + 0.5) / cols) * width;
                            const y = ((r + 0.5) / rows) * height;
                            ctx.save();
                            ctx.translate(x, y);
                            ctx.rotate(rotationRad);
                            ctx.drawImage(uploadedImageElement, -tileW / 2, -tileH / 2, tileW, tileH);
                            ctx.restore();
                        }
                    }
                } else {
                    const { cx, cy } = computeBoundedCenter(activeAnchor, width, height, targetW, targetH, rotationRad, customFracX, customFracY, placement);
                    ctx.save();
                    ctx.translate(cx, cy);
                    ctx.rotate(rotationRad);
                    ctx.drawImage(uploadedImageElement, -targetW / 2, -targetH / 2, targetW, targetH);
                    ctx.restore();

                    const hw = Math.max(20, (targetW * Math.abs(Math.cos(rotationRad)) + targetH * Math.abs(Math.sin(rotationRad))) / 2);
                    const hh = Math.max(16, (targetW * Math.abs(Math.sin(rotationRad)) + targetH * Math.abs(Math.cos(rotationRad))) / 2);
                    lastPreviewBox = { cx, cy, halfW: hw, halfH: hh, handleX: cx + hw, handleY: cy + hh };
                }
            }
        }
        ctx.restore();

        // Draw subtle selection guide & corner resize grip in Custom Drag mode
        if (placement === 'custom' && lastPreviewBox) {
            const { cx, cy, halfW, halfH, handleX, handleY } = lastPreviewBox;
            ctx.save();
            ctx.strokeStyle = '#2563eb';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 3]);
            ctx.strokeRect(cx - halfW - 6, cy - halfH - 6, halfW * 2 + 12, halfH * 2 + 12);
            ctx.setLineDash([]);
            ctx.fillStyle = '#2563eb';
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(handleX + 6, handleY + 6, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }
    }

    // Interactive Canvas Drag & Corner Resize (Mouse + Touch Pointer Events)
    function clientToCanvasCoords(clientX, clientY) {
        const rect = previewWatermarkCanvas.getBoundingClientRect();
        const sx = previewWatermarkCanvas.width / Math.max(1, rect.width);
        const sy = previewWatermarkCanvas.height / Math.max(1, rect.height);
        return {
            x: (clientX - rect.left) * sx,
            y: (clientY - rect.top) * sy,
        };
    }

    if (previewWatermarkCanvas) {
        previewWatermarkCanvas.addEventListener('pointerdown', (e) => {
            if (!previewPageViewport) return;
            const placement = document.querySelector('input[name="wm-placement-mode"]:checked')?.value || 'single';
            if (placement === 'tiled') return;

            const pt = clientToCanvasCoords(e.clientX, e.clientY);
            const isResizeHandle = lastPreviewBox
                && Math.hypot(pt.x - (lastPreviewBox.handleX + 6), pt.y - (lastPreviewBox.handleY + 6)) <= 18;

            if (placement !== 'custom') {
                if (lastPreviewBox) {
                    customFracX = lastPreviewBox.cx / Math.max(1, previewWatermarkCanvas.width);
                    customFracY = lastPreviewBox.cy / Math.max(1, previewWatermarkCanvas.height);
                }
                setPlacementMode('custom');
            }

            if (isResizeHandle) {
                dragState = {
                    mode: 'resize',
                    startX: pt.x,
                    startY: pt.y,
                    startSize: activeType === 'text'
                        ? parseInt(wmFontSize?.value || '48', 10)
                        : parseInt(wmImageScale?.value || '35', 10),
                };
            } else {
                customFracX = Math.max(0.05, Math.min(0.95, pt.x / Math.max(1, previewWatermarkCanvas.width)));
                customFracY = Math.max(0.05, Math.min(0.95, pt.y / Math.max(1, previewWatermarkCanvas.height)));
                dragState = {
                    mode: 'move',
                    startX: pt.x,
                    startY: pt.y,
                    startFracX: customFracX,
                    startFracY: customFracY,
                };
                updateLivePreview();
            }

            try { previewWatermarkCanvas.setPointerCapture(e.pointerId); } catch (_) {}
        });

        previewWatermarkCanvas.addEventListener('pointermove', (e) => {
            if (!dragState) return;
            const pt = clientToCanvasCoords(e.clientX, e.clientY);
            if (dragState.mode === 'move') {
                const dx = (pt.x - dragState.startX) / Math.max(1, previewWatermarkCanvas.width);
                const dy = (pt.y - dragState.startY) / Math.max(1, previewWatermarkCanvas.height);
                customFracX = Math.max(0.05, Math.min(0.95, dragState.startFracX + dx));
                customFracY = Math.max(0.05, Math.min(0.95, dragState.startFracY + dy));
            } else if (dragState.mode === 'resize') {
                const deltaPx = (pt.x - dragState.startX + pt.y - dragState.startY) * 0.5;
                if (activeType === 'text' && wmFontSize) {
                    const nextPt = Math.max(16, Math.min(120, Math.round(dragState.startSize + deltaPx * 0.4)));
                    wmFontSize.value = String(nextPt);
                    if (wmFontSizeLabel) wmFontSizeLabel.textContent = `${nextPt} px`;
                } else if (activeType === 'image' && wmImageScale) {
                    const nextPct = Math.max(10, Math.min(90, Math.round(dragState.startSize + deltaPx * 0.25)));
                    wmImageScale.value = String(nextPct);
                    if (wmImageScaleLabel) wmImageScaleLabel.textContent = `${nextPct}%`;
                }
            }
            invalidateResult();
            updateLivePreview();
        });

        ['pointerup', 'pointercancel'].forEach((evName) => {
            previewWatermarkCanvas.addEventListener(evName, () => { dragState = null; });
        });
    }

    // ----------------------------------------------------
    // PDF LOADING & MULTI-PAGE PREVIEW RENDER
    // ----------------------------------------------------
    async function renderPreviewPage(pageNum) {
        if (!currentPdfDoc) return;
        previewPageNum = Math.max(1, Math.min(totalPages, pageNum));
        if (previewPageLabel) previewPageLabel.textContent = `Page ${previewPageNum} of ${totalPages}`;
        if (prevPageBtn) prevPageBtn.disabled = previewPageNum <= 1;
        if (nextPageBtn) nextPageBtn.disabled = previewPageNum >= totalPages;

        const page = await currentPdfDoc.getPage(previewPageNum);
        const uprightBase = page.getViewport({ scale: 1.0, rotation: page.rotate || 0 });
        previewPageViewport = uprightBase;

        const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
        const renderScale = dpr;
        const viewport = page.getViewport({ scale: renderScale, rotation: page.rotate || 0 });

        previewPageCanvas.width = Math.max(1, Math.floor(viewport.width));
        previewPageCanvas.height = Math.max(1, Math.floor(viewport.height));
        previewWatermarkCanvas.width = previewPageCanvas.width;
        previewWatermarkCanvas.height = previewPageCanvas.height;

        const ctx = previewPageCanvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, previewPageCanvas.width, previewPageCanvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;

        updateLivePreview();
    }

    if (prevPageBtn) prevPageBtn.addEventListener('click', () => { if (previewPageNum > 1) renderPreviewPage(previewPageNum - 1); });
    if (nextPageBtn) nextPageBtn.addEventListener('click', () => { if (previewPageNum < totalPages) renderPreviewPage(previewPageNum + 1); });

    async function loadPdfFile(file) {
        clearError();
        invalidateResult();
        const seq = ++loadSeq;

        try {
            submitBtn.disabled = true;
            progress.start('Rendering document preview...');

            const nextBuffer = await PDFCore.readFileAsArrayBuffer(file);
            const preview = await PDFRender.loadPreviewDoc(nextBuffer);

            if (seq !== loadSeq) {
                await PDFRender.destroyDoc(preview.pdfDoc);
                return;
            }
            if (currentPdfDoc) {
                await PDFRender.destroyDoc(currentPdfDoc);
                currentPdfDoc = null;
            }

            currentFile = file;
            currentBuffer = nextBuffer;
            currentPdfDoc = preview.pdfDoc;
            totalPages = preview.pageCount;

            fileNameLabel.textContent = file.name;
            fileMetaLabel.textContent = `${PDFCore.formatBytes(file.size)} • ${totalPages} page${totalPages === 1 ? '' : 's'}`;

            await renderPreviewPage(1);

            dropzone.classList.add('hidden');
            workspace.classList.remove('hidden');
            progress.reset();
            submitBtn.disabled = false;
        } catch (err) {
            console.error('File load error:', err);
            showError(PDFCore.formatPdfError ? PDFCore.formatPdfError(err) : 'Unable to open this PDF file.');
            progress.reset();
            submitBtn.disabled = !currentBuffer;
        }
    }

    PDFCore.initDropzone({
        dropzoneEl: dropzone,
        inputEl: fileInput,
        accept: '.pdf,application/pdf',
        acceptExtensions: ['pdf'],
        acceptMimeTypes: ['application/pdf'],
        multiple: false,
        onFilesAdded: (files) => {
            const file = files[0];
            if (file) loadPdfFile(file);
        },
        onError: (errs) => showError(errs.join(' ')),
    });

    if (changeFileBtn) {
        changeFileBtn.addEventListener('click', () => {
            if (fileInput) {
                fileInput.value = '';
                fileInput.click();
            }
        });
    }

    function hexToRgb01(hex) {
        const clean = hex.replace('#', '');
        if (clean.length !== 6) return { r: 0.9, g: 0.2, b: 0.2 };
        return {
            r: parseInt(clean.slice(0, 2), 16) / 255,
            g: parseInt(clean.slice(2, 4), 16) / 255,
            b: parseInt(clean.slice(4, 6), 16) / 255,
        };
    }

    async function prepareFontOnDoc(doc, textStr) {
        const { StandardFonts } = window.PDFLib;
        let finalText = textStr || 'CONFIDENTIAL';
        const hasNonWinAnsi = /[^\x20-\x7E\xA0-\xFF]/.test(finalText);
        let font = null;

        if (hasNonWinAnsi && window.fontkit && typeof doc.registerFontkit === 'function') {
            try {
                doc.registerFontkit(window.fontkit);
                const fontFamilyVal = wmFontFamily?.value || 'HelveticaBold';
                const localFontUrl = fontFamilyVal.includes('Times')
                    ? '/assets/fonts/liberation/LiberationSerif-Regular.ttf'
                    : (fontFamilyVal.includes('Courier')
                        ? '/assets/fonts/liberation/LiberationMono-Bold.ttf'
                        : (fontFamilyVal.includes('Bold')
                            ? '/assets/fonts/liberation/LiberationSans-Bold.ttf'
                            : '/assets/fonts/liberation/LiberationSans-Regular.ttf'));
                const resp = await fetch(localFontUrl);
                if (resp.ok) {
                    const fontBytes = await resp.arrayBuffer();
                    font = await doc.embedFont(fontBytes, { subset: true });
                    // Verify every character encodes cleanly without throwing
                    let encodable = '';
                    for (const ch of finalText) {
                        try {
                            font.widthOfTextAtSize(ch, 12);
                            encodable += ch;
                        } catch (_) {}
                    }
                    finalText = encodable.trim() || 'WATERMARK';
                }
            } catch (_) {
                font = null;
            }
        }

        if (!font) {
            const fontMap = {
                HelveticaBold: StandardFonts.HelveticaBold,
                Helvetica: StandardFonts.Helvetica,
                TimesRoman: StandardFonts.TimesRoman,
                CourierBold: StandardFonts.CourierBold,
            };
            font = await doc.embedFont(fontMap[wmFontFamily?.value] || StandardFonts.HelveticaBold);
            finalText = finalText.replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
            if (!finalText.trim()) finalText = 'WATERMARK';
        }
        return { font, text: finalText };
    }

    async function prepareImageOnDoc(doc) {
        if (uploadedImageMime === 'image/png') {
            return doc.embedPng(uploadedImageBytes);
        }
        if (uploadedImageMime === 'image/jpeg' || uploadedImageMime === 'image/jpg') {
            return doc.embedJpg(uploadedImageBytes);
        }
        if (!uploadedImageElement) {
            throw new Error('Watermark image is still loading. Please try again.');
        }
        const canvas = document.createElement('canvas');
        canvas.width = uploadedImageElement.width;
        canvas.height = uploadedImageElement.height;
        canvas.getContext('2d').drawImage(uploadedImageElement, 0, 0);
        const pngDataUrl = canvas.toDataURL('image/png');
        canvas.width = 0;
        canvas.height = 0;
        return doc.embedPng(pngDataUrl);
    }

    function drawWatermarkPrimitives(targetPage, pageBox, params) {
        const { rgb, degrees } = window.PDFLib;
        const { opacity, rotationDeg, placement, font, text, embeddedImage } = params;
        const vw = pageBox.visualWidth;
        const vh = pageBox.visualHeight;
        const rotationRad = (rotationDeg * Math.PI) / 180;

        if (activeType === 'text' && font) {
            const fontSizePt = parseInt(wmFontSize?.value || '48', 10);
            const textWidth = font.widthOfTextAtSize(text, fontSizePt);
            const textHeight = fontSizePt * 0.78;
            const { r, g, b } = hexToRgb01(wmTextColor?.value || '#ef4444');

            const stampOne = (vcx, vcy) => {
                const pos = PDFRender.visualCenterRectToPdfDraw(vcx, vcy, textWidth, textHeight, rotationDeg, pageBox);
                targetPage.drawText(text, {
                    x: pos.x,
                    y: pos.y,
                    size: fontSizePt,
                    font,
                    color: rgb(r, g, b),
                    opacity,
                    rotate: degrees(pos.rotateDeg),
                });
            };

            if (placement === 'tiled') {
                for (let rIdx = 0; rIdx < 4; rIdx++) {
                    for (let cIdx = 0; cIdx < 3; cIdx++) {
                        stampOne(((cIdx + 0.5) / 3) * vw, ((rIdx + 0.5) / 4) * vh);
                    }
                }
            } else {
                const { cx, cy } = computeBoundedCenter(activeAnchor, vw, vh, textWidth, textHeight, rotationRad, customFracX, customFracY, placement);
                stampOne(cx, cy);
            }
        } else if (activeType === 'image' && embeddedImage) {
            const scalePct = parseInt(wmImageScale?.value || '35', 10) / 100;
            const imgWidth = vw * scalePct;
            const aspect = embeddedImage.width / Math.max(1, embeddedImage.height);
            const imgHeight = imgWidth / aspect;

            const stampImg = (vcx, vcy, w, h) => {
                const pos = PDFRender.visualCenterRectToPdfDraw(vcx, vcy, w, h, rotationDeg, pageBox);
                targetPage.drawImage(embeddedImage, {
                    x: pos.x,
                    y: pos.y,
                    width: w,
                    height: h,
                    opacity,
                    rotate: degrees(pos.rotateDeg),
                });
            };

            if (placement === 'tiled') {
                const tileW = imgWidth * 0.6;
                const tileH = imgHeight * 0.6;
                for (let rIdx = 0; rIdx < 4; rIdx++) {
                    for (let cIdx = 0; cIdx < 3; cIdx++) {
                        stampImg(((cIdx + 0.5) / 3) * vw, ((rIdx + 0.5) / 4) * vh, tileW, tileH);
                    }
                }
            } else {
                const { cx, cy } = computeBoundedCenter(activeAnchor, vw, vh, imgWidth, imgHeight, rotationRad, customFracX, customFracY, placement);
                stampImg(cx, cy, imgWidth, imgHeight);
            }
        }
    }

    async function buildWatermarkedPdf(textOverride, targetPageSet) {
        const { PDFDocument, PDFName, PDFArray, PDFDict, degrees } = window.PDFLib;
        const doc = await PDFDocument.load(currentBuffer.slice(0));
        const pages = doc.getPages();
        const count = pages.length;

        const opacity = parseInt(wmOpacity?.value || '35', 10) / 100;
        const rotationDeg = parseInt(wmRotation?.value || '-45', 10);
        const placement = document.querySelector('input[name="wm-placement-mode"]:checked')?.value || 'single';
        const layerOrder = wmLayerOrder?.value || 'front';

        const rawText = textOverride !== null ? textOverride : (wmTextInput?.value || 'CONFIDENTIAL');

        if (layerOrder === 'front') {
            let fontInfo = { font: null, text: '' };
            let embeddedImage = null;
            if (activeType === 'text') {
                fontInfo = await prepareFontOnDoc(doc, rawText);
            } else {
                embeddedImage = await prepareImageOnDoc(doc);
            }

            for (let i = 0; i < count; i++) {
                if (!targetPageSet.has(i + 1)) continue;
                const page = pages[i];
                const pageBox = PDFRender.getEffectivePageBox(page);
                drawWatermarkPrimitives(page, pageBox, {
                    opacity,
                    rotationDeg,
                    placement,
                    font: fontInfo.font,
                    text: fontInfo.text,
                    embeddedImage,
                });
            }
        } else {
            // Behind Page Content (Underlay) — render into isolated Form XObject and prepend wrapped in q ... Q
            const helperDoc = await PDFDocument.create();
            let fontInfo = { font: null, text: '' };
            let embeddedImage = null;
            if (activeType === 'text') {
                fontInfo = await prepareFontOnDoc(helperDoc, rawText);
            } else {
                embeddedImage = await prepareImageOnDoc(helperDoc);
            }

            for (let i = 0; i < count; i++) {
                if (!targetPageSet.has(i + 1)) continue;
                const page = pages[i];
                const mb = page.getMediaBox();
                const cb = page.getCropBox();
                const rot = page.getRotation()?.angle || 0;
                const pageBox = PDFRender.getEffectivePageBox(page);

                const helperPage = helperDoc.addPage([mb.width, mb.height]);
                helperPage.setMediaBox(mb.x, mb.y, mb.width, mb.height);
                helperPage.setCropBox(cb.x, cb.y, cb.width, cb.height);
                helperPage.setRotation(degrees(rot));

                drawWatermarkPrimitives(helperPage, pageBox, {
                    opacity,
                    rotationDeg,
                    placement,
                    font: fontInfo.font,
                    text: fontInfo.text,
                    embeddedImage,
                });

                const embeddedWm = await doc.embedPage(helperPage);
                embeddedWm.embed();

                let res = doc.context.lookup(page.node.get(PDFName.of('Resources')));
                if (!(res instanceof PDFDict)) {
                    res = doc.context.obj({});
                    page.node.set(PDFName.of('Resources'), res);
                }
                let xobjDict = doc.context.lookup(res.get(PDFName.of('XObject')));
                if (!(xobjDict instanceof PDFDict)) {
                    xobjDict = doc.context.obj({});
                    res.set(PDFName.of('XObject'), xobjDict);
                }
                let xobjKey = `WmBg_${i + 1}`;
                let n = 1;
                while (xobjDict.has(PDFName.of(xobjKey))) {
                    xobjKey = `WmBg_${i + 1}_${++n}`;
                }
                xobjDict.set(PDFName.of(xobjKey), embeddedWm.ref);

                const underlayStream = doc.context.register(
                    doc.context.flateStream(`q\n1 0 0 1 ${cb.x} ${cb.y} cm\n/${xobjKey} Do\nQ\n`)
                );

                // Wrap both single-stream and array /Contents cleanly without mutating graphics state
                const rawContents = page.node.get(PDFName.of('Contents'));
                let nextContents;
                if (!rawContents) {
                    nextContents = doc.context.obj([underlayStream]);
                } else {
                    const looked = doc.context.lookup(rawContents);
                    if (looked instanceof PDFArray) {
                        nextContents = doc.context.obj([underlayStream, ...looked.asArray()]);
                    } else {
                        nextContents = doc.context.obj([underlayStream, rawContents]);
                    }
                }
                page.node.set(PDFName.of('Contents'), nextContents);
            }
        }

        return doc.save({ useObjectStreams: true });
    }

    // ----------------------------------------------------
    // APPLY WATERMARK & EXPORT
    // ----------------------------------------------------
    if (submitBtn) {
        submitBtn.addEventListener('click', async () => {
            if (!currentBuffer || !currentFile) {
                showError('Please select a PDF document first.');
                return;
            }
            if (activeType === 'image' && !uploadedImageBytes) {
                showError('Please upload a PNG, JPG, or WebP watermark image.');
                return;
            }

            const targetMode = document.querySelector('input[name="wm-page-target"]:checked')?.value || 'all';
            let targetPageSet = new Set();
            if (targetMode === 'all') {
                for (let p = 1; p <= totalPages; p++) targetPageSet.add(p);
            } else {
                const parsed = PDFRender.parsePageRanges(pageRangesInput?.value || '', totalPages);
                if (!parsed.valid || parsed.flatPages.length === 0) {
                    showError(parsed.error || 'Please specify valid page ranges.');
                    return;
                }
                targetPageSet = new Set(parsed.flatPages);
            }

            const isBatch = activeType === 'text' && Boolean(batchToggle?.checked);
            const batchLines = isBatch
                ? (batchTextarea?.value || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
                : [];
            if (isBatch && batchLines.length === 0) {
                showError('Enter at least one line in Multi-Version Batch Text.');
                return;
            }

            clearError();
            if (resultView) resultView.classList.add('hidden');

            try {
                submitBtn.disabled = true;
                submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
                progress.start('Preparing watermark...');

                const base = (currentFile.name.replace(/\.pdf$/i, '') || 'document');

                if (!isBatch || batchLines.length === 1) {
                    progress.update(45, 'Stamping watermark onto pages...');
                    const pdfBytes = await buildWatermarkedPdf(isBatch ? batchLines[0] : null, targetPageSet);
                    outputPayload = new Blob([pdfBytes], { type: 'application/pdf' });
                    outputFilename = `${base}-watermarked.pdf`;
                    outputMime = 'application/pdf';
                    if (downloadBtn) {
                        const span = downloadBtn.querySelector('span');
                        if (span) span.textContent = 'Download Watermarked PDF';
                    }
                    if (resultSummary) {
                        resultSummary.textContent = `Applied watermark across ${targetPageSet.size} page(s) (${PDFCore.formatBytes(outputPayload.size)}).`;
                    }
                } else {
                    const zip = new window.JSZip();
                    const usedNames = new Set();
                    for (let i = 0; i < batchLines.length; i++) {
                        progress.update(15 + Math.round((i / batchLines.length) * 75), `Generating variant ${i + 1} of ${batchLines.length}...`);
                        const pdfBytes = await buildWatermarkedPdf(batchLines[i], targetPageSet);
                        const slug = batchLines[i].replace(/[^\w.\-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32) || `copy-${i + 1}`;
                        let entryName = `${base}-${slug}.pdf`;
                        let suffix = 2;
                        while (usedNames.has(entryName.toLowerCase())) {
                            entryName = `${base}-${slug}-${suffix++}.pdf`;
                        }
                        usedNames.add(entryName.toLowerCase());
                        zip.file(entryName, pdfBytes);
                    }
                    progress.update(93, 'Compressing batch ZIP archive...');
                    outputPayload = await zip.generateAsync({ type: 'blob' });
                    outputFilename = `${base}-watermarked-batch.zip`;
                    outputMime = 'application/zip';
                    if (downloadBtn) {
                        const span = downloadBtn.querySelector('span');
                        if (span) span.textContent = `Download Batch ZIP (${batchLines.length} PDFs)`;
                    }
                    if (resultSummary) {
                        resultSummary.textContent = `Generated ${batchLines.length} individually stamped PDFs in "${outputFilename}" (${PDFCore.formatBytes(outputPayload.size)}).`;
                    }
                }

                progress.complete('Watermark applied successfully!');
                if (resultView) {
                    resultView.classList.remove('hidden');
                    resultView.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            } catch (err) {
                console.error('Watermark error:', err);
                showError(err.message || 'An error occurred while stamping the watermark.');
                progress.reset();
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
        resetBtn.addEventListener('click', async () => {
            ++loadSeq;
            currentFile = null;
            currentBuffer = null;
            outputPayload = null;
            uploadedImageElement = null;
            uploadedImageBytes = null;
            uploadedImageMime = null;
            previewPageViewport = null;
            previewPageNum = 1;
            totalPages = 0;

            if (currentPdfDoc) {
                await PDFRender.destroyDoc(currentPdfDoc);
                currentPdfDoc = null;
            }

            if (fileInput) fileInput.value = '';
            if (wmImageInput) wmImageInput.value = '';
            if (wmTextInput) wmTextInput.value = 'CONFIDENTIAL';
            if (wmFontFamily) wmFontFamily.value = 'HelveticaBold';
            if (wmFontSize) { wmFontSize.value = '48'; if (wmFontSizeLabel) wmFontSizeLabel.textContent = '48 px'; }
            if (wmImageScale) { wmImageScale.value = '35'; if (wmImageScaleLabel) wmImageScaleLabel.textContent = '35%'; }
            if (wmTextColor) wmTextColor.value = '#ef4444';
            if (wmTextColorHex) wmTextColorHex.value = '#ef4444';
            if (wmOpacity) { wmOpacity.value = '35'; if (wmOpacityLabel) wmOpacityLabel.textContent = '35%'; }
            if (wmRotation) { wmRotation.value = '-45'; if (wmRotationLabel) wmRotationLabel.textContent = '-45°'; }
            if (wmLayerOrder) wmLayerOrder.value = 'front';
            if (batchToggle) batchToggle.checked = false;
            if (batchContainer) batchContainer.classList.add('hidden');

            customFracX = 0.5;
            customFracY = 0.5;
            setActiveAnchorUI('center');
            setPlacementMode('single');
            if (pageRangesInput) pageRangesInput.value = '';
            const allRadio = document.querySelector('input[name="wm-page-target"][value="all"]');
            if (allRadio) allRadio.checked = true;
            if (customRangeContainer) customRangeContainer.classList.add('hidden');
            typeTabs[0]?.click();

            clearError();
            progress.reset();
            if (resultView) resultView.classList.add('hidden');
            if (workspace) workspace.classList.add('hidden');
            if (dropzone) dropzone.classList.remove('hidden');
        });
    }

    window.addEventListener('pagehide', () => {
        if (currentPdfDoc) {
            PDFRender.destroyDoc(currentPdfDoc);
            currentPdfDoc = null;
        }
    });
})();
