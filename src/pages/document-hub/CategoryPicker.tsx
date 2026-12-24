import { Link } from 'react-router';

import type { Category, Usage } from '@/lib/document-hub/types';

import { usageText } from './copy';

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

// 한 칸, 두 칸일 때 찾기 아래에 접힌 모양.
export function CategorySelect(props: PickerProps & { onPick: (id: string) => void }) {
  const { categories, usage, categoryId, onPick } = props;
  return (
    <select
      className="dh-select"
      aria-label="카테고리 고르기"
      value={categoryId}
      onChange={(event) => onPick(event.target.value)}
    >
      <option value="">모든 카테고리 {usage.documentCount}</option>
      {categories.map((category) => (
        <option key={category.id} value={category.id}>
          {category.name} {category.documentCount}
        </option>
      ))}
    </select>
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
