import type { PdfDimensions, PdfFitMode } from "../components/PdfPageCanvas";
const MAX_CANVAS_PIXELS = 12_000_000;

/** Use real page geometry and bound each canvas backing store, including high DPI. */
export function pdfPageGeometry(
  native: PdfDimensions,
  available: PdfDimensions,
  fit: PdfFitMode,
  zoom: number,
) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const widthScale = available.width / native.width;
  const fitScale =
    fit === "actual"
      ? 1
      : fit === "page"
        ? Math.min(widthScale, available.height / native.height)
        : widthScale;
  const scale = Math.min(
    fitScale * zoom,
    Math.sqrt(
      MAX_CANVAS_PIXELS / (native.width * native.height * ratio * ratio),
    ),
  );
  return {
    width: native.width * scale,
    height: native.height * scale,
    scale,
    ratio,
  };
}
