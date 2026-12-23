import { useEffect, useState } from 'react';

// 긴 안내 화면의 목차. 가이드와 연결 화면이 함께 쓴다. id는 같은 화면의 섹션 id와 1:1이다.
// items는 화면 밖에서 만든 고정 목록을 준다.
export function PageToc({
  label,
  items,
}: {
  label: string;
  items: readonly { id: string; label: string }[];
}) {
  const [activeId, setActiveId] = useState<string>(items[0].id);
  const [tocOpen, setTocOpen] = useState(false);
  const [wide, setWide] = useState(false);

  // 900px 이상은 목차를 항상 펼친다(CSS 분기와 같은 기준).
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(min-width: 900px)');
    const sync = () => setWide(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  // 현재 읽는 섹션: 화면 상단 30% 구간에 걸린 섹션을 목차 순서로 고른다.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const first = items.find((item) => visible.has(item.id));
        if (first) setActiveId(first.id);
      },
      { rootMargin: '0px 0px -70% 0px' },
    );
    for (const item of items) {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [items]);

  return (
    <nav className="beta-toc" aria-label={label}>
      {/* 좁은 화면은 접을 수 있는 목차, 넓은 화면은 항상 펼친 문서형 목차(같은 너비·같은 행 높이). */}
      <details
        className="beta-toc-details"
        open={wide || tocOpen}
        onToggle={(event) => {
          if (!wide) setTocOpen(event.currentTarget.open);
        }}
      >
        <summary className="beta-toc-summary">목차</summary>
        <ul>
          {items.map((item) => {
            const current = activeId === item.id;
            return (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  aria-current={current ? 'location' : undefined}
                  onClick={() => {
                    if (!wide) setTocOpen(false);
                  }}
                >
                  {item.label}
                </a>
              </li>
            );
          })}
        </ul>
      </details>
    </nav>
  );
}
