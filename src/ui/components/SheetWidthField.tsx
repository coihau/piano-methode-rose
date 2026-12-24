import { SHEET_WIDTH } from '../../render/sheet.ts';

type Props = {
  value: number;
  onChange: (width: number) => void;
};

/** Thanh trượt chỉnh chiều ngang của sheet; lớn hơn 100% thì cuộn ngang để xem. */
export function SheetWidthField({ value, onChange }: Props) {
  return (
    <div className="field sheet-zoom-field">
      <span className="legend">Chiều ngang sheet: {value}%</span>
      <input
        type="range"
        min={SHEET_WIDTH.min}
        max={SHEET_WIDTH.max}
        step={SHEET_WIDTH.step}
        value={value}
        aria-label="Chiều ngang sheet"
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <div className="sheet-zoom-scale">
        <span>Hẹp</span>
        {value !== SHEET_WIDTH.default && (
          <button type="button" className="link" onClick={() => onChange(SHEET_WIDTH.default)}>
            Về mặc định
          </button>
        )}
        <span>Rộng</span>
      </div>
    </div>
  );
}
