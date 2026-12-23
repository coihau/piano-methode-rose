"""Cắt từng dòng nhạc (system) của các bài trình độ 3 từ source/pages/ ra source/crops/.

Cách làm: tìm các hàng điểm ảnh tối chạy dài (dòng kẻ khuông), gom 5 dòng cách đều thành một khuông,
rồi gán khuông cho từng bài theo thứ tự trên trang, dựa vào dữ liệu bài (khuông đơn/đôi, số dòng nhạc).
Ghi thêm source/crops/manifest.json để trang đối chiếu #/proof dùng.

    python tools/crop_systems.py            # mọi trang 26–33
    python tools/crop_systems.py 26         # một trang
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PAGES = ROOT / "source" / "pages"
OUT = ROOT / "source" / "crops"
LESSONS = ROOT / "src" / "data" / "level3"

DARK = 110  # ngưỡng điểm ảnh tối (0–255)
MIN_RUN = 0.30  # dòng kẻ phải tối trên ít nhất 30% bề ngang trang


def line_centers(gray: np.ndarray) -> list[float]:
    dark = (gray < DARK).mean(axis=1)
    rows = np.where(dark > MIN_RUN)[0]
    runs: list[list[int]] = []
    for r in rows:
        if runs and r - runs[-1][-1] <= 1:
            runs[-1].append(int(r))
        else:
            runs.append([int(r)])
    # dòng kẻ khuông mỏng (≤ 10 px ở 575 dpi); chữ in đậm thì dày hơn hoặc lởm chởm
    return [sum(run) / len(run) for run in runs if len(run) <= 10]


def find_staves(lines: list[float]) -> list[tuple[float, float]]:
    """Gom 5 dòng cách đều (sai lệch ≤ 15%) thành khuông. Trả về (dòng trên, dòng dưới)."""
    staves = []
    i = 0
    while i + 4 < len(lines):
        group = lines[i : i + 5]
        gaps = np.diff(group)
        if 25 <= gaps.mean() <= 60 and gaps.max() - gaps.min() <= 0.15 * gaps.mean():
            staves.append((group[0], group[-1]))
            i += 5
        else:
            i += 1
    return staves


def horizontal_extent(gray: np.ndarray, top: float, bottom: float) -> tuple[int, int]:
    band = gray[int(top) : int(bottom) + 1]
    cols = np.where((band < DARK).mean(axis=0) > 0.5)[0]  # cột mà hầu hết dòng kẻ đều tối
    if len(cols) == 0:
        return 0, gray.shape[1]
    return int(cols.min()), int(cols.max())


def lessons_on_page(page: int) -> list[dict]:
    items = [json.loads(p.read_text(encoding="utf-8")) for p in LESSONS.glob(f"l3-p{page}-*.json")]
    return sorted(items, key=lambda l: l["number"])


def crop_page(page: int, manifest: dict) -> None:
    img = Image.open(PAGES / f"p{page}.jpg")
    gray = np.asarray(img.convert("L"))
    staves = find_staves(line_centers(gray))

    # Gán khuông cho bài: khuông đôi lấy 2 khuông một dòng nhạc.
    systems = []  # (lesson, index, [staves])
    k = 0
    for lesson in lessons_on_page(page):
        per = 2 if lesson["staves"] == "grand" else 1
        for idx in range(len(lesson["systemBreaks"])):
            group = staves[k : k + per]
            if len(group) < per:
                raise SystemExit(f"Trang {page}: thiếu khuông cho {lesson['id']} (tìm thấy {len(staves)} khuông)")
            systems.append((lesson, idx, group))
            k += per
    if k != len(staves):
        print(f"  cảnh báo: trang {page} có {len(staves)} khuông, dùng {k}")

    for n, (lesson, idx, group) in enumerate(systems):
        top, bottom = group[0][0], group[-1][1]
        space = (group[0][1] - group[0][0]) / 4
        # Lề trên/dưới: đủ chứa số ngón, dấu luyến, cung nét đứt; không lấn sang dòng nhạc bên cạnh.
        prev_bottom = systems[n - 1][2][-1][1] if n else 0
        next_top = systems[n + 1][2][0][0] if n + 1 < len(systems) else gray.shape[0]
        y0 = max(int(top - 7 * space), int((prev_bottom + top) / 2), 0)
        y1 = min(int(bottom + 7 * space), int((bottom + next_top) / 2), gray.shape[0])
        x0, x1 = horizontal_extent(gray, group[0][0], group[0][1])
        x0, x1 = max(x0 - int(6 * space), 0), min(x1 + int(2 * space), gray.shape[1])
        name = f"{lesson['id']}-s{idx + 1}.jpg"
        img.crop((x0, y0, x1, y1)).save(OUT / name, quality=92)
        manifest.setdefault(lesson["id"], []).append({"file": name, "page": page, "box": [x0, y0, x1, y1]})
        print(f"  {name}  {x1 - x0}x{y1 - y0}")


def main() -> None:
    pages = [int(a) for a in sys.argv[1:]] or list(range(26, 34))
    OUT.mkdir(parents=True, exist_ok=True)
    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    for page in pages:
        for lesson in lessons_on_page(page):
            manifest.pop(lesson["id"], None)
        print(f"Trang {page}")
        crop_page(page, manifest)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
