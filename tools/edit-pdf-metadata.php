<?php
declare(strict_types=1);

/**
 * NoPayPDF - Edit & Strip PDF Metadata Tool
 * Inspect and edit PDF document properties (Title, Author, Subject, Keywords,
 * Creator, Producer) or strip all Info/XMP metadata in one click locally.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('edit-pdf-metadata');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Upload Your PDF Document',
        'desc' => 'Drop a PDF to inspect existing document properties, Info dictionary entries, and embedded XMP XML metadata.',
    ],
    [
        'title' => 'Edit Properties or Strip All Metadata',
        'desc' => 'Update Title, Author, Subject, Keywords, Creator, or Producer—or click Strip All Metadata for a clean privacy export.',
    ],
    [
        'title' => 'Download Updated PDF',
        'desc' => 'Save your privacy-cleaned or metadata-tagged PDF directly on your device without server uploads.',
    ],
];

$faqs = [
    [
        'q' => 'What does "Strip All Metadata (Privacy Clean)" remove?',
        'a' => 'It deletes every entry in the PDF Info dictionary (including Title, Author, Subject, Keywords, Creator, Producer, CreationDate, and ModDate) and deletes the XML XMP /Metadata stream from the PDF catalog.',
    ],
    [
        'q' => 'Does Edit Metadata preserve existing Producer and Creator fields until I change them?',
        'a' => 'Yes. Unlike tools that overwrite Producer metadata on load, our editor opens documents with metadata preservation enabled so you see the exact properties stored inside the file.',
    ],
    [
        'q' => 'Does changing or stripping metadata alter page content or formatting?',
        'a' => 'No. All page artwork, fonts, bookmarks, and interactive forms remain untouched unless you modify document metadata fields.',
    ],
    [
        'q' => 'Need to lock or flatten sensitive PDF documents too?',
        'a' => 'You can password-protect exports with <a href="/protect-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Protect PDF</a> or bake annotations with <a href="/flatten-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Flatten PDF</a>.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/edit-pdf-metadata/',
    'tool' => $tool,
    'faqs' => $faqs,
];

require_once __DIR__ . '/../includes/header.php';
?>

<?php render_tool_hero($tool); ?>

<section class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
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
        <div id="meta-dropzone" class="relative border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-3xl p-8 sm:p-12 text-center transition-all cursor-pointer shadow-xs hover:shadow-md group">
            <label for="meta-file-input" class="sr-only">Choose PDF to view, edit, or strip metadata</label>
            <input type="file" id="meta-file-input" name="meta_file" class="hidden" accept=".pdf,application/pdf">
            <div class="flex flex-col items-center justify-center space-y-4">
                <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform shadow-xs">
                    <i data-lucide="file-cog" class="w-8 h-8"></i>
                </div>
                <div>
                    <h2 class="text-base sm:text-lg font-bold text-slate-900">Choose a PDF to Edit or Strip Metadata</h2>
                    <p class="text-xs sm:text-sm text-slate-500 mt-1">
                        Drag and drop your PDF here, or <span class="text-blue-600 font-semibold underline">browse files</span>
                    </p>
                </div>
            </div>
        </div>

        <!-- Active Workspace -->
        <div id="meta-workspace" class="hidden space-y-6">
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

            <!-- Read-Only Document Diagnostics -->
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <span class="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Page Count</span>
                    <span id="meta-diag-pages" class="block text-sm font-bold text-slate-900 mt-1">0</span>
                </div>
                <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <span class="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider">PDF Version</span>
                    <span id="meta-diag-version" class="block text-sm font-bold text-slate-900 mt-1">--</span>
                </div>
                <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <span class="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Info Entries</span>
                    <span id="meta-diag-info-count" class="block text-sm font-bold text-slate-900 mt-1">0 keys</span>
                </div>
                <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                    <span class="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider">XMP Stream</span>
                    <span id="meta-diag-xmp" class="block text-sm font-bold text-slate-900 mt-1">None</span>
                </div>
            </div>

            <!-- Editable Metadata Fields Card -->
            <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h3 class="text-sm font-bold text-slate-900">Document Properties (PDF Info Dictionary)</h3>
                        <p class="text-xs text-slate-500 mt-0.5">Edit any property below, or wipe everything for anonymous sharing.</p>
                    </div>
                    <button type="button" id="meta-strip-btn" class="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs flex items-center gap-2 transition-colors cursor-pointer">
                        <i data-lucide="eraser" class="w-4 h-4"></i>
                        <span>Strip All Metadata (Privacy Clean)</span>
                    </button>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                        <label for="meta-title" class="block font-semibold text-slate-700 mb-1">Title</label>
                        <input type="text" id="meta-title" name="meta_title" placeholder="Document title" class="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500">
                    </div>
                    <div>
                        <label for="meta-author" class="block font-semibold text-slate-700 mb-1">Author</label>
                        <input type="text" id="meta-author" name="meta_author" placeholder="Author name or organization" class="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500">
                    </div>
                    <div class="sm:col-span-2">
                        <label for="meta-subject" class="block font-semibold text-slate-700 mb-1">Subject / Description</label>
                        <input type="text" id="meta-subject" name="meta_subject" placeholder="Short summary or subject matter" class="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500">
                    </div>
                    <div class="sm:col-span-2">
                        <label for="meta-keywords" class="block font-semibold text-slate-700 mb-1">Keywords (comma-separated)</label>
                        <input type="text" id="meta-keywords" name="meta_keywords" placeholder="invoice, contract, 2026" class="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500">
                    </div>
                    <div>
                        <label for="meta-creator" class="block font-semibold text-slate-700 mb-1">Creator Tool</label>
                        <input type="text" id="meta-creator" name="meta_creator" placeholder="Originating software" class="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500">
                    </div>
                    <div>
                        <label for="meta-producer" class="block font-semibold text-slate-700 mb-1">PDF Producer</label>
                        <input type="text" id="meta-producer" name="meta_producer" placeholder="PDF library or generator" class="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500">
                    </div>
                </div>

                <label for="meta-remove-xmp" class="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-blue-300 cursor-pointer text-xs">
                    <input type="checkbox" id="meta-remove-xmp" name="meta_remove_xmp" class="mt-0.5 w-4 h-4 rounded accent-blue-600">
                    <span>
                        <strong class="block font-semibold text-slate-800">Also Remove Embedded XMP /Metadata Stream When Saving</strong>
                        <span class="text-slate-500">Ensures hidden XML tool history in the document catalog stays cleared alongside Info fields.</span>
                    </span>
                </label>

                <button type="button" id="meta-save-btn" class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer">
                    <i data-lucide="save" class="w-4 h-4"></i>
                    <span>Save Updated Metadata</span>
                </button>
                <div id="meta-progress-container"></div>
            </div>

            <?php render_ad_slot('in-tool'); ?>

            <!-- Result View -->
            <div id="result-view" class="hidden bg-emerald-50 border border-emerald-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
                <div class="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                    <i data-lucide="check-circle" class="w-8 h-8"></i>
                </div>
                <div>
                    <h3 id="result-title" class="text-xl font-bold text-emerald-950">Metadata Updated!</h3>
                    <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
                </div>
                <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button type="button" id="download-meta-btn" class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer">
                        <i data-lucide="download" class="w-4 h-4"></i>
                        <span>Download Updated PDF</span>
                    </button>
                    <button type="button" id="meta-reset-btn" class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer">
                        Process Another PDF
                    </button>
                </div>
            </div>
        </div>
    </div>
</section>

<?php render_tool_seo_sections($howToSteps, $faqs, 'edit-pdf-metadata'); ?>

<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    '/assets/js/tools/edit-pdf-metadata.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
