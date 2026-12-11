
from pathlib import Path
from io import BytesIO

from pypdf import PdfReader
from docx import Document


def extract_text(filename: str, file_content: bytes) -> str:
    extension = Path(filename).suffix.lower()

    if extension == ".pdf":
        reader = PdfReader(BytesIO(file_content))
        text = "\n".join(
            page.extract_text() or ""
            for page in reader.pages
        )

    elif extension == ".docx":
        document = Document(BytesIO(file_content))

        paragraphs = [p.text for p in document.paragraphs]

        for table in document.tables:
            for row in table.rows:
                paragraphs.append(
                    " | ".join(cell.text for cell in row.cells)
                )

        text = "\n".join(paragraphs)

    elif extension == ".txt":
        text = file_content.decode("utf-8-sig")

    else:
        raise ValueError("Unsupported file format")

    if not text.strip():
        raise ValueError(
            "No readable text found in the document. "
            "Scanned PDFs may require OCR."
        )

    return text
