# ImageTexter

**Replace the same text across a whole batch of images — entirely in your browser.**

Drop a handful of images (or a ZIP, or a folder), type the text to find and the text to put instead, and ImageTexter edits the text *inside* the pictures. It reads them with OCR, erases the old text by rebuilding the background, and draws the new text in its place. Nothing is ever uploaded: OCR, rendering and ZIP export all run client-side.

The interface is available in **English and French**. It follows your browser language automatically; you can switch manually with the selector in the top-right corner (your choice is remembered).

---

## Quick start

1. **Add your images.** Drag & drop files, a ZIP archive or a folder onto the page, use the *Choose files* / *Choose a folder* buttons, or paste an image from the clipboard (Ctrl+V). Supported: PNG, JPEG, WebP, BMP, GIF.
2. **Wait a few seconds for the scan.** Each image is read once with OCR. After that, everything is instant.
3. **Type the text to find and the replacement** in the left panel. Each image tile shows how many matches it has, and the header shows the total — a quick way to spot images that need attention.
4. **Check the result.** Click any tile to open the viewer (see below).
5. **Click *Download ZIP*.** You get all images back, with the same names and folder structure.

---

## The viewer

Click an image tile to open it.

- **After / Before / Compare** — switch views, or drag the slider in *Compare* to wipe between the original and the result.
- **Matches list** — every detected occurrence is listed and boxed on the image. Untick one (or click its box in *Before* / *Compare* view) to leave it untouched.
- **OCR words** — shows every word the OCR read, which helps understand why a text was not found.
- **Download** — saves just this image.
- **← / →** keys move to the previous / next image, **Esc** closes.

### Manual zones — when automatic detection is not enough

OCR can miss text (stylized logos, text over photos, very small or low-contrast text). In that case:

1. Open the image and click **Manual zone**.
2. Drag a rectangle around the text. The selection is snapped to the actual ink and read by OCR to calibrate the font.
3. The zone is replaced with your global replacement text — or type a different text in the zone's own field.
4. Working on a series of identical layouts (screenshots of the same mock-up, banner variants)? Click **Copy zones to images with the same proportions** to apply your zones to all of them at once.

Zones work even if the *Text to find* field is empty, and they can be mixed with automatic matches.

---

## Settings

**1 · Text**
- *Match case*, *Whole word only*.
- *Tolerate OCR misreads* — accepts a few wrongly read characters (up to ~25%). Turn it off if you get false positives.

**2 · New text rendering**
- *Font* — pick a close match, or load your own `.ttf` / `.otf` / `.woff2` file. *Weight* is guessed automatically; set it explicitly if the guess is wrong. *Italic*, *Size* (%), *Auto color* or a fixed color.
- *Width* — what to do when the new text is longer or shorter than the old one:
  *Shift the rest of the line* (recommended; the remaining words move to make room), *Compress if too long*, *Always fit the original width*, or *Keep natural width*.
- *Alignment* — left / centered / right within the original spot (for the non-shifting modes).
- *Erase margin* — how far beyond the detected text the old pixels are erased. Raise it if traces of the old text remain.

**3 · Recognition (OCR)**
- *Text language* — English, French, Spanish, German (or English + French).
- *Image type* — *Sparse text* works better for logos, posters and UI screenshots.
- *Upscale before scanning* — ×2 or ×3 helps with small text (automatic by default).

**4 · Export**
- *Output format* — same as original, PNG, JPEG or WebP, with a quality slider.
- *Suffix added to file names* — e.g. `_edited`.
- *Also include images without matches* — keeps the output a complete set.

---

## Tips for the best results

- Choose the right OCR language, and *Sparse text* for logos and posters.
- Pick a font close to the original; set *Weight* manually if *Automatic* is fooled (for instance when a zone includes punctuation).
- Use *Compare* on a few images before exporting a large batch.
- If a tile says *No match* but you can see the text, open it: *OCR words* shows what was read, and a *Manual zone* fixes it in two seconds.

## Limitations

- Text must be readable by OCR and roughly horizontal; a match cannot span two lines.
- Textured or photographic backgrounds are rebuilt by edge interpolation, so the result is approximate there.
- The original font is not identified — the closest chosen font is used.
- If several long replacements share one line, there may not be enough room and the last one gets compressed.

---

## Running it (web server)

ImageTexter is a static site: no build step, no backend. Web Workers and WebAssembly do not work from `file://`, so serve the folder over HTTP(S):

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Or upload the folder as-is to any static host (nginx, S3, GitHub Pages…). Everything — including the OCR engine and language data — is served from the folder itself; no CDN is used.

### Adding an OCR language

Copy `xxx.traineddata.gz` (npm package `@tesseract.js-data/xxx`, folder `4.0.0_best_int`) into `vendor/lang/`, then add an `<option value="xxx">` to the `#lang` select in `index.html` (use `eng+xxx` to combine languages).

### Adding a UI language

Add a dictionary to `i18n.js` (copy the `en` block) and an `<option>` to the `#uilang` select.

### Project layout

| Path | Purpose |
|---|---|
| `index.html`, `style.css`, `app.js`, `i18n.js` | The application (plain HTML/CSS/JS) |
| `vendor/` | tesseract.js + WASM core, JSZip, language data (English, French, Spanish, German) |
| `LICENSES/`, `THIRD_PARTY_NOTICES.md` | Full license texts of the bundled third-party components |

## Third-party software

ImageTexter bundles open-source components (Tesseract OCR via tesseract.js, Leptonica, JSZip and others, plus Tesseract language models). See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) and the [`LICENSES/`](LICENSES) folder. The application code itself is not covered by those licenses — add the license of your choice before redistributing.
