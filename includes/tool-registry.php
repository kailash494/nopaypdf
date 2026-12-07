<?php
declare(strict_types=1);

/**
 * NoPayPDF - Central Tool Registry
 * Single source of truth for all planned and active PDF tools across Phases 2–5.
 */

function get_tool_registry(): array
{
    static $tools = [
        // Phase 2: Organize
        'merge-pdf' => [
            'slug' => 'merge-pdf',
            'name' => 'Merge PDF',
            'short_desc' => 'Combine PDF files and images into one organized document, reorder pages, and normalize sizes.',
            'category' => 'Organize',
            'icon' => 'files',
            'phase' => 2,
            'status' => 'active',
            'meta_title' => 'Merge PDF Files Online - Free & 100% Private | NoPayPDF',
            'meta_desc' => 'Combine PDF documents and images in your browser. Switch between Files and Pages view, normalize page sizes, add bookmarks, and merge with zero uploads.',
        ],
        'split-pdf' => [
            'slug' => 'split-pdf',
            'name' => 'Split PDF',
            'short_desc' => 'Extract specific pages or divide a PDF into separate individual documents.',
            'category' => 'Organize',
            'icon' => 'scissors',
            'phase' => 2,
            'status' => 'active',
            'meta_title' => 'Split PDF Online - Extract Pages Privately | NoPayPDF',
            'meta_desc' => 'Separate PDF pages or extract custom page ranges into individual documents. Fast, secure, and runs completely inside your browser with zero file uploads.',
        ],
        'organize-pdf' => [
            'slug' => 'organize-pdf',
            'name' => 'Organize PDF',
            'short_desc' => 'Reorder, rotate, or delete individual pages visually with instant preview.',
            'category' => 'Organize',
            'icon' => 'layout-grid',
            'phase' => 2,
            'status' => 'active',
            'meta_title' => 'Organize PDF Pages Online - Reorder & Rotate | NoPayPDF',
            'meta_desc' => 'Visually reorder, rotate, duplicate, or delete PDF pages with an instant drag-and-drop grid. Fast, private document organizer running 100% in your browser.',
        ],
        'extract-pdf-pages' => [
            'slug' => 'extract-pdf-pages',
            'name' => 'Extract PDF Pages',
            'short_desc' => 'Select specific pages or ranges visually and export as one PDF or separate ZIP files.',
            'category' => 'Organize',
            'icon' => 'file-output',
            'phase' => 2,
            'status' => 'active',
            'meta_title' => 'Extract PDF Pages Online - Save Selected Pages | NoPayPDF',
            'meta_desc' => 'Extract selected PDF pages using visual thumbnails or page ranges into a single PDF or separate ZIP files directly inside your browser with zero uploads.',
        ],
        'delete-pdf-pages' => [
            'slug' => 'delete-pdf-pages',
            'name' => 'Delete PDF Pages',
            'short_desc' => 'Click unwanted pages in a thumbnail grid to remove them and export a cleaner PDF.',
            'category' => 'Organize',
            'icon' => 'file-minus',
            'phase' => 2,
            'status' => 'active',
            'meta_title' => 'Delete PDF Pages Online - Remove Unwanted Pages | NoPayPDF',
            'meta_desc' => 'Click unwanted pages or specify page ranges to delete pages from your PDF document in-browser with visual previews, undo support, and zero uploads.',
        ],
        'rotate-pdf-pages' => [
            'slug' => 'rotate-pdf-pages',
            'name' => 'Rotate PDF Pages',
            'short_desc' => 'Losslessly rotate individual pages or batches by orientation (Portrait/Landscape, Odd/Even).',
            'category' => 'Organize',
            'icon' => 'rotate-cw',
            'phase' => 2,
            'status' => 'active',
            'meta_title' => 'Rotate PDF Pages Online - Fix Page Orientation Free | NoPayPDF',
            'meta_desc' => 'Losslessly rotate individual PDF pages or batches (All, Odd, Even, Portrait, Landscape) by 90 or 180 degrees inside your browser without quality loss.',
        ],
        'alternate-mix-pdf' => [
            'slug' => 'alternate-mix-pdf',
            'name' => 'Alternate & Mix PDF',
            'short_desc' => 'Interleave pages from two or more PDFs, with reverse-order option for double-sided scans.',
            'category' => 'Organize',
            'icon' => 'arrow-left-right',
            'phase' => 2,
            'status' => 'active',
            'meta_title' => 'Alternate & Mix PDF Pages - Interleave Scans Free | NoPayPDF',
            'meta_desc' => 'Interleave pages alternately from multiple PDFs with configurable step counts and per-file page reversal for combining front and back scanner stacks locally.',
        ],
        'split-pdf-down-the-middle' => [
            'slug' => 'split-pdf-down-the-middle',
            'name' => 'Split PDF in Half / Booklet',
            'short_desc' => 'Cut two-page spreads vertically or horizontally using clean vector cropping and booklet repagination.',
            'category' => 'Organize',
            'icon' => 'columns-2',
            'phase' => 2,
            'status' => 'active',
            'meta_title' => 'Split PDF Down the Middle - Booklet & Spread Cutter | NoPayPDF',
            'meta_desc' => 'Cut two-up PDF spreads vertically or horizontally with a draggable split line and vector cropping, plus booklet scan repagination and right-to-left support.',
        ],
        'n-up-pdf' => [
            'slug' => 'n-up-pdf',
            'name' => 'N-up PDF',
            'short_desc' => 'Combine 2, 4, 6, 9, or 16 pages onto each sheet for compact multi-page printing.',
            'category' => 'Organize',
            'icon' => 'grid-2x2',
            'phase' => 2,
            'status' => 'active',
            'meta_title' => 'N-up PDF Online - Combine Multiple Pages Per Sheet | NoPayPDF',
            'meta_desc' => 'Arrange 2, 4, 6, 9, or 16 PDF pages per sheet in vector quality with configurable gutters, page ordering, borders, and A4/Letter/Legal sizing in-browser.',
        ],
        'flip-pdf' => [
            'slug' => 'flip-pdf',
            'name' => 'Flip PDF',
            'short_desc' => 'Losslessly mirror PDF pages horizontally or vertically for iron-on transfers and layout fixes.',
            'category' => 'Organize',
            'icon' => 'flip-horizontal-2',
            'phase' => 2,
            'status' => 'active',
            'meta_title' => 'Flip PDF Pages Online - Mirror Left or Top Losslessly | NoPayPDF',
            'meta_desc' => 'Mirror PDF pages horizontally or vertically in sharp vector quality across All, Odd, Even, or selected pages directly in your browser with zero file uploads.',
        ],

        // Phase 3: Convert
        'pdf-to-jpg' => [
            'slug' => 'pdf-to-jpg',
            'name' => 'PDF to JPG',
            'short_desc' => 'Convert each PDF page into high-resolution JPG, PNG, WebP, or TIFF images.',
            'category' => 'Convert',
            'icon' => 'image',
            'phase' => 3,
            'status' => 'active',
            'meta_title' => 'Convert PDF to JPG Online - High-Resolution Images | NoPayPDF',
            'meta_desc' => 'Convert PDF pages into high-resolution JPG, PNG, WebP, or TIFF images directly on your device. Choose custom DPI and extract selected pages with zero uploads.',
        ],
        'jpg-to-pdf' => [
            'slug' => 'jpg-to-pdf',
            'name' => 'JPG to PDF',
            'short_desc' => 'Convert JPG, PNG, WebP, GIF, BMP, and AVIF images into a polished PDF document.',
            'category' => 'Convert',
            'icon' => 'file-image',
            'phase' => 3,
            'status' => 'active',
            'meta_title' => 'Convert JPG to PDF Online - Images to PDF Free | NoPayPDF',
            'meta_desc' => 'Turn JPG, PNG, WebP, GIF, BMP, and AVIF images into clean PDF documents. Choose A4, Letter, Legal, A3, or A5 with custom margins and zero file uploads.',
        ],
        'html-to-pdf' => [
            'slug' => 'html-to-pdf',
            'name' => 'HTML to PDF',
            'short_desc' => 'Convert HTML code snippets, articles, or rich formatted text into clean PDF files.',
            'category' => 'Convert',
            'icon' => 'code-xml',
            'phase' => 3,
            'status' => 'active',
            'meta_title' => 'Convert HTML to PDF Online - Free & 100% Private | NoPayPDF',
            'meta_desc' => 'Render HTML code snippets, articles, and formatted web pages into downloadable PDF documents directly on your device. 100% private with zero file uploads.',
        ],
        'word-to-pdf' => [
            'slug' => 'word-to-pdf',
            'name' => 'Word to PDF',
            'short_desc' => 'Convert Word documents (.docx) to PDF with preserved formatting locally.',
            'category' => 'Convert',
            'icon' => 'file-text',
            'phase' => 3,
            'status' => 'active',
            'meta_title' => 'Convert Word to PDF Online - Free DOCX to PDF | NoPayPDF',
            'meta_desc' => 'Convert Microsoft Word (.docx) documents to PDF directly in your browser with formatting, tables, and images preserved. 100% free with zero file uploads.',
        ],
        'extract-text-from-pdf' => [
            'slug' => 'extract-text-from-pdf',
            'name' => 'PDF to Text',
            'short_desc' => 'Extract clean reading-order text from PDF documents to copy or download as a .txt file.',
            'category' => 'Convert',
            'icon' => 'file-type',
            'phase' => 3,
            'status' => 'active',
            'meta_title' => 'Extract Text from PDF Online - Free PDF to TXT | NoPayPDF',
            'meta_desc' => 'Extract selectable text from PDF files in natural reading order directly in your browser, preview word counts, and export clean UTF-8 .txt files privately.',
        ],

        // Phase 4: Optimize & Security
        'compress-pdf' => [
            'slug' => 'compress-pdf',
            'name' => 'Compress PDF',
            'short_desc' => 'Shrink PDF size with Smart Hybrid image downsampling while keeping text sharp.',
            'category' => 'Optimize & Security',
            'icon' => 'file-down',
            'phase' => 4,
            'status' => 'active',
            'meta_title' => 'Compress PDF Online - Keep Text Sharp Privately | NoPayPDF',
            'meta_desc' => 'Reduce PDF file size using Smart Hybrid vector-preserving image downsampling and QPDF optimization directly in your browser with zero file uploads.',
        ],
        'protect-pdf' => [
            'slug' => 'protect-pdf',
            'name' => 'Protect PDF',
            'short_desc' => 'Encrypt single or batch PDFs with AES-256/128 passwords and granular permissions.',
            'category' => 'Optimize & Security',
            'icon' => 'lock',
            'phase' => 4,
            'status' => 'active',
            'meta_title' => 'Password Protect PDF Online - Encrypt Documents | NoPayPDF',
            'meta_desc' => 'Encrypt PDF documents with AES-256 or AES-128 passwords and 7 granular permissions in your web browser, supporting single and batch ZIP encryption.',
        ],
        'unlock-pdf' => [
            'slug' => 'unlock-pdf',
            'name' => 'Unlock PDF',
            'short_desc' => 'Remove passwords and view exact restrictions stripped across one or many PDFs.',
            'category' => 'Optimize & Security',
            'icon' => 'unlock',
            'phase' => 4,
            'status' => 'active',
            'meta_title' => 'Unlock PDF Online - Remove Password Security | NoPayPDF',
            'meta_desc' => 'Remove passwords and printing, copying, or form restrictions from your authorized PDF files locally with batch unlock and zero file uploads.',
        ],
        'watermark-pdf' => [
            'slug' => 'watermark-pdf',
            'name' => 'Watermark PDF',
            'short_desc' => 'Add custom text stamps or image watermarks across every page of your PDF.',
            'category' => 'Optimize & Security',
            'icon' => 'stamp',
            'phase' => 4,
            'status' => 'active',
            'meta_title' => 'Add Watermark to PDF Online - Text & Image Stamps | NoPayPDF',
            'meta_desc' => 'Stamp confidential marks, copyright notices, or custom logos across every page of your PDF documents. Runs entirely inside your browser with zero uploads.',
        ],
        'page-numbers' => [
            'slug' => 'page-numbers',
            'name' => 'Add Page Numbers',
            'short_desc' => 'Insert customizable numbering, headers, and footers into your PDF pages.',
            'category' => 'Optimize & Security',
            'icon' => 'hash',
            'phase' => 4,
            'status' => 'active',
            'meta_title' => 'Add Page Numbers to PDF Online - Custom Headers | NoPayPDF',
            'meta_desc' => 'Insert customizable page numbers, Bates stamping, headers, and footers into your PDF documents. Position freely and format fonts locally with zero uploads.',
        ],
        'flatten-pdf' => [
            'slug' => 'flatten-pdf',
            'name' => 'Flatten PDF',
            'short_desc' => 'Lock interactive AcroForm fields permanently into static vectors or full read-only pages.',
            'category' => 'Optimize & Security',
            'icon' => 'layers-2',
            'phase' => 4,
            'status' => 'active',
            'meta_title' => 'Flatten PDF Online - Lock Forms & Layers Privately | NoPayPDF',
            'meta_desc' => 'Flatten interactive PDF form fields into crisp permanent vectors or convert every layer and signature into a non-editable read-only PDF right in your browser.',
        ],
        'delete-pdf-annotations' => [
            'slug' => 'delete-pdf-annotations',
            'name' => 'Remove PDF Annotations',
            'short_desc' => 'Strip highlights, sticky notes, drawings, and comments by subtype while keeping links safe.',
            'category' => 'Optimize & Security',
            'icon' => 'eraser',
            'phase' => 4,
            'status' => 'active',
            'meta_title' => 'Remove PDF Annotations Online - Strip Comments Free | NoPayPDF',
            'meta_desc' => 'Inspect annotation counts by type and selectively remove highlights, notes, ink drawings, or stamps from PDFs in your browser while optionally preserving links.',
        ],
        'bates-numbering-pdf' => [
            'slug' => 'bates-numbering-pdf',
            'name' => 'Bates Numbering',
            'short_desc' => 'Apply continuous legal exhibit numbers and headers cleanly across single or multi-PDF discovery sets.',
            'category' => 'Optimize & Security',
            'icon' => 'list-ordered',
            'phase' => 4,
            'status' => 'active',
            'meta_title' => 'Bates Numbering PDF Online - Free Legal Stamping | NoPayPDF',
            'meta_desc' => 'Stamp continuous Bates numbers with custom prefixes, zero padding, and case headers across one or multiple PDF files in-browser with zero file uploads.',
        ],
        'edit-pdf-metadata' => [
            'slug' => 'edit-pdf-metadata',
            'name' => 'Edit & Strip Metadata',
            'short_desc' => 'View or edit PDF Title, Author, Keywords, and Producer, or strip all XMP/Info metadata for privacy.',
            'category' => 'Optimize & Security',
            'icon' => 'file-cog',
            'phase' => 4,
            'status' => 'active',
            'meta_title' => 'Edit or Strip PDF Metadata Online - Remove Author Info | NoPayPDF',
            'meta_desc' => 'Inspect and update Title, Author, Subject, Keywords, and Producer fields or strip hidden Info and XMP metadata cleanly inside your browser with zero uploads.',
        ],
        'repair-pdf' => [
            'slug' => 'repair-pdf',
            'name' => 'Repair PDF',
            'short_desc' => 'Recover broken cross-reference tables, missing EOF markers, and damaged PDF document structures.',
            'category' => 'Optimize & Security',
            'icon' => 'wrench',
            'phase' => 4,
            'status' => 'active',
            'meta_title' => 'Repair Corrupted PDF Online - Fix Broken XRef & Files | NoPayPDF',
            'meta_desc' => 'Rebuild damaged cross-reference tables, broken startxref offsets, and unreadable PDF structures locally using WebAssembly QPDF recovery with zero uploads.',
        ],

        // Phase 5: Edit & OCR
        'edit-pdf' => [
            'slug' => 'edit-pdf',
            'name' => 'Edit PDF',
            'short_desc' => 'Directly edit existing text, add signatures, create forms, insert links, and annotate documents.',
            'category' => 'Edit & OCR',
            'icon' => 'file-pen',
            'phase' => 5,
            'status' => 'active',
            'meta_title' => 'Edit PDF Online - Free In-Browser PDF Editor | NoPayPDF',
            'meta_desc' => 'Directly edit existing PDF text, fill and create forms, add signatures, and whiteout content. 100% free, private, and runs in your browser with zero file uploads.',
        ],
        'sign-annotate-pdf' => [
            'slug' => 'sign-annotate-pdf',
            'name' => 'Sign & Annotate',
            'short_desc' => 'Draw digital signatures, insert text notes, and highlight document content.',
            'category' => 'Edit & OCR',
            'icon' => 'pen-tool',
            'phase' => 5,
            'status' => 'active',
            'meta_title' => 'Sign and Annotate PDF Online - Draw Signatures | NoPayPDF',
            'meta_desc' => 'Draw digital signatures, add notes, highlight text, and annotate PDF documents directly on your device. Fast, secure, and 100% private with zero file uploads.',
        ],
        'grayscale-pdf' => [
            'slug' => 'grayscale-pdf',
            'name' => 'Grayscale PDF',
            'short_desc' => 'Convert PDFs to monochrome using Smart Vector Grayscale or raster print modes.',
            'category' => 'Edit & OCR',
            'icon' => 'contrast',
            'phase' => 5,
            'status' => 'active',
            'meta_title' => 'Convert PDF to Black and White Online - Grayscale | NoPayPDF',
            'meta_desc' => 'Convert color PDFs into monochrome black and white while keeping vector text sharp and compact cleanly in your browser with zero file uploads.',
        ],
        'crop-pdf' => [
            'slug' => 'crop-pdf',
            'name' => 'Crop PDF',
            'short_desc' => 'Trim page margins, remove unwanted headers, and adjust visible canvas boundaries.',
            'category' => 'Edit & OCR',
            'icon' => 'crop',
            'phase' => 5,
            'status' => 'active',
            'meta_title' => 'Crop PDF Pages Online - Visual Margin Trimmer | NoPayPDF',
            'meta_desc' => 'Trim unwanted margins, remove header whitespace, and resize PDF page boundaries visually in your browser. Fast, accurate, and 100% private with zero uploads.',
        ],
        'ocr-pdf' => [
            'slug' => 'ocr-pdf',
            'name' => 'OCR PDF',
            'short_desc' => 'Recognize text across 60+ languages and create searchable PDFs right in your browser.',
            'category' => 'Edit & OCR',
            'icon' => 'scan-text',
            'phase' => 5,
            'status' => 'active',
            'meta_title' => 'OCR PDF Online - Extract Text from Scanned PDFs | NoPayPDF',
            'meta_desc' => 'Run browser OCR across 60+ languages to make scanned PDFs searchable or export plain text with Unicode Latin, Cyrillic, and Greek support and zero uploads.',
        ],
        'header-footer-pdf' => [
            'slug' => 'header-footer-pdf',
            'name' => 'Header & Footer',
            'short_desc' => 'Add 6-slot headers and footers with macros, margin protection, and mirrored facing pages.',
            'category' => 'Edit & OCR',
            'icon' => 'panel-top',
            'phase' => 5,
            'status' => 'active',
            'meta_title' => 'Add Header & Footer to PDF Online - Custom Macros | NoPayPDF',
            'meta_desc' => 'Insert customizable 6-zone headers and footers with dynamic page, date, Roman numeral, and filename macros plus margin protection locally with zero uploads.',
        ],
        'resize-pdf' => [
            'slug' => 'resize-pdf',
            'name' => 'Resize PDF & Margins',
            'short_desc' => 'Resize PDF pages to A4, Letter, or custom sizes, or expand Top/Right/Bottom/Left margins.',
            'category' => 'Edit & OCR',
            'icon' => 'maximize-2',
            'phase' => 5,
            'status' => 'active',
            'meta_title' => 'Resize PDF Pages & Add Margins Online - Standard Sizes | NoPayPDF',
            'meta_desc' => 'Scale PDF pages to A4, Letter, Legal, A3, A5, or custom sizes in vector quality, or add padded print/binding margins locally with zero uploads.',
        ],
        'pdf-bookmarks' => [
            'slug' => 'pdf-bookmarks',
            'name' => 'PDF Bookmarks',
            'short_desc' => 'View, add, edit, nest, and reorder clickable PDF outline bookmarks right in your browser.',
            'category' => 'Edit & OCR',
            'icon' => 'bookmark',
            'phase' => 5,
            'status' => 'active',
            'meta_title' => 'Edit PDF Bookmarks Online - Add Nested Table of Contents | NoPayPDF',
            'meta_desc' => 'Create, edit, nest, and reorder clickable PDF outline bookmarks with live page jump preview directly inside your web browser with zero uploads.',
        ],
    ];

    return $tools;
}

/**
 * Return all registered tools.
 */
function get_all_tools(): array
{
    return get_tool_registry();
}

/**
 * Return tools filtered by category name.
 */
function get_tools_by_category(string $category): array
{
    $tools = get_all_tools();
    if (strtolower($category) === 'all') {
        return $tools;
    }
    return array_filter($tools, function ($tool) use ($category) {
        return strcasecmp($tool['category'], $category) === 0;
    });
}

/**
 * Retrieve a specific tool definition by slug.
 */
function get_tool_by_slug(string $slug): ?array
{
    $tools = get_all_tools();
    return $tools[$slug] ?? null;
}

/**
 * Get distinct list of tool categories.
 */
function get_tool_categories(): array
{
    return [
        'All',
        'Organize',
        'Convert',
        'Optimize & Security',
        'Edit & OCR',
    ];
}
