// Content for the "Demo" panel shown at the top of each tool tab.
//
// Every example image/video in public/demo/ is real input/output from this
// app: the "after" files were produced by the tools themselves with the
// settings listed, and the screenshots are of the tools in use.

export interface DemoMedia {
  src: string;
  alt: string;
  caption: string;
  kind?: 'image' | 'video';
}

export interface DemoExample {
  title: string;
  settings?: string;
  before?: DemoMedia;
  after: DemoMedia;
  result?: string;
}

export interface DemoFeature {
  name: string;
  detail: string;
}

export interface ToolDemoContent {
  title: string;
  summary: string;
  examples: DemoExample[];
  steps?: string[];
  features: DemoFeature[];
}

export type DemoTool = 'process' | 'video' | 'door' | 'email' | 'htmlExtractor' | 'pdfText';

const ORIGINAL: DemoMedia = {
  src: '/demo/image-processing/original.jpg',
  alt: 'Original product photo of a base cabinet, off-centre on a large white background',
  caption: 'Original · 2400×1800 JPG · 175 KB',
};

export const TOOL_DEMOS: Record<DemoTool, ToolDemoContent> = {
  process: {
    title: 'Image Processing',
    summary:
      'Batch-optimise product photos: resize, compress, convert format and auto-crop to the product — then compare before/after and download.',
    examples: [
      {
        title: 'Resize, compress & convert to WebP',
        settings: 'Width 1200 · Quality 85 · Format WEBP',
        before: ORIGINAL,
        after: { src: '/demo/image-processing/resized.webp', alt: 'Resized WebP version of the cabinet', caption: '1200×900 WebP · 3.9 KB' },
        result: '97.8% smaller · SSIM 99.27% (Excellent)',
      },
      {
        title: 'Smart Crop & Square (Node.js)',
        settings: 'Detects the product · 1080×1080 · Padding 20 px',
        before: ORIGINAL,
        after: { src: '/demo/image-processing/smart-crop.jpg', alt: 'Cabinet cropped and centred on a square canvas', caption: '1080×1080 · 45 KB' },
        result: 'Empty space removed, product centred · 74% smaller',
      },
      {
        title: 'Python Smart Crop (dynamic canvas)',
        settings: 'Output 1200×1200 · Padding 40 px',
        before: ORIGINAL,
        after: { src: '/demo/image-processing/python-smart-crop.jpg', alt: 'Cabinet centred in a showcase area on a 1200×1200 canvas', caption: '1200×1200 · 34 KB' },
        result: '80.8% smaller · SSIM 98.89% (Excellent)',
      },
      {
        title: 'Compare results — Grid view',
        settings: 'Also Side-by-Side, Slider and List views',
        after: { src: '/demo/image-processing/results-grid.webp', alt: 'Results grid showing before/after, size reduction and SSIM', caption: 'Size reduction, SSIM score and download for every image' },
      },
      {
        title: 'Compare results — Slider view',
        settings: 'Drag the divider · zoom 25–300%',
        after: { src: '/demo/image-processing/results-slider.webp', alt: 'Before/after slider comparison', caption: 'Drag to compare original and processed' },
      },
      {
        title: 'All processing options',
        settings: 'Shown with Python Smart Crop switched on',
        after: { src: '/demo/image-processing/options.webp', alt: 'Processing options panel', caption: 'Resize, quality, format, rename, folder mode, crop, DPI, padding · click to enlarge' },
      },
    ],
    steps: [
      'Drop images into the upload box (add more any time).',
      'Pick options on the right: size, quality, format, smart crop.',
      'Click "Process All Images".',
      'Compare the results and download one by one or as a ZIP.',
    ],
    features: [
      { name: 'Bulk upload', detail: 'Drag & drop or pick many images; add more any time, duplicate names are skipped.' },
      { name: 'Resize', detail: 'Set width and/or height in px; small images are never enlarged.' },
      { name: 'Keep aspect ratio', detail: 'Fit inside the size, or turn off to stretch to the exact size.' },
      { name: 'Quality slider', detail: '50–100% to balance file size against quality.' },
      { name: 'Smart compression', detail: 'Uses pngquant / oxipng / MozJPEG when installed, otherwise tuned Pillow settings.' },
      { name: 'Quality score (SSIM)', detail: 'Each result shows a similarity score and a label from Excellent to Low.' },
      { name: 'Format conversion', detail: 'Convert to PNG, JPG or WebP.' },
      { name: 'Clean file names', detail: 'Lowercase, spaces to hyphens, special characters removed (can be turned off).' },
      { name: 'Smart Crop & Square', detail: 'Finds the product, trims empty space and centres it on a 1080×1080 white canvas.' },
      { name: 'Python Smart Crop', detail: 'OpenCV detection, product centred in a showcase area on any canvas from 100 to 5000 px.' },
      { name: 'Padding', detail: '0–100 px of space around the detected product.' },
      { name: 'DPI presets', detail: '72 / 150 / 300 DPI; print DPI adds light sharpening.' },
      { name: 'Folder mode', detail: 'Process a whole folder on the server and save straight to an output folder.' },
      { name: '4 comparison views', detail: 'Side-by-Side, Slider, Grid and List.' },
      { name: 'Zoom & full screen', detail: 'Zoom with mouse wheel, buttons or + / − / 0 keys; open any result large.' },
      { name: 'Size stats', detail: 'Before/after file size and % reduction for every image.' },
      { name: 'Download', detail: 'Each image on its own, or everything as a ZIP.' },
    ],
  },

  video: {
    title: 'Video to GIF',
    summary:
      'Turn short videos into animated GIFs for product pages, emails and chats — choose length, frame rate and size.',
    examples: [
      {
        title: 'MP4 → animated GIF',
        settings: 'FPS 12 · Width 480 · Optimize on',
        before: { src: '/demo/video-to-gif/source.mp4', alt: 'Source video of a cabinet door opening', caption: 'Source · MP4 · 960×720 · 3 s', kind: 'video' },
        after: { src: '/demo/video-to-gif/output.gif', alt: 'Animated GIF of the cabinet door opening', caption: 'GIF · 480×360 · 88 KB' },
        result: 'Two-pass colour palette keeps colours accurate',
      },
      {
        title: 'All conversion options',
        settings: 'Duration, FPS, width/height, optimize',
        after: { src: '/demo/video-to-gif/options.webp', alt: 'GIF conversion options panel', caption: 'Leave fields blank to keep the full clip and original size · click to enlarge' },
      },
    ],
    steps: [
      'Open this tab and drop one or more videos.',
      'Set duration, FPS and size (all optional).',
      'Click "Convert Videos to GIF".',
      'Preview each GIF and download it, or all as a ZIP.',
    ],
    features: [
      { name: 'Batch conversion', detail: 'Add several videos (MP4, MOV, AVI, MKV) and convert them together.' },
      { name: 'Trim length', detail: 'Convert only the first N seconds, or the whole clip.' },
      { name: 'Frame rate', detail: '5–30 FPS; 10–15 is a good balance of smoothness and size.' },
      { name: 'Resize', detail: 'Set width or height to keep proportions, or both for an exact size.' },
      { name: 'Accurate colours', detail: 'ffmpeg builds a custom 256-colour palette for each video.' },
      { name: 'Optimize', detail: 'Extra compression with gifsicle when installed — kept only if smaller.' },
      { name: 'Preview & download', detail: 'See every GIF, download each one or all as a ZIP.' },
      { name: 'Size tip', detail: 'GIFs are usually bigger than the video — lower FPS and width for smaller files.' },
    ],
  },

  door: {
    title: 'Door Configurator',
    summary:
      'Design cabinet doors from your own texture: draw stiles, rails and panels, set grain direction and shadows, save styles and export a PNG.',
    examples: [
      {
        title: 'Texture → Shaker door',
        settings: '5 shapes · vertical stiles, horizontal rails · inner shadow',
        before: { src: '/demo/door-configurator/texture.jpg', alt: 'Wood grain texture', caption: 'Your texture · 512×1024' },
        after: { src: '/demo/door-configurator/door-shaker.jpg', alt: 'Shaker cabinet door rendered with the wood texture', caption: 'Server export · 387×740 PNG' },
        result: 'Grain turns automatically on horizontal rails',
      },
      {
        title: 'Same texture → Cathedral arch door',
        settings: 'Custom polygon shapes for the arch',
        before: { src: '/demo/door-configurator/texture.jpg', alt: 'Wood grain texture', caption: 'Same texture' },
        after: { src: '/demo/door-configurator/door-arched.jpg', alt: 'Arched cabinet door rendered with the wood texture', caption: 'Server export · 387×740 PNG' },
        result: 'Saved styles can be reused with any texture',
      },
      {
        title: 'The editor',
        settings: 'Drawing tools, shape inspector, live preview',
        after: { src: '/demo/door-configurator/editor.webp', alt: 'Door Configurator editor with a cathedral arch door loaded', caption: 'Shape panel: size, rotation, grain, shadows, texture offset' },
      },
    ],
    steps: [
      'Upload a texture (wood, paint, laminate…).',
      'Draw parts with Rectangle or Polygon, or load a saved style.',
      'Select a part to set grain direction, shadows and position.',
      'Save the style and download the PNG.',
    ],
    features: [
      { name: 'Canvas size', detail: 'Any door size from 50 to 4000 px (default 387×740).' },
      { name: 'Texture upload', detail: 'Use any image; it is rotated automatically for horizontal grain.' },
      { name: 'Polygon tool', detail: 'Click to draw any shape; Shift snaps to 45°/90°, live size labels.' },
      { name: 'Rectangle tool', detail: 'Exact width × height rectangles or squares in one click.' },
      { name: 'Border lines', detail: 'Open or closed decorative lines with colour and 0.5–50 px thickness.' },
      { name: 'Move, resize & rotate', detail: 'Drag shapes, type exact size and position, rotate 0–360°.' },
      { name: 'Grain direction', detail: 'Vertical or horizontal grain per shape.' },
      { name: 'Inner shadow', detail: 'Panel-depth shading along the top and bottom edges.' },
      { name: 'Box shadow', detail: 'Colour, opacity, blur and offset, following the shape outline.' },
      { name: 'Reposition texture', detail: 'Drag the texture inside a shape to choose the best grain.' },
      { name: 'Layers', detail: 'Select, duplicate or delete every shape and border.' },
      { name: 'Shortcuts', detail: 'Ctrl/⌘ + D duplicates, Delete removes, Esc cancels drawing.' },
      { name: 'Door styles', detail: 'Save, load, duplicate and delete styles in your browser.' },
      { name: 'Import / export', detail: 'Share styles with others as a JSON file.' },
      { name: 'PNG export', detail: 'Download the exact preview, or render on the server with Python.' },
    ],
  },

  email: {
    title: 'Email Tool',
    summary:
      'Send your HTML email to a real inbox to check how it looks before a campaign. Needs Gmail settings in .env.local (see README).',
    examples: [
      {
        title: 'Paste HTML → real email in the inbox',
        settings: 'Recipient · subject · HTML body',
        before: { src: '/demo/email-tool/compose.webp', alt: 'Email Tool compose form filled with an order confirmation email', caption: 'Compose' },
        after: { src: '/demo/email-tool/received.webp', alt: 'The order confirmation email as the recipient sees it', caption: 'What the recipient sees' },
        result: 'Wrapped in an email-safe, centred 600 px layout automatically',
      },
    ],
    steps: [
      'Enter the recipient email address.',
      'Enter a subject line.',
      'Paste your HTML (a full page or just the body).',
      'Click "Send Email" and check the inbox.',
    ],
    features: [
      { name: 'Real delivery', detail: 'Sent through your Gmail account using an App Password.' },
      { name: 'Paste any HTML', detail: 'Full documents or fragments; <style> blocks are kept.' },
      { name: 'Email-safe wrapper', detail: 'Centred 600 px layout with Outlook and iOS fixes added for you.' },
      { name: 'Plain-text version', detail: 'Created automatically for email apps that don’t show HTML.' },
      { name: 'Instant result', detail: 'Success with the message ID, or the exact error if sending fails.' },
      { name: 'Send log', detail: 'History of everything sent this session — status, recipient, subject and time.' },
    ],
  },

  htmlExtractor: {
    title: 'HTML Image Extractor',
    summary:
      'Paste the HTML of any web page or email and get every image in it — preview, copy the links, or download them all as a ZIP.',
    examples: [
      {
        title: 'Paste HTML → every image found',
        settings: 'Base URL https://example.com · Extract All',
        before: { src: '/demo/html-extractor/input.webp', alt: 'HTML pasted into the extractor with all source types selected', caption: 'Paste HTML, choose sources' },
        after: { src: '/demo/html-extractor/results.webp', alt: 'Seven extracted images with previews and download buttons', caption: '7 images found, 1 duplicate removed' },
        result: 'Finds <img>, srcset, <picture> sources and CSS backgrounds',
      },
    ],
    steps: [
      'Optionally enter the website’s base URL (for relative links).',
      'Paste the HTML source.',
      'Choose which sources to scan and click "Extract Images".',
      'Preview, select and download the images you need.',
    ],
    features: [
      { name: 'Choose sources', detail: 'img src, img srcset, <picture> source srcset, inline background-image and background — or Extract All.' },
      { name: 'Base URL', detail: 'Turns relative paths like /images/a.jpg into full links.' },
      { name: 'Safe parsing', detail: 'The HTML is read without running scripts or loading anything.' },
      { name: 'Duplicates removed', detail: 'Each URL is listed once; clashing file names get -1, -2…' },
      { name: 'Live previews', detail: 'A thumbnail of every image, labelled with where it was found.' },
      { name: 'Search', detail: 'Filter the results by file name or URL.' },
      { name: 'Select', detail: 'Tick images one by one, or Select All / Deselect All.' },
      { name: 'Copy URLs', detail: 'Copy one link, or all selected links at once.' },
      { name: 'Download', detail: 'A single image, your selection, or everything as a ZIP (up to 300 images).' },
      { name: 'Progress & errors', detail: 'Live progress while zipping; images that fail are skipped and reported.' },
    ],
  },

  pdfText: {
    title: 'PDF Text Extractor',
    summary:
      'Pull the words out of any PDF or image — typed PDFs are read instantly, scanned pages and photos are read with OCR. Runs in your browser; files are never uploaded.',
    examples: [
      {
        title: 'Scanned PDF → editable text (OCR)',
        settings: 'Mode Auto · Language English',
        before: { src: '/demo/pdf-text-extractor/scanned-page.webp', alt: 'A scanned, slightly tilted specification sheet with no selectable text', caption: 'Scanned page · no text layer' },
        after: { src: '/demo/pdf-text-extractor/scanned-result.webp', alt: 'The words from the scanned page shown as plain text', caption: 'Extracted text, ready to copy or download' },
        result: 'Read with OCR — confidence shown for every page',
      },
      {
        title: 'Typed PDF → text in a second',
        settings: 'Uses the text already inside the PDF',
        before: { src: '/demo/pdf-text-extractor/typed-pdf.webp', alt: 'A two-page typed PDF price list', caption: 'Typed PDF · 2 pages' },
        after: { src: '/demo/pdf-text-extractor/typed-result.webp', alt: 'Text from both pages with page markers', caption: 'Page markers keep pages apart' },
        result: 'No OCR needed, so it is instant and exact',
      },
      {
        title: 'Photo or screenshot → text',
        settings: 'PNG, JPG, WebP, BMP, GIF',
        before: { src: '/demo/pdf-text-extractor/label-photo.webp', alt: 'Photo of a product label', caption: 'Image of a product label' },
        after: { src: '/demo/pdf-text-extractor/label-result.webp', alt: 'Text read from the product label', caption: 'Words read from the image' },
      },
    ],
    steps: [
      'Drop PDFs or images into the upload box.',
      'Keep "Auto" (or pick OCR every page) and the language of the text.',
      'Click "Extract text" and watch the progress per page.',
      'Copy the text or download it as a .txt file.',
    ],
    features: [
      { name: 'Typed PDFs', detail: 'Reads the text already inside the PDF — instant and exact.' },
      { name: 'Scanned PDFs', detail: 'Pages without text are rendered and read with OCR automatically.' },
      { name: 'Images', detail: 'Photos, screenshots and scans in PNG, JPG, WebP, BMP or GIF.' },
      { name: '3 read modes', detail: 'Auto, OCR every page (for mixed or broken PDFs) or text layer only.' },
      { name: '11 OCR languages', detail: 'English, Hindi, Gujarati, Marathi, Spanish, French, German, Arabic, Chinese and mixes.' },
      { name: 'Batch', detail: 'Add many files; they are processed one after another.' },
      { name: 'Live progress', detail: 'Page-by-page progress with a Cancel button.' },
      { name: 'Quality info', detail: 'Pages, words, characters, and OCR confidence per file.' },
      { name: 'Page markers', detail: 'Multi-page text is split with "— Page N —" so you know where it came from.' },
      { name: 'Copy & download', detail: 'Copy or download one file as .txt, or all files in one .txt.' },
      { name: 'Private', detail: 'Everything runs in the browser — nothing is uploaded to a server.' },
      { name: 'Clear errors', detail: 'Password-protected or damaged PDFs get a plain explanation.' },
    ],
  },
};
