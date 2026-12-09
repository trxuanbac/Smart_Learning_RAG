import { createContext } from "react";
import type { useSourcePreview } from "../hooks/useSourcePreview";

export const EvidencePreviewContext = createContext<ReturnType<
  typeof useSourcePreview
> | null>(null);
