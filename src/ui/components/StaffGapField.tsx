import { STAFF_GAP } from '../../render/sheet.ts';

type Props = {
  value: number;
  onChange: (gap: number) => void;
};

/** Thanh trượt chỉnh khoảng cách giữa khuông Sol và khuông Fa; sheet vẽ lại ngay. */
export function StaffGapField({ value, onChange }: Props) {
  return (
    <div className="field staff-gap-field">
      <span className="legend">Khoảng cách hai khuông</span>
      <input
        type="range"
        min={STAFF_GAP.min}
        max={STAFF_GAP.max}
        step={STAFF_GAP.step}
        value={value}
        aria-label="Khoảng cách hai khuông"
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <div className="staff-gap-scale">
        <span>Sát</span>
        {value !== STAFF_GAP.default && (
          <button type="button" className="link" onClick={() => onChange(STAFF_GAP.default)}>
            Về mặc định
          </button>
        )}
        <span>Xa</span>
      </div>
    </div>
  );
}
