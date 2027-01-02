import { useLayoutEffect, useState } from "react";

/** Fork addition. How much room a box has, as it changes. */
export function useSize() {
  // Kept as state, as the box can come later than what measures it.
  const [box, ref] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Before it is drawn, so that nothing jumps.
  useLayoutEffect(() => {
    if (!box) return;
    const measure = () =>
      setSize({ width: box.clientWidth, height: box.clientHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    measure();
    return () => observer.disconnect();
  }, [box]);
  return { ref, box, ...size };
}
