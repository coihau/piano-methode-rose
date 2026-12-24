// Cân chỉnh độ trễ: phát 16 tiếng click đều, người chơi bấm phím theo, đo độ lệch lần bấm so với tiếng click.
// Độ lệch dương = bấm (hoặc đàn gửi tín hiệu) muộn hơn tiếng click; khi chấm, session trừ độ lệch này vào thời điểm bấm.

export const CALIB_CLICKS = 16;
export const CALIB_BPM = 96; // 625 ms mỗi click
/** Bỏ các lần bấm ứng với 4 click đầu: lúc này người chơi còn đang bắt nhịp. */
export const CALIB_SKIP_CLICKS = 4;
/** Cần ít nhất chừng này lần bấm hợp lệ mới cho lưu. */
export const CALIB_MIN_SAMPLES = 6;
/** Lạc: lệch khỏi trung vị quá 2,5 lần MAD (đã nhân 1,4826 để tương đương độ lệch chuẩn)… */
export const CALIB_MAD_K = 2.5;
/** …nhưng ngưỡng không nhỏ hơn chừng này (ms), để lần bấm rất đều không bị loại vì lệch vài ms. */
export const CALIB_MIN_OUTLIER_MS = 20;
/** Độ phân tán trên mức này (ms) thì khuyên làm lại. */
export const CALIB_SPREAD_WARN_MS = 50;
/** Giới hạn độ lệch được lưu (ms). */
export const CALIB_MAX_OFFSET_MS = 300;

export const calibIntervalMs = (bpm = CALIB_BPM) => 60000 / bpm;

/** Thời điểm các click (ms, click đầu ở mốc 0). */
export function clickTimes(count = CALIB_CLICKS, intervalMs = calibIntervalMs()): number[] {
  return Array.from({ length: count }, (_, i) => i * intervalMs);
}

export type CalibSample = {
  click: number; // chỉ số click gần nhất
  deviationMs: number; // thời điểm bấm − thời điểm click (dương = muộn)
  status: 'used' | 'warmup' | 'far' | 'outlier';
};

export type CalibResult = {
  samples: CalibSample[];
  used: number; // số lần bấm được dùng
  offsetMs: number | null; // trung vị (làm tròn), null nếu không đủ mẫu
  spreadMs: number | null; // độ lệch chuẩn của các lần bấm được dùng
  ok: boolean; // đủ mẫu để lưu
};

export function median(xs: readonly number[]): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Độ lệch tuyệt đối trung vị (MAD), chưa nhân hệ số. */
export function mad(xs: readonly number[]): number {
  const m = median(xs);
  return median(xs.map((x) => Math.abs(x - m)));
}

function stdDev(xs: readonly number[]): number {
  if (xs.length < 2) return 0;
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (xs.length - 1));
}

/**
 * Ghép mỗi lần bấm với click gần nhất. Nhiều lần bấm cùng một click (hợp âm, bấm đúp) thì chỉ lấy lần sớm nhất.
 * `clicks` và `presses` cùng mốc thời gian (ms), `clicks` tăng dần.
 */
export function matchPresses(clicks: readonly number[], presses: readonly number[]): { click: number; deviationMs: number }[] {
  if (clicks.length === 0) return [];
  const byClick = new Map<number, number>();
  for (const p of [...presses].sort((a, b) => a - b)) {
    let best = 0;
    for (let i = 1; i < clicks.length; i++) if (Math.abs(p - clicks[i]) < Math.abs(p - clicks[best])) best = i;
    if (!byClick.has(best)) byClick.set(best, p - clicks[best]);
  }
  return [...byClick].sort((a, b) => a[0] - b[0]).map(([click, deviationMs]) => ({ click, deviationMs }));
}

/**
 * Tính độ lệch: bỏ các click khởi động, bỏ lần bấm lệch quá nửa khoảng click (trước click đầu / sau click cuối),
 * bỏ giá trị lạc ngoài trung vị ± max(2,5·1,4826·MAD, 20 ms), rồi lấy trung vị.
 */
export function computeLatency(
  clicks: readonly number[],
  presses: readonly number[],
  opts: { skipClicks?: number; minSamples?: number } = {},
): CalibResult {
  const skip = opts.skipClicks ?? CALIB_SKIP_CLICKS;
  const minSamples = opts.minSamples ?? CALIB_MIN_SAMPLES;
  const half = clicks.length > 1 ? (clicks[1] - clicks[0]) / 2 : Infinity;

  const samples: CalibSample[] = matchPresses(clicks, presses).map((m) => ({
    ...m,
    status: m.click < skip ? 'warmup' : Math.abs(m.deviationMs) > half ? 'far' : 'used',
  }));

  const candidates = samples.filter((s) => s.status === 'used');
  if (candidates.length > 0) {
    const devs = candidates.map((s) => s.deviationMs);
    const med = median(devs);
    const limit = Math.max(CALIB_MAD_K * 1.4826 * mad(devs), CALIB_MIN_OUTLIER_MS);
    for (const s of candidates) if (Math.abs(s.deviationMs - med) > limit) s.status = 'outlier';
  }

  const kept = samples.filter((s) => s.status === 'used').map((s) => s.deviationMs);
  const ok = kept.length >= minSamples;
  return {
    samples,
    used: kept.length,
    offsetMs: ok ? clampOffset(Math.round(median(kept))) : null,
    spreadMs: ok ? Math.round(stdDev(kept)) : null,
    ok,
  };
}

export function clampOffset(ms: number): number {
  return Math.min(CALIB_MAX_OFFSET_MS, Math.max(-CALIB_MAX_OFFSET_MS, ms)) || 0; // `|| 0` bỏ −0
}

/** "+35 ms", "−12 ms", "0 ms". */
export function formatOffset(ms: number): string {
  if (ms === 0) return '0 ms';
  return `${ms > 0 ? '+' : '−'}${Math.abs(ms)} ms`;
}
