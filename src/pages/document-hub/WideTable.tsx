import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

// 좁은 화면에서는 표만 옆으로 넘긴다. 키보드로도 넘길 수 있게 초점을 받는다.
// 칸이 잘렸을 때만 안내를 보이고, 남은 칸이 있는 쪽을 흐리게 한다.
export function WideTable({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState<'fits' | 'more' | 'end'>('fits');

  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const measure = () => {
      const rest = node.scrollWidth - node.clientWidth;
      setEdge(rest <= 2 ? 'fits' : node.scrollLeft >= rest - 2 ? 'end' : 'more');
    };
    measure();
    node.addEventListener('scroll', measure, { passive: true });
    // 폭이 바뀌거나 글꼴이 늦게 와도 다시 잰다. jsdom에는 없다.
    const watcher = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    watcher?.observe(node);
    if (node.firstElementChild) watcher?.observe(node.firstElementChild);
    return () => {
      node.removeEventListener('scroll', measure);
      watcher?.disconnect();
    };
  }, []);

  return (
    <div className="dh-table" data-edge={edge}>
      {edge === 'fits' ? null : <p className="dh-note">옆으로 밀면 나머지 칸이 보여요.</p>}
      <div ref={box} className="dh-table-box" role="region" aria-label="표" tabIndex={0}>
        {children}
      </div>
    </div>
  );
}
