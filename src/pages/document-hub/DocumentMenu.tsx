import { useEffect, useRef, useState } from 'react';

interface DocumentMenuProps {
  onMove: () => void;
  onDownload: () => void;
  onDelete: () => void;
}

// 드물게 쓰는 일을 한곳에 접어 둔다. Esc나 바깥을 누르면 닫힌다.
export function DocumentMenu({ onMove, onDownload, onDelete }: DocumentMenuProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  function pick(work: () => void) {
    // 창이 닫힐 때 초점이 돌아올 자리를 먼저 잡는다. 누른 단추는 접히면서 사라진다.
    toggle.current?.focus();
    setOpen(false);
    work();
  }

  return (
    <div
      ref={root}
      className="dh-menu"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        setOpen(false);
        toggle.current?.focus();
      }}
    >
      <button
        ref={toggle}
        type="button"
        className="beta-btn dh-btn-quiet"
        aria-expanded={open}
        aria-controls="dh-menu"
        onClick={() => setOpen((value) => !value)}
      >
        관리
      </button>
      <ul id="dh-menu" hidden={!open}>
        <li>
          <button type="button" onClick={() => pick(onMove)}>
            이동
          </button>
        </li>
        <li>
          <button type="button" onClick={() => pick(onDownload)}>
            파일로 내려받기
          </button>
        </li>
        <li>
          <button type="button" className="dh-text-danger" onClick={() => pick(onDelete)}>
            삭제
          </button>
        </li>
      </ul>
    </div>
  );
}
