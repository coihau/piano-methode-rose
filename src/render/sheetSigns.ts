// Các hàm thuần tính vị trí/nhãn ký hiệu sheet (không phụ thuộc DOM, dùng chung với test).

export type SystemBounds = { x0: number; x1: number };

/** Nhãn khung volta: passes [1] → "1.", [2] → "2.", [1, 2] → "1, 2.". */
export function voltaLabel(passes: readonly number[]): string {
  const uniq = [...new Set(passes)].sort((a, b) => a - b);
  return `${uniq.join(', ')}.`;
}

/**
 * Chia một đoạn ngang từ (fromSystem, fromX) tới (toSystem, toX) thành các đoạn theo từng dòng nhạc.
 * Dùng cho hairpin (nêm cường độ) khi đoạn vắt qua nhiều dòng.
 */
export function splitSystemSpan(
  fromSystem: number,
  fromX: number,
  toSystem: number,
  toX: number,
  bounds: (system: number) => SystemBounds | undefined,
): { system: number; x1: number; x2: number }[] {
  if (toSystem < fromSystem) return [];
  if (fromSystem === toSystem) return toX > fromX ? [{ system: fromSystem, x1: fromX, x2: toX }] : [];
  const out: { system: number; x1: number; x2: number }[] = [];
  for (let s = fromSystem; s <= toSystem; s++) {
    const b = bounds(s);
    if (!b) continue;
    const x1 = s === fromSystem ? fromX : b.x0;
    const x2 = s === toSystem ? toX : b.x1;
    if (x2 > x1) out.push({ system: s, x1, x2 });
  }
  return out;
}
