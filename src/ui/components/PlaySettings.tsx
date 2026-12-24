import { useState } from 'react';
import type { Difficulty, Lesson, PlayMode } from '../../data/types.ts';
import { BPM_MAX, BPM_MIN } from '../../engine/config.ts';
import type { Settings } from '../../storage/storage.ts';
import { Segmented } from './Segmented.tsx';
import { SheetWidthField } from './SheetWidthField.tsx';
import { SheetZoomField } from './SheetZoomField.tsx';

const MODES: { value: PlayMode; label: string }[] = [
  { value: 'tempo', label: 'Theo tempo' },
  { value: 'wait', label: 'Chờ đúng nốt' },
  { value: 'loop', label: 'Lặp đoạn' },
  { value: 'listen', label: 'Nghe mẫu' },
];

const DIFFICULTIES: { value: Difficulty; label: string }[] = [
  { value: 'easy', label: 'Dễ' },
  { value: 'medium', label: 'Vừa' },
  { value: 'hard', label: 'Khó' },
];

/** Các thiết lập đổi thì phải bắt đầu lại lượt chơi. */
export type RunSettings = Pick<
  Settings,
  'mode' | 'difficulty' | 'metronome' | 'strictWrong' | 'singleStaffLhOctaves' | 'autoHandAudible' | 'debug' | 'startOnKey'
>;

export const START_CHOICES: { value: 'key' | 'now'; label: string }[] = [
  { value: 'key', label: 'Khi bấm phím đàn' },
  { value: 'now', label: 'Ngay' },
];

type Props = {
  lesson: Lesson;
  settings: Settings;
  bpm: number;
  /** Áp dụng tempo và các thiết lập cần chơi lại. */
  onApply: (bpm: number, patch: Partial<RunSettings>) => void;
  /** Thiết lập chỉ ảnh hưởng hiển thị: đổi ngay, không chơi lại. */
  onInstant: (patch: Partial<Pick<Settings, 'showFingering' | 'keyboardHint' | 'sheetZoom' | 'sheetWidth'>>) => void;
  onClose: () => void;
};

const clampBpm = (n: number) => Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(n)));

