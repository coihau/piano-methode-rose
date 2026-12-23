import { useCallback, useState } from 'react';
import type { NoteEvent } from '../../midi/parse.ts';
import { solfegeName } from '../../music/notes.ts';
import { MidiPanel } from '../components/MidiPanel.tsx';
import { PianoKeyboard } from '../components/PianoKeyboard.tsx';
import { useHeldNotes, useInputEvents } from '../hooks.ts';

const MIDDLE_C = 60;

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

export function MidiTest() {
  const { held, last } = useHeldNotes();
  const [check, setCheck] = useState<CheckResult>({ kind: 'waiting' });

  const onEvent = useCallback((ev: NoteEvent) => {
    if (ev.type !== 'on') return;
    setCheck((prev) => (prev.kind === 'ok' ? prev : checkMiddleC(ev.midi)));
  }, []);
  useInputEvents(onEvent);

  return (
    <main className="page midi-test-page">
      <h1 className="page-title">Kiểm tra đàn</h1>

      <div className="midi-test-grid">
        <section aria-label="Kết nối">
          <MidiPanel />
        </section>

        <section className="readout" aria-live="polite">
          <div className="last-note">
            {last ? (
              <>
                <span className="last-name">{solfegeName(last.midi)}</span>
                <span className="last-meta">
                  MIDI {last.midi}, lực bấm {last.velocity}
                  {last.source === 'keyboard' ? ', từ bàn phím máy tính' : ''}
                </span>
              </>
            ) : (
              <span className="last-empty">Bấm một phím bất kỳ</span>
            )}
          </div>

          <div className={`middle-c-check check-${check.kind}`}>
            {check.kind === 'waiting' && <p>Bấm phím Đô giữa (Đô4) để kiểm tra quãng tám của đàn.</p>}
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
        </section>
      </div>

      <PianoKeyboard from={36} to={96} held={held} marked={MIDDLE_C} />
    </main>
  );
}
