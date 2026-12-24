import { lazy, Suspense, useCallback, useState } from 'react';
import { formatOffset } from '../../engine/latency.ts';
import type { NoteEvent } from '../../midi/parse.ts';
import { solfegeName } from '../../music/notes.ts';
import { getLatencyOffsetMs } from '../../storage/storage.ts';
import { MidiPanel } from '../components/MidiPanel.tsx';
import { PianoKeyboard } from '../components/PianoKeyboard.tsx';
import { useHeldNotes, useInputEvents } from '../hooks.ts';
import { href } from '../router.ts';

const MIDDLE_C = 60;

// Khuông nhạc dùng VexFlow (khá nặng) nên tải riêng, trang hiện ngay không phải chờ.
const LiveSheet = lazy(() => import('../components/LiveSheet.tsx'));

type CheckResult =
  | { kind: 'waiting' }
  | { kind: 'ok' }
  | { kind: 'octave-shift'; midi: number }
  | { kind: 'other'; midi: number };

export function checkMiddleC(midi: number): CheckResult {
  if (midi === MIDDLE_C) return { kind: 'ok' };
  if (midi === MIDDLE_C - 12 || midi === MIDDLE_C + 12) return { kind: 'octave-shift', midi };
  return { kind: 'other', midi };
}

const SOURCE_TEXT: Record<NoteEvent['source'], string> = {
  midi: '',
  keyboard: ', từ bàn phím máy tính',
  screen: ', từ bàn phím ảo',
};

export function MidiTest() {
  const { held, last } = useHeldNotes();
  const [check, setCheck] = useState<CheckResult>({ kind: 'waiting' });

  const onEvent = useCallback((ev: NoteEvent) => {
    // Kiểm tra Đô giữa là kiểm tra đàn thật, không tính phím bấm trên bàn phím ảo.
    if (ev.type !== 'on' || ev.source === 'screen') return;
    setCheck((prev) => (prev.kind === 'ok' ? prev : checkMiddleC(ev.midi)));
  }, []);
  useInputEvents(onEvent);

  return (
    <main className="page midi-test-page">
      <h1 className="page-title">Kiểm tra đàn</h1>

      <div className="midi-test-grid">
        <section className="midi-test-side" aria-label="Kết nối">
          <MidiPanel />
          <div className={`middle-c-check check-${check.kind}`} aria-live="polite">
            {check.kind === 'waiting' && <p>Bấm phím Đô giữa (Đô4) trên đàn để kiểm tra quãng tám của đàn.</p>}
            {check.kind === 'ok' && <p>Đúng: đàn gửi Đô giữa là MIDI 60. Đàn đã sẵn sàng.</p>}
            {check.kind === 'octave-shift' && (
              <p>
                Đàn đang dịch quãng tám: phím Đô giữa gửi {solfegeName(check.midi)} (MIDI {check.midi}). Tắt chức năng
                Octave hoặc Transpose trên đàn rồi bấm lại.
              </p>
            )}
            {check.kind === 'other' && (
              <p>
                Bạn vừa bấm {solfegeName(check.midi)}. Hãy bấm Đô giữa: phím Đô gần giữa đàn nhất, ngay bên trái nhóm hai
                phím đen.
              </p>
            )}
            {check.kind !== 'waiting' && (
              <button type="button" className="link" onClick={() => setCheck({ kind: 'waiting' })}>
                Kiểm tra lại
              </button>
            )}
          </div>
          <div className="calib-entry">
            <p>
              Thấy app chấm sớm hoặc muộn dù bạn bấm đúng nhịp? Cân chỉnh độ trễ của đàn và máy. Đang dùng:{' '}
              <strong>{formatOffset(getLatencyOffsetMs())}</strong>.
            </p>
            <a className="btn" href={href.calibrate()}>
              Cân chỉnh độ trễ
            </a>
          </div>
        </section>

        <section className="readout" aria-label="Nốt vừa bấm">
          <div className="last-note" aria-live="polite">
            {last ? (
              <>
                <span className="last-name">{solfegeName(last.midi)}</span>
                <span className="last-meta">
                  MIDI {last.midi}, lực bấm {last.velocity}
                  {SOURCE_TEXT[last.source]}
                </span>
              </>
            ) : (
              <span className="last-empty">Bấm một phím trên đàn hoặc trên bàn phím ảo</span>
            )}
          </div>
          <Suspense fallback={<div className="live-sheet-loading">Đang tải khuông nhạc…</div>}>
            <LiveSheet />
          </Suspense>
        </section>
      </div>

      <PianoKeyboard from={36} to={96} held={held} marked={MIDDLE_C} playable />
      <p className="piano-hint">Bấm chuột hoặc chạm vào bàn phím ảo để nghe thử. Chạm được nhiều ngón cùng lúc và vuốt qua các phím.</p>
    </main>
  );
}
