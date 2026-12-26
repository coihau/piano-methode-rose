import { SHEET_PAGE } from '../../render/sheet.ts';

type Props = {
  value: number;
  onChange: (size: number) => void;
};

/** Thanh trượt chỉnh cỡ trang A4: trang và sheet bên trong to/nhỏ cùng tỉ lệ; lớn hơn 100% thì cuộn ngang để xem. */
export function SheetPageField({ value, onChange }: Props) {
  return (
    <div className="field sheet-zoom-field">
      <span className="legend">Cỡ trang: {value}%</span>
      <input
        type="range"
        min={SHEET_PAGE.min}
        max={SHEET_PAGE.max}
        step={SHEET_PAGE.step}
        value={value}
        aria-label="Cỡ trang"
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <div className="sheet-zoom-scale">
        <span>Nhỏ</span>
        {value !== SHEET_PAGE.default && (
          <button type="button" className="link" onClick={() => onChange(SHEET_PAGE.default)}>
            Về mặc định
          </button>
        )}
        <span>To</span>
      </div>
    </div>
  );
}
