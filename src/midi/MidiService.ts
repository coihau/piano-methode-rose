// Kết nối đàn qua Web MIDI API: xin quyền, liệt kê thiết bị, mở cổng, tự nối lại khi rút/cắm.

import { getSavedDevice, setSavedDevice } from '../storage/storage.ts';
import { inputHub } from './inputHub.ts';
import { parseMidiMessage } from './parse.ts';

export type MidiDevice = { id: string; name: string; manufacturer: string };

export type MidiStatus =
  | { kind: 'idle' } // chưa xin quyền
  | { kind: 'unsupported' }
  | { kind: 'insecure' } // không phải HTTPS/localhost
  | { kind: 'requesting' }
  | { kind: 'denied' }
  | { kind: 'no-device' }
  | { kind: 'choose' } // có thiết bị nhưng chưa chọn
  | { kind: 'opening'; device: MidiDevice }
  | { kind: 'open-failed'; device: MidiDevice }
  | { kind: 'connected'; device: MidiDevice }
  | { kind: 'lost'; device: MidiDevice }; // đang nối thì bị rút

export type MidiSnapshot = { status: MidiStatus; devices: MidiDevice[]; outputs: MidiDevice[] };

type Listener = (snap: MidiSnapshot) => void;

function toDevice(port: MIDIPort): MidiDevice {
  return { id: port.id, name: port.name ?? 'Thiết bị MIDI', manufacturer: port.manufacturer ?? '' };
}

class MidiService {
  private access: MIDIAccess | null = null;
  private input: MIDIInput | null = null;
  private status: MidiStatus = { kind: 'idle' };
  private listeners = new Set<Listener>();
  private lostListeners = new Set<() => void>();
  private snap: MidiSnapshot = { status: this.status, devices: [], outputs: [] };

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  getSnapshot = (): MidiSnapshot => this.snap;

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  /** Gọi khi đàn đang nối bị mất (để màn Chơi tạm dừng). */
  onLost(fn: () => void): () => void {
    this.lostListeners.add(fn);
    return () => {
      this.lostListeners.delete(fn);
    };
  }

  /** Nếu người dùng đã cấp quyền từ trước thì tự kết nối, không hiện hộp thoại. */
  async autoInit(): Promise<void> {
    if (!this.isSupported()) {
      this.setStatus(window.isSecureContext ? { kind: 'unsupported' } : { kind: 'insecure' });
      return;
    }
    try {
      const perm = await navigator.permissions.query({ name: 'midi' as PermissionName });
      if (perm.state === 'granted') await this.connect();
      else if (perm.state === 'denied') this.setStatus({ kind: 'denied' });
    } catch {
      // trình duyệt không cho hỏi trạng thái quyền: chờ người dùng bấm "Kết nối"
    }
  }

  async connect(): Promise<void> {
    if (!this.isSupported()) {
      this.setStatus(window.isSecureContext ? { kind: 'unsupported' } : { kind: 'insecure' });
      return;
    }
    if (this.access) {
      this.refresh();
      return;
    }
    this.setStatus({ kind: 'requesting' });
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      this.setStatus(name === 'NotSupportedError' ? { kind: 'unsupported' } : { kind: 'denied' });
      return;
    }
    this.access.onstatechange = (e) => this.onStateChange(e as MIDIConnectionEvent);
    this.refresh();
  }

  async selectDevice(id: string): Promise<void> {
    const port = this.access?.inputs.get(id);
    if (!port) return;
    this.closeInput();
    const device = toDevice(port);
    setSavedDevice({ id: device.id, name: device.name });
    this.setStatus({ kind: 'opening', device });
    try {
      await port.open();
    } catch {
      this.setStatus({ kind: 'open-failed', device });
      return;
    }
    if (port.connection !== 'open') {
      this.setStatus({ kind: 'open-failed', device });
      return;
    }
    this.input = port;
    port.onmidimessage = (e: MIDIMessageEvent) => {
      if (!e.data) return;
      const ev = parseMidiMessage(e.data, e.timeStamp);
      if (ev) inputHub.emit(ev);
    };
    this.setStatus({ kind: 'connected', device });
  }

  /** Thử mở lại thiết bị hiện tại (sau khi người dùng đóng phần mềm khác). */
  async retry(): Promise<void> {
    const s = this.status;
    if (s.kind === 'open-failed' || s.kind === 'lost') await this.selectDevice(s.device.id);
    else await this.connect();
  }

  getOutput(id: string): MIDIOutput | undefined {
    return this.access?.outputs.get(id);
  }

  private closeInput(): void {
    if (!this.input) return;
    this.input.onmidimessage = null;
    void this.input.close().catch(() => undefined);
    this.input = null;
    inputHub.releaseAll('midi', performance.now());
  }

  private listInputs(): MIDIInput[] {
    if (!this.access) return [];
    return [...this.access.inputs.values()].filter((p) => p.state === 'connected');
  }

  private listOutputs(): MIDIOutput[] {
    if (!this.access) return [];
    return [...this.access.outputs.values()].filter((p) => p.state === 'connected');
  }

  /** Cập nhật danh sách, tự chọn thiết bị đã lưu (theo id, rồi theo tên) hoặc thiết bị duy nhất. */
  private refresh(): void {
    const inputs = this.listInputs();
    const s = this.status;
    const busy = s.kind === 'connected' || s.kind === 'opening';
    // Mở cổng thất bại: không tự thử lại (tránh vòng lặp statechange), chờ người dùng bấm "Thử lại".
    if ((busy || s.kind === 'open-failed') && inputs.some((p) => p.id === s.device.id)) {
      this.emit();
      return;
    }
    if (inputs.length === 0) {
      if (s.kind !== 'lost') this.setStatus({ kind: 'no-device' });
      else this.emit();
      return;
    }
    const saved = getSavedDevice();
    const lostId = s.kind === 'lost' ? s.device.id : null;
    const pick =
      inputs.find((p) => p.id === lostId) ??
      (saved ? (inputs.find((p) => p.id === saved.id) ?? inputs.find((p) => p.name === saved.name)) : undefined) ??
      (inputs.length === 1 ? inputs[0] : undefined);
    if (pick) void this.selectDevice(pick.id);
    else this.setStatus({ kind: 'choose' });
  }

  private onStateChange(e: MIDIConnectionEvent): void {
    const port = e.port;
    const s = this.status;
    if (
      port &&
      port.type === 'input' &&
      port.state === 'disconnected' &&
      s.kind === 'connected' &&
      port.id === s.device.id
    ) {
      this.closeInput();
      this.setStatus({ kind: 'lost', device: s.device });
      for (const fn of this.lostListeners) fn();
      return;
    }
    if (port && port.state === 'connected' && this.input === port) {
      // Thay đổi trạng thái của chính cổng đang mở (open/pending) — không cần làm gì.
      this.emit();
      return;
    }
    this.refresh();
  }

  private setStatus(status: MidiStatus): void {
    this.status = status;
    this.emit();
  }

  private emit(): void {
    this.snap = {
      status: this.status,
      devices: this.listInputs().map(toDevice),
      outputs: this.listOutputs().map(toDevice),
    };
    for (const fn of this.listeners) fn(this.snap);
  }
}

export const midiService = new MidiService();
