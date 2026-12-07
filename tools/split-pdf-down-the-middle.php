<?php
declare(strict_types=1);

/**
 * NoPayPDF - Split PDF in Half / Booklet Cutter
 * Interactive cut-line preview with pure vector setCropBox/setMediaBox halving,
 * booklet saddle-stitch repagination, and Right-to-Left (RTL) support.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('split-pdf-down-the-middle');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Upload Two-Up Spreads or Booklet Scans',
        'desc' => 'Select a PDF containing 2-page landscape spreads, double-page scans, or booklet sheets.',
    ],
    [
        'title' => 'Position the Visual Split Line',
        'desc' => 'Drag the dashed split line across Page 1 (or keep centered at 50%), pick Vertical/Horizontal, and enable Booklet Repagination if needed.',
    ],
    [
        'title' => 'Split Losslessly in Vector Quality',
        'desc' => 'Click Split Pages in Half to cut every spread cleanly into sharp vector pages without rasterization.',
    ],
];

$faqs = [
    [
        'q' => 'Does splitting pages down the middle keep text selectable and crisp?',
        'a' => 'Yes. Each spread is cloned and trimmed using clean PDF CropBox/MediaBox coordinates without converting pages into pixels.',
    ],
    [
        'q' => 'What does "Repaginate from Booklet Scan" do?',
        'a' => 'Folded saddle-stitch booklets place pages in imposition pairs (e.g., [Page 8 | Page 1], then [Page 2 | Page 7]). Enabling Booklet Repagination automatically reassembles cut halves into sequential 1-2-3-4 reading order.',
    ],
    [
        'q' => 'Does this tool handle Right-to-Left (RTL) books or manga?',
        'a' => 'Yes. Check Right-to-Left (RTL) reading order so right-hand halves precede left-hand halves (and booklet ordering flips accordingly).',
    ],
    [
        'q' => 'Can I split asymmetrically shifted off-center scans?',
        'a' => 'Yes. Simply drag the live preview split handle anywhere between 15% and 85% across the page.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/split-pdf-down-the-middle/',
    'tool' => $tool,
    'faqs' => $faqs,
];

require_once __DIR__ . '/../includes/header.php';
?>

<!-- Tool Hero Header -->
<?php render_tool_hero($tool); ?>

<!-- Interactive Tool Workspace -->
<section class="py-10 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto">
    <!-- Error Alert -->
    <div id="error-alert" role="alert" class="hidden mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-3">
        <i data-lucide="alert-circle" class="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5"></i>
        <div class="flex-grow" id="error-message"></div>
        <button type="button" id="error-dismiss-btn" aria-label="Dismiss error" class="p-1 text-red-400 hover:text-red-700 cursor-pointer">
            <i data-lucide="x" class="w-4 h-4"></i>
        </button>
    </div>

    <!-- Dropzone View -->
    <div id="dropzone-view" class="w-full">
        <div id="split-mid-dropzone" class="dropzone-container border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-3xl p-10 sm:p-14 text-center bg-white cursor-pointer shadow-xs transition-all flex flex-col items-center justify-center">
            <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                <i data-lucide="columns-2" class="w-8 h-8"></i>
            </div>
            <h2 class="text-xl sm:text-2xl font-bold text-slate-900">Choose a PDF to Split Down the Middle</h2>
            <p class="text-xs sm:text-sm text-slate-500 mt-2 max-w-md">
                Divide two-page spreads vertically or horizontally with an interactive cut-line preview and booklet scan repagination.
            </p>
            <button type="button" class="mt-6 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-sm transition-colors pointer-events-none">
                Select PDF File
            </button>
            <label for="split-mid-file-input" class="sr-only">Choose PDF file to split in half</label>
            <input type="file" id="split-mid-file-input" name="split_mid_file" class="hidden" accept=".pdf,application/pdf">
        </div>
    </div>

    <!-- Workspace View -->
    <div id="workspace-view" class="hidden space-y-6">
        <!-- Document Bar -->
        <div class="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div class="flex items-center gap-3 overflow-hidden">
                <div class="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <i data-lucide="columns-2" class="w-5 h-5"></i>
                </div>
                <div class="min-w-0">
                    <h3 id="doc-name" class="text-sm font-bold text-slate-900 truncate">document.pdf</h3>
                    <p class="text-xs text-slate-500 mt-0.5">
                        <span id="doc-size">0 KB</span> &bull; <span id="doc-page-count">0</span> spreads &bull;
                        <span id="doc-dims-label" class="font-medium text-slate-700">0 &times; 0 pt</span>
                    </p>
                </div>
            </div>

            <button type="button" id="change-file-btn" class="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer">
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                <span>Change File</span>
            </button>
        </div>

        <!-- Two-Column Workspace: Preview + Controls -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <!-- Live Split-Line Preview Column (7 cols) -->
            <div class="lg:col-span-7 bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-3">
                <div class="flex items-center justify-between text-xs">
                    <span class="font-bold text-slate-900 flex items-center gap-1.5">
                        <i data-lucide="eye" class="w-4 h-4 text-blue-600"></i>
                        <span>Page 1 Split Line Preview</span>
                    </span>
                    <span id="split-preview-badge" class="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold">Drag line or use slider</span>
                </div>

                <div class="bg-slate-100 rounded-2xl p-4 min-h-[320px] flex items-center justify-center border border-slate-200 overflow-hidden">
                    <div id="split-mid-stage" class="relative inline-block shadow-md bg-white select-none touch-none">
                        <canvas id="split-mid-canvas" class="block max-w-full h-auto"></canvas>
                        <div id="split-half-a-tint" class="absolute bg-blue-500/10 pointer-events-none"></div>
                        <div id="split-half-b-tint" class="absolute bg-emerald-500/10 pointer-events-none"></div>
                        <div id="split-cut-line" class="absolute bg-blue-600/90 flex items-center justify-center z-10 touch-none" role="separator" aria-label="Draggable split position divider">
                            <div class="px-2 py-1 rounded-full bg-blue-600 text-white text-[10px] font-bold shadow-md whitespace-nowrap">
                                <span id="split-handle-pct">50%</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Options Column (5 cols) -->
            <div class="lg:col-span-5 bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-5">
                <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <i data-lucide="sliders" class="w-4 h-4 text-blue-600"></i>
                    <span>Split Direction &amp; Order</span>
                </h3>

                <!-- Axis Selection -->
                <div class="space-y-2 text-xs">
                    <span class="block font-semibold text-slate-700">Cut Orientation:</span>
                    <div class="grid grid-cols-2 gap-2.5">
                        <label for="split-axis-vertical" class="flex items-center gap-2 p-3 rounded-xl border border-slate-200 hover:border-blue-400 bg-slate-50/50 cursor-pointer">
                            <input type="radio" id="split-axis-vertical" name="split-mid-axis" value="vertical" checked class="accent-blue-600">
                            <span class="font-semibold text-slate-800">Vertical (Left | Right)</span>
                        </label>
                        <label for="split-axis-horizontal" class="flex items-center gap-2 p-3 rounded-xl border border-slate-200 hover:border-blue-400 bg-slate-50/50 cursor-pointer">
                            <input type="radio" id="split-axis-horizontal" name="split-mid-axis" value="horizontal" class="accent-blue-600">
                            <span class="font-semibold text-slate-800">Horizontal (Top / Bottom)</span>
                        </label>
                    </div>
                </div>

                <!-- Position Slider -->
                <div class="space-y-2 pt-2 border-t border-slate-100">
                    <div class="flex items-center justify-between text-xs">
                        <label for="split-mid-ratio" class="font-semibold text-slate-700">Split Position:</label>
                        <div class="flex items-center gap-2">
                            <span id="split-ratio-label" class="font-bold text-blue-600 tabular-nums">50%</span>
                            <button type="button" id="split-mid-center-btn" class="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold text-[11px] cursor-pointer">Center 50%</button>
                        </div>
                    </div>
                    <input type="range" id="split-mid-ratio" name="split_ratio" min="15" max="85" step="1" value="50" class="w-full accent-blue-600 cursor-pointer">
                </div>

                <!-- Booklet & RTL Toggles -->
                <div class="space-y-2.5 pt-2 border-t border-slate-100 text-xs">
                    <label for="split-mid-booklet" class="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 hover:border-blue-300 bg-slate-50/50 cursor-pointer">
                        <input type="checkbox" id="split-mid-booklet" name="split_booklet" class="mt-0.5 rounded accent-blue-600">
                        <span>
                            <span class="block font-bold text-slate-800">Repaginate from Booklet Scan</span>
                            <span class="block text-[11px] text-slate-500 mt-0.5">Unfolds saddle-stitch imposition spreads ([last, 1], [2, last-1]...) into 1..N reading order.</span>
                        </span>
                    </label>

                    <label for="split-mid-rtl" class="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 hover:border-blue-300 bg-slate-50/50 cursor-pointer">
                        <input type="checkbox" id="split-mid-rtl" name="split_rtl" class="mt-0.5 rounded accent-blue-600">
                        <span>
                            <span class="block font-bold text-slate-800">Right-to-Left (RTL) Order</span>
                            <span class="block text-[11px] text-slate-500 mt-0.5">Outputs Right side before Left side for RTL languages and manga spreads.</span>
                        </span>
                    </label>
                </div>

                <!-- Page Scope -->
                <div class="space-y-2 pt-2 border-t border-slate-100 text-xs">
                    <span class="block font-semibold text-slate-700">Pages to Split:</span>
                    <div class="flex items-center gap-4 font-medium text-slate-700">
                        <label for="split-mid-scope-all" class="flex items-center gap-1.5 cursor-pointer">
                            <input type="radio" id="split-mid-scope-all" name="split-mid-scope" value="all" checked class="accent-blue-600">
                            <span>All Spreads</span>
                        </label>
                        <label for="split-mid-scope-custom" class="flex items-center gap-1.5 cursor-pointer">
                            <input type="radio" id="split-mid-scope-custom" name="split-mid-scope" value="custom" class="accent-blue-600">
                            <span>Custom Range</span>
                        </label>
                    </div>
                    <input
                        type="text"
                        id="split-mid-custom-range"
                        name="split_mid_custom_range"
                        aria-label="Custom spreads range to split"
                        placeholder="e.g. 1-4"
                        class="hidden w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                </div>

                <button
                    type="button"
                    id="split-mid-submit-btn"
                    class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                    <i data-lucide="columns-2" class="w-4 h-4"></i>
                    <span>Split Pages in Half</span>
                </button>

                <div id="split-mid-progress-container"></div>
            </div>
        </div>

        <!-- In-Tool Ad Slot -->
        <?php render_ad_slot('in-tool'); ?>

        <!-- Result View -->
        <div id="result-view" class="hidden bg-emerald-50 border border-emerald-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
            <div class="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <i data-lucide="check-circle" class="w-8 h-8"></i>
            </div>
            <div>
                <h3 class="text-xl font-bold text-emerald-950">Spreads Split Into Vector Pages!</h3>
                <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
            </div>
            <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                    type="button"
                    id="download-split-mid-btn"
                    class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                    <i data-lucide="download" class="w-4 h-4"></i>
                    <span>Download Split PDF</span>
                </button>
                <button
                    type="button"
                    id="split-mid-reset-btn"
                    class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer"
                >
                    Split Another PDF
                </button>
            </div>
        </div>
    </div>
</section>

<!-- SEO Steps, FAQs & Cross-Links -->
<?php render_tool_seo_sections($howToSteps, $faqs, 'split-pdf-down-the-middle'); ?>

<!-- Permissive Client Libraries -->
<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/split-pdf-down-the-middle.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
