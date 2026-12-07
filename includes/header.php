<?php
declare(strict_types=1);

/**
 * NoPayPDF - Global Header Template
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/seo.php';
require_once __DIR__ . '/ad-slots.php';
require_once __DIR__ . '/tool-registry.php';

$pageMeta = $pageMeta ?? [];
?>
<!DOCTYPE html>
<html lang="en" class="h-full bg-slate-50 text-slate-800 antialiased overflow-x-hidden">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    
    <?php render_seo_head($pageMeta); ?>

    <!-- Preconnect hints for fast CDN asset retrieval -->
    <link rel="preconnect" href="https://cdnjs.cloudflare.com" crossorigin>
    <link rel="preconnect" href="https://unpkg.com" crossorigin>
    <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>

    <!-- Production Minified Tailwind CSS v4 -->
    <link rel="stylesheet" href="/assets/css/tailwind.min.css?v=<?= APP_VERSION ?>">

    <!-- Google AdSense Publisher Verification & Async Script -->
    <?php if (defined('ADSENSE_PUBLISHER_ID') && !empty(ADSENSE_PUBLISHER_ID)): ?>
        <meta name="google-adsense-account" content="<?= htmlspecialchars(ADSENSE_PUBLISHER_ID, ENT_QUOTES, 'UTF-8') ?>">
        <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=<?= htmlspecialchars(ADSENSE_PUBLISHER_ID, ENT_QUOTES, 'UTF-8') ?>" crossorigin="anonymous"></script>
    <?php endif; ?>

    <!-- Lucide Icons (ISC License) - Loaded with defer to eliminate render blocking -->
    <script src="https://unpkg.com/lucide@1.48.0/dist/umd/lucide.min.js" defer></script>

    <style>
        /* Modern system font stack */
        body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji";
        }
    </style>
