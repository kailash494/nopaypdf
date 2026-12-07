<?php
declare(strict_types=1);

/**
 * NoPayPDF - Shared Tool Layout Partials
 * Renders standardized hero headers, breadcrumbs, how-to guides, and SEO FAQs.
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/tool-registry.php';

function render_tool_hero(array $tool): void
{
    $category = $tool['category'] ?? 'Tools';
    $name = $tool['name'] ?? 'PDF Tool';
    $desc = $tool['short_desc'] ?? '';
    ?>
    <section class="py-10 sm:py-14 bg-gradient-to-b from-white to-slate-50 border-b border-slate-200">
        <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <!-- Breadcrumb Navigation -->
            <nav class="flex items-center justify-center gap-2 text-xs text-slate-500 mb-4" aria-label="Breadcrumb">
                <a href="/" class="hover:text-blue-600 transition-colors">Home</a>
                <span class="text-slate-300">/</span>
                <a href="/#tools-section" data-cat="<?= htmlspecialchars(strtolower($category), ENT_QUOTES, 'UTF-8') ?>" class="hover:text-blue-600 transition-colors">
                    <?= htmlspecialchars($category, ENT_QUOTES, 'UTF-8') ?>
                </a>
                <span class="text-slate-300">/</span>
                <span class="text-slate-900 font-semibold"><?= htmlspecialchars($name, ENT_QUOTES, 'UTF-8') ?></span>
            </nav>

            <!-- Hero Heading -->
            <h1 class="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
                <?= htmlspecialchars($name, ENT_QUOTES, 'UTF-8') ?>
            </h1>

            <p class="mt-3 text-sm sm:text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">
                <?= htmlspecialchars($desc, ENT_QUOTES, 'UTF-8') ?>
            </p>

            <!-- Privacy Trust Pill -->
            <div class="mt-5 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold shadow-xs select-none">
                <i data-lucide="shield-check" class="w-4 h-4 text-emerald-600"></i>
                <span>100% In-Browser Privacy &bull; Zero Server Uploads</span>
            </div>
        </div>
    </section>
    <?php
}

function get_related_tools(string $slug): array
{
    static $map = [
        'edit-pdf' => ['word-to-pdf', 'compress-pdf', 'sign-annotate-pdf', 'pdf-bookmarks'],
        'word-to-pdf' => ['edit-pdf', 'compress-pdf', 'protect-pdf', 'extract-text-from-pdf'],
        'merge-pdf' => ['alternate-mix-pdf', 'split-pdf', 'n-up-pdf', 'pdf-bookmarks'],
        'split-pdf' => ['extract-pdf-pages', 'split-pdf-down-the-middle', 'delete-pdf-pages', 'merge-pdf'],
        'organize-pdf' => ['rotate-pdf-pages', 'flip-pdf', 'n-up-pdf', 'delete-pdf-pages'],
        'extract-pdf-pages' => ['split-pdf', 'delete-pdf-pages', 'organize-pdf', 'merge-pdf'],
        'delete-pdf-pages' => ['extract-pdf-pages', 'organize-pdf', 'rotate-pdf-pages', 'compress-pdf'],
        'rotate-pdf-pages' => ['flip-pdf', 'organize-pdf', 'crop-pdf', 'split-pdf-down-the-middle'],
        'alternate-mix-pdf' => ['merge-pdf', 'organize-pdf', 'rotate-pdf-pages', 'split-pdf'],
        'split-pdf-down-the-middle' => ['split-pdf', 'crop-pdf', 'n-up-pdf', 'rotate-pdf-pages'],
        'n-up-pdf' => ['resize-pdf', 'split-pdf-down-the-middle', 'merge-pdf', 'page-numbers'],
        'flip-pdf' => ['rotate-pdf-pages', 'resize-pdf', 'organize-pdf', 'crop-pdf'],
        'compress-pdf' => ['flatten-pdf', 'resize-pdf', 'grayscale-pdf', 'repair-pdf'],
        'pdf-to-jpg' => ['jpg-to-pdf', 'ocr-pdf', 'extract-text-from-pdf', 'compress-pdf'],
        'jpg-to-pdf' => ['pdf-to-jpg', 'merge-pdf', 'resize-pdf', 'n-up-pdf'],
        'html-to-pdf' => ['word-to-pdf', 'edit-pdf', 'header-footer-pdf', 'merge-pdf'],
        'extract-text-from-pdf' => ['ocr-pdf', 'word-to-pdf', 'pdf-to-jpg', 'edit-pdf'],
        'protect-pdf' => ['unlock-pdf', 'edit-pdf-metadata', 'flatten-pdf', 'watermark-pdf'],
        'unlock-pdf' => ['protect-pdf', 'repair-pdf', 'delete-pdf-annotations', 'split-pdf'],
        'watermark-pdf' => ['header-footer-pdf', 'page-numbers', 'bates-numbering-pdf', 'protect-pdf'],
        'page-numbers' => ['header-footer-pdf', 'bates-numbering-pdf', 'watermark-pdf', 'pdf-bookmarks'],
        'header-footer-pdf' => ['page-numbers', 'bates-numbering-pdf', 'watermark-pdf', 'resize-pdf'],
        'bates-numbering-pdf' => ['page-numbers', 'header-footer-pdf', 'protect-pdf', 'flatten-pdf'],
        'flatten-pdf' => ['delete-pdf-annotations', 'protect-pdf', 'edit-pdf-metadata', 'compress-pdf'],
        'delete-pdf-annotations' => ['flatten-pdf', 'edit-pdf-metadata', 'sign-annotate-pdf', 'protect-pdf'],
        'edit-pdf-metadata' => ['delete-pdf-annotations', 'flatten-pdf', 'protect-pdf', 'pdf-bookmarks'],
        'repair-pdf' => ['unlock-pdf', 'compress-pdf', 'flatten-pdf', 'organize-pdf'],
        'sign-annotate-pdf' => ['flatten-pdf', 'delete-pdf-annotations', 'edit-pdf', 'protect-pdf'],
        'grayscale-pdf' => ['compress-pdf', 'crop-pdf', 'resize-pdf', 'flatten-pdf'],
        'crop-pdf' => ['resize-pdf', 'split-pdf-down-the-middle', 'rotate-pdf-pages', 'grayscale-pdf'],
        'resize-pdf' => ['crop-pdf', 'n-up-pdf', 'header-footer-pdf', 'compress-pdf'],
        'pdf-bookmarks' => ['merge-pdf', 'page-numbers', 'header-footer-pdf', 'edit-pdf'],
        'ocr-pdf' => ['extract-text-from-pdf', 'pdf-bookmarks', 'edit-pdf', 'compress-pdf'],
    ];

    $allTools = get_all_tools();
    $relatedSlugs = $map[$slug] ?? [];
    $result = [];

    foreach ($relatedSlugs as $relSlug) {
        if (isset($allTools[$relSlug]) && $allTools[$relSlug]['status'] === 'active') {
            $result[$relSlug] = $allTools[$relSlug];
        }
    }

    if (count($result) < 4) {
        foreach ($allTools as $otherSlug => $tool) {
            if ($otherSlug !== $slug && !isset($result[$otherSlug]) && $tool['status'] === 'active') {
                $result[$otherSlug] = $tool;
                if (count($result) >= 4) break;
            }
        }
    }

    return $result;
}

function render_tool_seo_sections(array $howToSteps, array $faqs, string $currentSlug): void
{
    $relatedTools = get_related_tools($currentSlug);
    ?>
    <!-- Step-by-Step Guide Section -->
    <section class="py-14 bg-white border-t border-slate-200">
        <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="text-center mb-10">
                <h2 class="text-2xl font-bold text-slate-900">How to Use This Tool</h2>
                <p class="text-xs sm:text-sm text-slate-600 mt-1">Simple 3-step process performed 100% on your device.</p>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
                <?php foreach ($howToSteps as $idx => $step): ?>
                    <div class="p-6 rounded-2xl bg-slate-50 border border-slate-200/80 relative">
                        <span class="w-8 h-8 rounded-xl bg-blue-600 text-white font-bold text-sm flex items-center justify-center mb-4 shadow-sm">
                            <?= $idx + 1 ?>
                        </span>
                        <h3 class="text-base font-bold text-slate-900 mb-1"><?= htmlspecialchars($step['title'], ENT_QUOTES, 'UTF-8') ?></h3>
                        <p class="text-xs text-slate-600 leading-relaxed"><?= htmlspecialchars($step['desc'], ENT_QUOTES, 'UTF-8') ?></p>
                    </div>
                <?php endforeach; ?>
            </div>
        </div>
    </section>

    <!-- Frequently Asked Questions -->
    <?php if (!empty($faqs)): ?>
    <section class="py-14 bg-slate-50 border-t border-slate-200">
        <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="text-center mb-10">
                <h2 class="text-2xl font-bold text-slate-900">Frequently Asked Questions</h2>
                <p class="text-xs sm:text-sm text-slate-600 mt-1">Common questions regarding privacy, compatibility, and file limits.</p>
            </div>

            <div class="space-y-3">
                <?php foreach ($faqs as $faq): ?>
                    <details class="group bg-white rounded-xl border border-slate-200 p-5 open:shadow-xs transition-all cursor-pointer">
                        <summary class="flex items-center justify-between font-semibold text-sm sm:text-base text-slate-900 select-none">
                            <span><?= htmlspecialchars($faq['q'], ENT_QUOTES, 'UTF-8') ?></span>
                            <span class="ml-4 flex-shrink-0 text-slate-400 group-open:rotate-180 transition-transform">
                                <i data-lucide="chevron-down" class="w-5 h-5"></i>
                            </span>
                        </summary>
                        <p class="text-xs sm:text-sm text-slate-600 mt-3 pt-3 border-t border-slate-100 leading-relaxed cursor-text">
                            <?= strip_tags($faq['a'], '<a><strong><em><code>') ?>
                        </p>
                    </details>
                <?php endforeach; ?>
            </div>
        </div>
    </section>
    <?php endif; ?>

    <!-- Related Workflow Tools Internal Linking Strip -->
    <section class="py-14 bg-white border-t border-slate-200">
        <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="flex items-center justify-between mb-8">
                <div>
                    <h2 class="text-xl font-bold text-slate-900">Related Workflow Tools</h2>
                    <p class="text-xs text-slate-500 mt-0.5">Seamlessly continue your document workflow with these companion tools:</p>
                </div>
                <a href="/#tools-section" class="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1">
                    <span>View All Tools</span>
                    <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
                </a>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <?php foreach ($relatedTools as $slug => $otherTool): ?>
                    <a href="/<?= htmlspecialchars($slug, ENT_QUOTES, 'UTF-8') ?>/" class="group p-4 rounded-xl border border-slate-200/90 hover:border-blue-300 hover:shadow-xs transition-all flex items-start gap-3 bg-white">
                        <div class="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                            <i data-lucide="<?= htmlspecialchars($otherTool['icon'], ENT_QUOTES, 'UTF-8') ?>" class="w-4 h-4"></i>
                        </div>
                        <div class="overflow-hidden">
                            <h3 class="text-xs font-bold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                                <?= htmlspecialchars($otherTool['name'], ENT_QUOTES, 'UTF-8') ?>
                            </h3>
                            <p class="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
                                <?= htmlspecialchars($otherTool['short_desc'], ENT_QUOTES, 'UTF-8') ?>
                            </p>
                        </div>
                    </a>
                <?php endforeach; ?>
            </div>
        </div>
    </section>
    <?php
}
