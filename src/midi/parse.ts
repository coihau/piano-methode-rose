// Chuyển byte MIDI thành sự kiện nốt. Thuần TS, không phụ thuộc trình duyệt.

/** Đàn MIDI, bàn phím máy tính (giả lập) hoặc bàn phím ảo trên màn hình (chuột/cảm ứng). */
export type InputSource = 'midi' | 'keyboard' | 'screen';

export type NoteEvent = {
  type: 'on' | 'off';
  midi: number;
  velocity: number;
  channel: number;
  /** Mốc thời gian theo performance.now() (ms), lấy từ event.timeStamp. */
  time: number;
  source: InputSource;
};

/**
 * - note-on velocity 0 được coi là note-off.
 * - Control change (gồm pedal CC64), pitch bend, clock, active sensing… đều bỏ qua:
 *   trường độ chỉ tính theo lúc nhả phím.
 */
export function parseMidiMessage(data: ArrayLike<number>, time: number): NoteEvent | null {
  if (data.length < 3) return null;
  const status = data[0] & 0xf0;
  const channel = data[0] & 0x0f;
  const midi = data[1] & 0x7f;
  const velocity = data[2] & 0x7f;
  if (status === 0x90) {
    return velocity === 0
      ? { type: 'off', midi, velocity: 0, channel, time, source: 'midi' }
      : { type: 'on', midi, velocity, channel, time, source: 'midi' };
  }
  if (status === 0x80) return { type: 'off', midi, velocity, channel, time, source: 'midi' };
  return null;
}
