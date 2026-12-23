import { audioEngine } from '../../audio/AudioEngine.ts';
import { keyboardSim } from '../../midi/keyboardSim.ts';
import { midiService, type MidiStatus } from '../../midi/MidiService.ts';
import { solfegeName } from '../../music/notes.ts';
import { useMidi, useSettings, useSimBase } from '../hooks.ts';

export type StatusTone = 'ok' | 'warn' | 'error' | 'idle';

export function statusSummary(s: MidiStatus): { tone: StatusTone; label: string } {
  switch (s.kind) {
    case 'connected':
      return { tone: 'ok', label: s.device.name };
    case 'opening':
    case 'requesting':
      return { tone: 'idle', label: 'Đang kết nối…' };
    case 'idle':
      return { tone: 'idle', label: 'Chưa nối đàn' };
    case 'choose':
      return { tone: 'warn', label: 'Chọn đàn' };
    case 'no-device':
      return { tone: 'warn', label: 'Không thấy đàn' };
    case 'lost':
      return { tone: 'error', label: 'Mất kết nối' };
    case 'open-failed':
      return { tone: 'error', label: 'Không mở được cổng' };
    case 'denied':
      return { tone: 'error', label: 'Bị chặn quyền MIDI' };
    case 'unsupported':
    case 'insecure':
      return { tone: 'error', label: 'Không hỗ trợ MIDI' };
  }
}

function StatusMessage({ status }: { status: MidiStatus }) {
  switch (status.kind) {
    case 'idle':
      return <p>Nối đàn với máy tính bằng cáp USB, bật đàn, rồi bấm “Kết nối đàn”. Trình duyệt sẽ hỏi quyền dùng thiết bị MIDI.</p>;
    case 'unsupported':
      return <p>Trình duyệt này không hỗ trợ Web MIDI. Hãy mở app bằng Chrome hoặc Edge trên máy tính Windows.</p>;
    case 'insecure':
      return <p>Web MIDI chỉ chạy trên trang HTTPS hoặc localhost. Hãy mở app từ địa chỉ GitHub Pages.</p>;
    case 'requesting':
      return <p>Đang chờ bạn cho phép dùng thiết bị MIDI trong hộp thoại của trình duyệt…</p>;
    case 'denied':
      return (
        <p>
          Quyền MIDI đang bị chặn. Bấm biểu tượng bên trái thanh địa chỉ, mở “Quyền của trang web”, đổi “Thiết bị MIDI” thành
          “Cho phép”, rồi tải lại trang.
        </p>
      );
    case 'no-device':
      return <p>Không thấy đàn nào. Kiểm tra cáp USB và bật đàn; khi đàn được cắm, app sẽ tự nhận.</p>;
    case 'choose':
      return <p>Có nhiều thiết bị MIDI. Chọn đàn của bạn trong danh sách.</p>;
    case 'opening':
      return <p>Đang mở cổng {status.device.name}…</p>;
    case 'open-failed':
      return (
        <p>
          Không mở được cổng {status.device.name}. Trên Windows, mỗi cổng MIDI chỉ một phần mềm dùng được tại một lúc. Đóng phần
          mềm khác đang dùng đàn (phần mềm thu âm, app học đàn, tab trình duyệt khác), rồi bấm “Thử lại”.
        </p>
      );
    case 'connected':
      return <p>Đã nối {status.device.name}. Bấm thử vài phím ở trang “Kiểm tra đàn”.</p>;
    case 'lost':
      return <p>Mất kết nối với {status.device.name}. Cắm lại cáp, app sẽ tự nối lại.</p>;
  }
}

export function MidiPanel() {
  const { status, devices } = useMidi();
  const { settings, update } = useSettings();
  const simBase = useSimBase();
  const selectedId = status.kind === 'connected' || status.kind === 'opening' || status.kind === 'open-failed' || status.kind === 'lost'
    ? status.device.id
    : '';

  const needsConnect = status.kind === 'idle' || status.kind === 'denied';
  const canRetry = status.kind === 'open-failed' || status.kind === 'lost' || status.kind === 'no-device';

  return (
    <div className="midi-panel">
      <div className={`midi-message tone-${statusSummary(status).tone}`}>
        <StatusMessage status={status} />
      </div>

      <div className="midi-actions">
        {needsConnect && (
          <button type="button" className="btn primary" onClick={() => void midiService.connect()}>
            Kết nối đàn
          </button>
        )}
        {devices.length > 0 && (
          <label className="field-inline">
            <span>Thiết bị</span>
            <select value={selectedId} onChange={(e) => void midiService.selectDevice(e.target.value)}>
              {!selectedId && <option value="">Chọn đàn…</option>}
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {canRetry && (
          <button type="button" className="btn" onClick={() => void midiService.retry()}>
            Thử lại
          </button>
        )}
      </div>

      <div className="midi-toggles">
        <label className="switch">
          <input
            type="checkbox"
            checked={settings.playOwnNotes}
            onChange={(e) => {
              const on = e.target.checked;
              if (on) void audioEngine.loadPiano().catch(() => undefined);
              update({ playOwnNotes: on });
            }}
          />
          <span>Phát tiếng nốt tôi bấm</span>
          <small>Thường không cần: đàn tự có tiếng.</small>
        </label>
        <label className="switch">
          <input
            type="checkbox"
            checked={settings.keyboardSim}
            onChange={(e) => {
              keyboardSim.setEnabled(e.target.checked);
              update({ keyboardSim: e.target.checked });
            }}
          />
          <span>Dùng bàn phím máy tính thay đàn</span>
          <small>
            Hàng Z–M là quãng {solfegeName(simBase)}, hàng Q–U là quãng {solfegeName(simBase + 12)}. Phím [ và ] đổi quãng tám.
          </small>
        </label>
      </div>
    </div>
  );
}
