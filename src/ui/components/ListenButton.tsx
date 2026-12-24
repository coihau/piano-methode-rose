import { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../../audio/AudioEngine.ts';
import { Playback, SongClock } from '../../audio/playback.ts';
import type { Lesson } from '../../data/types.ts';
import { buildTimeline, quarterMs } from '../../engine/timeline.ts';
import { getLastBpm } from '../../storage/storage.ts';
import { buildAudioEvents } from '../../play/events.ts';

/** Nút nghe nhanh cả bài (cả hai tay) ở tempo lần trước hoặc tempo gợi ý. */
export function ListenButton({ lesson }: { lesson: Lesson }) {
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const playback = useRef<Playback | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const stop = () => {
    playback.current?.stop();
    playback.current = null;
    clearTimeout(timer.current);
    setState('idle');
  };
  useEffect(() => stop, [lesson]);

  const play = async () => {
    const ctx = audioEngine.ensure();
    setState('loading');
    try {
      await audioEngine.loadPiano();
    } catch {
      setState('idle');
      return;
    }
    const bpm = getLastBpm(lesson.id) ?? lesson.defaultBpm;
    const tl = buildTimeline(lesson, { singleStaffLhOctaves: 1 });
    const events = buildAudioEvents(lesson, tl, { bpm, autoHands: new Set(['rh', 'lh']), metronome: false, countIn: true });
    const clock = new SongClock(ctx);
    const lead = 200 - (events[0]?.ms ?? 0);
    clock.anchor(0, lead);
    playback.current = new Playback(clock, events);
    playback.current.start(-Infinity);
    setState('playing');
    timer.current = setTimeout(stop, lead + tl.totalBeats * quarterMs(bpm, tl.pulse) + 800);
  };

  return (
    <button type="button" className="btn" onClick={() => (state === 'idle' ? void play() : stop())}>
      {state === 'idle' ? 'Nghe' : state === 'loading' ? 'Đang tải tiếng…' : 'Dừng'}
    </button>
  );
}
