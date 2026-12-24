import { useCallback, useEffect, useRef, useState } from 'react';
import { audioEngine } from '../../audio/AudioEngine.ts';
import { Playback, SongClock, type AudioEvent } from '../../audio/playback.ts';
import {
  CALIB_CLICKS,
  CALIB_MIN_SAMPLES,
  CALIB_SKIP_CLICKS,
  CALIB_SPREAD_WARN_MS,
  calibIntervalMs,
  clickTimes,
  computeLatency,
  formatOffset,
  matchPresses,
  type CalibResult,
  type CalibSample,
} from '../../engine/latency.ts';
import type { NoteEvent } from '../../midi/parse.ts';
import { getLatencyOffsetMs, setLatencyOffsetMs } from '../../storage/storage.ts';
import { MidiPanel } from '../components/MidiPanel.tsx';
import { useInputEvents, useMidi, useSettings } from '../hooks.ts';
import { href } from '../router.ts';

const LEAD_MS = 1000; // từ lúc bấm Bắt đầu tới click đầu
const FLASH_MS = 110;
const CLICKS = clickTimes();
const INTERVAL = calibIntervalMs();
const END_MS = CLICKS[CALIB_CLICKS - 1] + INTERVAL / 2 + 50;
const EVENTS: AudioEvent[] = CLICKS.map((ms, i) => ({ kind: 'click', ms, accent: i % 4 === 0 }));

type Phase = 'idle' | 'running' | 'done';
type Run = { clock: SongClock; playback: Playback; presses: number[]; raf: number };

