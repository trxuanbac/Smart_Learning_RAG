"""Conservative, deterministic whitespace normalization for extracted text."""

import re


class TextCleaner:
    """Normalize whitespace while preserving non-whitespace Unicode content."""

    def clean(self, text: str) -> str:
        """Trim lines, collapse inline whitespace and keep at most one blank line.

        Line separators become '\\n'; tabs and Unicode spaces within a line
        become single ASCII spaces. Empty input remains empty. Letters, accents,
        case, punctuation, numbers and mathematical symbols are left unchanged.
        """
        lines = (" ".join(line.split()) for line in text.splitlines())
        normalized = "\n".join(lines)
        return re.sub(r"\n{3,}", "\n\n", normalized).strip()
