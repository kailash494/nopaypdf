<?php
declare(strict_types=1);

/**
 * NoPayPDF - Create & Edit PDF Bookmarks Tool
 * Read existing /Outlines via PDF.js and add, nest, reorder, rename, or remove
 * hierarchical PDF table-of-contents bookmarks visually with live page preview.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('pdf-bookmarks');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Upload Your PDF Document',
        'desc' => 'Select a PDF to load existing bookmarks cleanly alongside a clickable page preview canvas.',
    ],
    [
        'title' => 'Create, Nest & Reorder Bookmarks',
        'desc' => 'Add top-level or nested child sections, rename titles, set target page numbers, and indent/outdent levels.',
    ],
    [
        'title' => 'Save & Download PDF with Bookmarks',
        'desc' => 'Export standards-compliant Unicode PDF /Outlines ready for any desktop browser or document viewer.',
    ],
];

$faqs = [
    [
        'q' => 'Does PDF Bookmarks preserve nested sub-sections?',
        'a' => 'Yes. You can add child bookmarks, indent top-level items into subsections, outdent nested items, or reorder sibling sections cleanly while writing a proper hierarchical PDF /Outlines tree.',
    ],
    [
        'q' => 'Are non-ASCII and accented bookmark titles supported?',
        'a' => 'Yes. Titles are encoded using standard UTF-16 PDF hex strings (PDFHexString.fromText) so Unicode characters, symbols, and international scripts display cleanly across PDF viewers.',
    ],
    [
        'q' => 'Can I make the bookmarks sidebar open automatically when the PDF is opened?',
        'a' => 'Yes. Keep "Open bookmarks panel automatically on load" checked to set /PageMode /UseOutlines inside the saved document catalog.',
    ],
    [
        'q' => 'Combining multiple chapter PDFs or numbering pages too?',
        'a' => 'Merge chapters cleanly with <a href="/merge-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Merge PDF</a> or stamp page numbers via <a href="/page-numbers/" class="text-blue-600 hover:text-blue-700 underline font-medium">Add Page Numbers</a>.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/pdf-bookmarks/',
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
        <div id="bm-dropzone" class="relative border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-3xl p-8 sm:p-12 text-center transition-all cursor-pointer shadow-xs hover:shadow-md group">
            <label for="bm-file-input" class="sr-only">Choose PDF to create or edit bookmarks</label>
            <input type="file" id="bm-file-input" name="bm_file" class="hidden" accept=".pdf,application/pdf">
            <div class="flex flex-col items-center justify-center space-y-4">
                <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform shadow-xs">
                    <i data-lucide="bookmark" class="w-8 h-8"></i>
                </div>
                <div>
                    <h2 class="text-base sm:text-lg font-bold text-slate-900">Choose a PDF to Create or Edit Bookmarks</h2>
                    <p class="text-xs sm:text-sm text-slate-500 mt-1">
                        Drag and drop your PDF here, or <span class="text-blue-600 font-semibold underline">browse files</span>
                    </p>
                </div>
            </div>
        </div>

        <!-- Active Workspace -->
        <div id="bm-workspace" class="hidden space-y-6">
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
                <!-- Outline Editor Column (7 cols) -->
                <div class="lg:col-span-7 space-y-4">
                    <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div class="flex items-center gap-2">
                                <h3 class="text-xs font-bold text-slate-900 uppercase tracking-wider">Outline Tree</h3>
                                <span id="bm-count-badge" class="text-[11px] font-semibold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-lg">0 bookmarks</span>
                            </div>
                            <div class="flex flex-wrap items-center gap-2">
                                <button type="button" id="bm-add-top-btn" class="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
                                    + Add Bookmark
                                </button>
                                <button type="button" id="bm-clear-all-btn" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer">
                                    Clear All
                                </button>
                            </div>
                        </div>

                        <div id="bm-empty-state" class="hidden border border-dashed border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
                            No bookmarks yet. Click <strong>+ Add Bookmark</strong> or browse pages on the right to add your first entry.
                        </div>

                        <div id="bm-tree-list" class="space-y-2 max-h-[460px] overflow-y-auto pr-1"></div>

                        <label for="bm-open-panel" class="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-blue-300 cursor-pointer text-xs">
                            <input type="checkbox" id="bm-open-panel" name="bm_open_panel" checked class="mt-0.5 w-4 h-4 rounded accent-blue-600">
                            <span>
                                <strong class="block font-semibold text-slate-800">Open Bookmarks Panel Automatically on Load</strong>
                                <span class="text-slate-500">Sets /PageMode /UseOutlines so PDF viewers open the table-of-contents sidebar automatically.</span>
                            </span>
                        </label>

                        <button type="button" id="bm-submit-btn" class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer">
                            <i data-lucide="bookmark" class="w-4 h-4"></i>
                            <span>Save Bookmarks to PDF</span>
                        </button>
                        <div id="bm-progress-container"></div>
                    </div>
                </div>

                <!-- Preview & Target Page Column (5 cols) -->
                <div class="lg:col-span-5 space-y-4">
                    <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="text-xs font-bold text-slate-900 uppercase tracking-wider">Page Preview</span>
                            <div class="flex items-center gap-1.5 text-xs">
                                <button type="button" id="bm-prev-page-btn" aria-label="Previous preview page" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer">&lsaquo; Prev</button>
                                <span id="bm-preview-page-label" class="font-semibold text-slate-700 px-1.5 tabular-nums">Page 1 of 1</span>
                                <button type="button" id="bm-next-page-btn" aria-label="Next preview page" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer">Next &rsaquo;</button>
                            </div>
                        </div>

                        <button type="button" id="bm-bookmark-current-btn" class="w-full py-2 px-3 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-xs cursor-pointer">
                            + Bookmark Current Page (Page 1)
                        </button>

                        <div class="relative w-full bg-slate-100 rounded-xl overflow-hidden flex items-center justify-center p-3 border border-slate-200 min-h-[360px]">
                            <canvas id="bm-preview-canvas" class="block max-w-full h-auto bg-white shadow-md rounded"></canvas>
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
                    <h3 class="text-xl font-bold text-emerald-950">Bookmarks Saved!</h3>
                    <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
                </div>
                <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button type="button" id="download-bm-btn" class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer">
                        <i data-lucide="download" class="w-4 h-4"></i>
                        <span>Download Updated PDF</span>
                    </button>
                    <button type="button" id="bm-reset-btn" class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer">
                        Edit Another PDF
                    </button>
                </div>
            </div>
        </div>
    </div>
</section>

<?php render_tool_seo_sections($howToSteps, $faqs, 'pdf-bookmarks'); ?>

<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/pdf-bookmarks.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
