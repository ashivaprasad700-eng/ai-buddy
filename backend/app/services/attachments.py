from __future__ import annotations
import io
from importlib import import_module
from pathlib import Path
from zipfile import BadZipFile, ZipFile
from fastapi import HTTPException

try:
    Presentation = import_module("pptx").Presentation
except ModuleNotFoundError:
    Presentation = None
try:
    PdfReader = import_module("pypdf").PdfReader
except ModuleNotFoundError:
    try:
        PdfReader = import_module("PyPDF2").PdfReader
    except ModuleNotFoundError:
        PdfReader = None

MAX_FILE_SIZE = 10 * 1024 * 1024
MAX_FILES_PER_MESSAGE = 4
MAX_EXTRACTED_TEXT_PER_FILE = 20_000
MAX_EXTRACTED_TEXT_PER_MESSAGE = 60_000
# Additional ZIP limits help reject unusually large or suspicious PPTX files.
MAX_PPTX_ENTRIES = 2_000
MAX_PPTX_UNCOMPRESSED = 100 * 1024 * 1024
MAX_PPTX_SLIDES = 300
PPTX_MIME = (
    "application/vnd.openxmlformats-officedocument."
    "presentationml.presentation"
)
SUPPORTED_TYPES = {
    "image/jpeg": "image",
    "image/png": "image",
    "image/webp": "image",
    "application/pdf": "pdf",
    "text/plain": "text",
    PPTX_MIME: "pptx",
}
UPLOAD_DIR = (
    Path(__file__).resolve().parent.parent.parent
    / "data"
    / "uploads"
)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def validate_pptx_archive(data: bytes) -> None:
    """Check basic PPTX structure and bound ZIP decompression before parsing."""
    try:
        with ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > MAX_PPTX_ENTRIES:
                raise HTTPException(
                    422, "This PowerPoint contains too many archive entries."
                )
            if sum(entry.file_size for entry in entries) > MAX_PPTX_UNCOMPRESSED:
                raise HTTPException(
                    422, "This PowerPoint is too large when unpacked."
                )
            names = {entry.filename for entry in entries}
            if (
                "[Content_Types].xml" not in names
                or "ppt/presentation.xml" not in names
            ):
                raise HTTPException(
                    422, "This is not a valid .pptx presentation."
                )
            if any(entry.flag_bits & 0x1 for entry in entries):
                raise HTTPException(
                    422, "Encrypted PowerPoint files are not supported."
                )
    except HTTPException:
        raise
    except (BadZipFile, OSError, ValueError):
        raise HTTPException(422, "This PowerPoint file could not be read.")


def detect_type(
    filename: str,
    content_type: str,
    data: bytes,
) -> tuple[str, str]:
    del content_type  # Browser MIME types are not trusted.
    suffix = Path(filename).suffix.lower()
    allowed_suffixes = {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".pdf": "application/pdf",
        ".txt": "text/plain",
        ".pptx": PPTX_MIME,
    }
    declared = allowed_suffixes.get(suffix)
    if declared is None:
        raise HTTPException(
            422,
            "Unsupported file type. Use JPEG, PNG, WebP, PDF, "
            "UTF-8 TXT, or PPTX.",
        )
    if not data:
        raise HTTPException(422, "The selected file is empty.")
    if suffix == ".pptx":
        validate_pptx_archive(data)
        mime = PPTX_MIME
    elif data.startswith(b"\xff\xd8\xff"):
        mime = "image/jpeg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        mime = "image/png"
    elif (
        len(data) >= 12
        and data[:4] == b"RIFF"
        and data[8:12] == b"WEBP"
    ):
        mime = "image/webp"
    elif data.startswith(b"%PDF-"):
        mime = "application/pdf"
    else:
        mime = "text/plain"
        try:
            data.decode("utf-8")
        except UnicodeDecodeError:
            raise HTTPException(
                422,
                "Unsupported or invalid file. Use JPEG, PNG, WebP, "
                "PDF, UTF-8 TXT, or PPTX.",
            )
    if mime != declared:
        raise HTTPException(
            422,
            "File content does not match its extension. "
            "Use a valid supported file.",
        )
    return mime, SUPPORTED_TYPES[mime]


