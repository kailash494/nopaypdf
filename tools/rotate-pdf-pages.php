<?php
declare(strict_types=1);

/**
 * NoPayPDF - Rotate PDF Pages Tool
 * Instant lossless metadata rotation with batch orientation filters & CSS preview transforms.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('rotate-pdf-pages');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Upload Your PDF File',
        'desc' => 'Select a PDF to inspect all page orientations instantly using cached browser thumbnails.',
    ],
    [
        'title' => 'Rotate Batch or Individual Pages',
        'desc' => 'Rotate All, Odd, Even, Portrait-only, or Landscape-only pages together, or click buttons on any page card.',
    ],
    [
        'title' => 'Save Losslessly & Download',
        'desc' => 'Export updates PDF rotation headers cleanly with zero quality loss and zero server uploads.',
    ],
];

$faqs = [
    [
        'q' => 'Does rotating pages blur scanned text or reduce resolution?',
        'a' => 'No. Rotating updates the native PDF /Rotate metadata value in the header so fonts, vector paths, and embedded images remain untouched and lossless.',
    ],
    [
        'q' => 'Can I rotate only portrait or only landscape pages in a mixed PDF?',
        'a' => 'Yes. Pick "Portrait Only" or "Landscape Only" from the Batch Target menu to normalize mixed horizontal/vertical pages in one click.',
    ],
    [
        'q' => 'Can I undo rotations or reset everything back to original?',
        'a' => 'Yes. Click Undo to step back one action, or click Reset All to restore every page back to its uploaded orientation.',
    ],
    [
        'q' => 'Are my PDFs uploaded to rotate them?',
        'a' => 'No. Thumbnail previews and PDF rotation saving occur completely inside your web browser.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/rotate-pdf-pages/',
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
        <div id="rotate-dropzone" class="dropzone-container border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-3xl p-10 sm:p-14 text-center bg-white cursor-pointer shadow-xs transition-all flex flex-col items-center justify-center">
            <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                <i data-lucide="rotate-cw" class="w-8 h-8"></i>
            </div>
            <h2 class="text-xl sm:text-2xl font-bold text-slate-900">Choose a PDF to Rotate Pages</h2>
            <p class="text-xs sm:text-sm text-slate-500 mt-2 max-w-md">
                Fix sideways or upside-down PDF pages individually or by Portrait / Landscape / Odd / Even batches.
            </p>
            <button type="button" class="mt-6 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-sm transition-colors pointer-events-none">
                Select PDF File
            </button>
            <label for="rotate-file-input" class="sr-only">Choose PDF file to rotate pages</label>
            <input type="file" id="rotate-file-input" name="rotate_file" class="hidden" accept=".pdf,application/pdf">
        </div>
    </div>

    <!-- Workspace View -->
    <div id="workspace-view" class="hidden space-y-5">
        <!-- File Header -->
        <div class="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div class="flex items-center gap-3 overflow-hidden">
                <div class="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <i data-lucide="rotate-cw" class="w-5 h-5"></i>
                </div>
                <div class="min-w-0">
                    <h3 id="doc-name" class="text-sm font-bold text-slate-900 truncate">document.pdf</h3>
                    <p class="text-xs text-slate-500 mt-0.5">
                        <span id="doc-size">0 KB</span> &bull; <span id="doc-page-count">0</span> pages
                    </p>
                </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
                <button type="button" id="rot-undo-btn" disabled class="px-3 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:pointer-events-none cursor-pointer">
                    <i data-lucide="undo-2" class="w-3.5 h-3.5"></i>
                    <span>Undo</span>
                </button>
                <button type="button" id="rot-reset-all-btn" class="px-3 py-2 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-700 text-xs font-semibold cursor-pointer">
                    Reset All
                </button>
                <button type="button" id="change-file-btn" class="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer">
                    <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                    <span>Change File</span>
                </button>
            </div>
        </div>

        <!-- Batch Orientation & Rotation Toolbar -->
        <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
            <div class="flex flex-wrap items-center gap-2.5">
                <label for="rot-batch-scope" class="font-bold text-slate-700">Batch Target:</label>
                <select id="rot-batch-scope" name="rotate_batch_scope" class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500">
                    <option value="all" selected>All Pages</option>
                    <option value="odd">Odd Pages Only</option>
                    <option value="even">Even Pages Only</option>
                    <option value="portrait">Portrait Pages Only</option>
                    <option value="landscape">Landscape Pages Only</option>
                </select>
            </div>

            <div class="flex flex-wrap items-center gap-2">
                <button type="button" id="rot-batch-ccw-btn" class="px-3 py-2 rounded-xl bg-slate-100 hover:bg-blue-50 hover:text-blue-700 font-semibold text-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer">
                    <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                    <span>90&deg; CCW</span>
                </button>
                <button type="button" id="rot-batch-cw-btn" class="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 font-semibold text-white flex items-center gap-1.5 transition-colors cursor-pointer">
                    <i data-lucide="rotate-cw" class="w-3.5 h-3.5"></i>
                    <span>90&deg; CW</span>
                </button>
                <button type="button" id="rot-batch-180-btn" class="px-3 py-2 rounded-xl bg-slate-100 hover:bg-blue-50 hover:text-blue-700 font-semibold text-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer">
                    <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                    <span>180&deg;</span>
                </button>
            </div>
        </div>

        <!-- Thumbnail Grid (Zero re-render CSS transform previews) -->
        <div id="rotate-grid" class="grid organize-grid-md gap-3 sm:gap-4 p-3 bg-slate-100/70 rounded-2xl border border-slate-200 max-h-[540px] overflow-y-auto">
            <!-- Rendered by JS -->
        </div>

        <!-- Primary Action Card -->
        <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <button
                type="button"
                id="rotate-submit-btn"
                class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
                <i data-lucide="save" class="w-4 h-4"></i>
                <span>Save Rotated PDF</span>
            </button>
            <div id="rotate-progress-container"></div>
        </div>

        <!-- In-Tool Ad Slot -->
        <?php render_ad_slot('in-tool'); ?>

        <!-- Result View -->
        <div id="result-view" class="hidden bg-emerald-50 border border-emerald-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
            <div class="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <i data-lucide="check-circle" class="w-8 h-8"></i>
            </div>
            <div>
                <h3 class="text-xl font-bold text-emerald-950">PDF Rotated Successfully!</h3>
                <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
            </div>
            <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                    type="button"
                    id="download-rotated-btn"
                    class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                    <i data-lucide="download" class="w-4 h-4"></i>
                    <span>Download Rotated PDF</span>
                </button>
                <button
                    type="button"
                    id="rotate-reset-btn"
                    class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer"
                >
                    Rotate Another PDF
                </button>
            </div>
        </div>
    </div>
</section>

<!-- SEO Steps, FAQs & Cross-Links -->
<?php render_tool_seo_sections($howToSteps, $faqs, 'rotate-pdf-pages'); ?>

<!-- Permissive Client Libraries -->
<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/rotate-pdf-pages.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