/** Bảng chỉnh tempo và thông số ngay trên màn chơi. */
export function PlaySettings({ lesson, settings, bpm, onApply, onInstant, onClose }: Props) {
  const [draftBpm, setDraftBpm] = useState(bpm);
  const [draft, setDraft] = useState<RunSettings>(() => ({
    mode: settings.mode,
    difficulty: settings.difficulty,
    metronome: settings.metronome,
    strictWrong: settings.strictWrong,
    singleStaffLhOctaves: settings.singleStaffLhOctaves,
    autoHandAudible: settings.autoHandAudible,
    debug: settings.debug,
    startOnKey: settings.startOnKey,
  }));
  const set = (patch: Partial<RunSettings>) => setDraft((d) => ({ ...d, ...patch }));

  const changed = (Object.keys(draft) as (keyof RunSettings)[]).filter((k) => draft[k] !== settings[k]);
  const dirty = draftBpm !== bpm || changed.length > 0;
  const scored = draft.mode === 'tempo' || draft.mode === 'loop';
  const listen = draft.mode === 'listen';
  const wait = draft.mode === 'wait';

  const apply = () => {
    const patch: Partial<RunSettings> = {};
    for (const k of changed) Object.assign(patch, { [k]: draft[k] });
    onApply(clampBpm(draftBpm), patch);
  };

  return (
    <section className="play-settings" aria-label="Tùy chỉnh">
      <div className="play-settings-grid">
        <div className="field">
          <span className="legend">Tempo (nốt đen mỗi phút)</span>
          <div className="ps-tempo">
            <button type="button" className="btn step" onClick={() => setDraftBpm(clampBpm(draftBpm - 4))} aria-label="Chậm hơn">
              −
            </button>
            <input
              type="number"
              min={BPM_MIN}
              max={BPM_MAX}
              value={draftBpm}
              aria-label="Tempo"
              onChange={(e) => e.target.value && setDraftBpm(Math.round(Number(e.target.value)))}
              onBlur={() => setDraftBpm(clampBpm(draftBpm))}
            />
            <button type="button" className="btn step" onClick={() => setDraftBpm(clampBpm(draftBpm + 4))} aria-label="Nhanh hơn">
              +
            </button>
          </div>
          <input
            type="range"
            min={BPM_MIN}
            max={BPM_MAX}
            value={draftBpm}
            aria-label="Tempo"
            onChange={(e) => setDraftBpm(Number(e.target.value))}
          />
          {draftBpm !== lesson.defaultBpm && (
            <button type="button" className="link" onClick={() => setDraftBpm(lesson.defaultBpm)}>
              Về tempo gợi ý ({lesson.defaultBpm})
            </button>
          )}
        </div>

        <div className="ps-col">
          <Segmented label="Chế độ" value={draft.mode} options={MODES} onChange={(v) => set({ mode: v })} />
          {scored && (
            <Segmented
              label="Độ khó chấm"
              value={draft.difficulty}
              options={DIFFICULTIES}
              onChange={(v) => set({ difficulty: v })}
            />
          )}
          {scored && (
            <Segmented
              label="Bắt đầu đếm vào (4-3-2-1)"
              value={draft.startOnKey ? 'key' : 'now'}
              options={START_CHOICES}
              onChange={(v) => set({ startOnKey: v === 'key' })}
            />
          )}
          {lesson.staves === 'single' && (
            <Segmented
              label="Khuông đơn: tay trái thấp hơn"
              value={String(draft.singleStaffLhOctaves) as '1' | '2'}
              options={[
                { value: '1', label: '1 quãng tám' },
                { value: '2', label: '2 quãng tám' },
              ]}
              onChange={(v) => set({ singleStaffLhOctaves: v === '2' ? 2 : 1 })}
            />
          )}
          <SheetZoomField value={settings.sheetZoom} onChange={(sheetZoom) => onInstant({ sheetZoom })} />
          <SheetWidthField value={settings.sheetWidth} onChange={(sheetWidth) => onInstant({ sheetWidth })} />
        </div>

        <div className="ps-col ps-switches">
          {!wait && (
            <label className="switch">
              <input type="checkbox" checked={draft.metronome} onChange={(e) => set({ metronome: e.target.checked })} />
              <span>Metronome</span>
            </label>
          )}
          {!listen && (
            <label className="switch">
              <input type="checkbox" checked={draft.strictWrong} onChange={(e) => set({ strictWrong: e.target.checked })} />
              <span>Bấm sai là tính sai luôn</span>
            </label>
          )}
          {settings.hand !== 'both' && (
            <label className="switch">
              <input
                type="checkbox"
                checked={draft.autoHandAudible}
                onChange={(e) => set({ autoHandAudible: e.target.checked })}
              />
              <span>Phát tiếng tay không chấm</span>
              <small>Tắt nếu bạn tự đánh cả hai tay.</small>
            </label>
          )}
          {!listen && (
            <label className="switch">
              <input type="checkbox" checked={draft.debug} onChange={(e) => set({ debug: e.target.checked })} />
              <span>Chế độ gỡ lỗi</span>
            </label>
          )}
          <label className="switch">
            <input
              type="checkbox"
              checked={settings.showFingering}
              onChange={(e) => onInstant({ showFingering: e.target.checked })}
            />
            <span>Hiện số ngón</span>
          </label>
          <label className="switch">
            <input
              type="checkbox"
              checked={settings.keyboardHint}
              onChange={(e) => onInstant({ keyboardHint: e.target.checked })}
            />
            <span>Bàn phím gợi ý</span>
          </label>
        </div>
      </div>

      <div className="ps-actions">
        <button type="button" className="btn primary" disabled={!dirty} onClick={apply}>
          Áp dụng, chơi lại
        </button>
        <button type="button" className="btn ghost" onClick={onClose}>
          {dirty ? 'Bỏ thay đổi' : 'Đóng'}
        </button>
        {dirty && <span className="hint">Lượt đang chơi sẽ bắt đầu lại với thiết lập mới.</span>}
      </div>
    </section>
  );
}
