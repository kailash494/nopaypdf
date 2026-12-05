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

        // Phase 4: Optimize & Security
        'compress-pdf' => [
            'slug' => 'compress-pdf',
            'name' => 'Compress PDF',
            'short_desc' => 'Reduce PDF file size while preserving document visual clarity and formatting.',
            'category' => 'Optimize & Security',
            'icon' => 'file-down',
            'phase' => 4,
            'status' => 'active',
            'meta_title' => 'Compress PDF Online - Reduce File Size Privately | NoPayPDF',
            'meta_desc' => 'Shrink and optimize large PDF files quickly without losing document clarity. Choose lossless or visual compression directly in your browser with zero uploads.',
        ],
        'protect-pdf' => [
            'slug' => 'protect-pdf',
            'name' => 'Protect PDF',
            'short_desc' => 'Encrypt your PDF with robust password protection to prevent unauthorized access.',
            'category' => 'Optimize & Security',
            'icon' => 'lock',
            'phase' => 4,
            'status' => 'active',
            'meta_title' => 'Password Protect PDF Online - Encrypt Documents | NoPayPDF',
            'meta_desc' => 'Encrypt your PDF documents with secure 256-bit AES password protection. Set user and owner permissions entirely in your web browser with zero file uploads.',
        ],
        'unlock-pdf' => [
            'slug' => 'unlock-pdf',
            'name' => 'Unlock PDF',
            'short_desc' => 'Remove password security and viewing restrictions from your authorized PDF files.',
            'category' => 'Optimize & Security',
            'icon' => 'unlock',
            'phase' => 4,
            'status' => 'active',
            'meta_title' => 'Unlock PDF Online - Remove Password Security | NoPayPDF',
            'meta_desc' => 'Remove passwords and printing or editing restrictions from your authorized PDF files. Fast, secure in-browser decryption with zero file uploads or tracking.',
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
            'short_desc' => 'Convert color documents to crisp black and white monochrome for print economy.',
            'category' => 'Edit & OCR',
            'icon' => 'contrast',
            'phase' => 5,
            'status' => 'active',
            'meta_title' => 'Convert PDF to Black and White Online - Grayscale | NoPayPDF',
            'meta_desc' => 'Convert colorful PDF documents into crisp monochrome black and white for smaller file size and print economy. Fast client-side conversion with zero file uploads.',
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
            'short_desc' => 'Extract text and make scanned documents searchable right in your browser.',
            'category' => 'Edit & OCR',
            'icon' => 'scan-text',
            'phase' => 5,
            'status' => 'active',
            'meta_title' => 'OCR PDF Online - Extract Text from Scanned PDFs | NoPayPDF',
            'meta_desc' => 'Extract searchable text and copy data from scanned PDF documents and images directly in your browser. 100% private OCR with zero file uploads or limits.',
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