export function Calibrate() {
  const { status } = useMidi();
  const { settings } = useSettings();
  const [phase, setPhase] = useState<Phase>('idle');
  const [heard, setHeard] = useState(0); // số click đã vang
  const [tapped, setTapped] = useState<ReadonlySet<number>>(new Set()); // click đã có lần bấm
  const [result, setResult] = useState<CalibResult | null>(null);
  const [saved, setSaved] = useState(getLatencyOffsetMs);
  const [notice, setNotice] = useState<string | null>(null);
  const [savedResult, setSavedResult] = useState<CalibResult | null>(null);
  const run = useRef<Run | null>(null);
  const flash = useRef<HTMLSpanElement>(null);

  const stop = useCallback(() => {
    const r = run.current;
    if (!r) return;
    cancelAnimationFrame(r.raf);
    r.playback.stop();
    run.current = null;
    flash.current?.classList.remove('on');
  }, []);

  useEffect(() => stop, [stop]);

  // Tab bị ẩn: tiếng click bị trình duyệt hãm, phép đo không còn đúng nên dừng hẳn.
  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden || !run.current) return;
      stop();
      setPhase('idle');
      setNotice('Đã dừng vì bạn chuyển sang tab hoặc cửa sổ khác. Bấm “Bắt đầu” để đo lại.');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [stop]);

  const start = async () => {
    stop();
    (document.activeElement as HTMLElement | null)?.blur(); // để phím cách/Enter không bấm lại nút
    const ctx = audioEngine.ensure();
    if (ctx.state !== 'running') await ctx.resume().catch(() => undefined);
    const clock = new SongClock(ctx);
    clock.anchor(0, LEAD_MS);
    const playback = new Playback(clock, EVENTS);
    const r: Run = { clock, playback, presses: [], raf: 0 };
    run.current = r;
    setPhase('running');
    setHeard(0);
    setTapped(new Set());
    setResult(null);
    setSavedResult(null);
    setNotice(null);
    playback.start(0);

    let shown = -1;
    const frame = () => {
      if (run.current !== r) return;
      // Giờ "đang nghe thấy" (đã tính độ trễ loa), để đèn nháy cùng lúc với tiếng click.
      const now = clock.perfToSongMs(performance.now());
      const k = now < 0 ? -1 : Math.min(CALIB_CLICKS - 1, Math.floor(now / INTERVAL));
      flash.current?.classList.toggle('on', k >= 0 && now - CLICKS[k] < FLASH_MS);
      if (k !== shown) {
        shown = k;
        setHeard(k + 1);
      }
      if (now > END_MS) {
        stop();
        setResult(computeLatency(CLICKS, r.presses));
        setPhase('done');
        return;
      }
      r.raf = requestAnimationFrame(frame);
    };
    r.raf = requestAnimationFrame(frame);
  };

  const onEvent = useCallback((ev: NoteEvent) => {
    const r = run.current;
    // Bàn phím ảo trên màn hình có độ trễ của chuột/cảm ứng, không dùng để cân chỉnh.
    if (!r || ev.type !== 'on' || ev.source === 'screen') return;
    r.presses.push(r.clock.perfToSongMs(ev.time));
    setTapped(new Set(matchPresses(CLICKS, r.presses).map((m) => m.click)));
  }, []);
  useInputEvents(onEvent);

  const save = () => {
    if (!result?.ok || result.offsetMs === null) return;
    setLatencyOffsetMs(result.offsetMs);
    setSaved(result.offsetMs);
    setSavedResult(result);
    setNotice(`Đã lưu độ lệch ${formatOffset(result.offsetMs)}.`);
  };

  const reset = () => {
    setLatencyOffsetMs(0);
    setSaved(0);
    setSavedResult(null);
    setNotice('Đã đặt độ lệch về 0 ms.');
  };

  const noInput = status.kind !== 'connected' && !settings.keyboardSim;

  return (
    <main className="page calib-page">
      <a className="back" href={href.midiTest()}>
        Kiểm tra đàn
      </a>
      <h1 className="page-title">Cân chỉnh độ trễ</h1>
      <p className="lede">
        App phát {CALIB_CLICKS} tiếng click đều. Bấm một phím bất kỳ trên đàn đúng lúc nghe tiếng click. App đo xem bạn và đàn
        thường lệch bao nhiêu so với tiếng click, rồi trừ độ lệch đó khi chấm nhịp. {CALIB_SKIP_CLICKS} click đầu để bắt nhịp,
        không tính.
      </p>

      <div className="calib-grid">
        <section className="calib-run" aria-label="Đo độ trễ">
          <div className="calib-stage">
            <div className={`calib-lamp${phase === 'running' && heard > 0 && heard <= CALIB_SKIP_CLICKS ? ' warmup' : ''}`}>
              <span ref={flash} className="calib-flash" aria-hidden="true" />
              <span className="calib-count">{phase === 'idle' ? '–' : heard}</span>
              <small>/{CALIB_CLICKS}</small>
            </div>
            <p className="calib-phase" aria-live="polite">
              {phase === 'idle' && 'Bấm “Bắt đầu”, nghe tiếng click rồi bấm phím theo từng tiếng.'}
              {phase === 'running' && (heard === 0 ? 'Chuẩn bị…' : heard <= CALIB_SKIP_CLICKS ? 'Bắt nhịp…' : 'Bấm theo từng click')}
              {phase === 'done' && 'Xong. Xem kết quả bên dưới.'}
            </p>
          </div>

          <ol className="calib-dots" aria-label="Các tiếng click">
            {CLICKS.map((_, i) => (
              <li
                key={i}
                className={[
                  i < CALIB_SKIP_CLICKS ? 'warmup' : '',
                  phase !== 'idle' && i < heard ? 'past' : '',
                  tapped.has(i) ? 'tapped' : '',
                ].join(' ')}
                title={i < CALIB_SKIP_CLICKS ? `Click ${i + 1}: bắt nhịp, không tính` : `Click ${i + 1}`}
              />
            ))}
          </ol>

          <div className="calib-actions">
            {phase === 'running' ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  stop();
                  setPhase('idle');
                }}
              >
                Dừng
              </button>
            ) : (
              <button type="button" className="btn primary big" onClick={() => void start()} disabled={noInput}>
                {phase === 'done' ? 'Làm lại' : 'Bắt đầu'}
              </button>
            )}
          </div>

          {phase === 'done' && result && <ResultView result={result} savedNow={savedResult === result} onSave={save} />}
          {notice && (
            <p className="calib-notice" role="status">
              {notice}
            </p>
          )}
        </section>

        <aside className="calib-side">
          <div className="calib-current">
            <span>Độ lệch đang dùng</span>
            <strong>{formatOffset(saved)}</strong>
            <small>{describeOffset(saved)}</small>
            <button type="button" className="btn" onClick={reset} disabled={saved === 0}>
              Đặt về 0
            </button>
          </div>
          {noInput ? (
            <>
              <p className="calib-note">Chưa có đàn. Nối đàn hoặc bật “Dùng bàn phím máy tính thay đàn” để cân chỉnh.</p>
              <MidiPanel />
            </>
          ) : (
            <p className="calib-note">
              {status.kind === 'connected' ? `Đang đo với ${status.device.name}.` : 'Đang đo với bàn phím máy tính.'} Nên cân
              chỉnh bằng đúng thiết bị bạn dùng để chơi, vì độ trễ của đàn và của bàn phím máy tính khác nhau. Nếu đeo tai nghe
              Bluetooth, hãy cân chỉnh lại mỗi khi đổi tai nghe hoặc loa.
            </p>
          )}
        </aside>
      </div>
    </main>
  );
}

