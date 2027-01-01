import { useState } from 'react';
import { Link } from 'react-router';

import type { Category, Usage } from '@/lib/document-hub/types';

import { usageText } from './copy';
import { HubDialog } from './parts';

interface PickerProps {
  categories: Category[];
  usage: Usage;
  categoryId: string;
}

// 세 칸일 때의 첫 칸. 링크라서 쓰는 중이면 나가기 전에 묻는 규칙이 그대로 걸린다.
export function CategoryNav(
  props: PickerProps & { pathOf: (id: string) => string; replace: boolean },
) {
  const { categories, usage, categoryId, pathOf, replace } = props;
  return (
    <nav aria-label="문서 카테고리" className="dh-categories">
      {[{ id: '', name: '전체', documentCount: usage.documentCount }, ...categories].map((item) => (
        <Link
          key={item.id}
          to={pathOf(item.id)}
          replace={replace}
          aria-current={categoryId === item.id ? 'true' : undefined}
        >
          {item.name} <span>{item.documentCount}</span>
        </Link>
      ))}
    </nav>
  );
}

// 좁은 화면에서는 현재 카테고리를 표시하고, 선택지는 필요할 때만 서랍에 연다.
export function CategoryDrawer({
  categories,
  usage,
  categoryId,
  onPick,
}: PickerProps & {
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const all = { id: '', name: '모든 카테고리', documentCount: usage.documentCount };
  const selected = categories.find((category) => category.id === categoryId) ?? all;

  return (
    <>
      <button
        className="dh-select dh-category-trigger"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span className="beta-sr-only">카테고리 고르기 · </span>
        {selected.name} {selected.documentCount}
        <span aria-hidden="true">⌄</span>
      </button>
      {open ? (
        <HubDialog
          titleId="dh-category-picker"
          title="카테고리 고르기"
          onClose={() => setOpen(false)}
          sheet
        >
          <ul className="dh-category-choices">
            {[all, ...categories].map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={item.id === selected.id ? 'true' : undefined}
                  data-first-focus={item.id === selected.id ? true : undefined}
                  onClick={() => {
                    setOpen(false);
                    onPick(item.id);
                  }}
                >
                  {item.name} {item.documentCount}
                </button>
              </li>
            ))}
          </ul>
          <button className="beta-btn beta-btn-second" type="button" onClick={() => setOpen(false)}>
            닫기
          </button>
        </HubDialog>
      ) : null}
    </>
  );
}

export function UsageLine(props: { usage: Usage; hasCategory: boolean; onManage: () => void }) {
  return (
    <div className="dh-usage">
      <p>
        저장 공간 <strong>{usageText(props.usage)}</strong>
      </p>
      <button type="button" className="dh-text-btn" onClick={props.onManage}>
        {props.hasCategory ? '카테고리 관리' : '카테고리 만들기'}
      </button>
    </div>
  );
}
