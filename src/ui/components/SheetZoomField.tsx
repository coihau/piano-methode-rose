import { SHEET_ZOOM } from '../../render/sheet.ts';

type Props = {
  value: number;
  onChange: (zoom: number) => void;
};

/** Thanh trượt chỉnh cỡ (độ cao) của cả sheet; sheet vẽ lại ngay. */
export function SheetZoomField({ value, onChange }: Props) {
  return (
    <div className="field sheet-zoom-field">
      <span className="legend">Cỡ sheet: {value}%</span>
      <input
        type="range"
        min={SHEET_ZOOM.min}
        max={SHEET_ZOOM.max}
        step={SHEET_ZOOM.step}
        value={value}
        aria-label="Cỡ sheet"
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <div className="sheet-zoom-scale">
        <span>Thấp</span>
        {value !== SHEET_ZOOM.default && (
          <button type="button" className="link" onClick={() => onChange(SHEET_ZOOM.default)}>
            Về mặc định
          </button>
        )}
        <span>Cao</span>
      </div>
    </div>
  );
}
