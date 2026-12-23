"""Trích ảnh scan gốc (JPEG ~575 dpi) của các trang sách ra source/pages/pNN.jpg.

Mỗi trang PDF là đúng một ảnh JPEG nên trích thẳng luồng DCT, không render lại (giữ nguyên chất lượng).

    python tools/extract_pages.py            # trang 11 và 26–33
    python tools/extract_pages.py 26 27      # chỉ các trang được nêu
"""

import sys
from pathlib import Path

from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent.parent
PDF = ROOT / "source" / "METHODE_ROSE_-_FULL_-_THAIKEYBOARD.pdf"
OUT = ROOT / "source" / "pages"


def main() -> None:
    pages = [int(a) for a in sys.argv[1:]] or [11, *range(26, 34)]
    OUT.mkdir(parents=True, exist_ok=True)
    reader = PdfReader(PDF)
    for n in pages:
        xobjects = reader.pages[n - 1]["/Resources"]["/XObject"].get_object()
        images = [x.get_object() for x in xobjects.values() if x.get_object().get("/Subtype") == "/Image"]
        if len(images) != 1 or images[0].get("/Filter") != "/DCTDecode":
            raise SystemExit(f"Trang {n}: không phải đúng một ảnh JPEG, cần xử lý khác")
        path = OUT / f"p{n}.jpg"
        path.write_bytes(images[0].get_data())
        print(f"{path.relative_to(ROOT)}  {images[0]['/Width']}x{images[0]['/Height']}")


if __name__ == "__main__":
    main()
