import {
  AGE_CONFIRM_ITEM,
  AGE_CONFIRM_PURPOSE,
  APPLY_FIELDS,
  COLLECTED_USAGE_TEXT,
  MAIL_PURPOSE_TEXT,
  MARKETING_USE_TEXT,
  PRIVACY_NOTICE,
} from '@/constants/public-notice';

// 개인정보 처리방침 페이지. 초안 표시는 확정 전까지 유지한다. 정적 출력(prerender)에 넣지 않고 SPA 라우트로만 연다.
// 공개 화면에는 확정되고 구현과 일치하는 항목만 둔다. 미확정 항목은 constants/privacy-open-items.ts 내부 목록에서 관리한다.
// 수집 항목·이용 목적·보관 기간·연락처는 공개 고지와 같은 상수에서 가져온다.

const OPERATOR = 'Ranikun Labs(개인 운영)';

const COLLECTED_ITEMS = APPLY_FIELDS.map(
  (field) => `${field.label}(${field.required ? '필수' : '선택'})`,
).join(', ');

// 발신 전용 주소(Owner 결정 유지). 회신과 문의는 PRIVACY_NOTICE 상수(support)로 받는다.
const MAIL_SENDER = 'invite@notify.ranikunlabs.com';

const LEGAL_BASES = [
  '신청 정보(이메일·이름·소개)와 연령 자기확인 여부·확인 시각: 수집·이용 동의',
  '가입 후 서비스 제공: 계약 이행',
];

const DRAFT_SECTIONS = [
  '수집 항목',
  '이용 목적',
  '보관·삭제',
  '제3자 제공',
  '이용자 권리',
  '문의',
] as const;

export function PrivacyPolicyPage() {
  return (
    <div className="beta-section">
      <section aria-labelledby="privacy-title" className="beta-panel">
        <p className="beta-state" role="status">
          <strong>초안 — 확정 전 정책이 아니에요</strong>이 페이지는 개인정보 처리방침 초안이에요.
          내용은 확정 전이에요.
        </p>
        <span className="beta-pill">초안</span>
        <h1 id="privacy-title" className="beta-h2">
          개인정보 처리방침
        </h1>
        <dl className="beta-kv">
          <dt>운영 주체</dt>
          <dd>{OPERATOR}</dd>
        </dl>
        {DRAFT_SECTIONS.map((title, index) => (
          <section key={title} aria-labelledby={`privacy-section-${index}`}>
            <h2 id={`privacy-section-${index}`} className="beta-h3">
              {title}
            </h2>
            {title === '수집 항목' ? (
              <dl className="beta-kv">
                <dt>수집 항목</dt>
                <dd>
                  {COLLECTED_ITEMS}, {AGE_CONFIRM_ITEM}
                </dd>
                <dt>자기확인 목적</dt>
                <dd>{AGE_CONFIRM_PURPOSE}</dd>
                <dt>연령</dt>
                <dd>
                  만 14세 미만은 신청할 수 없어요. 신청할 때 만 14세 이상임을 스스로 확인하는 항목에
                  표시해야 해요. 운영 방침: 연령 미충족을 알게 되면 신청을 거절해요. 검증 전 절차:
                  그 신청 정보는 삭제할 예정이에요(운영 절차 준비 중).
                </dd>
              </dl>
            ) : null}
            {title === '이용 목적' ? (
              <dl className="beta-kv">
                <dt>이용 목적</dt>
                <dd>{COLLECTED_USAGE_TEXT}</dd>
                <dt>마케팅</dt>
                <dd>{MARKETING_USE_TEXT}</dd>
                <dt>메일 발송</dt>
                <dd>
                  {MAIL_PURPOSE_TEXT} 발신 주소는 {MAIL_SENDER}이고, 회신과 문의는{' '}
                  {PRIVACY_NOTICE.generalContactChannel ?? '문의 채널 준비 중'}으로 받아요.
                </dd>
                <dt>법적 근거</dt>
                <dd>
                  <ul>
                    {LEGAL_BASES.map((basis) => (
                      <li key={basis}>{basis}</li>
                    ))}
                  </ul>
                </dd>
              </dl>
            ) : null}
            {title === '보관·삭제' ? (
              <dl className="beta-kv">
                {/* 보관 문구는 고지(PublicNotice)와 같은 상수를 쓴다. 문구를 여기서 따로 적지 않는다. */}
                <dt>처리 전 신청</dt>
                <dd>{PRIVACY_NOTICE.retentionRules[0]}</dd>
                <dt>거절·미가입 신청</dt>
                <dd>{PRIVACY_NOTICE.retentionRules[1]}</dd>
                <dt>가입 완료 신청 기록</dt>
                <dd>{PRIVACY_NOTICE.retentionRules[2]}</dd>
                <dt>삭제 요청</dt>
                <dd>{PRIVACY_NOTICE.deletionProcessingText}</dd>
                <dt>백업</dt>
                <dd>
                  운영 방침: 백업 보관 기간은 최대 35일이에요. 검증 전 절차: 백업은 순차 삭제할
                  예정이고, 백업을 복원하면 이미 삭제한 개인정보를 다시 삭제한 뒤에만 서비스에
                  연결할 예정이에요(운영 절차 준비 중).
                </dd>
                <dt>가입 후 계정 정보</dt>
                <dd>기존 계정 정책을 따라요.</dd>
              </dl>
            ) : null}
            {title === '제3자 제공' ? (
              <dl className="beta-kv">
                <dt>초대 메일 수신 주소</dt>
                <dd>
                  초대 메일을 보내려면 수신 주소를 AWS SES에 등록하고 검증해요. 베타가 끝나거나
                  탈퇴하면 이 등록을 삭제할 예정이에요(운영 절차 준비 중). 모든 신청자에게 자동으로
                  초대가 가는 것은 아니에요.
                </dd>
              </dl>
            ) : null}
            {title === '이용자 권리' ? (
              <dl className="beta-kv">
                <dt>동의 거부</dt>
                <dd>동의를 거부할 수 있어요. 다만 필수 동의를 하지 않으면 신청할 수 없어요.</dd>
                <dt>요청 연락처</dt>
                <dd>{PRIVACY_NOTICE.deletionRequestChannel ?? '문의 채널 준비 중'}</dd>
              </dl>
            ) : null}
            {title === '문의' ? (
              <dl className="beta-kv">
                {/* 법령 원문 미확인: 개인정보 보호법 제30조 제1항·시행령 제31조 확인을 시도했으나 조문 본문을 읽지 못했다. 성명 대신 부서 명칭과 연락처만 쓴다. */}
                <dt>개인정보 보호 담당</dt>
                <dd>Ranikun Labs(개인 운영) 개인정보 보호 담당</dd>
                <dt>일반 문의</dt>
                <dd>{PRIVACY_NOTICE.generalContactChannel ?? '문의 채널 준비 중'}</dd>
              </dl>
            ) : null}
          </section>
        ))}
      </section>
    </div>
  );
}
