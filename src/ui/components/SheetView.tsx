import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Lesson } from '../../data/types.ts';
import { buildTimeline, type HandId, type Timeline } from '../../engine/timeline.ts';
import { renderSheet, type SheetLayout } from '../../render/sheet.ts';

type Props = {
  lesson: Lesson;
  timeline?: Timeline;
  showFingering?: boolean;
  grayHand?: HandId | null;
  pageSize?: number;
  onLayout?: (layout: SheetLayout) => void;
};

/** Sheet nhạc VexFlow trên trang A4, tự vẽ lại (co giãn theo tỉ lệ) khi đổi bề ngang khung. */
export function SheetView({ lesson, timeline, showFingering = true, grayHand = null, pageSize, onLayout }: Props) {
  const frameRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const tl = useMemo(() => timeline ?? buildTimeline(lesson, { singleStaffLhOctaves: 1 }), [lesson, timeline]);
  const onLayoutRef = useRef(onLayout);
  onLayoutRef.current = onLayout;

  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    setWidth(Math.floor(el.clientWidth));
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setWidth(Math.floor(el.clientWidth)));
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const el = sheetRef.current;
    if (!el || width < 200) return;
    const layout = renderSheet(el, lesson, tl, { width, showFingering, grayHand, pageSize });
    onLayoutRef.current?.(layout);
  }, [lesson, tl, width, showFingering, grayHand, pageSize]);

  return (
    <div ref={frameRef} className="sheet-frame">
      <div ref={sheetRef} className="sheet" />
    </div>
  );
}
