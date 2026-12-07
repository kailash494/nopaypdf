<?php
declare(strict_types=1);

/**
 * NoPayPDF - PDF to Text Converter Tool
 * Extracts text in reading order via PDF.js getTextContent(), with preview, copy & .txt download.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('extract-text-from-pdf');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Upload a Searchable PDF',
        'desc' => 'Drop your PDF file to extract all embedded text runs instantly right inside your browser.',
    ],
    [
        'title' => 'Adjust Scope & Page Headers',
        'desc' => 'Choose all pages or a custom range, and toggle optional per-page dividers before copying.',
    ],
    [
        'title' => 'Copy or Download .TXT',
        'desc' => 'Inspect word and character counts in the live editor, copy text with one click, or save a UTF-8 .txt file.',
    ],
];

$faqs = [
    [
        'q' => 'What if my PDF contains only scanned images with no selectable text?',
        'a' => 'PDF to Text extracts native digital text layers instantaneously. If your document is a scanned image without selectable text, run it through our browser <a href="/ocr-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">OCR PDF</a> tool first.',
    ],
    [
        'q' => 'Does it reconstruct reading order across rotated pages?',
        'a' => 'Yes. Text coordinates are transformed into upright visual coordinates per page so lines and columns read cleanly top-to-bottom and left-to-right.',
    ],
    [
        'q' => 'Can I edit or review extracted text before saving the .txt file?',
        'a' => 'Yes. The extracted text appears inside an interactive preview editor showing live character and word counts.',
    ],
    [
        'q' => 'Are my documents uploaded to extract text?',
        'a' => 'No. Text extraction runs 100% client-side in your browser using PDF.js with zero server uploads.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/extract-text-from-pdf/',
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
        <div id="txt-dropzone" class="dropzone-container border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-3xl p-10 sm:p-14 text-center bg-white cursor-pointer shadow-xs transition-all flex flex-col items-center justify-center">
            <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                <i data-lucide="file-type" class="w-8 h-8"></i>
            </div>
            <h2 class="text-xl sm:text-2xl font-bold text-slate-900">Choose a PDF to Extract Plain Text</h2>
            <p class="text-xs sm:text-sm text-slate-500 mt-2 max-w-md">
                Reconstruct clean paragraphs and lines instantly in-browser for copying or exporting as UTF-8 .txt.
            </p>
            <button type="button" class="mt-6 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-sm transition-colors pointer-events-none">
                Select PDF File
            </button>
            <label for="txt-file-input" class="sr-only">Choose PDF file to convert to text</label>
            <input type="file" id="txt-file-input" name="txt_file" class="hidden" accept=".pdf,application/pdf">
        </div>
    </div>

    <!-- Workspace View -->
    <div id="workspace-view" class="hidden space-y-6">
        <!-- Document Bar -->
        <div class="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div class="flex items-center gap-3 overflow-hidden">
                <div class="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <i data-lucide="file-text" class="w-5 h-5"></i>
                </div>
                <div class="min-w-0">
                    <h3 id="doc-name" class="text-sm font-bold text-slate-900 truncate">document.pdf</h3>
                    <p class="text-xs text-slate-500 mt-0.5">
                        <span id="doc-size">0 KB</span> &bull; <span id="doc-page-count">0</span> pages
                    </p>
                </div>
            </div>

            <button type="button" id="change-file-btn" class="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer">
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                <span>Change File</span>
            </button>
        </div>

        <!-- Extraction Settings Card -->
        <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4 text-xs">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <label for="txt-include-headers" class="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                    <input type="checkbox" id="txt-include-headers" name="txt_include_headers" checked class="w-4 h-4 rounded accent-blue-600">
                    <span>Include Page Headers (<code>--- Page N ---</code>)</span>
                </label>

                <div class="flex flex-wrap items-center gap-4">
                    <label for="txt-scope-all" class="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                        <input type="radio" id="txt-scope-all" name="txt-scope" value="all" checked class="accent-blue-600">
                        <span>All Pages</span>
                    </label>
                    <label for="txt-scope-custom" class="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                        <input type="radio" id="txt-scope-custom" name="txt-scope" value="custom" class="accent-blue-600">
                        <span>Custom Range</span>
                    </label>
                    <input
                        type="text"
                        id="txt-custom-range"
                        name="txt_custom_range"
                        aria-label="Custom page range for text extraction"
                        placeholder="e.g. 1-3, 5"
                        class="hidden w-36 px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                    <button
                        type="button"
                        id="extract-text-btn"
                        class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold transition-colors cursor-pointer"
                    >Extract Text</button>
                </div>
            </div>
        </div>

        <!-- Scanned / Empty Warning (conditional) -->
        <div id="txt-empty-notice" class="hidden p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
            <i data-lucide="info" class="w-4 h-4 text-amber-600 shrink-0 mt-0.5"></i>
            <p>
                No embedded digital text was detected on the selected pages. If this is an image scan, try our
                <a href="/ocr-pdf/" class="font-bold underline text-amber-950">OCR PDF</a> tool to recognize text visually.
            </p>
        </div>

        <!-- Extracted Text Preview & Export -->
        <div class="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-3 text-xs font-semibold text-slate-600">
                    <span>Words: <strong id="txt-word-count" class="text-slate-900 tabular-nums">0</strong></span>
                    <span>&bull;</span>
                    <span>Characters: <strong id="txt-char-count" class="text-slate-900 tabular-nums">0</strong></span>
                </div>

                <div class="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        id="copy-txt-btn"
                        class="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                        <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                        <span id="copy-txt-label">Copy All Text</span>
                    </button>
                    <button
                        type="button"
                        id="download-txt-btn"
                        class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                    >
                        <i data-lucide="download" class="w-3.5 h-3.5"></i>
                        <span>Download .TXT</span>
                    </button>
                </div>
            </div>

            <div>
                <label for="txt-preview-area" class="sr-only">Extracted plain text content</label>
                <textarea
                    id="txt-preview-area"
                    name="extracted_text_preview"
                    rows="14"
                    placeholder="Extracted PDF text will appear here..."
                    class="w-full p-4 rounded-2xl border border-slate-200 bg-slate-50 font-mono text-xs sm:text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed resize-y"
                ></textarea>
            </div>

            <div class="text-center pt-1">
                <button
                    type="button"
                    id="txt-reset-btn"
                    class="px-5 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold transition-colors cursor-pointer"
                >Extract From Another PDF</button>
            </div>
        </div>

        <!-- In-Tool Ad Slot -->
        <?php render_ad_slot('in-tool'); ?>
    </div>
</section>

<!-- SEO Steps, FAQs & Cross-Links -->
<?php render_tool_seo_sections($howToSteps, $faqs, 'extract-text-from-pdf'); ?>

<!-- Permissive Client Libraries -->
<?php
$extraScripts = [
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/extract-text-from-pdf.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
