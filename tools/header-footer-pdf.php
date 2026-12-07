<?php
declare(strict_types=1);

/**
 * NoPayPDF - Header & Footer Tool
 * Dedicated 6-slot Header & Footer studio with dynamic macros, margin protection,
 * mirrored facing pages, Liberation OFL Unicode fonts, and live multi-page preview.
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';

$tool = get_tool_by_slug('header-footer-pdf');
if (!$tool) {
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'title' => 'Upload Your PDF Document',
        'desc' => 'Select a PDF to inspect all pages in a synchronized live Header & Footer canvas preview.',
    ],
    [
        'title' => 'Customize 6 Header & Footer Slots',
        'desc' => 'Fill Left, Center, or Right slots, click macro chips ({n}, {roman}, {filename}, {date}), and set margin protection.',
    ],
    [
        'title' => 'Apply & Instant Download',
        'desc' => 'Stamp crisp vector text headers and footers across All, Odd, Even, or custom page ranges.',
    ],
];

$faqs = [
    [
        'q' => 'What macros can I insert into Headers and Footers?',
        'a' => 'Click any slot and insert {n} (page number), {total} (total pages), {roman} / {Roman} (Roman numerals), {filename} (document base filename), or {date} (today\'s ISO date).',
    ],
    [
        'q' => 'How does "Increase Document Margins" prevent overlap?',
        'a' => 'When checked, existing page artwork and text are proportionally scaled inward via PDF vector XObjects, creating dedicated blank top and bottom header/footer gutters.',
    ],
    [
        'q' => 'Can I mirror Left and Right headers for double-sided printing?',
        'a' => 'Yes. Enable "Mirror Left/Right on Even Pages" so outer margins alternate cleanly between odd and even pages in bound documents.',
    ],
    [
        'q' => 'Need dedicated legal Bates stamping across multiple files?',
        'a' => 'Try our continuous multi-file <a href="/bates-numbering-pdf/" class="text-blue-600 hover:text-blue-700 underline font-medium">Bates Numbering</a> tool or standalone <a href="/page-numbers/" class="text-blue-600 hover:text-blue-700 underline font-medium">Add Page Numbers</a> tool.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/header-footer-pdf/',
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
        <div id="hf-dropzone" class="relative border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-3xl p-8 sm:p-12 text-center transition-all cursor-pointer shadow-xs hover:shadow-md group">
            <label for="hf-file-input" class="sr-only">Choose PDF to add headers and footers</label>
            <input type="file" id="hf-file-input" name="hf_file" class="hidden" accept=".pdf,application/pdf">
            <div class="flex flex-col items-center justify-center space-y-4">
                <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform shadow-xs">
                    <i data-lucide="panel-top" class="w-8 h-8"></i>
                </div>
                <div>
                    <h2 class="text-base sm:text-lg font-bold text-slate-900">Choose a PDF to Add Headers &amp; Footers</h2>
                    <p class="text-xs sm:text-sm text-slate-500 mt-1">
                        Drag and drop your PDF here, or <span class="text-blue-600 font-semibold underline">browse files</span>
                    </p>
                </div>
            </div>
        </div>

        <!-- Active Studio Workspace -->
        <div id="hf-workspace" class="hidden space-y-6">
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
                <!-- Controls Column (7 cols) -->
                <div class="lg:col-span-7 space-y-5">
                    <!-- 6-Slot Header & Footer Inputs Card -->
                    <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h3 class="text-xs font-bold text-slate-900 uppercase tracking-wider">6 Header &amp; Footer Slots</h3>
                            <span class="text-[11px] text-slate-500">Focus any input, then click a macro chip:</span>
                        </div>

                        <!-- Macro Insertion Bar -->
                        <div id="hf-macro-chips" class="flex flex-wrap items-center gap-1.5 pb-2 border-b border-slate-100">
                            <button type="button" data-macro="{n}" class="hf-macro-btn px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-mono text-[11px] font-semibold cursor-pointer">+ {n}</button>
                            <button type="button" data-macro="{total}" class="hf-macro-btn px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-mono text-[11px] font-semibold cursor-pointer">+ {total}</button>
                            <button type="button" data-macro="{roman}" class="hf-macro-btn px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-mono text-[11px] font-semibold cursor-pointer">+ {roman}</button>
                            <button type="button" data-macro="{Roman}" class="hf-macro-btn px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-mono text-[11px] font-semibold cursor-pointer">+ {Roman}</button>
                            <button type="button" data-macro="{filename}" class="hf-macro-btn px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-mono text-[11px] font-semibold cursor-pointer">+ {filename}</button>
                            <button type="button" data-macro="{date}" class="hf-macro-btn px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-mono text-[11px] font-semibold cursor-pointer">+ {date}</button>
                        </div>

                        <!-- Header Row -->
                        <div class="space-y-1.5">
                            <span class="block text-xs font-semibold text-slate-700">Header Row (Top)</span>
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div>
                                    <label for="hf-hdr-left" class="sr-only">Header Left</label>
                                    <input type="text" id="hf-hdr-left" name="hf_hdr_left" placeholder="Top Left (e.g. {filename})" class="hf-slot-input w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500">
                                </div>
                                <div>
                                    <label for="hf-hdr-center" class="sr-only">Header Center</label>
                                    <input type="text" id="hf-hdr-center" name="hf_hdr_center" placeholder="Top Center" class="hf-slot-input w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500">
                                </div>
                                <div>
                                    <label for="hf-hdr-right" class="sr-only">Header Right</label>
                                    <input type="text" id="hf-hdr-right" name="hf_hdr_right" placeholder="Top Right (e.g. {date})" class="hf-slot-input w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500">
                                </div>
                            </div>
                        </div>

                        <!-- Footer Row -->
                        <div class="space-y-1.5">
                            <span class="block text-xs font-semibold text-slate-700">Footer Row (Bottom)</span>
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div>
                                    <label for="hf-ftr-left" class="sr-only">Footer Left</label>
                                    <input type="text" id="hf-ftr-left" name="hf_ftr_left" placeholder="Bottom Left" class="hf-slot-input w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500">
                                </div>
                                <div>
                                    <label for="hf-ftr-center" class="sr-only">Footer Center</label>
                                    <input type="text" id="hf-ftr-center" name="hf_ftr_center" placeholder="Bottom Center (Page {n} of {total})" value="Page {n} of {total}" class="hf-slot-input w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500">
                                </div>
                                <div>
                                    <label for="hf-ftr-right" class="sr-only">Footer Right</label>
                                    <input type="text" id="hf-ftr-right" name="hf_ftr_right" placeholder="Bottom Right" class="hf-slot-input w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500">
                                </div>
                            </div>
                        </div>

                        <!-- Toggles & Starting Number -->
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 items-center text-xs">
                            <div>
                                <label for="hf-start-number" class="block font-semibold text-slate-700 mb-1">Start Counter At</label>
                                <input type="number" id="hf-start-number" name="hf_start_number" min="1" value="1" class="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white font-semibold">
                            </div>
                            <label for="hf-skip-first" class="flex items-center gap-2 cursor-pointer font-medium text-slate-700 pt-3 sm:pt-5">
                                <input type="checkbox" id="hf-skip-first" name="hf_skip_first" class="w-4 h-4 rounded accent-blue-600">
                                <span>Skip Page 1 (Cover)</span>
                            </label>
                            <label for="hf-mirror-even" class="flex items-center gap-2 cursor-pointer font-medium text-slate-700 pt-1 sm:pt-5">
                                <input type="checkbox" id="hf-mirror-even" name="hf_mirror_even" class="w-4 h-4 rounded accent-blue-600">
                                <span>Mirror Even Pages</span>
                            </label>
                        </div>
                    </div>

                    <!-- Styling, Margin Protection & Page Scope Card -->
                    <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                            <div>
                                <label for="hf-font-family" class="block font-semibold text-slate-700 mb-1">Font</label>
                                <select id="hf-font-family" name="hf_font_family" class="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                                    <option value="Helvetica" selected>Helvetica / Sans</option>
                                    <option value="TimesRoman">Times Roman</option>
                                    <option value="Courier">Courier Mono</option>
                                    <option value="LiberationSans">Liberation Sans (Unicode)</option>
                                    <option value="LiberationSerif">Liberation Serif (Unicode)</option>
                                    <option value="LiberationMono">Liberation Mono (Unicode)</option>
                                </select>
                            </div>
                            <div>
                                <label for="hf-font-size" class="block font-semibold text-slate-700 mb-1">Size (6–36 pt)</label>
                                <input type="number" id="hf-font-size" name="hf_font_size" min="6" max="36" value="10" class="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                            </div>
                            <div>
                                <label for="hf-margin" class="block font-semibold text-slate-700 mb-1">Edge Margin</label>
                                <select id="hf-margin" name="hf_margin" class="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl font-medium">
                                    <option value="20">20 pt (Tight)</option>
                                    <option value="30" selected>30 pt (Standard)</option>
                                    <option value="45">45 pt (Spacious)</option>
                                </select>
                            </div>
                            <div>
                                <label for="hf-color" class="block font-semibold text-slate-700 mb-1">Text Color</label>
                                <div class="flex items-center gap-1.5">
                                    <input type="color" id="hf-color" name="hf_color" value="#334155" class="w-8 h-8 rounded-lg border border-slate-300 p-0.5 bg-white cursor-pointer">
                                    <input type="text" id="hf-color-hex" name="hf_color_hex" aria-label="Header and footer color hex" value="#334155" class="w-16 px-1.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg font-mono">
                                </div>
                            </div>
                        </div>

                        <label for="hf-increase-margins" class="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-blue-300 cursor-pointer text-xs">
                            <input type="checkbox" id="hf-increase-margins" name="hf_increase_margins" class="mt-0.5 w-4 h-4 rounded accent-blue-600">
                            <span>
                                <strong class="block font-semibold text-slate-800">Increase Document Margins</strong>
                                <span class="text-slate-500">Scale page content inward cleanly via vector embedding so headers and footers never overlap existing content.</span>
                            </span>
                        </label>

                        <div class="pt-2 border-t border-slate-100 space-y-2 text-xs">
                            <span class="block font-semibold text-slate-700">Apply To Pages:</span>
                            <div class="flex flex-wrap items-center gap-4 font-medium text-slate-700">
                                <label for="hf-scope-all" class="flex items-center gap-1.5 cursor-pointer">
                                    <input type="radio" id="hf-scope-all" name="hf-scope" value="all" checked class="accent-blue-600">
                                    <span>All Pages</span>
                                </label>
                                <label for="hf-scope-odd" class="flex items-center gap-1.5 cursor-pointer">
                                    <input type="radio" id="hf-scope-odd" name="hf-scope" value="odd" class="accent-blue-600">
                                    <span>Odd Only</span>
                                </label>
                                <label for="hf-scope-even" class="flex items-center gap-1.5 cursor-pointer">
                                    <input type="radio" id="hf-scope-even" name="hf-scope" value="even" class="accent-blue-600">
                                    <span>Even Only</span>
                                </label>
                                <label for="hf-scope-custom" class="flex items-center gap-1.5 cursor-pointer">
                                    <input type="radio" id="hf-scope-custom" name="hf-scope" value="custom" class="accent-blue-600">
                                    <span>Custom Range</span>
                                </label>
                            </div>
                            <input type="text" id="hf-custom-range" name="hf_custom_range" aria-label="Custom page range for headers and footers" placeholder="e.g. 2-10, 15" class="hidden w-full max-w-xs px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl">
                        </div>

                        <button type="button" id="hf-submit-btn" class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer">
                            <i data-lucide="panel-top" class="w-4 h-4"></i>
                            <span>Apply Header &amp; Footer to PDF</span>
                        </button>
                        <div id="hf-progress-container"></div>
                    </div>
                </div>

                <!-- Preview Column (5 cols) -->
                <div class="lg:col-span-5 space-y-4">
                    <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="text-xs font-bold text-slate-900 uppercase tracking-wider">Live Page Preview</span>
                            <div class="flex items-center gap-1.5 text-xs">
                                <button type="button" id="hf-prev-page-btn" aria-label="Previous preview page" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer">&lsaquo; Prev</button>
                                <span id="hf-preview-page-label" class="font-semibold text-slate-700 px-1.5 tabular-nums">Page 1 of 1</span>
                                <button type="button" id="hf-next-page-btn" aria-label="Next preview page" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold disabled:opacity-40 cursor-pointer">Next &rsaquo;</button>
                            </div>
                        </div>

                        <div class="relative w-full bg-slate-100 rounded-xl overflow-hidden flex items-center justify-center p-3 border border-slate-200 min-h-[380px]">
                            <div class="relative shadow-md rounded overflow-hidden">
                                <canvas id="hf-preview-canvas" class="block w-full h-auto bg-white"></canvas>
                                <canvas id="hf-overlay-canvas" class="absolute inset-0 pointer-events-none w-full h-full"></canvas>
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
                    <h3 class="text-xl font-bold text-emerald-950">Headers &amp; Footers Added!</h3>
                    <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
                </div>
                <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button type="button" id="download-hf-btn" class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer">
                        <i data-lucide="download" class="w-4 h-4"></i>
                        <span>Download Updated PDF</span>
                    </button>
                    <button type="button" id="hf-reset-btn" class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer">
                        Process Another PDF
                    </button>
                </div>
            </div>
        </div>
    </div>
</section>

<?php render_tool_seo_sections($howToSteps, $faqs, 'header-footer-pdf'); ?>

<?php
$extraScripts = [
    'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
    'https://cdn.jsdelivr.net/npm/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    '/assets/js/pdf-render.js?v=' . APP_VERSION,
    '/assets/js/tools/header-footer-pdf.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
