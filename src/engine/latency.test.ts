import { describe, expect, it } from 'vitest';
import {
  CALIB_CLICKS,
  calibIntervalMs,
  clampOffset,
  clickTimes,
  computeLatency,
  formatOffset,
  mad,
  matchPresses,
  median,
} from './latency.ts';

const clicks = clickTimes();
const iv = calibIntervalMs();

/** Bấm theo từng click với độ lệch cho trước (undefined = không bấm). */
const pressAt = (devs: (number | undefined)[]) =>
  devs.flatMap((d, i) => (d === undefined ? [] : [clicks[i] + d]));

describe('Cân chỉnh độ trễ', () => {
  it('16 click đều 96 BPM', () => {
    expect(clicks).toHaveLength(CALIB_CLICKS);
    expect(iv).toBeCloseTo(625);
    expect(clicks[15]).toBeCloseTo(15 * 625);
  });

  it('trung vị và MAD', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNaN();
    expect(mad([1, 2, 3, 4, 100])).toBe(1);
  });

  it('ghép với click gần nhất, hợp âm chỉ lấy lần sớm nhất', () => {
    expect(matchPresses([0, 600, 1200], [610, 590, 605, 1180, -20])).toEqual([
      { click: 0, deviationMs: -20 },
      { click: 1, deviationMs: -10 },
      { click: 2, deviationMs: -20 },
    ]);
  });

  it('dấu: bấm muộn ra số dương (để session trừ đi), bấm sớm ra số âm', () => {
    const late = computeLatency(clicks, pressAt(Array(16).fill(40)));
    expect(late.offsetMs).toBe(40);
    expect(late.ok).toBe(true);
    const early = computeLatency(clicks, pressAt(Array(16).fill(-25)));
    expect(early.offsetMs).toBe(-25);
    // Lần bấm đã trừ độ lệch rơi đúng vào click, như session.ts làm: t = perfToSongMs(time) − offset.
    expect(pressAt([40])[0] - late.offsetMs!).toBe(clicks[0]);
  });

  it('bỏ 4 click đầu', () => {
    const r = computeLatency(clicks, pressAt([200, 200, 200, 200, ...Array(12).fill(30)]));
    expect(r.samples.slice(0, 4).every((s) => s.status === 'warmup')).toBe(true);
    expect(r.used).toBe(12);
    expect(r.offsetMs).toBe(30);
  });

  it('bỏ giá trị lạc ngoài trung vị ± 2,5·MAD', () => {
    const devs = [0, 0, 0, 0, 30, 35, 25, 32, 28, 160, 31, 29, -120, 33, 27, 30];
    const r = computeLatency(clicks, pressAt(devs));
    expect(r.samples.filter((s) => s.status === 'outlier').map((s) => s.deviationMs)).toEqual([160, -120]);
    expect(r.used).toBe(10);
    expect(r.offsetMs).toBe(30);
    expect(r.spreadMs).toBeGreaterThan(0);
    expect(r.spreadMs).toBeLessThan(5);
  });

  it('bấm rất đều: ngưỡng lạc tối thiểu 20 ms, không loại lần lệch vài ms', () => {
    const r = computeLatency(clicks, pressAt([0, 0, 0, 0, 10, 10, 10, 10, 10, 10, 10, 10, 10, 22, 0, 10]));
    expect(r.samples.filter((s) => s.status === 'outlier')).toHaveLength(0);
    expect(r.offsetMs).toBe(10);
  });

  it('bấm trước click đầu hoặc sau click cuối quá nửa khoảng click thì bỏ', () => {
    const r = computeLatency(clicks, [...pressAt(Array(16).fill(20)), clicks[15] + iv * 0.8]);
    expect(r.samples.find((s) => s.status === 'far')).toBeUndefined(); // click 15 đã có lần bấm sớm hơn
    const r2 = computeLatency(clicks.slice(0, 2), [clicks[1] + iv * 0.8], { skipClicks: 0, minSamples: 1 });
    expect(r2.samples[0].status).toBe('far');
    expect(r2.ok).toBe(false);
  });

  it('không đủ 6 lần bấm hợp lệ thì không cho lưu', () => {
    const r = computeLatency(clicks, pressAt([10, 10, 10, 10, 10, 10, 10, 10, 10]));
    expect(r.used).toBe(5);
    expect(r.ok).toBe(false);
    expect(r.offsetMs).toBeNull();
    expect(computeLatency(clicks, []).ok).toBe(false);
  });

  it('định dạng và giới hạn', () => {
    expect(formatOffset(35)).toBe('+35 ms');
    expect(formatOffset(-12)).toBe('−12 ms');
    expect(formatOffset(0)).toBe('0 ms');
    expect(clampOffset(900)).toBe(300);
    expect(Object.is(clampOffset(-0), 0)).toBe(true);
  });
});
