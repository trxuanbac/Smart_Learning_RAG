# Local OCR setup

The 26/10 extension also reads raster images embedded in original DOCX files, in document order, using the same local resources and `OCR_ENABLED`. It does not render Word as PDF. Native DOC text remains available through LibreOffice; embedded-image OCR in binary DOC is not supported. DOCX image limits: 20 MB/40 million pixels per image, `OCR_MAX_PAGES` image references, total 2 million Word text characters; `WORD_CONVERSION_TIMEOUT_SECONDS` is the total image-OCR deadline. New indexed Word documents retain their exact source segments for preview, so changing OCR settings later cannot shift saved citations. Existing READY files are not automatically reindexed. See [current behavior](GRADUATION_COMPLETION.md).

OCR recovers Vietnamese and English text from scanned PDF pages and images
embedded in pages that also contain native text. It runs locally through
PyMuPDF and Tesseract language models. This setup needs no API key or external
LLM; only the initial resource download needs network access.

## Install the language resources

From the project root, use the existing backend Python environment:

```sh
cd backend
.venv/bin/python scripts/setup_ocr.py
```

The script uses only Python's standard library and installs nothing globally.
Its default destination is `backend/data/ocr`, anchored to the script location,
so invoking the script by an absolute path from another directory is safe.
To use a separate local directory:

```sh
.venv/bin/python scripts/setup_ocr.py --directory /absolute/path/to/ocr
```

The default setup installs `eng.traineddata`, `vie.traineddata`, the upstream
Apache 2.0 `LICENSE`, and `provenance.json`. All downloads come from the official
[tesseract-ocr/tessdata_fast repository](https://github.com/tesseract-ocr/tessdata_fast)
at revision
[`87416418657359cb625c412a48b6e1d6d41c29bd`](https://github.com/tesseract-ocr/tessdata_fast/commit/87416418657359cb625c412a48b6e1d6d41c29bd).
The download URLs contain that full commit hash; redirects are refused.

| Resource | SHA-256 |
| --- | --- |
| `eng.traineddata` | `7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2` |
| `vie.traineddata` | `79df64caf7bcfb2a27df5042ecb6121e196eada34da774956995747636d5bfa1` |
| `LICENSE` | `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30` |

Existing files with matching hashes are reused without downloads. Each new
download is written to a temporary file in the destination directory, verified,
then atomically moved into place. A failed download or checksum preserves that
file's previous contents and removes its temporary file. Earlier successful
downloads can remain installed and will be reused on retry.

An existing file with a different hash stops setup before any resource is
downloaded. Inspect the file first, then explicitly permit replacement with:

```sh
.venv/bin/python scripts/setup_ocr.py --force
```

`--force` still requires the expected checksum. Setup refuses symlinks for the
destination directory, its parents, the resource files, and `provenance.json`.
Use a real directory path if a shortcut such as `/tmp` is a symlink on your OS.
The provenance file records the repository, pinned revision, language names,
license, and each resource's URL and hash. Setup never reads application secrets.

## Enable OCR for subsequent uploads

OCR is disabled by default. After installing the resources, configure the backend
with the following settings and restart it:

```dotenv
OCR_ENABLED=true
OCR_LANGUAGES=vie+eng
OCR_TESSDATA_DIRECTORY=data/ocr
OCR_DPI=200
OCR_MAX_PAGES=200
```

`data/ocr` is interpreted relative to the backend directory. If setup used
`--directory`, set `OCR_TESSDATA_DIRECTORY` to that directory's absolute path.
Both requested language models must be present. Settings limit `OCR_DPI` to
72–400 and `OCR_MAX_PAGES` to 1–1000; higher values cost more CPU time and memory.

The local development environment was checked with **PyMuPDF 1.28.2**, whose
bundled OCR engine works here without a globally installed `tesseract` command.
Other PyMuPDF builds or platforms can require a compatible Tesseract runtime.
The trained-data setup script supplies language data only; it does not install
or repair an OCR runtime. Check the installed build with
`python -c 'import pymupdf; print(pymupdf.VersionBind)'` and use the read-only
preview below before enabling OCR in a different environment.

Enabling OCR affects **new uploads processed while it is enabled**. It does not
retroactively change existing documents, persisted research indexes, evaluation
datasets, or measured research results. The resource installer does not upload
or index any document. OCR reads source PDFs without saving changes to them.

## Preview and troubleshoot

From `backend`, inspect one local PDF before uploading it:

```sh
.venv/bin/python scripts/inspect_ocr.py /absolute/path/to/example.pdf
```

For resources installed elsewhere:

```sh
.venv/bin/python scripts/inspect_ocr.py /absolute/path/to/example.pdf \
  --tessdata-directory /absolute/path/to/ocr --languages vie+eng
```

The preview reads the PDF and prints a short text sample per recovered page.
It does not save the PDF, create a document record, or write an index. Native
text is preserved; OCR adds recovered image text. Text-only native pages skip
OCR, mixed pages use image OCR, and PDFs with no native text use full-page OCR.

| Symptom | Action |
| --- | --- |
| Setup cannot download a resource | Check access to `raw.githubusercontent.com` and retry; valid local resources are reused. |
| Setup reports SHA-256 verification failure | Retry from the pinned source; do not disable verification. The existing destination file is preserved. |
| Setup refuses an existing mismatched file | Inspect it, then use `--force` if replacing that resource is intended. |
| Setup refuses a symlink or non-regular file | Choose a real directory and regular resource files. |
| OCR reports a missing resource | Run setup and check that `OCR_TESSDATA_DIRECTORY` and every language in `OCR_LANGUAGES` match the installed models. |
| OCR fails despite verified resources | Check the PyMuPDF build and runtime compatibility, and try the read-only preview. |
| Page or pixel limit is exceeded | Use a smaller document or lower DPI as appropriate; oversized embedded images also have a safety limit. |

OCR quality depends on resolution, rotation, contrast, font, and layout. It can
misread Vietnamese accents, numbers, punctuation, equations, handwriting,
multi-column text, and table reading order. Small or poorly scanned images can
produce little or no usable text even when the engine runs successfully.
Review the preview and source page for important quotations or values.

OCR recognizes visible text; it does not understand diagram relationships,
chart semantics, or the meaning of an image. Captions and labels may become
searchable, but successful OCR does not establish that a diagram was understood.

To run the offline installer checks from `backend`:

```sh
.venv/bin/python -m pytest tests/rag/test_ocr_setup.py -q
```

These tests replace only the external asset-download boundary with tiny local
fixtures and use temporary directories. They do not download language models
or use research documents or indexes.
