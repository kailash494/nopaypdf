<?php
declare(strict_types=1);

/**
 * NoPayPDF - Delete PDF Pages Tool
 * Visual click-to-mark deletion grid, range marking, S/M/L slider, magnifier, undo, and guard.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('delete-pdf-pages');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Open Your PDF',
        'desc' => 'Drop a PDF into the workspace to display clean visual thumbnails of every page.',
    ],
    [
        'title' => 'Click Pages to Delete',
        'desc' => 'Click unwanted pages (or Shift+Click ranges) to mark them in red for deletion. Click again to restore.',
    ],
    [
        'title' => 'Export Cleaner PDF',
        'desc' => 'Click Apply & Download to build a fresh PDF containing only your kept pages.',
    ],
];

$faqs = [
    [
        'q' => 'What happens if I accidentally mark the wrong page for deletion?',
        'a' => 'Simply click that red card again to restore it immediately, or click Undo to revert your last change.',
    ],
    [
        'q' => 'Can I inspect small text before deciding whether to delete a page?',
        'a' => 'Yes. Use the thumbnail size slider or click the zoom icon on any card to open a full high-resolution magnifier preview.',
    ],
    [
        'q' => 'Can I delete every page in a PDF?',
        'a' => 'No. NoPayPDF automatically guards against emptying an entire file so at least one page always remains in the exported PDF.',
    ],
    [
        'q' => 'Need to reorder remaining pages too?',
        'a' => 'After deleting pages, use our drag-and-drop <a href="/organize-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Organize PDF</a> or <a href="/rotate-pdf-pages/" class="text-blue-600 hover:text-blue-700 underline font-medium">Rotate PDF Pages</a> tools.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/delete-pdf-pages/',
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
        <div id="delete-dropzone" class="dropzone-container border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-3xl p-10 sm:p-14 text-center bg-white cursor-pointer shadow-xs transition-all flex flex-col items-center justify-center">
            <div class="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
                <i data-lucide="file-minus" class="w-8 h-8"></i>
            </div>
            <h2 class="text-xl sm:text-2xl font-bold text-slate-900">Choose a PDF to Delete Pages</h2>
            <p class="text-xs sm:text-sm text-slate-500 mt-2 max-w-md">
                Click pages in the visual preview grid to mark them for removal with undo protection.
            </p>
            <button type="button" class="mt-6 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-sm transition-colors pointer-events-none">
                Select PDF File
            </button>
            <label for="delete-file-input" class="sr-only">Choose PDF file to delete pages from</label>
            <input type="file" id="delete-file-input" name="delete_file" class="hidden" accept=".pdf,application/pdf">
        </div>
    </div>

    <!-- Workspace View -->
    <div id="workspace-view" class="hidden space-y-5">
        <!-- Document Bar -->
        <div class="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div class="flex items-center gap-3 overflow-hidden">
                <div class="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                    <i data-lucide="file-minus" class="w-5 h-5"></i>
                </div>
                <div class="min-w-0">
                    <h3 id="doc-name" class="text-sm font-bold text-slate-900 truncate">document.pdf</h3>
                    <p class="text-xs text-slate-500 mt-0.5">
                        <span id="doc-size">0 KB</span> &bull;
                        <span id="del-summary-badge" class="font-semibold text-slate-700">0 marked for deletion &middot; 0 remaining</span>
                    </p>
                </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
                <button type="button" id="del-undo-btn" disabled class="px-3 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:pointer-events-none cursor-pointer">
                    <i data-lucide="undo-2" class="w-3.5 h-3.5"></i>
                    <span>Undo</span>
                </button>
                <button type="button" id="change-file-btn" class="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer">
                    <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                    <span>Change File</span>
                </button>
            </div>
        </div>

        <!-- Deletion Toolbar -->
        <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-semibold text-slate-700 mr-1">Quick Mark:</span>
                    <button type="button" id="del-mark-odd" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 font-medium text-slate-700 cursor-pointer">Mark Odd</button>
                    <button type="button" id="del-mark-even" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 font-medium text-slate-700 cursor-pointer">Mark Even</button>
                    <button type="button" id="del-invert-marks" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-medium text-slate-700 cursor-pointer">Invert</button>
                    <button type="button" id="del-clear-marks" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-medium text-slate-600 cursor-pointer">Restore All</button>
                </div>

                <div class="flex items-center gap-2">
                    <label for="del-size-slider" class="font-semibold text-slate-600">Preview Size:</label>
                    <input type="range" id="del-size-slider" name="delete_thumb_size" min="1" max="3" step="1" value="2" class="w-24 accent-blue-600 cursor-pointer">
                    <span id="del-size-label" class="font-bold text-slate-800 w-4">M</span>
                </div>
            </div>

            <div class="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2">
                <label for="del-range-input" class="font-bold text-slate-700 whitespace-nowrap">Mark Range to Delete:</label>
                <input
                    type="text"
                    id="del-range-input"
                    name="delete_range_input"
                    placeholder="e.g. 2, 4-6"
                    class="flex-1 px-3.5 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                <button type="button" id="del-apply-range-btn" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs transition-colors cursor-pointer shrink-0">
                    Mark Range
                </button>
            </div>
        </div>

        <!-- Keep-at-least-1 Guard Notice -->
        <div id="del-all-warning" class="hidden p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
            All pages are currently marked for deletion. Restore at least one page before saving.
        </div>

        <!-- Thumbnail Grid -->
        <div id="delete-grid" class="grid organize-grid-md gap-3 sm:gap-4 p-3 bg-slate-100/70 rounded-2xl border border-slate-200 max-h-[540px] overflow-y-auto">
            <!-- Rendered by JS -->
        </div>

        <!-- High-Resolution Magnifier Modal -->
        <div id="del-magnifier-modal" role="dialog" aria-modal="true" aria-labelledby="del-mag-title" class="hidden fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div class="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
                <div class="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
                    <h3 id="del-mag-title" class="text-sm font-bold text-slate-900 truncate">Page Preview</h3>
                    <div class="flex items-center gap-1.5">
                        <button type="button" id="del-mag-prev" aria-label="Previous page" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer">Prev</button>
                        <button type="button" id="del-mag-next" aria-label="Next page" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer">Next</button>
                        <button type="button" id="del-mag-close" aria-label="Close preview" class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer">
                            <i data-lucide="x" class="w-4 h-4"></i>
                        </button>
                    </div>
                </div>
                <div class="flex-1 overflow-auto bg-slate-100 p-4 flex items-center justify-center">
                    <canvas id="del-mag-canvas" class="max-w-full h-auto rounded-lg shadow-lg bg-white"></canvas>
                </div>
            </div>
        </div>

        <!-- Primary Action Bar -->
        <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <button
                type="button"
                id="delete-submit-btn"
                class="w-full py-3.5 px-6 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
            >
                <i data-lucide="trash-2" class="w-4 h-4"></i>
                <span>Delete Marked Pages &amp; Save PDF</span>
            </button>
            <div id="delete-progress-container"></div>
        </div>

        <!-- In-Tool Ad Slot -->
        <?php render_ad_slot('in-tool'); ?>

        <!-- Result View -->
        <div id="result-view" class="hidden bg-emerald-50 border border-emerald-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
            <div class="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <i data-lucide="check-circle" class="w-8 h-8"></i>
            </div>
            <div>
                <h3 class="text-xl font-bold text-emerald-950">Unwanted Pages Removed!</h3>
                <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
            </div>
            <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                    type="button"
                    id="download-deleted-btn"
                    class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                    <i data-lucide="download" class="w-4 h-4"></i>
                    <span>Download Updated PDF</span>
                </button>
                <button
                    type="button"
                    id="delete-reset-btn"
                    class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer"
                >
                    Process Another PDF
                </button>
            </div>
        </div>
    </div>
</section>

<!-- SEO Steps, FAQs & Cross-Links -->
<?php render_tool_seo_sections($howToSteps, $faqs, 'delete-pdf-pages'); ?>

<!-- Permissive Client Libraries -->
<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/delete-pdf-pages.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
