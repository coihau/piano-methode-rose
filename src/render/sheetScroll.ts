// Tính chỗ cuộn dọc của sheet để luôn thấy trước hàng kế tiếp khi còn hàng phía dưới.

export type ScrollSystem = { top: number; bottom: number };

/**
 * Vị trí cuộn (px trong `.sheet-scroller`) để đưa hàng `system` lên đầu khung.
 * Còn hàng phía dưới thì phải hiện được hàng kế tiếp: nếu không đủ chỗ thì cuộn thêm
 * một chút, chỉ cắt phần lề/số ngón phía trên hàng hiện tại chứ không cắt khuông nhạc.
 * Đang cuộn ở `scrollTop` mà đã thấy đủ hàng hiện tại và hàng kế tiếp thì giữ nguyên, không cuộn.
 */
export function systemScrollTop(
  systems: readonly ScrollSystem[],
  system: number,
  scale: number,
  viewHeight: number,
  scrollTop?: number,
  pad = 8,
): number | null {
  const sys = systems[system];
  if (!sys || viewHeight <= 0) return null;
  const next = systems[system + 1];
  if (scrollTop !== undefined) {
    const lastBottom = (next ?? sys).bottom * scale;
    if (sys.top * scale >= scrollTop && lastBottom <= scrollTop + viewHeight) return scrollTop;
  }
  let top = sys.top * scale - pad;
  if (next) {
    const nextBottom = next.bottom * scale + pad;
    if (nextBottom > top + viewHeight) {
      const extra = nextBottom - (top + viewHeight);
      const maxExtra = Math.max(0, 40 * scale - pad);
      top += Math.min(extra, maxExtra);
    }
  }
  return Math.max(0, top);
}

/** Vị trí cuộn ngang để sheet rộng hơn khung vẫn nằm giữa khung nhìn. */
export function centeredScrollLeft(scrollWidth: number, clientWidth: number): number {
  return Math.max(0, (scrollWidth - clientWidth) / 2);
}
