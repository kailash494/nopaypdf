<?php
declare(strict_types=1);

/**
 * NoPayPDF - Flatten PDF Tool
 * Mode 1: Vector AcroForm flattening (keeps text sharp)
 * Mode 2: Full raster read-only flattening (locks every layer & signature)
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('flatten-pdf');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Upload Your PDF Document',
        'desc' => 'Drop an interactive PDF form, signed agreement, or annotated file directly into the browser dropzone.',
    ],
    [
        'title' => 'Select Flatten Mode',
        'desc' => 'Choose Vector Form Flatten to lock AcroForm inputs with selectable text, or Read-Only Flatten to freeze every visual layer.',
    ],
    [
        'title' => 'Flatten & Download',
        'desc' => 'Click Flatten PDF and download your non-editable document immediately with zero server uploads.',
    ],
];

$faqs = [
    [
        'q' => 'What is the difference between Vector Form Flatten and Flatten Everything?',
        'a' => 'Vector Form Flatten converts interactive form fields (text inputs, checkboxes, dropdowns) permanently into static PDF content while keeping all text crisp and searchable. Flatten Everything renders every layer, stamp, and annotation into static pixels so nothing can be edited.',
    ],
    [
        'q' => 'Does Flatten PDF work if my document has zero interactive form fields?',
        'a' => 'Yes. Vector mode safely finalizes the file and reports 0 flattened fields cleanly, while Flatten Everything (Read-Only) converts any document into static non-editable pages.',
    ],
    [
        'q' => 'Can I remove clickable links or highlights without rasterizing?',
        'a' => 'Yes! Use our companion <a href="/delete-pdf-annotations/" class="text-blue-600 hover:text-blue-700 underline font-medium">Remove PDF Annotations</a> tool to strip comments, highlights, and notes by subtype without converting text into images.',
    ],
    [
        'q' => 'Are my filled tax, HR, or legal forms uploaded anywhere?',
        'a' => 'No. All PDF inspection, form flattening, and rendering occur 100% locally inside your web browser memory.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/flatten-pdf/',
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
        <div id="flatten-dropzone" class="dropzone-container border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-3xl p-10 sm:p-14 text-center bg-white cursor-pointer shadow-xs transition-all flex flex-col items-center justify-center">
            <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                <i data-lucide="layers-2" class="w-8 h-8"></i>
            </div>
            <h2 class="text-xl sm:text-2xl font-bold text-slate-900">Choose a PDF File to Flatten</h2>
            <p class="text-xs sm:text-sm text-slate-500 mt-2 max-w-md">
                Lock interactive AcroForm fields into crisp vectors or convert entire pages into read-only static prints.
            </p>
            <button type="button" class="mt-6 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-sm transition-colors pointer-events-none">
                Select PDF File
            </button>
            <label for="flatten-file-input" class="sr-only">Choose a PDF file to flatten</label>
            <input type="file" id="flatten-file-input" name="flatten_file" class="hidden" accept=".pdf,application/pdf">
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
                        <span id="doc-field-count" class="font-semibold text-blue-700">0 interactive form fields</span>
                    </p>
                </div>
            </div>

            <button type="button" id="change-file-btn" class="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0">
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                <span>Change File</span>
            </button>
        </div>

        <!-- Flattening Mode Card -->
        <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                <i data-lucide="sliders" class="w-4 h-4 text-blue-600"></i>
                <span>Choose Flattening Method</span>
            </h3>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label for="flatten-mode-vector" class="flatten-mode-card flex items-start gap-3 p-4 rounded-2xl border-2 border-blue-600 bg-blue-50/40 cursor-pointer transition-all" data-mode="vector">
                    <input type="radio" id="flatten-mode-vector" name="flatten-mode" value="vector" checked class="mt-0.5 accent-blue-600">
                    <div class="min-w-0 flex-1">
                        <div class="flex flex-wrap items-center gap-1.5">
                            <span class="text-xs sm:text-sm font-bold text-slate-900">Vector Form Flatten</span>
                            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Default &bull; Sharp Text</span>
                        </div>
                        <p class="text-xs text-slate-600 mt-1 leading-relaxed">
                            Permanently bakes AcroForm fields into vector page content while preserving selectable text and small file size.
                        </p>
                    </div>
                </label>

                <label for="flatten-mode-raster" class="flatten-mode-card flex items-start gap-3 p-4 rounded-2xl border border-slate-200 hover:border-slate-300 bg-white cursor-pointer transition-all" data-mode="raster">
                    <input type="radio" id="flatten-mode-raster" name="flatten-mode" value="raster" class="mt-0.5 accent-blue-600">
                    <div class="min-w-0 flex-1">
                        <span class="block text-xs sm:text-sm font-bold text-slate-900">Flatten Everything (Read-Only)</span>
                        <p class="text-xs text-slate-600 mt-1 leading-relaxed">
                            Renders all text, forms, annotations, transparency layers, and signatures into non-editable static print pages.
                        </p>
                    </div>
                </label>
            </div>

            <!-- DPI Control (Visible when Read-Only mode selected) -->
            <div id="flatten-dpi-group" class="hidden pt-3 border-t border-slate-100 max-w-sm space-y-1.5">
                <label for="flatten-dpi-select" class="block text-xs font-bold text-slate-700 uppercase tracking-wider">Render Quality (DPI)</label>
                <select id="flatten-dpi-select" name="flatten_dpi" class="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500">
                    <option value="150" selected>Standard (150 DPI) &bull; Balanced size</option>
                    <option value="220">High (220 DPI) &bull; Crisp print clarity</option>
                    <option value="300">Archival (300 DPI) &bull; Maximum detail</option>
                </select>
            </div>

            <button
                type="button"
                id="flatten-submit-btn"
                class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
                <i data-lucide="layers-2" class="w-4 h-4"></i>
                <span>Flatten PDF Now</span>
            </button>

            <div id="flatten-progress-container"></div>
        </div>

        <!-- In-Tool Ad Slot -->
        <?php render_ad_slot('in-tool'); ?>

        <!-- Result View -->
        <div id="result-view" class="hidden bg-emerald-50 border border-emerald-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
            <div class="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <i data-lucide="check-circle" class="w-8 h-8"></i>
            </div>
            <div>
                <h3 class="text-xl font-bold text-emerald-950">PDF Flattened Successfully!</h3>
                <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
            </div>
            <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                    type="button"
                    id="download-flattened-btn"
                    class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                    <i data-lucide="download" class="w-4 h-4"></i>
                    <span>Download Flattened PDF</span>
                </button>
                <button
                    type="button"
                    id="flatten-reset-btn"
                    class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer"
                >
                    Flatten Another PDF
                </button>
            </div>
        </div>
    </div>
</section>

<!-- SEO Steps, FAQs & Cross-Links -->
<?php render_tool_seo_sections($howToSteps, $faqs, 'flatten-pdf'); ?>

<!-- Permissive Client Libraries -->
<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/flatten-pdf.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