function describeOffset(ms: number): string {
  if (ms > 0) return `Bấm muộn hơn tiếng click ${ms} ms; khi chấm, app trừ đi ${ms} ms.`;
  if (ms < 0) return `Bấm sớm hơn tiếng click ${-ms} ms; khi chấm, app cộng thêm ${-ms} ms.`;
  return 'Không bù độ lệch khi chấm.';
}

function ResultView({ result, savedNow, onSave }: { result: CalibResult; savedNow: boolean; onSave: () => void }) {
  if (!result.ok || result.offsetMs === null) {
    return (
      <div className="calib-result bad">
        <p>
          Chỉ có {result.used} lần bấm dùng được, cần ít nhất {CALIB_MIN_SAMPLES}. Bấm “Làm lại” và bấm một phím theo từng tiếng
          click, đều tay, đừng bỏ nhịp.
        </p>
        <Strip samples={result.samples} offset={null} />
      </div>
    );
  }
  const spread = result.spreadMs ?? 0;
  const dropped = result.samples.filter((s) => s.status === 'outlier' || s.status === 'far').length;
  return (
    <div className="calib-result">
      <p className="calib-value">
        {formatOffset(result.offsetMs)}
        <small>{result.offsetMs > 0 ? 'bấm muộn' : result.offsetMs < 0 ? 'bấm sớm' : 'đúng lúc'}</small>
      </p>
      <p>
        {describeOffset(result.offsetMs)} Độ phân tán ±{spread} ms trên {result.used} lần bấm
        {dropped > 0 && `, đã bỏ ${dropped} lần lệch hẳn so với các lần khác`}.
      </p>
      {spread > CALIB_SPREAD_WARN_MS && <p className="calib-warn">Các lần bấm chưa đều lắm, nên làm lại cho chính xác hơn.</p>}
      <Strip samples={result.samples} offset={result.offsetMs} />
      <div className="calib-actions">
        <button type="button" className="btn primary" onClick={onSave} disabled={savedNow}>
          {savedNow ? 'Đã lưu' : 'Lưu'}
        </button>
      </div>
    </div>
  );
}

const STRIP_MS = 300; // trục từ −300 đến +300 ms
const STRIP_W = 600;

/** Dải các lần bấm: giữa là tiếng click, trái là sớm, phải là muộn. */
function Strip({ samples, offset }: { samples: readonly CalibSample[]; offset: number | null }) {
  const x = (ms: number) => ((Math.max(-STRIP_MS, Math.min(STRIP_MS, ms)) + STRIP_MS) / (2 * STRIP_MS)) * STRIP_W;
  return (
    <figure className="calib-strip">
      <svg viewBox={`-8 0 ${STRIP_W + 16} 44`} role="img" aria-label="Độ lệch của từng lần bấm so với tiếng click">
        <line className="axis" x1={0} x2={STRIP_W} y1={22} y2={22} />
        <line className="click" x1={x(0)} x2={x(0)} y1={6} y2={38} />
        {offset !== null && <line className="median" x1={x(offset)} x2={x(offset)} y1={4} y2={40} />}
        {samples.map((s) => (
          <circle key={s.click} className={s.status} cx={x(s.deviationMs)} cy={22} r={5}>
            <title>
              Click {s.click + 1}: {formatOffset(Math.round(s.deviationMs))}
            </title>
          </circle>
        ))}
      </svg>
      <figcaption>
        <span>sớm {STRIP_MS} ms</span>
        <span>tiếng click</span>
        <span>muộn {STRIP_MS} ms</span>
      </figcaption>
    </figure>
  );
}
