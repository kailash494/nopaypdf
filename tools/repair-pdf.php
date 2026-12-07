<?php
declare(strict_types=1);

/**
 * NoPayPDF - Repair PDF Tool
 * Multi-tier client-side structural recovery: QPDF diagnostics & rewrite,
 * bounded JavaScript XRef/Catalog/Trailer rebuilder, and lenient pdf-lib salvage.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('repair-pdf');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Select Your Damaged PDF File',
        'desc' => 'Drop a corrupted or unreadable PDF onto the tool to analyze its internal cross-reference table and trailer.',
    ],
    [
        'title' => 'Run Multi-Tier Browser Recovery',
        'desc' => 'Our engine diagnoses structure issues, rebuilds damaged XRef tables/startxref offsets, and normalizes streams.',
    ],
    [
        'title' => 'Verify & Download Repaired PDF',
        'desc' => 'Review recovered page count, diagnostics log, and Page 1 preview before downloading your repaired PDF.',
    ],
];

$faqs = [
    [
        'q' => 'What types of PDF damage can Repair PDF recover locally?',
        'a' => 'Browser recovery fixes broken or missing cross-reference tables (xref), corrupted startxref pointers, missing %%EOF end-of-file markers, trailing download garbage, and minor object-stream inconsistencies.',
    ],
    [
        'q' => 'Are there limits to client-side PDF repair?',
        'a' => 'Yes. If critical binary image data or page content streams inside the file were overwritten with zeros or severely truncated mid-transfer, no recovery tool can recreate deleted bytes. When partial objects survive, Repair PDF salvages all intact pages.',
    ],
    [
        'q' => 'Does Repair PDF upload my corrupted file to a server?',
        'a' => 'Never. Structural diagnosis and rebuilding run 100% locally in WebAssembly (QPDF WASM) and JavaScript inside your own browser.',
    ],
    [
        'q' => 'Need to unlock or shrink a recovered PDF afterward?',
        'a' => 'After recovering structure, try <a href="/compress-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Compress PDF</a> to reduce size or <a href="/unlock-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Unlock PDF</a> for password-protected files.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/repair-pdf/',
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
        <div id="repair-dropzone" class="relative border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-3xl p-8 sm:p-12 text-center transition-all cursor-pointer shadow-xs hover:shadow-md group">
            <label for="repair-file-input" class="sr-only">Choose damaged PDF file to analyze and repair</label>
            <input type="file" id="repair-file-input" name="repair_file" class="hidden" accept=".pdf,application/pdf">
            <div class="flex flex-col items-center justify-center space-y-4">
                <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform shadow-xs">
                    <i data-lucide="wrench" class="w-8 h-8"></i>
                </div>
                <div>
                    <h2 class="text-base sm:text-lg font-bold text-slate-900">Choose a Damaged PDF to Repair</h2>
                    <p class="text-xs sm:text-sm text-slate-500 mt-1">
                        Drag and drop your PDF here, or <span class="text-blue-600 font-semibold underline">browse files</span>
                    </p>
                </div>
            </div>
        </div>

        <!-- Active Workspace -->
        <div id="repair-workspace" class="hidden space-y-6">
            <!-- File Summary Header -->
            <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div class="flex items-center gap-3.5 min-w-0">
                    <div class="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                        <i data-lucide="file-text" class="w-6 h-6"></i>
                    </div>
                    <div class="min-w-0">
                        <h3 id="file-name-label" class="text-sm font-bold text-slate-900 truncate">damaged.pdf</h3>
                        <p id="file-meta-label" class="text-xs text-slate-500 mt-0.5">0 KB</p>
                    </div>
                </div>
                <button type="button" id="change-file-btn" class="px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer self-end sm:self-auto">
                    Change File
                </button>
            </div>

            <!-- Repair Action & Honest Scope Notice -->
            <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                <div class="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
                    <strong>Client-Side Recovery Scope:</strong> Repairs broken cross-reference tables (<code>xref</code>), corrupted <code>startxref</code> offsets, missing <code>%%EOF</code> markers, and trailing garbage locally in WebAssembly. Destroyed or zero-filled binary streams cannot be reconstructed.
                </div>

                <button type="button" id="repair-submit-btn" class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer">
                    <i data-lucide="wrench" class="w-4 h-4"></i>
                    <span>Diagnose &amp; Repair PDF</span>
                </button>
                <div id="repair-progress-container"></div>
            </div>

            <!-- Diagnostics & Preview Card -->
            <div id="repair-diagnostics" class="hidden grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div class="lg:col-span-7 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                    <h3 class="text-xs font-bold text-slate-900 uppercase tracking-wider">Recovery Diagnostics</h3>

                    <div class="grid grid-cols-2 gap-3 text-xs">
                        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                            <span class="block text-[11px] font-semibold text-slate-500">Original Check</span>
                            <span id="diag-initial-status" class="block font-bold text-slate-900 mt-1">--</span>
                        </div>
                        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                            <span class="block text-[11px] font-semibold text-slate-500">Recovery Engine</span>
                            <span id="diag-method" class="block font-bold text-blue-700 mt-1">--</span>
                        </div>
                        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                            <span class="block text-[11px] font-semibold text-slate-500">Recovered Pages</span>
                            <span id="diag-pages" class="block font-bold text-emerald-700 mt-1">--</span>
                        </div>
                        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                            <span class="block text-[11px] font-semibold text-slate-500">Output Size</span>
                            <span id="diag-size" class="block font-bold text-slate-900 mt-1">--</span>
                        </div>
                    </div>

                    <div class="space-y-1.5">
                        <label for="repair-log-output" class="block text-xs font-semibold text-slate-700">Diagnostic Output Log</label>
                        <textarea id="repair-log-output" name="repair_log_output" readonly rows="5" class="w-full p-3 rounded-xl bg-slate-900 text-slate-100 font-mono text-[11px] border border-slate-700 resize-y"></textarea>
                    </div>
                </div>

                <div class="lg:col-span-5 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
                    <span class="block text-xs font-bold text-slate-900 uppercase tracking-wider">Recovered Page 1 Preview</span>
                    <div class="relative w-full bg-slate-100 rounded-xl overflow-hidden flex items-center justify-center p-3 border border-slate-200 min-h-[260px]">
                        <canvas id="repair-preview-canvas" class="block max-w-full h-auto bg-white shadow-md rounded"></canvas>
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
                    <h3 class="text-xl font-bold text-emerald-950">PDF Repaired Successfully!</h3>
                    <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
                </div>
                <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button type="button" id="download-repair-btn" class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer">
                        <i data-lucide="download" class="w-4 h-4"></i>
                        <span>Download Repaired PDF</span>
                    </button>
                    <button type="button" id="repair-reset-btn" class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer">
                        Repair Another PDF
                    </button>
                </div>
            </div>
        </div>
    </div>
</section>

<?php render_tool_seo_sections($howToSteps, $faqs, 'repair-pdf'); ?>

<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    '/assets/vendor/qpdf/qpdf.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/qpdf-client.js?v=' . APP_VERSION,
    '/assets/js/tools/repair-pdf.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
