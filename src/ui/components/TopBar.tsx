import { useEffect, useRef, useState } from 'react';
import { href } from '../router.ts';
import { useMidi } from '../hooks.ts';
import { MidiPanel, statusSummary } from './MidiPanel.tsx';

export function TopBar() {
  const { status } = useMidi();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const summary = statusSummary(status);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <header className="topbar">
      <a className="brand" href={href.levels()}>
        <svg viewBox="0 0 28 28" aria-hidden="true" className="brand-mark">
          {[6, 10, 14, 18, 22].map((y) => (
            <line key={y} x1="2" x2="26" y1={y} y2={y} />
          ))}
          <ellipse cx="14" cy="16" rx="5" ry="3.6" transform="rotate(-22 14 16)" />
        </svg>
        <span>Methode Rose</span>
      </a>
      <nav className="topbar-actions">
        <a className="btn ghost" href={href.reading()}>
          Luyện đọc nốt
        </a>
        <a className="btn ghost" href={href.midiTest()}>
          Kiểm tra đàn
        </a>
        <div className="midi-pop" ref={ref}>
          <button
            type="button"
            className={`midi-pill tone-${summary.tone}`}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            <span className="dot" aria-hidden="true" />
            {summary.label}
          </button>
          {open && (
            <div className="popover" role="dialog" aria-label="Kết nối đàn">
              <MidiPanel />
            </div>
          )}
        </div>
      </nav>
    </header>
  );
}
