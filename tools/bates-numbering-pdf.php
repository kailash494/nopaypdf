<?php
declare(strict_types=1);

/**
 * NoPayPDF - Bates Numbering PDF Tool
 * Multi-file continuous legal Bates stamping, optional case header, margin protection,
 * custom output filename patterns, and ZIP/PDF delivery.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('bates-numbering-pdf');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Queue One or Multiple Legal PDFs',
        'desc' => 'Drop all exhibits or discovery documents and arrange their exact processing sequence.',
    ],
    [
        'title' => 'Configure Bates Prefix & Counter',
        'desc' => 'Set your Prefix, Zero-Pad digits, starting number, optional Case Header line, position, and margin protection.',
    ],
    [
        'title' => 'Stamp & Download Exhibit Set',
        'desc' => 'Export continuous sequentially stamped PDFs cleanly as one PDF or a renamed multi-file ZIP archive.',
    ],
];

$faqs = [
    [
        'q' => 'Does Bates numbering continue sequentially across multiple PDF files?',
        'a' => 'Yes. If Exhibit A ends on EXH-000002, Exhibit B automatically starts at EXH-000003 across your ordered file queue.',
    ],
    [
        'q' => 'How can I ensure Bates stamps do not overlap exhibit text near the bottom edge?',
        'a' => 'Check "Increase Document Margins" to slightly scale existing content inward cleanly before stamping each Bates identifier.',
    ],
    [
        'q' => 'Can output files be renamed automatically with their Bates range or index?',
        'a' => 'Yes. Customize the Output Filename Pattern using placeholders such as [FILENUMBER], [BASENAME], [STARTBATES], or [ENDBATES].',
    ],
    [
        'q' => 'Are privileged legal filings or discovery sets uploaded to any server?',
        'a' => 'No. Stamping and ZIP archive generation run 100% client-side inside your browser with zero file uploads.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/bates-numbering-pdf/',
    'tool' => $tool,
    'faqs' => $faqs,
];

require_once __DIR__ . '/../includes/header.php';
?>

<?php render_tool_hero($tool); ?>

<section class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
    <div class="space-y-6">
        <div id="error-alert" role="alert" class="hidden bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 flex items-start gap-3">
            <i data-lucide="alert-circle" class="w-5 h-5 text-rose-600 shrink-0 mt-0.5"></i>
            <div class="flex-1 text-xs sm:text-sm" id="error-message"></div>
            <button type="button" id="error-dismiss-btn" aria-label="Dismiss error" class="text-rose-400 hover:text-rose-700 cursor-pointer">
                <i data-lucide="x" class="w-4 h-4"></i>
            </button>
        </div>

        <!-- Dropzone -->
        <div id="bates-dropzone" class="relative border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-3xl p-8 sm:p-12 text-center transition-all cursor-pointer shadow-xs hover:shadow-md group">
            <label for="bates-file-input" class="sr-only">Choose one or more PDFs for Bates numbering</label>
            <input type="file" id="bates-file-input" name="bates_files" class="hidden" multiple accept=".pdf,application/pdf">
            <div class="flex flex-col items-center justify-center space-y-4">
                <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform shadow-xs">
                    <i data-lucide="list-ordered" class="w-8 h-8"></i>
                </div>
                <div>
                    <h2 class="text-base sm:text-lg font-bold text-slate-900">Choose One or More PDFs for Bates Numbering</h2>
                    <p class="text-xs sm:text-sm text-slate-500 mt-1">
                        Apply continuous discovery numbers cleanly across an ordered set of legal PDFs.
                    </p>
                </div>
            </div>
        </div>

        <!-- Workspace -->
        <div id="bates-workspace" class="hidden space-y-6">
            <!-- Queue Header -->
            <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h3 class="text-sm font-bold text-slate-900">
                        Exhibit Queue (<span id="bates-file-count">0</span> files &bull; <span id="bates-total-pages">0</span> pages)
                    </h3>
                    <p id="bates-span-badge" class="text-xs font-semibold text-blue-700 mt-0.5">Total Span: EXH-000001</p>
                </div>
                <div class="flex items-center gap-2">
                    <button type="button" id="bates-add-more-btn" class="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                        <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                        <span>Add More PDFs</span>
                    </button>
                    <label for="bates-add-more-input" class="sr-only">Add additional PDFs to Bates queue</label>
                    <input type="file" id="bates-add-more-input" name="bates_add_more" class="hidden" multiple accept=".pdf,application/pdf">
                </div>
            </div>

            <!-- Reorderable File List -->
            <div id="bates-file-list" class="space-y-2.5">
                <!-- Populated by JS -->
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <!-- Settings Column (7 cols) -->
                <div class="lg:col-span-7 space-y-5">
                    <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                        <h3 class="text-xs font-bold text-slate-900 uppercase tracking-wider">Bates Format &amp; Counter</h3>

                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                            <div>
                                <label for="bates-prefix" class="block font-semibold text-slate-700 mb-1">Prefix</label>
                                <input type="text" id="bates-prefix" name="bates_prefix" value="EXH-" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono focus:bg-white">
                            </div>
                            <div>
                                <label for="bates-start-number" class="block font-semibold text-slate-700 mb-1">Start Number</label>
                                <input type="number" id="bates-start-number" name="bates_start_number" min="1" value="1" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold focus:bg-white">
                            </div>
                            <div>
                                <label for="bates-digits" class="block font-semibold text-slate-700 mb-1">Zero-Pad Digits</label>
                                <select id="bates-digits" name="bates_digits" class="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                                    <option value="4">4 digits (0001)</option>
                                    <option value="5">5 digits (00001)</option>
                                    <option value="6" selected>6 digits (000001)</option>
                                    <option value="7">7 digits (0000001)</option>
                                    <option value="8">8 digits (00000001)</option>
                                </select>
                            </div>
                            <div>
                                <label for="bates-suffix" class="block font-semibold text-slate-700 mb-1">Suffix</label>
                                <input type="text" id="bates-suffix" name="bates_suffix" value="" placeholder="Optional" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono focus:bg-white">
                            </div>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <div>
                                <label for="bates-case-header" class="block font-semibold text-slate-700 mb-1">Case / Exhibit Header (Optional)</label>
                                <input type="text" id="bates-case-header" name="bates_case_header" value="" placeholder="e.g. CONFIDENTIAL DISCOVERY" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white">
                            </div>
                            <div>
                                <label for="bates-position" class="block font-semibold text-slate-700 mb-1">Stamp Position</label>
                                <select id="bates-position" name="bates_position" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                                    <option value="bottom-right" selected>Bottom Right</option>
                                    <option value="bottom-center">Bottom Center</option>
                                    <option value="bottom-left">Bottom Left</option>
                                    <option value="top-right">Top Right</option>
                                    <option value="top-center">Top Center</option>
                                    <option value="top-left">Top Left</option>
                                </select>
                            </div>
                        </div>

                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2 border-t border-slate-100">
                            <div>
                                <label for="bates-font-family" class="block font-semibold text-slate-700 mb-1">Font</label>
                                <select id="bates-font-family" name="bates_font_family" class="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                                    <option value="Helvetica" selected>Helvetica / Sans</option>
                                    <option value="TimesRoman">Times Roman</option>
                                    <option value="Courier">Courier Mono</option>
                                    <option value="LiberationSans">Liberation Sans (Unicode)</option>
                                    <option value="LiberationSerif">Liberation Serif (Unicode)</option>
                                    <option value="LiberationMono">Liberation Mono (Unicode)</option>
                                </select>
                            </div>
                            <div>
                                <label for="bates-font-size" class="block font-semibold text-slate-700 mb-1">Size (6–36 pt)</label>
                                <input type="number" id="bates-font-size" name="bates_font_size" min="6" max="36" value="10" class="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                            </div>
                            <div>
                                <label for="bates-margin" class="block font-semibold text-slate-700 mb-1">Edge Margin</label>
                                <select id="bates-margin" name="bates_margin" class="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                                    <option value="20">20 pt (Tight)</option>
                                    <option value="30" selected>30 pt (Standard)</option>
                                    <option value="45">45 pt (Spacious)</option>
                                </select>
                            </div>
                            <div>
                                <label for="bates-color" class="block font-semibold text-slate-700 mb-1">Stamp Color</label>
                                <div class="flex items-center gap-1.5">
                                    <input type="color" id="bates-color" name="bates_color" value="#1e293b" class="w-8 h-8 rounded-lg border border-slate-300 p-0.5 bg-white cursor-pointer">
                                    <input type="text" id="bates-color-hex" name="bates_color_hex" aria-label="Bates stamp color hex" value="#1e293b" class="w-16 px-1.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg font-mono">
                                </div>
                            </div>
                        </div>

                        <label for="bates-increase-margins" class="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-blue-300 cursor-pointer text-xs">
                            <input type="checkbox" id="bates-increase-margins" name="bates_increase_margins" class="mt-0.5 w-4 h-4 rounded accent-blue-600">
                            <span>
                                <strong class="block font-semibold text-slate-800">Increase Document Margins</strong>
                                <span class="text-slate-500">Scale page content inward slightly so Bates stamps and case headers sit in dedicated whitespace.</span>
                            </span>
                        </label>

                        <div class="pt-2 border-t border-slate-100 text-xs space-y-1.5">
                            <label for="bates-filename-pattern" class="block font-semibold text-slate-700">Output Filename Pattern</label>
                            <input type="text" id="bates-filename-pattern" name="bates_filename_pattern" value="[FILENUMBER]-[BASENAME]" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono focus:bg-white">
                            <p class="text-[11px] text-slate-400">Tokens: <code>[FILENUMBER]</code>, <code>[BASENAME]</code>, <code>[STARTBATES]</code>, <code>[ENDBATES]</code></p>
                        </div>

                        <button type="button" id="bates-submit-btn" class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer">
                            <i data-lucide="list-ordered" class="w-4 h-4"></i>
                            <span>Apply Bates Numbers</span>
                        </button>
                        <div id="bates-progress-container"></div>
                    </div>
                </div>

                <!-- Live Preview Column (5 cols) -->
                <div class="lg:col-span-5">
                    <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
                        <div class="flex items-center justify-between text-xs">
                            <span class="font-bold text-slate-900 uppercase tracking-wider">Page 1 Preview</span>
                            <span id="bates-preview-file-label" class="text-slate-500 truncate max-w-[180px]">Exhibit #1</span>
                        </div>
                        <div class="relative w-full bg-slate-100 rounded-xl overflow-hidden flex items-center justify-center p-3 border border-slate-200 min-h-[360px]">
                            <div class="relative shadow-md rounded overflow-hidden">
                                <canvas id="bates-preview-canvas" class="block w-full h-auto bg-white"></canvas>
                                <canvas id="bates-overlay-canvas" class="absolute inset-0 pointer-events-none w-full h-full"></canvas>
                            </div>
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
                    <h3 class="text-xl font-bold text-emerald-950">Bates Stamping Completed!</h3>
                    <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
                </div>
                <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button type="button" id="download-bates-btn" class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer">
                        <i data-lucide="download" class="w-4 h-4"></i>
                        <span>Download Bates Stamped File</span>
                    </button>
                    <button type="button" id="bates-reset-btn" class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer">
                        Number Another Exhibit Set
                    </button>
                </div>
            </div>
        </div>
    </div>
</section>

<?php render_tool_seo_sections($howToSteps, $faqs, 'bates-numbering-pdf'); ?>

<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdn.jsdelivr.net/npm/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/bates-numbering-pdf.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