</head>
<body class="min-h-full flex flex-col bg-slate-50 text-slate-800 overflow-x-hidden">
    <!-- Accessible Skip to Main Content Link -->
    <a href="#main-content" class="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-blue-600 focus:text-white focus:rounded-xl focus:shadow-md">
        Skip to main content
    </a>

    <!-- Top Announcement / Privacy Bar -->
    <div class="bg-blue-600 text-white text-xs font-medium py-1.5 px-4 text-center select-none flex items-center justify-center gap-2">
        <i data-lucide="shield-check" class="w-3.5 h-3.5 inline"></i>
        <span>100% Client-Side Privacy: Your PDF files are processed directly on your device and are never uploaded to any server.</span>
    </div>

    <!-- Navigation Header -->
    <header class="sticky top-0 z-40 w-full bg-white/90 backdrop-blur-md border-b border-slate-200">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="flex items-center justify-between h-16">
                <!-- Brand Logo -->
                <div class="flex items-center gap-3">
                    <a href="/" class="flex items-center gap-2.5 group">
                        <div class="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-sm shadow-blue-500/20 group-hover:scale-105 transition-transform">
                            <i data-lucide="file-check-2" class="w-5 h-5"></i>
                        </div>
                        <div class="flex flex-col">
                            <span class="text-xl font-bold tracking-tight text-slate-900 group-hover:text-blue-600 transition-colors">
                                NoPay<span class="text-blue-600">PDF</span>
                            </span>
                            <span class="text-[10px] text-slate-500 font-medium -mt-1 tracking-wide">100% Free Browser PDF Suite</span>
                        </div>
                    </a>
                </div>

                <!-- Desktop Category Navigation with Dropdowns -->
                <?php
                $navCategories = [
                    ['label' => 'Organize', 'category' => 'Organize', 'align' => 'left-0', 'wide' => true],
                    ['label' => 'Convert', 'category' => 'Convert', 'align' => 'left-0', 'wide' => false],
                    ['label' => 'Security', 'category' => 'Optimize & Security', 'align' => 'right-0', 'wide' => true],
                    ['label' => 'Edit & OCR', 'category' => 'Edit & OCR', 'align' => 'right-0', 'wide' => false],
                ];
                ?>
                <nav class="hidden md:flex items-center space-x-1 lg:space-x-2 text-sm font-medium" aria-label="Primary tool categories">
                    <a href="/#tools-section" data-cat="all" class="cat-nav-link px-3 py-2 rounded-lg text-slate-600 hover:text-blue-600 hover:bg-slate-100 transition-colors">All Tools</a>
                    <?php foreach ($navCategories as $navItem):
                        $catTools = array_filter(get_tools_by_category($navItem['category']), static fn($t) => ($t['status'] ?? '') === 'active');
                        $catSlug = strtolower($navItem['category']);
                    ?>
                        <div class="relative nav-dropdown-wrap" data-nav-dropdown>
                            <button
                                type="button"
                                class="nav-dropdown-btn px-3 py-2 rounded-lg text-slate-600 hover:text-blue-600 hover:bg-slate-100 transition-colors inline-flex items-center gap-1 cursor-pointer"
                                aria-expanded="false"
                                aria-haspopup="true"
                            >
                                <span><?= htmlspecialchars($navItem['label'], ENT_QUOTES, 'UTF-8') ?></span>
                                <i data-lucide="chevron-down" class="w-3.5 h-3.5 text-slate-400 transition-transform nav-dropdown-chevron"></i>
                            </button>
                            <div class="nav-dropdown-panel hidden absolute top-full <?= $navItem['align'] ?> pt-1.5 z-50">
                                <div class="bg-white rounded-2xl border border-slate-200 shadow-xl p-2 <?= $navItem['wide'] ? 'w-[420px]' : 'w-64' ?>">
                                    <div class="grid <?= $navItem['wide'] ? 'grid-cols-2' : 'grid-cols-1' ?> gap-1">
                                        <?php foreach ($catTools as $tSlug => $toolItem): ?>
                                            <a
                                                href="/<?= htmlspecialchars($tSlug, ENT_QUOTES, 'UTF-8') ?>/"
                                                class="flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-blue-50/70 text-slate-700 hover:text-blue-700 transition-colors group"
                                            >
                                                <span class="w-7 h-7 rounded-lg bg-slate-100 group-hover:bg-blue-100 text-slate-600 group-hover:text-blue-600 flex items-center justify-center shrink-0 transition-colors">
                                                    <i data-lucide="<?= htmlspecialchars($toolItem['icon'], ENT_QUOTES, 'UTF-8') ?>" class="w-3.5 h-3.5"></i>
                                                </span>
                                                <span class="text-xs font-semibold truncate"><?= htmlspecialchars($toolItem['name'], ENT_QUOTES, 'UTF-8') ?></span>
                                            </a>
                                        <?php endforeach; ?>
                                    </div>
                                    <div class="mt-1.5 pt-1.5 border-t border-slate-100">
                                        <a
                                            href="/?cat=<?= rawurlencode($catSlug) ?>#tools-section"
                                            data-cat="<?= htmlspecialchars($catSlug, ENT_QUOTES, 'UTF-8') ?>"
                                            class="cat-nav-link flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-blue-600 hover:bg-blue-50 transition-colors"
                                        >
                                            <span>Browse <?= htmlspecialchars($navItem['label'], ENT_QUOTES, 'UTF-8') ?> Tools</span>
                                            <i data-lucide="arrow-right" class="w-3 h-3"></i>
                                        </a>
                                    </div>
                                </div>
                            </div>
                        </div>
                    <?php endforeach; ?>
                </nav>

                <!-- Header Actions & Privacy Pill -->
                <div class="hidden sm:flex items-center gap-3">
                    <a href="/edit-pdf/" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold transition-all shadow-xs">
                        <i data-lucide="file-pen" class="w-3.5 h-3.5 text-blue-600"></i>
                        <span>Edit PDF</span>
                        <span class="text-[9px] uppercase tracking-wider font-extrabold bg-blue-600 text-white px-1.5 py-0.5 rounded-md">New</span>
                    </a>
                    <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                        <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                        <span>Zero Uploads</span>
                    </div>
                </div>

                <!-- Mobile menu button (Accessible min 44x44px touch target) -->
                <div class="flex md:hidden">
                    <button type="button" id="mobile-menu-btn" class="p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 focus:outline-none" aria-label="Toggle navigation menu">
                        <i data-lucide="menu" class="w-6 h-6"></i>
                    </button>
                </div>
            </div>
        </div>

        <!-- Mobile Navigation Drawer -->
        <div id="mobile-menu" class="hidden md:hidden border-b border-slate-200 bg-white px-4 pt-2 pb-4 space-y-1">
            <a href="/edit-pdf/" class="flex items-center justify-between px-3 py-2 rounded-md text-base font-bold text-blue-600 bg-blue-50/70">
                <span class="flex items-center gap-2">
                    <i data-lucide="file-pen" class="w-4 h-4"></i>
                    <span>Full PDF Editor</span>
                </span>
                <span class="text-[10px] uppercase font-extrabold bg-blue-600 text-white px-1.5 py-0.5 rounded">New</span>
            </a>
            <a href="/#tools-section" data-cat="all" class="mobile-cat-link block px-3 py-2 rounded-md text-base font-medium text-slate-700 hover:text-blue-600 hover:bg-slate-50">All Tools</a>
            <?php foreach ($navCategories as $navItem):
                $catTools = array_filter(get_tools_by_category($navItem['category']), static fn($t) => ($t['status'] ?? '') === 'active');
            ?>
                <details class="rounded-md">
                    <summary class="flex items-center justify-between px-3 py-2 rounded-md text-base font-medium text-slate-700 hover:text-blue-600 hover:bg-slate-50 cursor-pointer list-none">
                        <span><?= htmlspecialchars($navItem['label'], ENT_QUOTES, 'UTF-8') ?></span>
                        <i data-lucide="chevron-down" class="w-4 h-4 text-slate-400"></i>
                    </summary>
                    <div class="pl-4 pr-2 py-1 space-y-0.5">
                        <?php foreach ($catTools as $tSlug => $toolItem): ?>
                            <a href="/<?= htmlspecialchars($tSlug, ENT_QUOTES, 'UTF-8') ?>/" class="block px-2.5 py-1.5 rounded-md text-sm text-slate-600 hover:text-blue-600 hover:bg-slate-50">
                                <?= htmlspecialchars($toolItem['name'], ENT_QUOTES, 'UTF-8') ?>
                            </a>
                        <?php endforeach; ?>
                    </div>
                </details>
            <?php endforeach; ?>
            <div class="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 px-3">
                <span>100% In-Browser Privacy</span>
                <span class="text-emerald-600 font-semibold">Active</span>
            </div>
        </div>
    </header>

    <!-- Top Leaderboard Ad Slot -->
    <?php render_ad_slot('top-banner'); ?>

    <!-- Main Content Area -->
    <main id="main-content" class="flex-grow">
