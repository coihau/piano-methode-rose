import { useEffect, useId, useRef, useState } from 'react';
import { getLevel, hasNotes, lessonsOfGroup } from '../../data/index.ts';
import type { Lesson } from '../../data/types.ts';
import { getBestScore } from '../../storage/storage.ts';
import { useSettings } from '../hooks.ts';
import { href } from '../router.ts';

const HAND_TEXT = { both: 'cả hai tay', rh: 'tay phải', lh: 'tay trái' } as const;

type Props = {
  current: Lesson;
  /** Bấm một bài thì mở màn chơi bài đó ngay, hay mở màn thiết lập. */
  target: 'play' | 'setup';
  /** Gọi khi mở panel (màn chơi dùng để tạm dừng). */
  onOpen?: () => void;
};

/** Nút "Các bài" mở panel danh sách bài cùng trình độ để chuyển nhanh sang bài khác. */
export function LessonSwitcher({ current, target, onOpen }: Props) {
  const [open, setOpen] = useState(false);
  const { settings } = useSettings();
  const toggle = useRef<HTMLButtonElement>(null);
  const currentRow = useRef<HTMLAnchorElement>(null);
  const panelId = useId();
  const level = getLevel(current.level);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) toggle.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    currentRow.current?.scrollIntoView({ block: 'center' });
    currentRow.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!level?.groups) return null;
  const link = target === 'play' ? href.play : href.setup;

  return (
    <>
      <button
        ref={toggle}
        type="button"
        className="btn lesson-switch-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          if (!open) onOpen?.();
          setOpen((o) => !o);
        }}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M3 5h14M3 10h14M3 15h9" />
        </svg>
        Các bài
      </button>
      {open && (
        <div className="lesson-drawer-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
          <aside id={panelId} className="lesson-drawer" role="dialog" aria-modal="true" aria-label="Chuyển sang bài khác">
            <div className="lesson-drawer-head">
              <h2>{level.title}</h2>
              <button type="button" className="btn ghost" onClick={() => close()}>
                Đóng
              </button>
            </div>
            <p className="lesson-drawer-note">Điểm cao nhất {HAND_TEXT[settings.hand]}.</p>
            <div className="lesson-drawer-body">
              {level.groups.map((g) => (
                <section key={g.id} className="drawer-group">
                  <h3>
                    {g.title}
                    <span>
                      trang {g.pages[0]}–{g.pages[1]}
                    </span>
                  </h3>
                  <ul>
                    {lessonsOfGroup(current.level, g).map((l) => {
                      const isCurrent = l.id === current.id;
                      const best = getBestScore(l.id, settings.hand);
                      const body = (
                        <>
                          <span className="drawer-ref">
                            {l.page}-{l.label ?? l.number}
                          </span>
                          <span className="drawer-title" title={l.subtitle ? `${l.title} — ${l.subtitle}` : l.title}>
                            {l.title}
                            {l.kind === 'duet' && <span className="drawer-tag">2 người</span>}
                            {l.kind === 'scale' && <span className="drawer-tag">âm giai</span>}
                          </span>
                          <span className="drawer-score">{hasNotes(l) ? (best ?? '–') : 'Đang chép nốt'}</span>
                        </>
                      );
                      return (
                        <li key={l.id}>
                          {hasNotes(l) ? (
                            <a
                              ref={isCurrent ? currentRow : undefined}
                              className={`drawer-row${isCurrent ? ' current' : ''}`}
                              href={link(l.id)}
                              aria-current={isCurrent ? 'page' : undefined}
                              onClick={() => close(false)}
                            >
                              {body}
                            </a>
                          ) : (
                            <span className="drawer-row unready">{body}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
