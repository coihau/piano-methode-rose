import { pickOutputId } from '../../midi/midiOut.ts';
import { useMidi, useSettings } from '../hooks.ts';

/** Nghe mẫu: công tắc gửi nốt ra MIDI Out, chọn cổng, có phát tiếng trên máy nữa không. */
export function MidiOutField() {
  const { settings, update } = useSettings();
  const { status, outputs } = useMidi();
  const inputName = status.kind === 'connected' ? status.device.name : undefined;
  const chosen = pickOutputId(outputs, settings.midiOutId, inputName);

  return (
    <div className="field midi-out-field">
      <label className="switch">
        <input type="checkbox" checked={settings.midiOut} onChange={(e) => update({ midiOut: e.target.checked })} />
        <span>Gửi ra MIDI Out</span>
        <small>Đàn tự phát tiếng các nốt app đánh.</small>
      </label>
      {settings.midiOut &&
        (outputs.length > 0 ? (
          <div className="midi-out-row">
            <select aria-label="Cổng MIDI Out" value={chosen ?? ''} onChange={(e) => update({ midiOutId: e.target.value })}>
              {outputs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <label className="switch">
              <input
                type="checkbox"
                checked={settings.midiOutLocal}
                onChange={(e) => update({ midiOutLocal: e.target.checked })}
              />
              <span>Vẫn phát tiếng trên máy</span>
              <small>{settings.midiOutLocal ? 'Nghe cả hai tiếng.' : 'Tắt để không nghe hai tiếng cùng lúc.'}</small>
            </label>
          </div>
        ) : (
          <p className="hint">
            Chưa thấy cổng MIDI Out. Bấm nút trạng thái đàn ở góc phải trên để kết nối đàn; nếu không có cổng thì
            app phát tiếng trên máy.
          </p>
        ))}
    </div>
  );
}
