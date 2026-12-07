<?php
declare(strict_types=1);

/**
 * NoPayPDF - Flip PDF Tool
 * Lossless client-side horizontal/vertical vector page mirroring
 * with /Rotate & CropBox fidelity, scope filters, and per-page toggles.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('flip-pdf');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Upload Your PDF Document',
        'desc' => 'Select a PDF to render live mirrored page previews right in your browser.',
    ],
    [
        'title' => 'Pick Horizontal or Vertical Mirroring',
        'desc' => 'Mirror across All, Odd, Even, or Custom pages, or click any thumbnail card to toggle flipping individually.',
    ],
    [
        'title' => 'Download Mirrored PDF',
        'desc' => 'Export sharp vector-mirrored PDF pages suitable for iron-on transfers, offset proof mirrors, or scan fixes.',
    ],
];

$faqs = [
    [
        'q' => 'Does Flip PDF mirror text and vector artwork without rasterizing?',
        'a' => 'Yes. Flip PDF applies a negative PDF transformation matrix around an embedded Form XObject, keeping all fonts, lines, and vector illustrations completely crisp.',
    ],
    [
        'q' => 'How is Flip PDF different from Rotate PDF?',
        'a' => 'Rotating turns a page 90° or 180° clockwise. Flipping reflects the page content like a mirror left-to-right (Horizontal) or top-to-bottom (Vertical), ideal for T-shirt transfer printing, backwards scans, and reverse proofs.',
    ],
    [
        'q' => 'Can I flip only specific pages instead of the whole file?',
        'a' => 'Yes. Choose All Pages, Odd Pages, Even Pages, enter a Custom Range, or click individual page cards in the grid to toggle specific pages on or off.',
    ],
    [
        'q' => 'Need to turn pages by 90° or rearrange page order instead?',
        'a' => 'Try <a href="/rotate-pdf-pages/" class="text-blue-600 hover:text-blue-700 underline font-medium">Rotate PDF Pages</a> or <a href="/organize-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Organize PDF</a>.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/flip-pdf/',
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
        <div id="flip-dropzone" class="relative border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-3xl p-8 sm:p-12 text-center transition-all cursor-pointer shadow-xs hover:shadow-md group">
            <label for="flip-file-input" class="sr-only">Choose PDF to flip pages horizontally or vertically</label>
            <input type="file" id="flip-file-input" name="flip_file" class="hidden" accept=".pdf,application/pdf">
            <div class="flex flex-col items-center justify-center space-y-4">
                <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform shadow-xs">
                    <i data-lucide="flip-horizontal-2" class="w-8 h-8"></i>
                </div>
                <div>
                    <h2 class="text-base sm:text-lg font-bold text-slate-900">Choose a PDF to Flip / Mirror</h2>
                    <p class="text-xs sm:text-sm text-slate-500 mt-1">
                        Drag and drop your PDF here, or <span class="text-blue-600 font-semibold underline">browse files</span>
                    </p>
                </div>
            </div>
        </div>

        <!-- Active Workspace -->
        <div id="flip-workspace" class="hidden space-y-6">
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
                <div class="flex items-center gap-2 self-end sm:self-auto">
                    <span id="flip-count-badge" class="text-xs font-semibold text-blue-700 bg-blue-50 px-3 py-1 rounded-xl">0 pages marked</span>
                    <button type="button" id="change-file-btn" class="px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer">
                        Change File
                    </button>
                </div>
            </div>

            <!-- Controls Card -->
            <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <!-- Direction -->
                    <div class="space-y-2 text-xs">
                        <span class="block font-bold text-slate-900 uppercase tracking-wider">Mirror Direction</span>
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <label for="flip-dir-h" class="flex items-center gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-400 cursor-pointer font-semibold text-slate-800">
                                <input type="radio" id="flip-dir-h" name="flip-direction" value="horizontal" checked class="accent-blue-600">
                                <span>Horizontal</span>
                            </label>
                            <label for="flip-dir-v" class="flex items-center gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-400 cursor-pointer font-semibold text-slate-800">
                                <input type="radio" id="flip-dir-v" name="flip-direction" value="vertical" class="accent-blue-600">
                                <span>Vertical</span>
                            </label>
                            <label for="flip-dir-both" class="flex items-center gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50 hover:border-blue-400 cursor-pointer font-semibold text-slate-800">
                                <input type="radio" id="flip-dir-both" name="flip-direction" value="both" class="accent-blue-600">
                                <span>Both Axes</span>
                            </label>
                        </div>
                    </div>

                    <!-- Page Scope -->
                    <div class="space-y-2 text-xs">
                        <span class="block font-bold text-slate-900 uppercase tracking-wider">Apply To Pages</span>
                        <div class="flex flex-wrap items-center gap-4 pt-1 font-medium text-slate-700">
                            <label for="flip-scope-all" class="flex items-center gap-1.5 cursor-pointer">
                                <input type="radio" id="flip-scope-all" name="flip-scope" value="all" checked class="accent-blue-600">
                                <span>All Pages</span>
                            </label>
                            <label for="flip-scope-odd" class="flex items-center gap-1.5 cursor-pointer">
                                <input type="radio" id="flip-scope-odd" name="flip-scope" value="odd" class="accent-blue-600">
                                <span>Odd Only</span>
                            </label>
                            <label for="flip-scope-even" class="flex items-center gap-1.5 cursor-pointer">
                                <input type="radio" id="flip-scope-even" name="flip-scope" value="even" class="accent-blue-600">
                                <span>Even Only</span>
                            </label>
                            <label for="flip-scope-custom" class="flex items-center gap-1.5 cursor-pointer">
                                <input type="radio" id="flip-scope-custom" name="flip-scope" value="custom" class="accent-blue-600">
                                <span>Custom Range</span>
                            </label>
                        </div>
                        <input type="text" id="flip-custom-range" name="flip_custom_range" aria-label="Custom page range to flip" placeholder="e.g. 1, 3-5" class="hidden w-full max-w-xs px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl">
                    </div>
                </div>

                <div class="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 border-t border-slate-100">
                    <p class="text-xs text-slate-500">Click any page thumbnail below to toggle mirroring per page.</p>
                    <button type="button" id="flip-submit-btn" class="w-full sm:w-auto py-3 px-7 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer">
                        <i data-lucide="flip-horizontal-2" class="w-4 h-4"></i>
                        <span>Flip PDF Pages</span>
                    </button>
                </div>
                <div id="flip-progress-container"></div>
            </div>

            <!-- Live Thumbnail Grid -->
            <div id="flip-grid" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4"></div>

            <?php render_ad_slot('in-tool'); ?>

            <!-- Result View -->
            <div id="result-view" class="hidden bg-emerald-50 border border-emerald-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
                <div class="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                    <i data-lucide="check-circle" class="w-8 h-8"></i>
                </div>
                <div>
                    <h3 class="text-xl font-bold text-emerald-950">PDF Flipped Successfully!</h3>
                    <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
                </div>
                <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button type="button" id="download-flip-btn" class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer">
                        <i data-lucide="download" class="w-4 h-4"></i>
                        <span>Download Flipped PDF</span>
                    </button>
                    <button type="button" id="flip-reset-btn" class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer">
                        Flip Another PDF
                    </button>
                </div>
            </div>
        </div>
    </div>
</section>

<?php render_tool_seo_sections($howToSteps, $faqs, 'flip-pdf'); ?>

<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/flip-pdf.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
