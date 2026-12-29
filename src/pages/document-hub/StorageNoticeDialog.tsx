import { BETA_ROUTE_PATHS } from '@/constants/routes';

import { HubDialog } from './parts';

interface StorageNoticeDialogProps {
  onConfirm: () => void;
  onClose: () => void;
}

// 글이나 카테고리 이름을 처음 저장하기 전에 보이는 안내(RPL-633). 확인하기 전에는 서버로 가지 않는다.
// 보관 기간처럼 확정되지 않은 값은 여기에 적지 않고 처리방침으로 잇는다.
export function StorageNoticeDialog({ onConfirm, onClose }: StorageNoticeDialogProps) {
  return (
    <HubDialog titleId="dh-storage-title" title="저장하기 전에 확인해 주세요" onClose={onClose}>
      <p>
        이전 안내에서는 도구에 보낸 내용을 따로 저장하지 않는다고 했어요. 문서 허브에서 저장한 글은
        Dev AI가 제목과 본문, 카테고리 이름을 보관해요.
      </p>
      <p>
        다른 사람의 정보와 건강 정보처럼 민감한 정보, 비밀번호나 주민등록번호는 적지 말아 주세요.
      </p>
      <p>
        <a className="dh-text-link" href={BETA_ROUTE_PATHS.privacy} target="_blank" rel="noopener">
          개인정보 처리방침 보기(새 탭)
        </a>
      </p>
      <div className="dh-actions">
        <button type="button" className="beta-btn beta-btn-second" onClick={onClose}>
          돌아가기
        </button>
        <button
          type="button"
          className="beta-btn beta-btn-primary"
          data-first-focus
          onClick={onConfirm}
        >
          확인하고 저장하기
        </button>
      </div>
    </HubDialog>
  );
}
