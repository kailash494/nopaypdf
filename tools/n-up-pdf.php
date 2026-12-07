<?php
declare(strict_types=1);

/**
 * NoPayPDF - N-up PDF Tool
 * Impose multiple PDF pages (2, 4, 6, 9, or 16) onto each sheet with custom
 * paper size, orientation, margins, gutters, cell ordering, and hairline borders.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('n-up-pdf');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Upload Your PDF Document',
        'desc' => 'Drop a PDF to inspect its pages and configure your multi-page sheet imposition grid.',
    ],
    [
        'title' => 'Choose Grid, Paper Size & Margins',
        'desc' => 'Select 2, 4, 6, 9, or 16 pages per sheet, set Horizontal or Vertical ordering, and preview Sheet 1 live.',
    ],
    [
        'title' => 'Create & Download Imposed PDF',
        'desc' => 'Generate a crisp vector N-up PDF sheet document directly in your browser with zero server uploads.',
    ],
];

$faqs = [
    [
        'q' => 'What grids does N-up PDF support?',
        'a' => 'You can arrange 2, 4, 6, 9, or 16 source pages per output sheet across A4, Letter, Legal, or A3 paper sizes in Portrait, Landscape, or Automatic best-fit orientation.',
    ],
    [
        'q' => 'Does N-up imposition preserve sharp vector text and graphics?',
        'a' => 'Yes. Each source page is embedded cleanly as a vector PDF Form XObject rather than rasterized, so fonts, lines, and curves remain crisp at any zoom level.',
    ],
    [
        'q' => 'What is the difference between Horizontal and Vertical ordering?',
        'a' => 'Horizontal ordering fills rows left-to-right then top-to-bottom. Vertical ordering fills columns top-to-bottom first, ideal for multi-column handouts or folded sheets.',
    ],
    [
        'q' => 'Can I add page numbers or crop margins before imposing?',
        'a' => 'Yes. Use <a href="/crop-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Crop PDF</a> or <a href="/resize-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Resize PDF &amp; Margins</a> beforehand, or reorder pages in <a href="/organize-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Organize PDF</a>.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/n-up-pdf/',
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
        <div id="nup-dropzone" class="relative border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-3xl p-8 sm:p-12 text-center transition-all cursor-pointer shadow-xs hover:shadow-md group">
            <label for="nup-file-input" class="sr-only">Choose PDF for N-up sheet imposition</label>
            <input type="file" id="nup-file-input" name="nup_file" class="hidden" accept=".pdf,application/pdf">
            <div class="flex flex-col items-center justify-center space-y-4">
                <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform shadow-xs">
                    <i data-lucide="grid-2x2" class="w-8 h-8"></i>
                </div>
                <div>
                    <h2 class="text-base sm:text-lg font-bold text-slate-900">Choose a PDF for N-up Layout</h2>
                    <p class="text-xs sm:text-sm text-slate-500 mt-1">
                        Drag and drop your PDF here, or <span class="text-blue-600 font-semibold underline">browse files</span>
                    </p>
                </div>
            </div>
        </div>

        <!-- Active Workspace -->
        <div id="nup-workspace" class="hidden space-y-6">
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
                    <!-- Pages Per Sheet & Order Card -->
                    <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
                        <div>
                            <span class="block text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">Pages Per Sheet</span>
                            <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                                <label for="nup-grid-2" class="flex items-center gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-400 cursor-pointer font-semibold text-slate-800">
                                    <input type="radio" id="nup-grid-2" name="nup-per-sheet" value="2" class="accent-blue-600">
                                    <span>2-up</span>
                                </label>
                                <label for="nup-grid-4" class="flex items-center gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-400 cursor-pointer font-semibold text-slate-800">
                                    <input type="radio" id="nup-grid-4" name="nup-per-sheet" value="4" checked class="accent-blue-600">
                                    <span>4-up</span>
                                </label>
                                <label for="nup-grid-6" class="flex items-center gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-400 cursor-pointer font-semibold text-slate-800">
                                    <input type="radio" id="nup-grid-6" name="nup-per-sheet" value="6" class="accent-blue-600">
                                    <span>6-up</span>
                                </label>
                                <label for="nup-grid-9" class="flex items-center gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-400 cursor-pointer font-semibold text-slate-800">
                                    <input type="radio" id="nup-grid-9" name="nup-per-sheet" value="9" class="accent-blue-600">
                                    <span>9-up</span>
                                </label>
                                <label for="nup-grid-16" class="flex items-center gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-400 cursor-pointer font-semibold text-slate-800">
                                    <input type="radio" id="nup-grid-16" name="nup-per-sheet" value="16" class="accent-blue-600">
                                    <span>16-up</span>
                                </label>
                            </div>
                        </div>

                        <div class="pt-3 border-t border-slate-100 space-y-2 text-xs">
                            <span class="block font-semibold text-slate-700">Reading &amp; Placement Order</span>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <label for="nup-order-horizontal" class="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-blue-300 cursor-pointer font-medium text-slate-800">
                                    <input type="radio" id="nup-order-horizontal" name="nup-order" value="horizontal" checked class="accent-blue-600">
                                    <span>Horizontal (Left to Right)</span>
                                </label>
                                <label for="nup-order-vertical" class="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-blue-300 cursor-pointer font-medium text-slate-800">
                                    <input type="radio" id="nup-order-vertical" name="nup-order" value="vertical" class="accent-blue-600">
                                    <span>Vertical (Top to Bottom)</span>
                                </label>
                            </div>
                        </div>
                    </div>

                    <!-- Sheet Size, Spacing & Options Card -->
                    <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <div>
                                <label for="nup-sheet-size" class="block font-semibold text-slate-700 mb-1">Sheet Paper Size</label>
                                <select id="nup-sheet-size" name="nup_sheet_size" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                                    <option value="A4" selected>A4 (210 &times; 297 mm)</option>
                                    <option value="Letter">US Letter (8.5 &times; 11 in)</option>
                                    <option value="Legal">US Legal (8.5 &times; 14 in)</option>
                                    <option value="A3">A3 (297 &times; 420 mm)</option>
                                </select>
                            </div>
                            <div>
                                <label for="nup-orientation" class="block font-semibold text-slate-700 mb-1">Sheet Orientation</label>
                                <select id="nup-orientation" name="nup_orientation" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                                    <option value="auto" selected>Auto (Best Fit for Grid)</option>
                                    <option value="portrait">Portrait</option>
                                    <option value="landscape">Landscape</option>
                                </select>
                            </div>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                            <div>
                                <label for="nup-margin" class="block font-semibold text-slate-700 mb-1">Outer Margin (pt)</label>
                                <input type="number" id="nup-margin" name="nup_margin" min="0" max="72" value="24" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold">
                            </div>
                            <div>
                                <label for="nup-gutter" class="block font-semibold text-slate-700 mb-1">Cell Gutter (pt)</label>
                                <input type="number" id="nup-gutter" name="nup_gutter" min="0" max="48" value="12" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold">
                            </div>
                            <div>
                                <label for="nup-output-name" class="block font-semibold text-slate-700 mb-1">Output Filename</label>
                                <input type="text" id="nup-output-name" name="nup_output_name" placeholder="document-nup.pdf" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                            </div>
                        </div>

                        <label for="nup-draw-borders" class="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-blue-300 cursor-pointer text-xs">
                            <input type="checkbox" id="nup-draw-borders" name="nup_draw_borders" class="mt-0.5 w-4 h-4 rounded accent-blue-600">
                            <span>
                                <strong class="block font-semibold text-slate-800">Draw Thin Cell Borders</strong>
                                <span class="text-slate-500">Add a subtle hairline border around each imposed page slot for handout readability.</span>
                            </span>
                        </label>

                        <button type="button" id="nup-submit-btn" class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer">
                            <i data-lucide="grid-2x2" class="w-4 h-4"></i>
                            <span>Create N-up PDF</span>
                        </button>
                        <div id="nup-progress-container"></div>
                    </div>
                </div>

                <!-- Preview Column (5 cols) -->
                <div class="lg:col-span-5 space-y-4">
                    <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="text-xs font-bold text-slate-900 uppercase tracking-wider">Sheet 1 Live Preview</span>
                            <span id="nup-sheet-summary" class="text-[11px] font-semibold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg tabular-nums">4-up &bull; 1 sheet</span>
                        </div>
                        <div class="relative w-full bg-slate-100 rounded-xl overflow-hidden flex items-center justify-center p-4 border border-slate-200 min-h-[380px]">
                            <canvas id="nup-preview-canvas" class="block max-w-full h-auto bg-white shadow-md rounded"></canvas>
                        </div>
                        <p class="text-[11px] text-slate-500">
                            Live sheet mockup shows page slot order, margins, gutters, and border style on Output Sheet 1.
                        </p>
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
                    <h3 class="text-xl font-bold text-emerald-950">N-up PDF Created!</h3>
                    <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
                </div>
                <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button type="button" id="download-nup-btn" class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer">
                        <i data-lucide="download" class="w-4 h-4"></i>
                        <span>Download N-up PDF</span>
                    </button>
                    <button type="button" id="nup-reset-btn" class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer">
                        Impose Another PDF
                    </button>
                </div>
            </div>
        </div>
    </div>
</section>

<?php render_tool_seo_sections($howToSteps, $faqs, 'n-up-pdf'); ?>

<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/n-up-pdf.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
