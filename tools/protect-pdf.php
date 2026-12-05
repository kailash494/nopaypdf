<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/tool-registry.php';
require_once __DIR__ . '/../includes/tool-layout.php';
require_once __DIR__ . '/../includes/seo.php';
require_once __DIR__ . '/../includes/ad-slots.php';

$registry = get_tool_registry();
$tool = $registry['protect-pdf'] ?? null;
if (!$tool) {
    http_response_code(404);
    require __DIR__ . '/../pages/404.php';
    exit;
}

$howToSteps = [
    [
        'step' => 1,
        'title' => 'Upload PDF File',
        'desc' => 'Drag and drop your PDF into the upload area or select it from your device storage.',
    ],
    [
        'step' => 2,
        'title' => 'Set Password & Permissions',
        'desc' => 'Create a strong open password and optionally configure granular printing, copying, and modification permissions.',
    ],
    [
        'step' => 3,
        'title' => 'Download Encrypted PDF',
        'desc' => 'Encrypt your file locally using military-grade AES-256 security and download your protected document.',
    ],
];

$faqs = [
    [
        'q' => 'What encryption standard does NoPayPDF use?',
        'a' => 'NoPayPDF uses industry-standard 256-bit AES (Advanced Encryption Standard) encryption powered by QPDF WebAssembly. It is recognized globally as the gold standard for secure PDF document protection.',
    ],
    [
        'q' => 'How can I remove the password later if I no longer need protection?',
        'a' => 'If you have the valid password and want to permanently remove viewing and printing restrictions, you can decrypt the document with our in-browser <a href="/unlock-pdf/" class="text-brand-600 hover:text-brand-700 underline font-medium">Unlock PDF</a> tool.',
    ],
    [
        'q' => 'Can I stamp a visual confidentiality watermark in addition to encryption?',
        'a' => 'Yes. For complete security, you can stamp custom text notices or logos across every page with our <a href="/watermark-pdf/" class="text-brand-600 hover:text-brand-700 underline font-medium">Watermark PDF</a> tool before applying your password.',
    ],
    [
        'q' => 'Should I compress my PDF before encrypting it for email?',
        'a' => 'Yes. Encrypted PDF streams cannot be altered by third-party mail filters. We recommend running our <a href="/compress-pdf/" class="text-brand-600 hover:text-brand-700 underline font-medium">Compress PDF</a> tool first to ensure smooth delivery across inbox size limits.',
    ],
    [
        'q' => 'Can anyone (including NoPayPDF) see my password?',
        'a' => 'Never. All encryption runs strictly client-side inside your web browser. Neither your document nor your entered password is ever sent across the network or stored on any server.',
    ],
    [
        'q' => 'What is the difference between an Open Password and an Owner Password?',
        'a' => 'An Open Password (User Password) is required to view and open the PDF. An Owner Password (Permissions Password) controls restrictions like copying text, modifying annotations, or printing in high resolution.',
    ],
];

$pageMeta = [
    'title' => $tool['meta_title'],
    'description' => $tool['meta_desc'],
    'canonical' => SITE_URL . '/protect-pdf/',
    'tool' => $tool,
    'faqs' => $faqs,
];

require_once __DIR__ . '/../includes/header.php';
?>

<!-- Tool Hero Header -->
<?php render_tool_hero($tool); ?>

