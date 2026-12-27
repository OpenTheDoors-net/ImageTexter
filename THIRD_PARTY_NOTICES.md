# Third-party notices

ImageTexter bundles the open-source components below in the `vendor/` folder. The full license text of each one is in the [`LICENSES/`](LICENSES) folder (one file per component, with the original copyright notice).

| Component | License | Where it is used | Full text |
|---|---|---|---|
| tesseract.js 7.0.0 | Apache-2.0 | `vendor/tesseract.min.js`, `vendor/worker.min.js` | [tesseract.js.txt](LICENSES/tesseract.js.txt) |
| tesseract.js-core 7.0.0 | Apache-2.0 | `vendor/core/*.wasm.js` | [tesseract.js-core.txt](LICENSES/tesseract.js-core.txt) |
| Tesseract OCR (engine) | Apache-2.0 | compiled into `vendor/core/` | [tesseract-ocr.txt](LICENSES/tesseract-ocr.txt) |
| Leptonica | BSD-2-Clause | compiled into `vendor/core/` | [leptonica.txt](LICENSES/leptonica.txt) |
| zlib | Zlib | compiled into `vendor/core/` | [zlib.txt](LICENSES/zlib.txt) |
| LibTIFF | libtiff (BSD-like) | compiled into `vendor/core/` | [libtiff.txt](LICENSES/libtiff.txt) |
| Emscripten runtime | MIT | in `vendor/core/*.wasm.js` | [emscripten.txt](LICENSES/emscripten.txt) |
| Tesseract language data (eng, fra, spa, deu) | Apache-2.0 (npm wrapper: MIT) | `vendor/lang/` | [tessdata.txt](LICENSES/tessdata.txt) |
| JSZip 3.10.2 | MIT OR GPL-3.0-or-later (used under MIT) | `vendor/jszip.min.js` | [jszip.txt](LICENSES/jszip.txt) |
| pako 1.0.11 | MIT AND Zlib | bundled in JSZip | [pako.txt](LICENSES/pako.txt) |
| lie, immediate, setimmediate, readable-stream, core-util-is, inherits, isarray, process-nextick-args, safe-buffer, string_decoder, util-deprecate | MIT / ISC | bundled in JSZip | [LICENSES/](LICENSES) |
| regenerator-runtime, zlibjs, bmp-js, buffer, ieee754, base64-js, is-url | MIT / BSD-3-Clause | bundled in tesseract.js / worker | [LICENSES/](LICENSES) |
| idb-keyval, wasm-feature-detect | Apache-2.0 | bundled in tesseract.js | [idb-keyval.txt](LICENSES/idb-keyval.txt), [wasm-feature-detect.txt](LICENSES/wasm-feature-detect.txt) |

## Notes

- **JSZip** is dual-licensed (MIT *or* GPL-3.0-or-later); it is used here under the **MIT** terms. `jszip.txt` reproduces both texts.
- The `vendor/*.min.js` files keep their original copyright banners.
- The texts of Leptonica, zlib, LibTIFF and Emscripten are the standard texts published by those projects (zlib and LibTIFF taken from the local Debian copies).
- Leptonica, zlib, LibTIFF and Emscripten were identified in the `tesseract-core-*.wasm` binary. The exhaustive list of native dependencies is maintained upstream: https://github.com/naptha/tesseract.js-core (`third_party` folder). If a component is missing here, refer to that repository.
- Node-only dependencies of tesseract.js (`node-fetch`, `whatwg-url`, `tr46`, `webidl-conversions`, `opencollective-postinstall`) are **not** included in the files served to the browser.
- No font or script is loaded from a CDN: the interface uses system fonts.
- The application's own code (`index.html`, `style.css`, `i18n.js`, `app.js`) is not covered by these licenses; add the license of your choice.

These notices are provided for compliance purposes and are not legal advice.
