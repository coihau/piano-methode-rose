// Gửi nốt ra cổng MIDI Out (chế độ nghe mẫu: để đàn tự phát tiếng). Mọi mốc thời gian theo performance.now(),
// đúng với tham số timestamp của MIDIOutput.send.

import { midiService } from './MidiService.ts';

const NOTE_ON = 0x90;
const NOTE_OFF = 0x80;
const CONTROL = 0xb0;
const ALL_NOTES_OFF = 123;
/** Nốt đã hẹn giờ có thể còn tới đàn sau khi dừng (lookahead + độ trễ ra loa): tắt lại lần nữa sau chừng này. */
const LATE_OFF_MS = 250;

export class MidiOutSink {
  private readonly sent = new Set<number>();
  private lateOff: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly port: MIDIOutput,
    private readonly channel = 0,
  ) {}

  get name(): string {
    return this.port.name ?? 'MIDI Out';
  }

  noteOn(midi: number, velocity: number, perfMs: number): void {
    clearTimeout(this.lateOff);
    this.sent.add(midi);
    this.send([NOTE_ON | this.channel, midi, Math.max(1, Math.min(127, velocity))], perfMs);
  }

  noteOff(midi: number, perfMs: number): void {
    this.send([NOTE_OFF | this.channel, midi, 0], perfMs);
  }

  /** Tắt hết nốt ngay (dừng, tạm dừng, thoát), rồi tắt lại một lần nữa cho các nốt đã hẹn giờ trước đó. */
  allNotesOff(): void {
    const off = () => {
      for (const midi of this.sent) this.send([NOTE_OFF | this.channel, midi, 0]);
      this.send([CONTROL | this.channel, ALL_NOTES_OFF, 0]);
    };
    try {
      (this.port as MIDIOutput & { clear?: () => void }).clear?.();
    } catch {
      // trình duyệt chưa hỗ trợ clear(): đã có lần tắt muộn bên dưới
    }
    off();
    clearTimeout(this.lateOff);
    this.lateOff = setTimeout(() => {
      off();
      this.sent.clear();
    }, LATE_OFF_MS);
  }

  private send(data: number[], perfMs?: number): void {
    try {
      // Mốc đã qua thì gửi ngay.
      if (perfMs === undefined || perfMs <= performance.now()) this.port.send(data);
      else this.port.send(data, perfMs);
    } catch {
      // cổng đã đóng hoặc bị rút: bỏ qua
    }
  }
}

/** Mở cổng MIDI Out đã chọn; không mở được thì trả về null (khi đó phát tiếng trên máy). */
export async function openMidiOut(id: string | null): Promise<MidiOutSink | null> {
  if (!id) return null;
  const port = midiService.getOutput(id);
  if (!port || port.state !== 'connected') return null;
  try {
    await port.open();
  } catch {
    return null;
  }
  return new MidiOutSink(port);
}

/**
 * Cổng MIDI Out sẽ dùng: cổng đã chọn nếu còn cắm; không thì cổng trùng tên với đàn đang nối (cùng cây đàn);
 * không nữa thì cổng đầu tiên.
 */
export function pickOutputId(
  outputs: readonly { id: string; name: string }[],
  savedId: string | null,
  inputName?: string,
): string | null {
  if (savedId && outputs.some((o) => o.id === savedId)) return savedId;
  return (inputName ? outputs.find((o) => o.name === inputName) : undefined)?.id ?? outputs[0]?.id ?? null;
}
