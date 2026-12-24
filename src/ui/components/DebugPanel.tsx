import { useEffect, useRef, useState } from 'react';
import { debugLog, type DebugEntry } from '../../play/debugLog.ts';

/** Bảng nhật ký của chế độ gỡ lỗi: mỗi phím bấm được chấm đúng hay sai và vì sao. */
export function DebugPanel() {
  const [entries, setEntries] = useState<readonly DebugEntry[]>(() => [...debugLog.getAll()]);
  const [copied, setCopied] = useState(false);
  const [follow, setFollow] = useState(true);
  const box = useRef<HTMLOListElement>(null);

  // Gộp nhiều dòng mới trong một khung hình thành một lần vẽ.
  useEffect(() => {
    let raf = 0;
    const unsub = debugLog.subscribe(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setEntries([...debugLog.getAll()]);
      });
    });
    return () => {
      unsub();
      cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    const el = box.current;
    if (el && follow) el.scrollTop = el.scrollHeight;
  }, [entries, follow]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(debugLog.toText());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="debug-panel" aria-label="Nhật ký gỡ lỗi">
      <header>
        <h2>Gỡ lỗi chấm nốt</h2>
        <span className="debug-count">{entries.length} dòng</span>
        <label className="debug-follow">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
          Tự cuộn
        </label>
        <button type="button" className="btn small" onClick={() => void copy()} disabled={!entries.length}>
          {copied ? 'Đã sao chép' : 'Sao chép'}
        </button>
        <button type="button" className="btn small ghost" onClick={() => debugLog.clear()} disabled={!entries.length}>
          Xóa
        </button>
      </header>
      <ol ref={box}>
        {entries.length === 0 && <li className="debug-empty">Chưa có gì. Bấm phím trên đàn để xem app chấm thế nào.</li>}
        {entries.map((e) => (
          <li key={e.id} className={`debug-${e.level}`}>
            <time>{e.clock}</time>
            <span>{e.text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
