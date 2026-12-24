import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { inputHub } from '../../midi/inputHub.ts';
import { LIVE_STAFF_HEIGHT, LiveStaff } from '../../render/liveStaff.ts';

/** Khuông nhạc đôi hiện các nốt vừa bấm (từ đàn, bàn phím máy tính hoặc bàn phím ảo). */
export default function LiveSheet() {
  const ref = useRef<HTMLDivElement>(null);
  const staff = useRef<LiveStaff | null>(null);
  const [width, setWidth] = useState(0);
  const [empty, setEmpty] = useState(true);

  useLayoutEffect(() => {
    const el = ref.current;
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
    const el = ref.current;
    if (!el || width < 240) return;
    if (staff.current) staff.current.resize(width);
    else staff.current = new LiveStaff(el, width);
  }, [width]);

  useEffect(
    () =>
      inputHub.subscribe((ev) => {
        const s = staff.current;
        if (!s) return;
        if (ev.type === 'on') {
          s.press(ev.midi, ev.time);
          setEmpty(false);
        } else {
          s.release(ev.midi);
        }
      }),
    [],
  );

  const clear = () => {
    staff.current?.clear();
    setEmpty(true);
  };

  return (
    <div className="live-sheet">
      <div className="live-sheet-bar">
        <p>Từ Đô4 trở lên ghi ở khuông Sol, thấp hơn ở khuông Fa. Bấm cùng lúc thành hợp âm.</p>
        <button type="button" className="link" onClick={clear} disabled={empty}>
          Xóa khuông
        </button>
      </div>
      <div ref={ref} className="sheet live-staff" style={{ height: LIVE_STAFF_HEIGHT }} />
    </div>
  );
}
