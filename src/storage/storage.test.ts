import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  getBestScore,
  getLastBpm,
  getSettings,
  recordScore,
  setLastBpm,
  setSettings,
} from './storage.ts';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('storage', () => {
  it('lưu điểm cao nhất theo bài và tay, chỉ ghi khi cao hơn', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    expect(getBestScore('l3-p26-01', 'both')).toBeUndefined();
    expect(recordScore('l3-p26-01', 'both', 70)).toBe(true);
    expect(recordScore('l3-p26-01', 'both', 65)).toBe(false);
    expect(recordScore('l3-p26-01', 'rh', 90)).toBe(true);
    expect(getBestScore('l3-p26-01', 'both')).toBe(70);
    expect(getBestScore('l3-p26-01', 'rh')).toBe(90);
  });

  it('nhớ tempo lần trước và thiết lập', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    setLastBpm('l3-p26-04', 96);
    expect(getLastBpm('l3-p26-04')).toBe(96);
    setSettings({ ...DEFAULT_SETTINGS, difficulty: 'hard' });
    expect(getSettings().difficulty).toBe('hard');
  });

  it('localStorage ném lỗi thì vẫn chạy với giá trị mặc định', () => {
    const throwing = {
      getItem: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    } as unknown as Storage;
    vi.stubGlobal('localStorage', throwing);
    expect(() => recordScore('x', 'both', 50)).not.toThrow();
    expect(getBestScore('x', 'both')).toBeUndefined();
    expect(getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('dữ liệu hỏng thì trả về mặc định', () => {
    const s = memoryStorage();
    s.setItem('pmr.v1.settings', '{hỏng');
    vi.stubGlobal('localStorage', s);
    expect(getSettings()).toEqual(DEFAULT_SETTINGS);
  });
});
