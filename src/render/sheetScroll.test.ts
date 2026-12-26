import { describe, expect, it } from 'vitest';
import { centeredScrollLeft, systemScrollTop } from './sheetScroll.ts';

const systems = [
  { top: 0, bottom: 204 },
  { top: 218, bottom: 422 },
  { top: 436, bottom: 640 },
];

describe('systemScrollTop', () => {
  it('hàng đầu ở đỉnh, thấy cả hàng kế tiếp khi khung đủ cao', () => {
    expect(systemScrollTop(systems, 0, 1, 500)).toBe(0);
  });

  it('cuộn theo hàng hiện tại, chừa chỗ thấy hàng sau', () => {
    expect(systemScrollTop(systems, 1, 1, 500)).toBe(218 - 8);
  });

  it('hàng cuối không có hàng sau', () => {
    expect(systemScrollTop(systems, 2, 1, 500)).toBe(436 - 8);
  });

  it('khung thấp hơn hai hàng: cuộn thêm để lộ hàng sau nhưng không cắt khuông', () => {
    expect(systemScrollTop(systems, 0, 1.5, 360)).toBe(44);
    expect(systemScrollTop(systems, 1, 1.5, 360)).toBe(319 + 52);
  });

  it('đang thấy đủ hàng hiện tại và hàng sau thì giữ nguyên', () => {
    expect(systemScrollTop(systems, 1, 1, 700, 0)).toBe(0);
    expect(systemScrollTop(systems, 2, 1, 700, 0)).toBe(0);
    expect(systemScrollTop(systems, 1, 1, 500, 0)).toBe(218 - 8);
    expect(systemScrollTop(systems, 0, 1, 500, 300)).toBe(0);
  });

  it('không cuộn quá đầu sheet và bỏ qua hàng không có', () => {
    expect(systemScrollTop(systems, 0, 1, 100)).toBeGreaterThanOrEqual(0);
    expect(systemScrollTop(systems, 9, 1, 500)).toBeNull();
    expect(systemScrollTop(systems, 0, 1, 0)).toBeNull();
  });
});

describe('centeredScrollLeft', () => {
  it('căn giữa phần tràn ngang', () => {
    expect(centeredScrollLeft(1671, 1130)).toBe(270.5);
  });

  it('không tràn thì về đầu, không âm', () => {
    expect(centeredScrollLeft(1130, 1130)).toBe(0);
    expect(centeredScrollLeft(900, 1130)).toBe(0);
  });
});
