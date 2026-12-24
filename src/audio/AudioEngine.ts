// Âm thanh bằng Web Audio: sampler piano (Salamander, đóng gói trong bản build) và tiếng click metronome.
// AudioContext chỉ được tạo/resume sau một thao tác của người dùng (chính sách autoplay của Chrome).

// Mẫu cách nhau quãng 3 thứ từ C2 đến C6; nốt ở giữa được dịch cao độ bằng playbackRate.
const SAMPLE_NAMES = ['C', 'Ds', 'Fs', 'A'];
const SAMPLE_MIDIS: number[] = [];
for (let midi = 36; midi <= 84; midi += 3) SAMPLE_MIDIS.push(midi);

function sampleFile(midi: number): string {
  const name = SAMPLE_NAMES[((midi % 12) / 3) | 0];
  return `${name}${Math.floor(midi / 12) - 1}.mp3`;
}

type Voice = { src: AudioBufferSourceNode; gain: GainNode };

const RELEASE_S = 0.25;

const MASTER_LEVEL = 0.8;

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<number, AudioBuffer>();
  private loading: Promise<void> | null = null;
  /** Tệp mẫu đã tải về (chưa giải mã): tải trước được mà chưa cần AudioContext. */
  private fetching: Promise<ArrayBuffer[]> | null = null;
  private voices = new Map<number, Voice[]>();
  private scheduled = new Set<AudioScheduledSourceNode>();
  private muted = false;

  /** Gọi trong handler của thao tác người dùng (click, keydown…). */
  ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : MASTER_LEVEL;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  /** Tắt hoặc bật mọi âm thanh của app (tiếng piano, metronome); không ảnh hưởng MIDI Out. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, this.ctx.currentTime, 0.01);
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  /** Tải trước các tệp mẫu piano (không tạo AudioContext), để lúc bắt đầu bài không phải chờ mạng. */
  prefetchPiano(): Promise<ArrayBuffer[]> {
    this.fetching ??= Promise.all(
      SAMPLE_MIDIS.map(async (midi) => {
        const res = await fetch(`${import.meta.env.BASE_URL}samples/piano/${sampleFile(midi)}`);
        if (!res.ok) throw new Error(`Không tải được mẫu ${sampleFile(midi)}`);
        return res.arrayBuffer();
      }),
    ).catch((err) => {
      this.fetching = null;
      throw err;
    });
    return this.fetching;
  }

  loadPiano(): Promise<void> {
    const ctx = this.ensure();
    this.loading ??= this.prefetchPiano()
      .then((data) =>
        Promise.all(
          // decodeAudioData lấy mất ArrayBuffer, nên giải mã bản sao để tệp tải trước còn dùng lại được.
          data.map(async (buf, i) => this.buffers.set(SAMPLE_MIDIS[i], await ctx.decodeAudioData(buf.slice(0)))),
        ),
      )
      .then(
        () => undefined,
        (err) => {
          this.loading = null;
          throw err;
        },
      );
    return this.loading;
  }

  /**
   * Chờ tải tiếng piano nhưng không quá `maxMs`: quá thì cứ chạy tiếp, mẫu tải xong lúc nào thì có tiếng từ lúc đó
   * (bộ lên lịch âm thanh bỏ qua nốt khi mẫu chưa sẵn sàng). Lỗi tải cũng không chặn.
   */
  async waitPiano(maxMs: number): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      this.loadPiano().catch(() => undefined),
      new Promise<void>((resolve) => (timer = setTimeout(resolve, maxMs))),
    ]);
    clearTimeout(timer);
  }

  isPianoReady(): boolean {
    return this.buffers.size === SAMPLE_MIDIS.length;
  }

  /** Bắt đầu một nốt piano. `when` theo đồng hồ AudioContext (giây); bỏ trống = ngay. */
  noteOn(midi: number, velocity = 90, when?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.isPianoReady()) return;
    const t = when ?? ctx.currentTime;
    const base = SAMPLE_MIDIS.reduce((best, m) => (Math.abs(m - midi) < Math.abs(best - midi) ? m : best));
    const src = ctx.createBufferSource();
    src.buffer = this.buffers.get(base)!;
    src.playbackRate.value = 2 ** ((midi - base) / 12);
    const gain = ctx.createGain();
    const level = 0.15 + 0.85 * (velocity / 127) ** 1.5;
    gain.gain.setValueAtTime(level, t);
    src.connect(gain).connect(this.master);
    src.start(t);
    const voice = { src, gain };
    const list = this.voices.get(midi) ?? [];
    list.push(voice);
    this.voices.set(midi, list);
    src.onended = () => {
      const l = this.voices.get(midi);
      if (l) l.splice(l.indexOf(voice), 1);
    };
  }

  /** Nhả nốt (tắt dần). */
  noteOff(midi: number, when?: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = Math.max(when ?? ctx.currentTime, ctx.currentTime);
    for (const { src, gain } of this.voices.get(midi) ?? []) {
      gain.gain.cancelScheduledValues(t);
      gain.gain.setTargetAtTime(0, t, RELEASE_S / 4);
      src.stop(t + RELEASE_S * 2);
    }
    this.voices.set(midi, []);
  }

  /** Lên lịch một nốt có độ dài định trước (dùng cho app tự đánh: nghe mẫu, tay còn lại). */
  scheduleNote(midi: number, velocity: number, when: number, until: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.isPianoReady()) return;
    const base = SAMPLE_MIDIS.reduce((best, m) => (Math.abs(m - midi) < Math.abs(best - midi) ? m : best));
    const src = ctx.createBufferSource();
    src.buffer = this.buffers.get(base)!;
    src.playbackRate.value = 2 ** ((midi - base) / 12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.15 + 0.85 * (velocity / 127) ** 1.5, when);
    gain.gain.setTargetAtTime(0, Math.max(until, when + 0.05), RELEASE_S / 4);
    src.connect(gain).connect(this.master);
    src.start(when);
    src.stop(until + RELEASE_S * 2);
    this.scheduled.add(src);
    src.onended = () => this.scheduled.delete(src);
  }

  /** Dừng mọi nốt đã lên lịch (tạm dừng, thoát). */
  cancelScheduled(): void {
    for (const src of this.scheduled) {
      try {
        src.stop();
      } catch {
        // nguồn chưa bắt đầu hoặc đã dừng
      }
    }
    this.scheduled.clear();
  }

  allNotesOff(): void {
    for (const midi of this.voices.keys()) this.noteOff(midi);
  }

  /** Tiếng click metronome; `accent` cho phách 1. */
  click(when: number, accent: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = accent ? 1760 : 1175;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(accent ? 0.35 : 0.22, when + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
    osc.connect(gain).connect(this.master);
    osc.start(when);
    osc.stop(when + 0.06);
    this.scheduled.add(osc);
    osc.onended = () => this.scheduled.delete(osc);
  }
}

export const audioEngine = new AudioEngine();