def _shape_texts(shapes):
    """Yield text from text boxes, tables, and grouped shapes."""
    for shape in shapes:
        if shape.has_text_frame:
            text = shape.text_frame.text
            if text and text.strip():
                yield text.strip()
        if shape.has_table:
            for row in shape.table.rows:
                cells = [
                    cell.text.strip()
                    for cell in row.cells
                    if cell.text and cell.text.strip()
                ]
                if cells:
                    yield " | ".join(cells)
        # Group shapes expose a nested shapes collection.
        if shape.shape_type == 6:
            yield from _shape_texts(shape.shapes)


def extract_pptx_text(data: bytes) -> str | None:
    validate_pptx_archive(data)
    try:
        presentation = Presentation(io.BytesIO(data))
        if len(presentation.slides) > MAX_PPTX_SLIDES:
            raise HTTPException(
                422,
                f"PowerPoint files may contain at most "
                f"{MAX_PPTX_SLIDES} slides.",
            )
        pieces = []
        used = 0
        for number, slide in enumerate(presentation.slides, start=1):
            slide_parts = []
            for text in _shape_texts(slide.shapes):
                remaining = MAX_EXTRACTED_TEXT_PER_FILE - used
                if remaining <= 0:
                    break
                clipped = text[:remaining]
                slide_parts.append(clipped)
                used += len(clipped)
            if slide_parts:
                pieces.append(
                    f"[Slide {number}]\n" + "\n".join(slide_parts)
                )
            if used >= MAX_EXTRACTED_TEXT_PER_FILE:
                break
        result = "\n\n".join(pieces).strip()
        return result[:MAX_EXTRACTED_TEXT_PER_FILE] or None
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            422,
            "The PowerPoint could not be read. "
            "Use a valid, unencrypted .pptx file.",
        )


def extract_text(mime: str, data: bytes) -> str | None:
    if mime == "text/plain":
        text = data.decode("utf-8")
        return text[:MAX_EXTRACTED_TEXT_PER_FILE]
    if mime == "application/pdf":
        try:
            reader = PdfReader(io.BytesIO(data))
            pieces = []
            remaining = MAX_EXTRACTED_TEXT_PER_FILE
            for page in reader.pages:
                text = page.extract_text() or ""
                if not text:
                    continue
                take = text[:remaining]
                pieces.append(take)
                remaining -= len(take)
                if remaining <= 0:
                    break
            result = "".join(pieces).strip()
            return result if result else None
        except Exception:
            raise HTTPException(
                422,
                "The PDF could not be read or is password-protected.",
            )
    if mime == PPTX_MIME:
        return extract_pptx_text(data)
    return None


# ---------------------------------------------------------------
# Attachment context sent to the model.
# Delimiters are deliberately loud: Gemini reads "[Attachment: name]"
# as metadata and sometimes hedges ("I can't open files"). Wrapping
# the body in <<<BEGIN FILE CONTENT>>> ... <<<END FILE CONTENT>>>
# makes it unambiguous that the bytes below ARE the file.
# ---------------------------------------------------------------
def bounded_attachment_context(attachments: list) -> str:
    parts = []
    remaining = MAX_EXTRACTED_TEXT_PER_MESSAGE
    for attachment in attachments:
        if attachment.kind not in ("pdf", "text", "pptx"):
            continue
        name = attachment.original_name
        text = (attachment.extracted_text or "").strip()

        if text and remaining > 0:
            take = text[:remaining]
            parts.append(
                f'[Attachment: {name}] — the user\u2019s real file. '
                f"Read the content between the BEGIN/END markers and "
                f"answer from it.\n"
                f"<<<BEGIN FILE CONTENT>>>\n{take}\n<<<END FILE CONTENT>>>"
            )
            remaining -= len(take)
        elif attachment.kind == "pdf" and not text:
            parts.append(
                f"[Attachment: {name}] — this PDF has no extractable text "
                f"(it is likely a scanned image or photo of pages; Nova "
                f"cannot OCR). Tell the user exactly that for this file, "
                f"and suggest a plain-text or text-based PDF, or upload "
                f"images of the pages."
            )
        elif attachment.kind == "pptx" and not text:
            parts.append(
                f"[Attachment: {name}] — this PowerPoint has no extractable "
                f"slide text (only images/charts). Tell the user that for "
                f"this file and suggest they upload plain text or images "
                f"of the slides."
            )
    return "\n\n".join(parts)[:MAX_EXTRACTED_TEXT_PER_MESSAGE]