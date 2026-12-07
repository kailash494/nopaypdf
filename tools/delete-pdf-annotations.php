<?php
declare(strict_types=1);

/**
 * NoPayPDF - Remove PDF Annotations Tool
 * Inspects /Annots subtypes and strips chosen annotations losslessly without rasterizing.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('delete-pdf-annotations');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Upload Annotated PDF',
        'desc' => 'Select any PDF document containing highlights, comments, drawings, stamps, or clickable hyperlinks.',
    ],
    [
        'title' => 'Choose Annotation Types to Strip',
        'desc' => 'Review exact annotation counts per subtype and check what to remove while optionally preserving links.',
    ],
    [
        'title' => 'Remove & Instant Download',
        'desc' => 'Click Remove Annotations to clean the document losslessly in your browser without rasterizing text.',
    ],
];

$faqs = [
    [
        'q' => 'Will removing annotations delete clickable links inside my PDF?',
        'a' => 'Not by default. Clickable Links (/Link) are unchecked by default so your table of contents, bookmarks, and URLs stay functional unless you explicitly choose to remove them.',
    ],
    [
        'q' => 'Does stripping annotations affect interactive form fields?',
        'a' => 'No. Interactive AcroForm fields (/Widget) are left untouched here. If you want to lock form values permanently, use our <a href="/flatten-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Flatten PDF</a> tool.',
    ],
    [
        'q' => 'Does removing comments or highlights lower text clarity?',
        'a' => 'No. Annotations live in a separate PDF layer array (/Annots), so deleting them keeps 100% of original fonts, vector drawings, and images completely unchanged.',
    ],
    [
        'q' => 'Are my documents sent to any server for cleanup?',
        'a' => 'No. Inspection and annotation removal run 100% client-side in your browser memory with zero uploads.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/delete-pdf-annotations/',
    'tool' => $tool,
    'faqs' => $faqs,
];

require_once __DIR__ . '/../includes/header.php';

$subtypeOptions = [
    ['id' => 'Highlight', 'label' => 'Highlights', 'checked' => true],
    ['id' => 'Underline', 'label' => 'Underlines', 'checked' => true],
    ['id' => 'StrikeOut', 'label' => 'Strikethroughs', 'checked' => true],
    ['id' => 'Text', 'label' => 'Sticky Notes', 'checked' => true],
    ['id' => 'FreeText', 'label' => 'Text Callouts', 'checked' => true],
    ['id' => 'Ink', 'label' => 'Ink Drawings', 'checked' => true],
    ['id' => 'Stamp', 'label' => 'Stamps', 'checked' => true],
    ['id' => 'Popup', 'label' => 'Comment Popups', 'checked' => true],
    ['id' => 'Other', 'label' => 'Shapes & Other', 'checked' => true],
    ['id' => 'Link', 'label' => 'Hyperlinks (Preserved by Default)', 'checked' => false],
];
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
        <div id="annots-dropzone" class="dropzone-container border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-3xl p-10 sm:p-14 text-center bg-white cursor-pointer shadow-xs transition-all flex flex-col items-center justify-center">
            <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                <i data-lucide="eraser" class="w-8 h-8"></i>
            </div>
            <h2 class="text-xl sm:text-2xl font-bold text-slate-900">Choose a PDF to Remove Annotations</h2>
            <p class="text-xs sm:text-sm text-slate-500 mt-2 max-w-md">
                Scan and strip highlights, notes, drawings, stamps, or comments by type without altering document quality.
            </p>
            <button type="button" class="mt-6 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-sm transition-colors pointer-events-none">
                Select PDF File
            </button>
            <label for="annots-file-input" class="sr-only">Choose a PDF file to inspect annotations</label>
            <input type="file" id="annots-file-input" name="annots_file" class="hidden" accept=".pdf,application/pdf">
        </div>
    </div>

    <!-- Workspace View -->
    <div id="workspace-view" class="hidden space-y-6">
        <!-- Document Summary Header -->
        <div class="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div class="flex items-center gap-3 overflow-hidden">
                <div class="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <i data-lucide="file-text" class="w-5 h-5"></i>
                </div>
                <div class="min-w-0">
                    <h3 id="doc-name" class="text-sm font-bold text-slate-900 truncate">document.pdf</h3>
                    <p class="text-xs text-slate-500 mt-0.5">
                        <span id="doc-size">0 KB</span> &bull; <span id="doc-page-count">0</span> pages &bull;
                        <span id="doc-annot-total" class="font-semibold text-blue-700">0 annotations detected</span>
                    </p>
                </div>
            </div>

            <button type="button" id="change-file-btn" class="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0">
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                <span>Change File</span>
            </button>
        </div>

        <!-- Detected Annotation Breakdown & Subtype Controls -->
        <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <i data-lucide="sliders" class="w-4 h-4 text-blue-600"></i>
                        <span>Annotation Types to Remove</span>
                    </h3>
                    <p class="text-xs text-slate-500 mt-0.5">Checked categories will be removed across targeted pages.</p>
                </div>

                <div class="flex flex-wrap items-center gap-1.5 text-xs">
                    <button type="button" id="annot-select-markup-btn" class="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold cursor-pointer">All Markup (Keep Links)</button>
                    <button type="button" id="annot-select-all-btn" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer">Select All</button>
                    <button type="button" id="annot-clear-btn" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold cursor-pointer">Clear</button>
                </div>
            </div>

            <div id="no-annots-notice" class="hidden p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                No removable markup annotations were detected in this PDF. You can still run cleanup or check another file.
            </div>

            <!-- Subtype Checkboxes Grid -->
            <div id="annot-subtype-list" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <?php foreach ($subtypeOptions as $opt):
                    $idKey = strtolower($opt['id']);
                ?>
                    <label for="annot-chk-<?= htmlspecialchars($idKey, ENT_QUOTES, 'UTF-8') ?>" class="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 hover:border-blue-300 bg-slate-50/50 cursor-pointer transition-colors">
                        <span class="flex items-center gap-2.5 min-w-0">
                            <input
                                type="checkbox"
                                id="annot-chk-<?= htmlspecialchars($idKey, ENT_QUOTES, 'UTF-8') ?>"
                                name="annot_type_<?= htmlspecialchars($idKey, ENT_QUOTES, 'UTF-8') ?>"
                                data-subtype="<?= htmlspecialchars($opt['id'], ENT_QUOTES, 'UTF-8') ?>"
                                <?= $opt['checked'] ? 'checked' : '' ?>
                                class="annot-subtype-chk w-4 h-4 rounded accent-blue-600 shrink-0"
                            >
                            <span class="text-xs font-semibold text-slate-800 truncate"><?= htmlspecialchars($opt['label'], ENT_QUOTES, 'UTF-8') ?></span>
                        </span>
                        <span
                            id="annot-count-<?= htmlspecialchars($idKey, ENT_QUOTES, 'UTF-8') ?>"
                            class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white border border-slate-200 text-slate-500 tabular-nums shrink-0"
                        >0</span>
                    </label>
                <?php endforeach; ?>
            </div>

            <!-- Page Scope -->
            <div class="pt-3 border-t border-slate-100 space-y-2">
                <span class="block text-xs font-bold text-slate-700 uppercase tracking-wider">Page Scope</span>
                <div class="flex items-center gap-5 text-xs font-medium text-slate-700">
                    <label for="annot-scope-all" class="flex items-center gap-1.5 cursor-pointer">
                        <input type="radio" id="annot-scope-all" name="annot-scope" value="all" checked class="accent-blue-600">
                        <span>All Pages</span>
                    </label>
                    <label for="annot-scope-custom" class="flex items-center gap-1.5 cursor-pointer">
                        <input type="radio" id="annot-scope-custom" name="annot-scope" value="custom" class="accent-blue-600">
                        <span>Custom Page Range</span>
                    </label>
                </div>
                <input
                    type="text"
                    id="annot-custom-range"
                    name="annot_custom_range"
                    aria-label="Custom annotation cleanup page range"
                    placeholder="e.g. 1-3, 5"
                    class="hidden w-full max-w-sm px-3.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
            </div>

            <button
                type="button"
                id="annots-submit-btn"
                class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
                <i data-lucide="eraser" class="w-4 h-4"></i>
                <span>Remove Selected Annotations</span>
            </button>

            <div id="annots-progress-container"></div>
        </div>

        <!-- In-Tool Ad Slot -->
        <?php render_ad_slot('in-tool'); ?>

        <!-- Result View -->
        <div id="result-view" class="hidden bg-emerald-50 border border-emerald-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
            <div class="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <i data-lucide="check-circle" class="w-8 h-8"></i>
            </div>
            <div>
                <h3 class="text-xl font-bold text-emerald-950">Annotations Cleaned Successfully!</h3>
                <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
            </div>
            <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                    type="button"
                    id="download-cleaned-btn"
                    class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                    <i data-lucide="download" class="w-4 h-4"></i>
                    <span>Download Clean PDF</span>
                </button>
                <button
                    type="button"
                    id="annots-reset-btn"
                    class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer"
                >
                    Clean Another PDF
                </button>
            </div>
        </div>
    </div>
</section>

<!-- SEO Steps, FAQs & Cross-Links -->
<?php render_tool_seo_sections($howToSteps, $faqs, 'delete-pdf-annotations'); ?>

<!-- Permissive Client Libraries -->
<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/delete-pdf-annotations.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
