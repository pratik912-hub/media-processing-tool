# Media Processing Studio

A Next.js web app for batch image processing, video-to-GIF conversion, door texture design, HTML email testing, image extraction from HTML and text extraction from PDFs and images. The heavy image work runs in Python scripts (OpenCV, Pillow, scikit-image) that the Next.js API routes call on the server; PDF text extraction runs in the browser.

## Features

| Tab | What it does |
|---|---|
| **Image Processing** | Batch-processes images: resize, crop to the detected object (smart crop), change format, set quality, DPI and padding, and rename files. Compare before and after with slider, side-by-side, grid or list views. |
| **Video to GIF** | Converts MP4 clips to GIFs with your choice of duration, FPS, size and optimisation. |
| **🚪 Door Configurator** | Draws door panel shapes and borders on a canvas, applies a wood texture, saves styles and exports a PNG. |
| **✉️ Email Tool** | Sends a pasted HTML email to any recipient through Gmail SMTP to check how it renders. |
| **🔗 HTML Image Extractor** | Finds every image in pasted HTML, resolves relative paths against a base URL, previews them, and downloads the selected ones as a ZIP. |
| **📄 PDF Text Extractor** | Extracts the words from PDFs and images. Typed PDFs are read from their text layer; scanned pages, photos and screenshots are read with OCR (Tesseract) in 11 languages. Copy the text or download it as `.txt`. Runs entirely in the browser — files are never uploaded. |

The header has a **light / system / dark theme switch**, and every tool has its own link (for example `/#pdf-text-extractor`) so you can point people straight at one tool.

The **Dimension Annotation** tab (draws height, width and depth on product images) is hidden in the UI, but its API route still works.

Each tab opens with a **Demo** panel showing real before/after examples, step-by-step instructions and the full feature list. Click **Hide** to collapse it; the app remembers this per tab.

## Demo

All examples were produced by the app itself; the files live in [`public/demo/`](public/demo).

| Image Processing | Video to GIF |
|---|---|
| ![Original photo](public/demo/image-processing/original.jpg) → ![Python Smart Crop result](public/demo/image-processing/python-smart-crop.jpg) <br> 2400×1800 JPG (175 KB) → 1200×1200 smart crop (34 KB), SSIM 98.9% | ![GIF made from a video](public/demo/video-to-gif/output.gif) <br> 3 s MP4 → 480×360 GIF |

| Door Configurator | Email Tool | HTML Image Extractor |
|---|---|---|
| ![Shaker door](public/demo/door-configurator/door-shaker.jpg) | ![Email as received](public/demo/email-tool/received.webp) | ![Extracted images](public/demo/html-extractor/results.webp) |
| Wood texture → Shaker door | Pasted HTML → email in the inbox | Pasted HTML → 7 images found |

| PDF Text Extractor |
|---|
| ![Scanned page](public/demo/pdf-text-extractor/scanned-page.webp) → ![Extracted text](public/demo/pdf-text-extractor/scanned-result.webp) |
| Scanned PDF with no text layer → text read with OCR (94% confidence) |

## Requirements

