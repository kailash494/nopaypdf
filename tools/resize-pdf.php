<?php
declare(strict_types=1);

/**
 * NoPayPDF - Resize PDF & Margins Tool
 * Resize PDF pages to standard or custom dimensions (Scale to fit or Center)
 * or add extra white margin padding (pt, mm, in) entirely client-side.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('resize-pdf');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Upload Your PDF File',
        'desc' => 'Select a PDF document to inspect each page’s exact width, height, and proportions in real time.',
    ],
    [
        'title' => 'Resize Paper Size or Add Margins',
        'desc' => 'Switch between Resize Page Size (A4, Letter, Legal, A3, A5, Custom) and Add Page Margins in pt, mm, or inches.',
    ],
    [
        'title' => 'Download Updated PDF',
        'desc' => 'Apply vector page resizing across All, Odd, Even, or custom page ranges with crisp zero-loss rendering.',
    ],
];

$faqs = [
    [
        'q' => 'What is the difference between "Scale to Fit" and "Center Without Scaling"?',
        'a' => 'Scale to Fit proportionally enlarges or shrinks your page artwork to fill the new sheet cleanly. Center Without Scaling preserves your original content at 100% actual size centered on the larger or smaller canvas.',
    ],
    [
        'q' => 'Can I add extra blank margins for binding or printer bleed?',
        'a' => 'Yes. Switch to Add Page Margins mode to expand your page canvas outward by independent Top, Right, Bottom, and Left padding in points (pt), millimeters (mm), or inches (in).',
    ],
    [
        'q' => 'Does resizing work properly on landscape or rotated PDF pages?',
        'a' => 'Yes. Our vector embedder reads each page’s effective CropBox and /Rotate metadata automatically so output dimensions and centering always match visual orientation.',
    ],
    [
        'q' => 'Need to trim off unwanted edges or combine multiple pages per sheet?',
        'a' => 'Try <a href="/crop-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Crop PDF</a> to trim excess margins or <a href="/n-up-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">N-up PDF</a> to impose 2 to 16 pages per sheet.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/resize-pdf/',
    'tool' => $tool,
    'faqs' => $faqs,
];

require_once __DIR__ . '/../includes/header.php';
?>

<?php render_tool_hero($tool); ?>

<section class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
    <div class="space-y-6">
        <!-- Error Alert -->
        <div id="error-alert" role="alert" class="hidden bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 flex items-start gap-3">
            <i data-lucide="alert-circle" class="w-5 h-5 text-rose-600 shrink-0 mt-0.5"></i>
            <div class="flex-1 text-xs sm:text-sm" id="error-message"></div>
            <button type="button" id="error-dismiss-btn" aria-label="Dismiss error" class="text-rose-400 hover:text-rose-700 cursor-pointer">
                <i data-lucide="x" class="w-4 h-4"></i>
            </button>
        </div>

        <!-- Dropzone -->
        <div id="resize-dropzone" class="relative border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-3xl p-8 sm:p-12 text-center transition-all cursor-pointer shadow-xs hover:shadow-md group">
            <label for="resize-file-input" class="sr-only">Choose PDF to resize pages or add margins</label>
            <input type="file" id="resize-file-input" name="resize_file" class="hidden" accept=".pdf,application/pdf">
            <div class="flex flex-col items-center justify-center space-y-4">
                <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform shadow-xs">
                    <i data-lucide="maximize-2" class="w-8 h-8"></i>
                </div>
                <div>
                    <h2 class="text-base sm:text-lg font-bold text-slate-900">Choose a PDF to Resize or Add Margins</h2>
                    <p class="text-xs sm:text-sm text-slate-500 mt-1">
                        Drag and drop your PDF here, or <span class="text-blue-600 font-semibold underline">browse files</span>
                    </p>
                </div>
            </div>
        </div>

        <!-- Active Workspace -->
        <div id="resize-workspace" class="hidden space-y-6">
            <!-- File Summary Header -->
            <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div class="flex items-center gap-3.5 min-w-0">
                    <div class="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                        <i data-lucide="file-text" class="w-6 h-6"></i>
                    </div>
                    <div class="min-w-0">
                        <h3 id="file-name-label" class="text-sm font-bold text-slate-900 truncate">document.pdf</h3>
                        <p id="file-meta-label" class="text-xs text-slate-500 mt-0.5">0 KB &bull; 0 pages</p>
                    </div>
                </div>
                <button type="button" id="change-file-btn" class="px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer self-end sm:self-auto">
                    Change File
                </button>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <!-- Controls Column (7 cols) -->
                <div class="lg:col-span-7 space-y-5">
                    <!-- Operation Mode Selector -->
                    <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                        <span class="block text-xs font-bold text-slate-900 uppercase tracking-wider">Resize Operation Mode</span>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <label for="resize-mode-size" class="flex items-start gap-2.5 p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-400 cursor-pointer">
                                <input type="radio" id="resize-mode-size" name="resize-mode" value="resize" checked class="mt-0.5 accent-blue-600">
                                <span>
                                    <strong class="block font-bold text-slate-900">Resize Page Size</strong>
                                    <span class="text-slate-500">Change to A4, Letter, Legal, A3, A5, or Custom dimensions.</span>
                                </span>
                            </label>
                            <label for="resize-mode-margins" class="flex items-start gap-2.5 p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-400 cursor-pointer">
                                <input type="radio" id="resize-mode-margins" name="resize-mode" value="margins" class="mt-0.5 accent-blue-600">
                                <span>
                                    <strong class="block font-bold text-slate-900">Add Page Margins</strong>
                                    <span class="text-slate-500">Pad Top, Right, Bottom, and Left white space around pages.</span>
                                </span>
                            </label>
                        </div>

                        <!-- Resize Page Size Panel -->
                        <div id="resize-size-panel" class="space-y-4 pt-3 border-t border-slate-100">
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                                <div>
                                    <label for="resize-preset" class="block font-semibold text-slate-700 mb-1">Paper Preset</label>
                                    <select id="resize-preset" name="resize_preset" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                                        <option value="A4" selected>A4 (210 &times; 297 mm)</option>
                                        <option value="Letter">US Letter (8.5 &times; 11 in)</option>
                                        <option value="Legal">US Legal (8.5 &times; 14 in)</option>
                                        <option value="A3">A3 (297 &times; 420 mm)</option>
                                        <option value="A5">A5 (148 &times; 210 mm)</option>
                                        <option value="Custom">Custom Dimensions</option>
                                    </select>
                                </div>
                                <div>
                                    <label for="resize-unit" class="block font-semibold text-slate-700 mb-1">Units</label>
                                    <select id="resize-unit" name="resize_unit" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                                        <option value="pt" selected>Points (pt)</option>
                                        <option value="mm">Millimeters (mm)</option>
                                        <option value="in">Inches (in)</option>
                                    </select>
                                </div>
                                <div>
                                    <label for="resize-orientation" class="block font-semibold text-slate-700 mb-1">Orientation</label>
                                    <select id="resize-orientation" name="resize_orientation" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                                        <option value="auto" selected>Match Source Page</option>
                                        <option value="portrait">Force Portrait</option>
                                        <option value="landscape">Force Landscape</option>
                                    </select>
                                </div>
                            </div>

                            <div class="grid grid-cols-2 gap-3 text-xs">
                                <div>
                                    <label for="resize-custom-w" class="block font-semibold text-slate-700 mb-1">Width (<span class="resize-unit-label">pt</span>)</label>
                                    <input type="number" id="resize-custom-w" name="resize_custom_w" min="36" step="0.1" value="595.3" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold">
                                </div>
                                <div>
                                    <label for="resize-custom-h" class="block font-semibold text-slate-700 mb-1">Height (<span class="resize-unit-label">pt</span>)</label>
                                    <input type="number" id="resize-custom-h" name="resize_custom_h" min="36" step="0.1" value="841.9" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold">
                                </div>
                            </div>

                            <div class="space-y-2 text-xs">
                                <span class="block font-semibold text-slate-700">Content Placement</span>
                                <div class="flex flex-wrap items-center gap-4 font-medium text-slate-700">
                                    <label for="resize-fit-scale" class="flex items-center gap-1.5 cursor-pointer">
                                        <input type="radio" id="resize-fit-scale" name="resize-fit" value="fit" checked class="accent-blue-600">
                                        <span>Scale Content to Fit</span>
                                    </label>
                                    <label for="resize-fit-center" class="flex items-center gap-1.5 cursor-pointer">
                                        <input type="radio" id="resize-fit-center" name="resize-fit" value="center" class="accent-blue-600">
                                        <span>Center Without Scaling</span>
                                    </label>
                                </div>
                            </div>
                        </div>

                        <!-- Add Margins Panel -->
                        <div id="resize-margins-panel" class="hidden space-y-4 pt-3 border-t border-slate-100">
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs items-end">
                                <div>
                                    <label for="margins-unit" class="block font-semibold text-slate-700 mb-1">Margin Unit</label>
                                    <select id="margins-unit" name="margins_unit" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                                        <option value="pt" selected>Points (pt)</option>
                                        <option value="mm">Millimeters (mm)</option>
                                        <option value="in">Inches (in)</option>
                                    </select>
                                </div>
                                <label for="margins-link" class="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer font-semibold text-slate-700">
                                    <input type="checkbox" id="margins-link" name="margins_link" class="w-4 h-4 rounded accent-blue-600">
                                    <span>Apply Uniform Margin to All Sides</span>
                                </label>
                            </div>

                            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                                <div>
                                    <label for="margin-top" class="block font-semibold text-slate-700 mb-1">Top (<span class="margins-unit-label">pt</span>)</label>
                                    <input type="number" id="margin-top" name="margin_top" min="0" step="0.5" value="36" class="margin-side-input w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold">
                                </div>
                                <div>
                                    <label for="margin-right" class="block font-semibold text-slate-700 mb-1">Right (<span class="margins-unit-label">pt</span>)</label>
                                    <input type="number" id="margin-right" name="margin_right" min="0" step="0.5" value="36" class="margin-side-input w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold">
                                </div>
                                <div>
                                    <label for="margin-bottom" class="block font-semibold text-slate-700 mb-1">Bottom (<span class="margins-unit-label">pt</span>)</label>
                                    <input type="number" id="margin-bottom" name="margin_bottom" min="0" step="0.5" value="36" class="margin-side-input w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold">
                                </div>
                                <div>
                                    <label for="margin-left" class="block font-semibold text-slate-700 mb-1">Left (<span class="margins-unit-label">pt</span>)</label>
                                    <input type="number" id="margin-left" name="margin_left" min="0" step="0.5" value="36" class="margin-side-input w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold">
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- Scope & Export Card -->
                    <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                        <div class="space-y-2 text-xs">
                            <span class="block font-semibold text-slate-700">Apply To Pages:</span>
                            <div class="flex flex-wrap items-center gap-4 font-medium text-slate-700">
                                <label for="resize-scope-all" class="flex items-center gap-1.5 cursor-pointer">
                                    <input type="radio" id="resize-scope-all" name="resize-scope" value="all" checked class="accent-blue-600">
                                    <span>All Pages</span>
                                </label>
                                <label for="resize-scope-odd" class="flex items-center gap-1.5 cursor-pointer">
                                    <input type="radio" id="resize-scope-odd" name="resize-scope" value="odd" class="accent-blue-600">
                                    <span>Odd Only</span>
                                </label>
                                <label for="resize-scope-even" class="flex items-center gap-1.5 cursor-pointer">
                                    <input type="radio" id="resize-scope-even" name="resize-scope" value="even" class="accent-blue-600">
                                    <span>Even Only</span>
                                </label>
                                <label for="resize-scope-custom" class="flex items-center gap-1.5 cursor-pointer">
                                    <input type="radio" id="resize-scope-custom" name="resize-scope" value="custom" class="accent-blue-600">
                                    <span>Custom Range</span>
                                </label>
                            </div>
                            <input type="text" id="resize-custom-range" name="resize_custom_range" aria-label="Custom page range to resize" placeholder="e.g. 1-4, 7" class="hidden w-full max-w-xs px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl">
                        </div>

                        <button type="button" id="resize-submit-btn" class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer">
                            <i data-lucide="maximize-2" class="w-4 h-4"></i>
                            <span>Resize &amp; Export PDF</span>
                        </button>
                        <div id="resize-progress-container"></div>
                    </div>
                </div>

                <!-- Live Dimension Preview Column (5 cols) -->
                <div class="lg:col-span-5 space-y-4">
                    <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="text-xs font-bold text-slate-900 uppercase tracking-wider">Before / After Preview</span>
                            <div class="flex items-center gap-1.5 text-xs">
                                <button type="button" id="resize-prev-btn" aria-label="Previous preview page" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer">&lsaquo; Prev</button>
                                <span id="resize-page-label" class="font-semibold text-slate-700 px-1.5 tabular-nums">Page 1 of 1</span>
                                <button type="button" id="resize-next-btn" aria-label="Next preview page" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer">Next &rsaquo;</button>
                            </div>
                        </div>

                        <div id="resize-dims-badge" class="text-[11px] font-mono bg-blue-50 text-blue-800 border border-blue-100 rounded-xl px-3 py-2 text-center">
                            Before: -- &rarr; After: --
                        </div>

                        <div class="relative w-full bg-slate-100 rounded-xl overflow-hidden flex items-center justify-center p-4 border border-slate-200 min-h-[360px]">
                            <canvas id="resize-preview-canvas" class="block max-w-full h-auto bg-white shadow-md rounded"></canvas>
                        </div>
                    </div>
                </div>
            </div>

            <?php render_ad_slot('in-tool'); ?>

            <!-- Result View -->
            <div id="result-view" class="hidden bg-emerald-50 border border-emerald-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
                <div class="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                    <i data-lucide="check-circle" class="w-8 h-8"></i>
                </div>
                <div>
                    <h3 class="text-xl font-bold text-emerald-950">PDF Resized Successfully!</h3>
                    <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
                </div>
                <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button type="button" id="download-resize-btn" class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer">
                        <i data-lucide="download" class="w-4 h-4"></i>
                        <span>Download Resized PDF</span>
                    </button>
                    <button type="button" id="resize-reset-btn" class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer">
                        Resize Another PDF
                    </button>
                </div>
            </div>
        </div>
    </div>
</section>

<?php render_tool_seo_sections($howToSteps, $faqs, 'resize-pdf'); ?>

<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/resize-pdf.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
