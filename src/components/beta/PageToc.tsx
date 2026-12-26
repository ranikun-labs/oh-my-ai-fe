import { useEffect, useRef, useState } from 'react';

// 현재 절을 고르는 기준선: 화면 높이의 30%. 이 선을 지난 절 중 마지막 절이 현재 절이다.
const READING_LINE = 0.3;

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
  // 이용자가 누르거나 주소로 들어와 고른 항목. 이용자가 직접 입력(휠·터치·키·포인터)하기 전까지
  // 스크롤 이벤트로 앞 항목에 되돌리지 않는다. 짧은 마지막 절도 기준선까지 올라오지 못하므로 이 고정이 필요하다.
  const pinned = useRef<string | null>(null);

  // 목차 항목을 누르면 그 항목을 바로 현재로 고정한다.
  const pin = (id: string) => {
    pinned.current = id;
    setActiveId(id);
  };

  // 900px 이상은 목차를 항상 펼친다(CSS 분기와 같은 기준).
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(min-width: 900px)');
    const sync = () => setWide(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  // 현재 절: 스크롤할 때는 기준선을 지난 마지막 절, 문서 맨 끝에서는 마지막 항목.
  // 고정(pinned)은 이용자 입력·주소 해시·뒤로 가기에서만 바뀐다. 스크롤과 창 크기 변경은 고정이 없을 때만 다시 고른다.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ids = items.map((item) => item.id);

    const pick = (): string => {
      const { scrollY, innerHeight } = window;
      const maxScroll = document.documentElement.scrollHeight - innerHeight;
      if (scrollY > 0 && scrollY >= maxScroll - 2) return ids[ids.length - 1];
      const line = innerHeight * READING_LINE;
      let picked = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) picked = id;
      }
      return picked;
    };

    let frame = 0;
    const schedule = () => {
      if (pinned.current !== null || frame !== 0) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (pinned.current === null) setActiveId(pick());
      });
    };
    // 이용자 입력이 오면 고정을 풀고, 이어지는 스크롤부터 기준선 규칙을 따른다.
    const release = () => {
      pinned.current = null;
    };
    // 주소의 #id는 해석하지 않고 목차 id와 그대로 비교한다. 목록에 있으면 고정하고, 없으면(깨진 값·뒤로 가기로 해시가 없어진 경우)
    // 고정을 풀고 현재 위치로 다시 고른다. 같은 항목을 다시 눌러 popstate만 오는 경우도 같은 규칙을 따른다.
    // 브라우저의 스크롤 복원은 다음 프레임에도 한 번 더 본다.
    const onHash = () => {
      const id = window.location.hash.slice(1);
      if (ids.includes(id)) {
        pin(id);
      } else {
        release();
        setActiveId(pick());
      }
      schedule();
    };
    // 목차에서 누른 항목은 고정이다. 클릭 이벤트 쪽에서 pin으로 처리한다.
    onHash();
    if (pinned.current === null) setActiveId(pick());

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('wheel', release, { passive: true });
    window.addEventListener('touchstart', release, { passive: true });
    window.addEventListener('pointerdown', release, { passive: true });
    window.addEventListener('keydown', release);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('wheel', release);
      window.removeEventListener('touchstart', release);
      window.removeEventListener('pointerdown', release);
      window.removeEventListener('keydown', release);
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
      window.cancelAnimationFrame(frame);
    };
    // pin은 ref와 state setter만 쓰므로 목록이 같으면 다시 묶을 필요가 없다.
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
                  onClick={(event) => {
                    // 새 탭·새 창(수정 키, 가운데 버튼)은 이 탭의 현재 항목을 바꾸지 않는다.
                    if (
                      event.button !== 0 ||
                      event.ctrlKey ||
                      event.metaKey ||
                      event.shiftKey ||
                      event.altKey
                    )
                      return;
                    pin(item.id);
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
