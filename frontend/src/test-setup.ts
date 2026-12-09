import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Vitest 4 keeps Node's AbortSignal; use its DOMException for abort checks too.
globalThis.DOMException = AbortSignal.abort().reason.constructor;

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});
