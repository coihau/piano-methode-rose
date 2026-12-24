import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { audioEngine } from '../audio/AudioEngine.ts';
import { inputHub } from '../midi/inputHub.ts';
import { keyboardSim } from '../midi/keyboardSim.ts';
import { midiService } from '../midi/MidiService.ts';
import { getSettings, setSettings, type Settings } from '../storage/storage.ts';
import { TopBar } from './components/TopBar.tsx';
import { SettingsContext } from './hooks.ts';
import { useRoute } from './router.ts';
import { Calibrate } from './screens/Calibrate.tsx';
import { LessonSelect } from './screens/LessonSelect.tsx';
import { LessonSetup } from './screens/LessonSetup.tsx';
import { LevelSelect } from './screens/LevelSelect.tsx';
import { MidiTest } from './screens/MidiTest.tsx';
import { NotFound } from './screens/NotFound.tsx';

// Màn chơi kéo theo VexFlow (~1 MB): tải riêng khi cần.
const Play = lazy(() => import('./screens/Play.tsx').then((m) => ({ default: m.Play })));
const NoteReading = lazy(() => import('./screens/NoteReading.tsx'));

// Trang đối chiếu chỉ có lúc dev; nhánh này bị loại khỏi bản build.
const Proof = import.meta.env.DEV ? lazy(() => import('./screens/Proof.tsx')) : null;

export function App() {
  const route = useRoute();
  const [settings, setState] = useState<Settings>(getSettings);

  const update = useCallback((patch: Partial<Settings>) => {
    setState((prev) => {
      const next = { ...prev, ...patch };
      setSettings(next);
      return next;
    });
  }, []);
  const settingsApi = useMemo(() => ({ settings, update }), [settings, update]);

  // Kết nối lại đàn nếu trước đó đã cấp quyền; bật lại giả lập bàn phím nếu đang bật.
  useEffect(() => {
    void midiService.autoInit();
    // Tải trước tiếng piano ở nền (chưa cần AudioContext), để lúc vào bài không phải chờ mạng.
    void audioEngine.prefetchPiano().catch(() => undefined);
  }, []);
  useEffect(() => {
    keyboardSim.setEnabled(settings.keyboardSim);
  }, [settings.keyboardSim]);

  // Phát tiếng cho nốt người chơi bấm. Nốt từ đàn chỉ phát khi bật công tắc (mặc định tắt vì đàn tự có tiếng);
  // bàn phím ảo trên màn hình thì luôn có tiếng.
  useEffect(() => {
    const own = settings.playOwnNotes;
    const unsubscribe = inputHub.subscribe((ev) => {
      if (!own && ev.source !== 'screen') return;
      if (ev.type === 'on') {
        audioEngine.ensure();
        if (audioEngine.isPianoReady()) audioEngine.noteOn(ev.midi, ev.velocity);
        else {
          // Lần bấm đầu: tải xong mẫu âm thì phát nốt nếu phím vẫn đang giữ.
          void audioEngine
            .loadPiano()
            .then(() => inputHub.heldNotes().has(ev.midi) && audioEngine.noteOn(ev.midi, ev.velocity))
            .catch(() => undefined);
        }
      } else {
        audioEngine.noteOff(ev.midi);
      }
    });
    return () => {
      unsubscribe();
      audioEngine.allNotesOff();
    };
  }, [settings.playOwnNotes]);

  let screen;
  switch (route.name) {
    case 'levels':
      screen = <LevelSelect />;
      break;
    case 'level':
      screen = <LessonSelect level={route.level} />;
      break;
    case 'setup':
      screen = <LessonSetup key={route.lessonId} lessonId={route.lessonId} />;
      break;
    case 'play':
      screen = (
        <Suspense fallback={<main className="page narrow">Đang tải…</main>}>
          <Play lessonId={route.lessonId} />
        </Suspense>
      );
      break;
    case 'midi-test':
      screen = <MidiTest />;
      break;
    case 'calibrate':
      screen = <Calibrate />;
      break;
    case 'reading':
      screen = (
        <Suspense fallback={<main className="page narrow">Đang tải…</main>}>
          <NoteReading />
        </Suspense>
      );
      break;
    case 'proof':
      screen = Proof ? (
        <Suspense>
          <Proof lessonId={route.lessonId} />
        </Suspense>
      ) : (
        <NotFound />
      );
      break;
    default:
      screen = <NotFound />;
  }

  return (
    <SettingsContext.Provider value={settingsApi}>
      <TopBar />
      {screen}
      {route.name !== 'play' && (
        <footer className="footer">
          Bài tập theo sách Methode Rose. Tiếng piano: Salamander Grand Piano của Alexander Holm (CC BY 3.0).
        </footer>
      )}
    </SettingsContext.Provider>
  );
}
