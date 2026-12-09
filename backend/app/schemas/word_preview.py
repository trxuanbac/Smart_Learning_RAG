"""Native Word page metadata; rendered pages remain separate from RAG source locators."""

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class WordPreviewPage(BaseModel):
    """One immutable layout-engine page, measured at 96 CSS pixels per inch."""

    model_config = ConfigDict(extra="forbid", frozen=True)
    page_number: int = Field(ge=1)
    width: float = Field(gt=0, le=20000, allow_inf_nan=False)
    height: float = Field(gt=0, le=20000, allow_inf_nan=False)
    pixel_width: int = Field(gt=0, le=30000)
    pixel_height: int = Field(gt=0, le=30000)


class WordPreviewResponse(BaseModel):
    """A bounded local-office rendering, without claiming Microsoft Word equivalence."""

    model_config = ConfigDict(extra="forbid", frozen=True)
    document_id: UUID
    document_name: str = Field(min_length=1, max_length=255)
    preview_id: str = Field(pattern=r"^[0-9a-f]{64}$")
    renderer: Literal["LIBREOFFICE"] = "LIBREOFFICE"
    page_count: int = Field(ge=1, le=1000)
    pages: list[WordPreviewPage] = Field(min_length=1, max_length=1000)
    original_layout_verified: Literal[False] = False

    @model_validator(mode="after")
    def validate_page_sequence(self) -> "WordPreviewResponse":
        """Never expose missing, duplicated or reordered page numbers."""
        if self.page_count != len(self.pages) or any(
            page.page_number != index for index, page in enumerate(self.pages, 1)
        ):
            raise ValueError("Word preview pages must be contiguous and match page_count")
        return self
