<?php
declare(strict_types=1);

/**
 * NoPayPDF - Alternate & Mix PDF Pages Tool
 * Interleaves pages from 2+ PDFs with step config and per-file Reverse Order for double-sided scans.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('alternate-mix-pdf');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Upload 2 or More PDFs',
        'desc' => 'Drop your odd-pages and even-pages PDFs (or multiple documents) into the queue.',
    ],
    [
        'title' => 'Order, Reverse & Set Step',
        'desc' => 'Reorder files, check Reverse Page Order for back-side scanner stacks, and set how many pages to take before switching.',
    ],
    [
        'title' => 'Mix & Download',
        'desc' => 'Click Interleave & Mix PDF to assemble your seamlessly ordered document completely in-browser.',
    ],
];

$faqs = [
    [
        'q' => 'How do I combine front-side and back-side scans made with a single-sided feeder?',
        'a' => 'Upload your front-pages PDF as #1 and back-pages PDF as #2. If the back-side stack was fed upside-down from bottom to top, simply check "Reverse Page Order" on file #2 before mixing.',
    ],
    [
        'q' => 'Can I take 2 or more pages from each document before switching?',
        'a' => 'Yes. Change "Switch Every N Pages" to 2 (or any integer) to alternate batches of pages cleanly across every queued PDF.',
    ],
    [
        'q' => 'What happens if my two PDFs have slightly different page counts?',
        'a' => 'No problem. Remaining pages from the longer document are appended cleanly in order once shorter documents finish.',
    ],
    [
        'q' => 'How does Alternate & Mix differ from normal Merge PDF?',
        'a' => 'Standard <a href="/merge-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Merge PDF</a> appends files end-to-end, whereas Alternate & Mix weaves pages in repeating turn-by-turn cycles.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/alternate-mix-pdf/',
    'tool' => $tool,
    'faqs' => $faqs,
];

require_once __DIR__ . '/../includes/header.php';
?>

<!-- Tool Hero Header -->
<?php render_tool_hero($tool); ?>

<!-- Interactive Tool Workspace -->
<section class="py-10 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto">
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
        <div id="mix-dropzone" class="dropzone-container border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-3xl p-10 sm:p-14 text-center bg-white cursor-pointer shadow-xs transition-all flex flex-col items-center justify-center">
            <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                <i data-lucide="arrow-left-right" class="w-8 h-8"></i>
            </div>
            <h2 class="text-xl sm:text-2xl font-bold text-slate-900">Choose 2 or More PDFs to Alternate &amp; Mix</h2>
            <p class="text-xs sm:text-sm text-slate-500 mt-2 max-w-md">
                Interleave front and back scan stacks page-by-page with per-file reverse ordering and custom switching intervals.
            </p>
            <button type="button" class="mt-6 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-sm transition-colors pointer-events-none">
                Select PDF Files
            </button>
            <label for="mix-file-input" class="sr-only">Choose two or more PDF files to interleave</label>
            <input type="file" id="mix-file-input" name="mix_files" class="hidden" multiple accept=".pdf,application/pdf">
        </div>
    </div>

    <!-- Workspace View -->
    <div id="workspace-view" class="hidden space-y-6">
        <!-- Queue Header -->
        <div class="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div class="flex items-center gap-3">
                <div class="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <i data-lucide="arrow-left-right" class="w-5 h-5"></i>
                </div>
                <div>
                    <h3 class="text-sm sm:text-base font-bold text-slate-900">
                        Mix Queue (<span id="mix-file-count">0</span> files &bull; <span id="mix-total-pages">0</span> pages)
                    </h3>
                    <p class="text-xs text-slate-500">Adjust file sequence or check Reverse Page Order for back-side scan stacks.</p>
                </div>
            </div>

            <div class="flex items-center gap-2">
                <button type="button" id="add-more-mix-btn" class="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer">
                    <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                    <span>Add PDF</span>
                </button>
                <label for="add-more-mix-input" class="sr-only">Add additional PDF files to mix</label>
                <input type="file" id="add-more-mix-input" name="add_more_mix_files" class="hidden" multiple accept=".pdf,application/pdf">
            </div>
        </div>

        <!-- File List -->
        <div id="mix-file-list" class="space-y-3">
            <!-- Rendered dynamically by JS -->
        </div>

        <!-- Interleave Controls -->
        <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div class="space-y-1.5">
                    <label for="mix-step-input" class="block text-xs font-bold text-slate-700 uppercase tracking-wider">Switch Every N Pages</label>
                    <input
                        type="number"
                        id="mix-step-input"
                        name="mix_step"
                        min="1"
                        max="50"
                        value="1"
                        class="w-full px-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-semibold"
                    >
                    <p class="text-[11px] text-slate-500">Default 1 takes Page 1 from File A, Page 1 from File B, etc.</p>
                </div>

                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <span class="block font-bold text-slate-700 uppercase tracking-wider mb-1 text-[10px]">Resulting Order Preview</span>
                    <p id="mix-sequence-preview" class="text-slate-600 font-mono text-[11px] leading-relaxed break-words">Add at least 2 PDFs to preview sequence.</p>
                </div>
            </div>

            <button
                type="button"
                id="mix-submit-btn"
                class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
                <i data-lucide="arrow-left-right" class="w-4 h-4"></i>
                <span>Alternate &amp; Mix PDFs</span>
            </button>

            <div id="mix-progress-container"></div>
        </div>

        <!-- In-Tool Ad Slot -->
        <?php render_ad_slot('in-tool'); ?>

        <!-- Result View -->
        <div id="result-view" class="hidden bg-emerald-50 border border-emerald-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
            <div class="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <i data-lucide="check-circle" class="w-8 h-8"></i>
            </div>
            <div>
                <h3 class="text-xl font-bold text-emerald-950">PDFs Interleaved Successfully!</h3>
                <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
            </div>
            <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                    type="button"
                    id="download-mixed-btn"
                    class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                    <i data-lucide="download" class="w-4 h-4"></i>
                    <span>Download Mixed PDF</span>
                </button>
                <button
                    type="button"
                    id="mix-reset-btn"
                    class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer"
                >
                    Mix More PDFs
                </button>
            </div>
        </div>
    </div>
</section>

<!-- SEO Steps, FAQs & Cross-Links -->
<?php render_tool_seo_sections($howToSteps, $faqs, 'alternate-mix-pdf'); ?>

<!-- Permissive Client Libraries -->
<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/alternate-mix-pdf.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