<!-- Main Tool Workspace -->
<section class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
    <div class="space-y-6">

        <!-- Error Notification Banner -->
        <div id="error-alert" role="alert" class="hidden bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 flex items-start gap-3">
            <i data-lucide="alert-circle" class="w-5 h-5 text-rose-600 shrink-0 mt-0.5"></i>
            <div class="flex-1 text-xs sm:text-sm" id="error-message"></div>
            <button type="button" id="error-dismiss-btn" aria-label="Dismiss error" class="text-rose-400 hover:text-rose-700">
                <i data-lucide="x" class="w-4 h-4"></i>
            </button>
        </div>

        <!-- Already Encrypted Warning Banner -->
        <div id="already-encrypted-banner" class="hidden bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div class="flex items-start gap-3">
                <i data-lucide="shield-alert" class="w-5 h-5 text-amber-600 shrink-0 mt-0.5"></i>
                <div>
                    <h4 class="text-xs sm:text-sm font-bold text-amber-900">This document is already password protected</h4>
                    <p class="text-xs text-amber-700 mt-0.5">To remove or change existing security restrictions, open our Unlock PDF tool.</p>
                </div>
            </div>
            <a href="/unlock-pdf/" class="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-xs transition-colors shrink-0">
                Go to Unlock PDF
            </a>
        </div>

        <!-- Dropzone Container -->
        <div
            id="protect-dropzone"
            class="relative border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-3xl p-8 sm:p-12 text-center transition-all cursor-pointer shadow-xs hover:shadow-md group"
        >
            <input type="file" id="protect-file-input" class="hidden" multiple accept=".pdf,application/pdf">

            <div class="flex flex-col items-center justify-center space-y-4">
                <div class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform shadow-xs">
                    <i data-lucide="lock" class="w-8 h-8"></i>
                </div>
                <div>
                    <h2 class="text-base sm:text-lg font-bold text-slate-900">
                        Choose PDF File(s) to Protect
                    </h2>
                    <p class="text-xs sm:text-sm text-slate-500 mt-1">
                        Drag and drop one or more PDF files here, or <span class="text-blue-600 font-semibold underline">browse files</span>
                    </p>
                </div>
                <div class="flex items-center gap-2 text-[11px] font-medium text-slate-400">
                    <i data-lucide="shield-check" class="w-3.5 h-3.5 text-emerald-600"></i>
                    <span>AES-256 / AES-128 Batch Encryption &bull; Password Stays on Your Device</span>
                </div>
            </div>
        </div>

        <!-- File Loaded Workspace -->
        <div id="protect-workspace" class="hidden space-y-6">

            <!-- File Header Info Card -->
            <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div class="flex items-center gap-3.5 min-w-0">
                        <div class="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                            <i data-lucide="file-text" class="w-6 h-6"></i>
                        </div>
                        <div class="min-w-0">
                            <h3 id="file-name-label" class="text-sm font-bold text-slate-900 truncate">document.pdf</h3>
                            <p id="file-meta-label" class="text-xs text-slate-500 mt-0.5">0 KB</p>
                        </div>
                    </div>

                    <div class="flex items-center gap-2 self-end sm:self-auto shrink-0">
                        <button
                            type="button"
                            id="add-more-protect-btn"
                            class="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                        >
                            + Add More PDFs
                        </button>
                        <input type="file" id="add-more-protect-input" class="hidden" multiple accept=".pdf,application/pdf">
                        <button
                            type="button"
                            id="change-file-btn"
                            class="px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                            Replace Queue
                        </button>
                    </div>
                </div>
                <div id="protect-batch-list" class="hidden space-y-1.5 pt-2 border-t border-slate-100 text-xs"></div>
            </div>

            <!-- Password Configuration Panel -->
            <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
                <div class="flex items-center justify-between">
                    <div>
                        <h3 class="text-xs font-bold text-slate-900 uppercase tracking-wider">Document Password</h3>
                        <p class="text-xs text-slate-500 mt-0.5">Set the open password required to view the protected PDF(s).</p>
                    </div>
                    <span id="protect-enc-badge" class="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 flex items-center gap-1.5">
                        <i data-lucide="lock" class="w-3 h-3"></i>
                        <span>AES-256</span>
                    </span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <!-- Open Password -->
                    <div>
                        <label for="user-password-input" class="block text-xs font-semibold text-slate-700 mb-1.5">
                            Open Password <span class="text-rose-500">*</span>
                        </label>
                        <div class="relative">
                            <input
                                type="password"
                                id="user-password-input"
                                placeholder="Enter document password"
                                class="w-full px-3.5 py-2.5 pr-10 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                            <button
                                type="button"
                                class="btn-toggle-pw absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                                data-target="user-password-input"
                                aria-label="Toggle open password visibility"
                            >
                                <i data-lucide="eye" class="w-4 h-4"></i>
                            </button>
                        </div>

                        <!-- Password Strength Indicator -->
                        <div class="mt-2 space-y-1">
                            <div class="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                                <div id="password-strength-bar" class="h-full w-0 bg-rose-500 transition-all duration-300"></div>
                            </div>
                            <span id="password-strength-label" class="text-[11px] text-slate-400 font-medium">Enter at least 4 characters</span>
                        </div>
                    </div>

                    <!-- Confirm Password -->
                    <div>
                        <label for="confirm-password-input" class="block text-xs font-semibold text-slate-700 mb-1.5">
                            Confirm Password <span class="text-rose-500">*</span>
                        </label>
                        <div class="relative">
                            <input
                                type="password"
                                id="confirm-password-input"
                                placeholder="Repeat document password"
                                class="w-full px-3.5 py-2.5 pr-10 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                            <button
                                type="button"
                                class="btn-toggle-pw absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                                data-target="confirm-password-input"
                                aria-label="Toggle confirm password visibility"
                            >
                                <i data-lucide="eye" class="w-4 h-4"></i>
                            </button>
                        </div>
                        <span id="confirm-password-match-label" class="text-[11px] text-slate-400 font-medium mt-1 block">Passwords must match</span>
                    </div>
                </div>

                <!-- Collapsible Advanced Permissions Section -->
                <details class="group border border-slate-200 rounded-xl overflow-hidden">
                    <summary class="px-4 py-3 bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer flex items-center justify-between select-none hover:bg-slate-100/70 transition-colors">
                        <span class="flex items-center gap-2">
                            <i data-lucide="sliders" class="w-3.5 h-3.5 text-blue-600"></i>
                            <span>Advanced Permissions & Master Key (Optional)</span>
                        </span>
                        <i data-lucide="chevron-down" class="w-4 h-4 text-slate-400 group-open:rotate-180 transition-transform"></i>
                    </summary>

                    <div class="p-4 sm:p-5 space-y-5 bg-white border-t border-slate-200">
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <!-- Owner Password -->
                            <div>
                                <label for="owner-password-input" class="block text-xs font-semibold text-slate-700 mb-1">
                                    Permissions / Owner Password
                                </label>
                                <div class="relative">
                                    <input
                                        type="password"
                                        id="owner-password-input"
                                        name="owner_password"
                                        placeholder="Leave blank to auto-generate securely"
                                        class="w-full px-3.5 py-2 pr-10 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white"
                                    >
                                    <button
                                        type="button"
                                        class="btn-toggle-pw absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                                        data-target="owner-password-input"
                                        aria-label="Toggle owner password visibility"
                                    >
                                        <i data-lucide="eye" class="w-4 h-4"></i>
                                    </button>
                                </div>
                                <p class="text-[11px] text-slate-400 mt-1">Auto-generated random key if left blank.</p>
                            </div>

                            <!-- Encryption Strength Selector -->
                            <div>
                                <label for="protect-encryption-level" class="block text-xs font-semibold text-slate-700 mb-1">
                                    Encryption Level
                                </label>
                                <select id="protect-encryption-level" name="encryption_level" class="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white font-medium">
                                    <option value="aes-256" selected>AES 256-bit (Recommended)</option>
                                    <option value="aes-128">AES 128-bit (High Compatibility)</option>
                                    <option value="rc4-128">RC4 128-bit (Legacy Readers)</option>
                                </select>
                                <p class="text-[11px] text-slate-400 mt-1">Use AES 256-bit for modern cryptographic strength.</p>
                            </div>
                        </div>

                        <!-- 7 Granular Permission Checkboxes -->
                        <div class="pt-2 border-t border-slate-100 space-y-2">
                            <span class="block text-xs font-semibold text-slate-700">Allowed Document Permissions</span>
                            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                                <label for="perm-print-low" class="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer hover:border-blue-300">
                                    <input type="checkbox" id="perm-print-low" name="perm_print_low" checked class="rounded border-slate-300 text-blue-600 focus:ring-blue-500">
                                    <span class="font-medium text-slate-700">Printing (Low-Res)</span>
                                </label>
                                <label for="perm-print-high" class="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer hover:border-blue-300">
                                    <input type="checkbox" id="perm-print-high" name="perm_print_high" checked class="rounded border-slate-300 text-blue-600 focus:ring-blue-500">
                                    <span class="font-medium text-slate-700">High-Resolution Printing</span>
                                </label>
                                <label for="perm-extract" class="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer hover:border-blue-300">
                                    <input type="checkbox" id="perm-extract" name="perm_extract" checked class="rounded border-slate-300 text-blue-600 focus:ring-blue-500">
                                    <span class="font-medium text-slate-700">Copying Text &amp; Graphics</span>
                                </label>
                                <label for="perm-form" class="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer hover:border-blue-300">
                                    <input type="checkbox" id="perm-form" name="perm_form" checked class="rounded border-slate-300 text-blue-600 focus:ring-blue-500">
                                    <span class="font-medium text-slate-700">Filling Form Fields</span>
                                </label>
                                <label for="perm-annotate" class="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer hover:border-blue-300">
                                    <input type="checkbox" id="perm-annotate" name="perm_annotate" checked class="rounded border-slate-300 text-blue-600 focus:ring-blue-500">
                                    <span class="font-medium text-slate-700">Commenting &amp; Annotations</span>
                                </label>
                                <label for="perm-assemble" class="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer hover:border-blue-300">
                                    <input type="checkbox" id="perm-assemble" name="perm_assemble" checked class="rounded border-slate-300 text-blue-600 focus:ring-blue-500">
                                    <span class="font-medium text-slate-700">Insert / Rotate / Delete Pages</span>
                                </label>
                                <label for="perm-modify-other" class="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer hover:border-blue-300 sm:col-span-2 lg:col-span-1">
                                    <input type="checkbox" id="perm-modify-other" name="perm_modify_other" checked class="rounded border-slate-300 text-blue-600 focus:ring-blue-500">
                                    <span class="font-medium text-slate-700">Modify Document Content</span>
                                </label>
                            </div>
                        </div>
                    </div>
                </details>
            </div>

            <!-- Action & Progress Bar -->
            <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
                <button
                    type="button"
                    id="protect-submit-btn"
                    class="w-full py-3.5 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md hover:shadow-lg flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                    <i data-lucide="lock" class="w-4 h-4"></i>
                    <span>Encrypt PDF with Password</span>
                </button>

                <div id="protect-progress-container"></div>
            </div>

            <!-- In-Tool Ad Slot with Generous Margin -->
            <?php render_ad_slot('in-tool'); ?>

            <!-- Result Download Card -->
            <div id="result-view" class="hidden space-y-5">
                <div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
                    <div class="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                        <i data-lucide="shield-check" class="w-8 h-8"></i>
                    </div>

                    <div>
                        <h3 class="text-xl font-bold text-emerald-950">PDF Successfully Encrypted!</h3>
                        <p id="result-summary" class="text-xs sm:text-sm text-emerald-800 mt-1"></p>
                    </div>

                    <div class="bg-white/80 p-4 rounded-xl border border-emerald-200 max-w-md mx-auto text-xs text-slate-600 space-y-2">
                        <div class="flex items-center justify-between">
                            <span class="font-semibold text-slate-700">Encryption:</span>
                            <span id="protect-result-enc-label" class="font-bold text-emerald-700">AES-256 Bit</span>
                        </div>
                        <div class="flex items-center justify-between">
                            <span class="font-semibold text-slate-700">Status:</span>
                            <span class="text-slate-800">Password Required to Open</span>
                        </div>
                        <div id="auto-owner-pw-card" class="hidden pt-2 mt-2 border-t border-emerald-100 text-left space-y-1.5">
                            <div class="flex items-center justify-between gap-2">
                                <span class="font-semibold text-slate-700">Auto-Generated Master Key:</span>
                                <button type="button" id="copy-owner-pw-btn" class="px-2 py-0.5 rounded-md bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-semibold text-[11px] transition-colors cursor-pointer">
                                    Copy Key
                                </button>
                            </div>
                            <code id="auto-owner-pw-value" class="block w-full px-2.5 py-1.5 rounded-lg bg-slate-900 text-emerald-300 font-mono text-[11px] select-all break-all"></code>
                            <p class="text-[11px] text-slate-500">Save this master key if you need to modify permissions later without resetting security.</p>
                        </div>
                    </div>

                    <div class="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                        <button
                            type="button"
                            id="download-protected-btn"
                            class="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                            <i data-lucide="download" class="w-4 h-4"></i>
                            <span>Download Protected PDF</span>
                        </button>
                        <button
                            type="button"
                            id="protect-reset-btn"
                            class="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 font-semibold text-sm transition-colors cursor-pointer"
                        >
                            Protect Another PDF
                        </button>
                    </div>
                </div>
            </div>

        </div>

    </div>
</section>

<!-- SEO Steps, FAQs & Cross-Links -->
<?php render_tool_seo_sections($howToSteps, $faqs, 'protect-pdf'); ?>

<!-- Permissive Client Libraries -->
<?php
$extraScripts = [
    '/assets/vendor/qpdf/qpdf.js',
    'https://unpkg.com/jszip@3.10.1/dist/jszip.min.js',
    '/assets/js/qpdf-client.js?v=' . APP_VERSION,
    '/assets/js/tools/protect-pdf.js?v=' . APP_VERSION,
];
require_once __DIR__ . '/../includes/footer.php';
?>
