<?php
declare(strict_types=1);

/**
 * NoPayPDF - Extract PDF Pages Tool
 * Visual thumbnail selection + custom range sync, exporting merged PDF or separate PDFs ZIP.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('extract-pdf-pages');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Upload Your PDF',
        'desc' => 'Select or drop your PDF document to generate an interactive thumbnail grid of every page.',
    ],
    [
        'title' => 'Pick Pages Visually or by Range',
        'desc' => 'Click pages (or Shift+Click a span), use Odd/Even shortcuts, or enter a custom range such as 1, 3-5.',
    ],
    [
        'title' => 'Export Merged PDF or ZIP',
        'desc' => 'Choose to combine extracted pages into one PDF or save each page as an individual PDF inside a ZIP archive.',
    ],
];

$faqs = [
    [
        'q' => 'Can I hold Shift to select a consecutive range of pages quickly?',
        'a' => 'Yes. Click the first page in a range, hold Shift, and click the last page to select or deselect every page in between.',
    ],
    [
        'q' => 'What is the difference between Merged PDF and Separate PDFs (ZIP)?',
        'a' => 'Merged PDF puts all selected pages into a single continuous document, while Separate PDFs packages each selected page as its own standalone PDF file inside a ZIP folder.',
    ],
    [
        'q' => 'Does extracting pages reduce font sharpness or image quality?',
        'a' => 'No. Pages are copied directly using native PDF object cloning without re-encoding or rasterization.',
    ],
    [
        'q' => 'How do I remove a few unwanted pages instead of extracting?',
        'a' => 'If it is faster to click the pages you want to discard, try our dedicated <a href="/delete-pdf-pages/" class="text-blue-600 hover:text-blue-700 underline font-medium">Delete PDF Pages</a> tool.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/extract-pdf-pages/',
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
        <div id="extract-dropzone" class="dropzone-container border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-3xl p-10 sm:p-14 text-center bg-white cursor-pointer shadow-xs transition-all flex flex-col items-center justify-center">
            <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                <i data-lucide="file-output" class="w-8 h-8"></i>
            </div>
            <h2 class="text-xl sm:text-2xl font-bold text-slate-900">Choose a PDF File to Extract Pages</h2>
            <p class="text-xs sm:text-sm text-slate-500 mt-2 max-w-md">
                Click visual thumbnails or specify page ranges to extract specific pages locally.
            </p>
            <button type="button" class="mt-6 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-sm transition-colors pointer-events-none">
                Select PDF File
            </button>
            <label for="extract-file-input" class="sr-only">Select PDF file to extract pages</label>
            <input type="file" id="extract-file-input" name="extract_file" class="hidden" accept=".pdf,application/pdf">
        </div>
    </div>

    <!-- Workspace View -->
    <div id="workspace-view" class="hidden space-y-5">
        <!-- Document Bar -->
        <div class="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div class="flex items-center gap-3 overflow-hidden">
                <div class="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <i data-lucide="file-output" class="w-5 h-5"></i>
                </div>
                <div class="min-w-0">
                    <h3 id="doc-name" class="text-sm font-bold text-slate-900 truncate">document.pdf</h3>
                    <p class="text-xs text-slate-500 mt-0.5">
                        <span id="doc-size">0 KB</span> &bull; <span id="doc-page-count">0</span> pages
                    </p>
                </div>
            </div>

            <div class="flex items-center gap-2">
                <div class="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold" role="group" aria-label="Thumbnail size">
                    <button type="button" data-ext-zoom="sm" aria-pressed="false" class="px-2 py-1 rounded-md text-slate-600 hover:text-slate-900 cursor-pointer">S</button>
                    <button type="button" data-ext-zoom="md" aria-pressed="true" class="px-2 py-1 rounded-md bg-white text-slate-900 shadow-2xs cursor-pointer">M</button>
                    <button type="button" data-ext-zoom="lg" aria-pressed="false" class="px-2 py-1 rounded-md text-slate-600 hover:text-slate-900 cursor-pointer">L</button>
                </div>
                <button type="button" id="change-file-btn" class="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer">
                    <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                    <span>Change File</span>
                </button>
            </div>
        </div>

        <!-- Quick Selection & Range Sync Toolbar -->
        <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-semibold text-slate-700 mr-1">Quick Select:</span>
                    <button type="button" id="ext-select-all" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-medium text-slate-700 cursor-pointer">All</button>
                    <button type="button" id="ext-select-odd" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-medium text-slate-700 cursor-pointer">Odd</button>
                    <button type="button" id="ext-select-even" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-medium text-slate-700 cursor-pointer">Even</button>
                    <button type="button" id="ext-select-invert" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-medium text-slate-700 cursor-pointer">Invert</button>
                    <button type="button" id="ext-select-clear" class="px-2.5 py-1.5 rounded-lg text-slate-500 hover:text-slate-800 cursor-pointer">Clear</button>
                </div>
                <span class="text-slate-600">
                    <strong id="ext-selected-count" class="text-blue-600">0</strong> selected &middot; Shift+Click for range
                </span>
            </div>

            <div class="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2.5">
                <label for="ext-range-input" class="font-bold text-slate-700 whitespace-nowrap">Pages to Extract:</label>
                <input
                    type="text"
                    id="ext-range-input"
                    name="extract_range"
                    placeholder="e.g. 1, 3-5, 8"
                    class="flex-1 px-3.5 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
            </div>
        </div>

        <!-- Cached Thumbnail Grid -->
        <div id="extract-grid" class="grid organize-grid-md gap-3 sm:gap-4 p-3 bg-slate-100/70 rounded-2xl border border-slate-200 max-h-[540px] overflow-y-auto">
            <!-- Rendered by JS -->
        </div>

        <!-- Magnifier Modal -->
        <div id="ext-magnifier-modal" role="dialog" aria-modal="true" aria-labelledby="ext-mag-title" class="hidden fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div class="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
                <div class="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
                    <h3 id="ext-mag-title" class="text-sm font-bold text-slate-900 truncate">Page Preview</h3>
                    <div class="flex items-center gap-1.5">
                        <button type="button" id="ext-mag-prev" aria-label="Previous page" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer">Prev</button>
                        <button type="button" id="ext-mag-next" aria-label="Next page" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer">Next</button>
                        <button type="button" id="ext-mag-close" aria-label="Close preview" class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer">
                            <i data-lucide="x" class="w-4 h-4"></i>
                        </button>
                    </div>
                </div>
                <div class="flex-1 overflow-auto bg-slate-100 p-4 flex items-center justify-center">
                    <canvas id="ext-mag-canvas" class="max-w-full h-auto rounded-lg shadow-lg bg-white"></canvas>
                </div>
            </div>
        </div>

        <!-- Output Mode & Extract Action Card -->
        <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <span class="font-bold text-slate-800 uppercase tracking-wider">Output Delivery:</span>
                <div class="flex flex-wrap items-center gap-5">
                    <label for="ext-out-merged" class="flex items-center gap-2 cursor-pointer">
                        <input type="radio" id="ext-out-merged" name="extract-output-mode" value="merged" checked class="accent-blue-600">
                        <span class="font-semibold text-slate-700">Merge Extracted into One PDF</span>
                    </label>
                    <label for="ext-out-zip" class="flex items-center gap-2 cursor-pointer">
                        <input type="radio" id="ext-out-zip" name="extract-output-mode" value="zip" class="accent-blue-600">
                        <span class="font-semibold text-slate-700">Separate PDFs (.zip)</span>
                    </label>
                </div>
            </div>

            <button
                type="button"
                id="extract-submit-btn"
                class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
                <i data-lucide="file-output" class="w-4 h-4"></i>
                <span>Extract Selected Pages</span>
            </button>

            <div id="extract-progress-container"></div>
        </div>

        <!-- In-Tool Ad Slot -->
        <?php render_ad_slot('in-tool'); ?>

        <!-- Result View -->
        <div id="result-view" class="hidden bg-emerald-50 border border-emerald-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
            <div class="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <i data-lucide="check-circle" class="w-8 h-8"></i>
            </div>
            <div>
                <h3 class="text-xl font-bold text-emerald-950">Pages Extracted Successfully!</h3>
                <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
            </div>
            <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                    type="button"
                    id="download-extracted-btn"
                    class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                    <i data-lucide="download" class="w-4 h-4"></i>
                    <span>Download Extracted File</span>
                </button>
                <button
                    type="button"
                    id="extract-reset-btn"
                    class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer"
                >
                    Extract Another PDF
                </button>
            </div>
        </div>
    </div>
</section>

<!-- SEO Steps, FAQs & Cross-Links -->
<?php render_tool_seo_sections($howToSteps, $faqs, 'extract-pdf-pages'); ?>

<!-- Permissive Client Libraries -->
<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/extract-pdf-pages.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
