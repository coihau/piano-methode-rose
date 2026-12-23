type Option<T extends string> = { value: T; label: string; disabled?: boolean };

type Props<T extends string> = {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  hint?: string;
};

/** Nhóm nút chọn một (radio). */
export function Segmented<T extends string>({ label, value, options, onChange, hint }: Props<T>) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <div className="segmented" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <label
            key={o.value}
            className={[o.value === value && 'checked', o.disabled && 'disabled'].filter(Boolean).join(' ') || undefined}
            title={o.disabled ? 'Sắp có' : undefined}
          >
            <input
              type="radio"
              name={label}
              value={o.value}
              checked={o.value === value}
              disabled={o.disabled}
              onChange={() => onChange(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </fieldset>
  );
}