| Tool | Version | Needed for |
|---|---|---|
| [Node.js](https://nodejs.org) | **20.9 or newer** | Everything |
| [Python](https://www.python.org/downloads/) | **3.8 or newer** (tested on 3.8 and 3.12) | Image Processing, Door Configurator, Video to GIF |
| [ffmpeg](https://ffmpeg.org/download.html) | Any recent version | Video to GIF only |
| Gmail account with an [App Password](https://myaccount.google.com/apppasswords) | | Email Tool only |
| Internet connection on first OCR | | PDF Text Extractor — the browser downloads the OCR engine and each language's data (a few MB) from the jsDelivr CDN the first time, then caches them |

The PDF Text Extractor needs nothing else installed: pdf.js and Tesseract (`pdfjs-dist`, `tesseract.js`) come with `npm install`.

Check what you have installed:

```bash
node -v          # must print v20.9.0 or higher
python3 --version   # on Windows: python --version
ffmpeg -version
```

Install ffmpeg if it's missing:
- **Ubuntu/Debian:** `sudo apt-get install ffmpeg`
- **macOS:** `brew install ffmpeg`
- **Windows:** `winget install ffmpeg`, then open a new terminal

## Installation

### 1. Clone the repository

```bash
git clone https://github.com/pratik912-hub/media-processing-tool.git
cd media-processing-tool
```

### 2. Install Node dependencies

```bash
npm install
```

### 3. Install Python dependencies

Use a virtual environment so the packages don't clash with other Python projects.

**macOS / Linux**
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r scripts/requirements.txt
```

**Windows (PowerShell)**
```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r scripts/requirements.txt
```

### 4. Create your environment file

**macOS / Linux**
```bash
cp .env.example .env.local
```

**Windows (PowerShell)**
```powershell
Copy-Item .env.example .env.local
```

Then open `.env.local` and fill in the values. See [Environment variables](#environment-variables).

### 5. Start the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

> **Important:** the app runs Python with whatever `python3` (or `python` on Windows) is on your `PATH`. Either activate the virtual environment in the same terminal before `npm run dev`, or set `PYTHON_BIN` in `.env.local` so you don't have to.

## Environment variables

Set these in `.env.local`. Git ignores this file, so never commit it.

| Variable | Required? | Description |
|---|---|---|
| `GMAIL_USER` | Email Tool only | The Gmail address emails are sent from |
| `GMAIL_APP_PASSWORD` | Email Tool only | A 16-character Gmail [App Password](https://myaccount.google.com/apppasswords), not your normal password. Requires 2-Step Verification on the Google account. |
| `PYTHON_BIN` | Optional | Full path to the Python interpreter to use, e.g. `/home/you/media-processing-tool/.venv/bin/python` or `C:\Users\you\media-processing-tool\.venv\Scripts\python.exe`. Defaults to `python3` (`python` on Windows). |

Restart `npm run dev` after changing `.env.local`.

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Build for production |
| `npm start` | Run the production build (run `npm run build` first) |
| `npm run lint` | Run ESLint |

## Troubleshooting

| Problem | Fix |
|---|---|
| `Python not found. Please install Python 3.8+…` | Install Python, or set `PYTHON_BIN` in `.env.local` to the full path of your Python. |
| `Python dependencies not installed` / `No module named cv2` | The app is using a different Python than the one you installed packages into. Activate the virtual environment before `npm run dev`, or set `PYTHON_BIN` to the venv's Python. |
| Windows: `Activate.ps1 cannot be loaded because running scripts is disabled` | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once in PowerShell, or skip activation and set `PYTHON_BIN` instead. |
| `ffmpeg not found` | Install ffmpeg (see [Requirements](#requirements)) and restart the terminal so it's on your `PATH`. |
| `Gmail credentials are not configured` | Fill in `GMAIL_USER` and `GMAIL_APP_PASSWORD` in `.env.local`, then restart the dev server. |
| Gmail rejects the login (`Invalid login` / `535`) | Use an App Password, not your normal Gmail password, and make sure 2-Step Verification is on. |
| `npm install` fails while installing `sharp` | Check you're on Node 20.9 or newer, then delete `node_modules` and run `npm install` again. |
| Port 3000 is already in use | Run `npm run dev -- -p 3001` and open http://localhost:3001. |
| PDF Text Extractor stuck on "Loading OCR…" | The first OCR downloads its engine and language data from `cdn.jsdelivr.net`. Check your internet connection, or ask your network admin to allow that domain. |
| A scanned PDF comes out empty | You picked **Text layer only**. Switch to **Auto** or **OCR every page** and extract again. |
| Some text is missing from a PDF that is partly scanned | Choose **OCR every page** — Auto only uses OCR on pages that have no text at all. |
| OCR text is wrong or jumbled | Pick the right **OCR language**, and use a sharper scan (around 200–300 DPI works best). |

## Project structure

```
app/
  page.tsx                  Main page and tab switcher
  components/               UI for each tool (DoorConfigurator, EmailTool, HtmlImageExtractor, PdfTextExtractor,
                            comparison views), plus the header, theme switch and toast notifications
  api/
    process/                Batch image processing
    download/               Download processed images as a ZIP
    annotate-dimensions/    Dimension annotation (tab hidden in the UI)
    video-to-gif/           MP4 to GIF conversion
    door-texture/           Applies a texture to door shapes
    send-template-email/    Sends HTML email through Gmail SMTP
    send-test-email/        Sends a test email
    html-extractor/
      proxy-image/          Fetches a remote image for preview
      zip/                  Bundles selected images into a ZIP
lib/                        Shared helpers: running Python, email templates and logging, filename utils, URL extraction, safe fetching,
                            PDF/OCR text extraction (pdf-text.ts), demo panel content (tool-demos.ts)
scripts/                    Python processing scripts and requirements.txt (see scripts/README.md)
public/                     Static assets
```

## Deploying

This app needs Python, the packages in `scripts/requirements.txt` and ffmpeg on the server. Serverless hosts such as Vercel or Netlify don't provide these, so deploy to a VPS or any host where you control the machine:

```bash
npm install
pip install -r scripts/requirements.txt
npm run build
npm start          # serves on port 3000; use -p to change it
```

**Before making it public:** the app has no login. Anyone who can open it can:
- Make the server read from and write to any folder path entered in **Image Processing**
- Send email from your Gmail account with the **Email Tool**

Keep it on your own machine or a private network, or put it behind authentication (for example, HTTP basic auth on your reverse proxy).

## Notes

- **The PDF Text Extractor works on any host, including Vercel.** It runs in the browser and calls no API route, so it doesn't need Python or ffmpeg.

- **The HTML Image Extractor fetches remote images safely.** Server-side fetching goes through `lib/secure-fetch.ts`, which blocks localhost, private IP ranges and non-HTTP(S) URLs.
- **If Python detection fails, the app falls back to Node.** Object detection then uses the `sharp` library instead.
