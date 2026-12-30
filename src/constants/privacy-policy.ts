// 개인정보 처리방침 화면 문구의 단일 원본(RPL-626). 화면(PrivacyPolicyPage)은 이 파일만 읽는다.
// 대괄호 숫자([130] 등)는 아직 확정하지 않은 기간이다. 값을 확정한 기록을 남긴 뒤 대괄호를 뺀다. 남아 있으면 초안 표시가 유지되고 가입이 열린 운영 빌드가 실패한다.
// 운영자가 채우는 값은 여기에 적지 않고 legal-owner-fields.ts 한 곳에서 가져온다.
import {
  hubEffectiveAt,
  hubPrivacyPublished,
  PRIVACY_HUB_LEGAL,
  type HubLegalRecord,
} from './document-hub-legal';
import {
  EMAIL_PRIVACY_EFFECTIVE_DATE,
  EMAIL_PRIVACY_NOTICE_DATE,
  isCalendarDate,
  LEGAL_BLANK_TEXT,
  legalFieldCell,
  legalFieldText,
  type LegalOwnerFieldKey,
  type LegalOwnerFields,
} from './legal-owner-fields';
import { SERVER_LOG_RETENTION } from './legal-periods';
import { ANALYTICS_NOTICE_TEXT } from './public-notice';
import { PUBLISHED_COPY, type CopyTable } from './document-hub-copy';
import type { LegalBlock, LegalDocument } from './legal-document';

// 탈퇴한 계정의 번호와 이용 중단 표시를 지우는 기한. 인증 계약의 상한과 같아야 한다.
const WITHDRAWN_MARK_PERIOD = '100일';
const WITHDRAWN_MARK_EXCEPTION =
  '연결 종료가 끝나지 않았거나 백업을 복원한 경우에는 더 걸릴 수 있으며, 끝나는 대로 지웁니다.';
// 문의 메일은 운영자가 직접 지운다. 메일함과 휴지통에서 모두 지우는 기한이다.
const INQUIRY_MAIL_PERIOD = '60일';

// 스위치가 꺼진 기본 문서. 후보 문구와 행은 document-hub-candidates.ts가 따로 만든다.
export interface PolicyExtras {
  // 1절 표의 '도구 사용' 다음에 더하는 줄.
  infoRows: string[][];
  retentionRows: string[][];
  deleteItems: string[];
  // 1.2의 머리말. 넣으면 시행일, 변경 안내일, 버전, 변경 안내를 모두 이 값으로 쓴다. 없으면 1.0 또는 1.1 규칙 그대로다.
  head?: { version: string; effectiveDate: string; noticeDate: string; intro: LegalBlock[] };
}

const NO_EXTRAS: PolicyExtras = { infoRows: [], retentionRows: [], deleteItems: [] };

// 이메일로만 가입하는 문구(아이디 설명)를 쓸지 정한다. 처리방침 화면은 시행일이 정해졌는지로 정하고, 가입 스위치와는 무관하다(RPL-673).
// 꺼진 기본 문서의 문구는 이 값과 상관없이 지금 그대로다(__fixtures__/legal-hub-off.json이 고정한다).
export interface PolicyOptions {
  emailOnly?: boolean;
}

// 처리방침 버전. 시행일이 정해진 문서는 1.1이고, 1.0 전체 내용을 화면 맨 아래에 접어 함께 보여 준다.
// 1.1 화면은 시행일 전에 예고로 게시할 수 있다. 실제로 적용되는 버전은 appliedPrivacyVersion이 정한다.
export const PRIVACY_VERSION_BEFORE_EMAIL = '1.0';
export const PRIVACY_VERSION_EMAIL = '1.1';
export const PRIVACY_VERSION_HUB = '1.2';

// 1.1에서 바뀐 점. 표준 지침(제21조)에 따라 변경 전·후를 나란히 적는다(RPL-673).
// 두 문장은 아래 문안 상수와 같은 값이다. 시험이 실제 문안과 같은지 확인한다.
const ID_BEFORE_TEXT = '아이디';
const ID_AFTER_TEXT =
  '아이디(직접 정한 아이디. 이메일로 가입하면 서버가 만든 내부 아이디이며 화면에 보이지 않습니다)';
const EMAIL_CHANGE_NOTE = `1.1에서 바뀐 점: 아이디 설명. 변경 전(1.0): ${ID_BEFORE_TEXT}. 변경 후(1.1): ${ID_AFTER_TEXT}.`;
// 시행일이 아직 오지 않았을 때도 읽는 사람이 알 수 있게 고정 문장으로 적는다. 날짜 비교로 바뀌지 않는다.
const EMAIL_PENDING_NOTE = '시행일 전까지는 이 화면 맨 아래의 1.0이 적용됩니다.';

// 1.1 처리방침을 보여 줄지 정한다. 시행일이 빈칸이 아니고 달력 날짜일 때만 참이다(앞뒤 빈칸도 거부). 가입 스위치와는 무관하다.
// 예고 기간에도 참이다. 가입 요청이 보내는 버전은 appliedPrivacyVersion을 쓴다.
export function emailPrivacyPublished(date: string | null = EMAIL_PRIVACY_EFFECTIVE_DATE): boolean {
  return date !== null && isCalendarDate(date);
}

// 한국 시간(Asia/Seoul) 오늘 날짜를 YYYY-MM-DD로 돌려준다(RPL-673).
export function koreaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

// 지금 적용 중인 처리방침 버전(RPL-673). 시행일이 한국 시간 오늘 이전 또는 당일이면 1.1, 없거나 미래면 1.0이다.
// 1.2는 처리방침 1.2 기록(PRIVACY_HUB_LEGAL)이 게시 조건을 채우고 그 시행일이 됐을 때만 적용한다(RPL-633). 처리방침 화면과 같은 판정(hubPrivacyPublished)을 쓴다.
// 예고 기간의 1.1 화면도 1.0을 보낸다. 서버 버전이 1.0인 동안 1.1을 보내면 가입이 409로 막히기 때문이다.
// 가입 화면은 연 순간 한 번만 이 값을 정하고, 전송할 때 다시 계산하지 않는다(usePrivacyVersionAtOpen).
export function appliedPrivacyVersion(
  date: string | null = EMAIL_PRIVACY_EFFECTIVE_DATE,
  now: Date = new Date(),
  hub: HubLegalRecord = PRIVACY_HUB_LEGAL,
): string {
  if (hubPrivacyPublished(hub) && (hubEffectiveAt(hub) ?? Infinity) <= now.getTime())
    return PRIVACY_VERSION_HUB;
  return emailPrivacyPublished(date) && date !== null && date <= koreaToday(now)
    ? PRIVACY_VERSION_EMAIL
    : PRIVACY_VERSION_BEFORE_EMAIL;
}

const ACCOUNT_INFO =
  '아이디, 이메일, 비밀번호(원래 값은 저장하지 않음), 계정 번호, 가입 시각, 만 14세 확인과 약관 동의 기록(시각, 보여 준 약관과 안내의 버전), 계정 상태와 변경 이력';
// 괄호는 "내부 아이디"에만 걸린다. 이메일로 가입하면 서버가 아이디를 만들어 저장하고, 그 값은 화면에 보이지 않는다.
const ACCOUNT_INFO_EMAIL_ONLY = `${ID_AFTER_TEXT}, 이메일, 비밀번호(원래 값은 저장하지 않음), 계정 번호, 가입 시각, 만 14세 확인과 약관 동의 기록(시각, 보여 준 약관과 안내의 버전), 계정 상태와 변경 이력`;

export function buildPrivacyPolicy(
  fields: LegalOwnerFields,
  options: PolicyOptions = {},
): LegalDocument {
  return buildPrivacyPolicyWith(fields, PUBLISHED_COPY, NO_EXTRAS, options);
}

export function buildPrivacyPolicyWith(
  fields: LegalOwnerFields,
  copy: CopyTable,
  extras: PolicyExtras,
  options: PolicyOptions = {},
): LegalDocument {
  const text = (key: LegalOwnerFieldKey) => legalFieldText(fields, key);
  const emailOnly = options.emailOnly === true;
  // 켠 문서의 시행일은 약관 시행일과 따로 둔다. 정하지 않았으면 확인 중으로 나오고, 빌드 검사가 막는다.
  const effective = emailOnly
    ? (EMAIL_PRIVACY_EFFECTIVE_DATE ?? LEGAL_BLANK_TEXT)
    : text('effectiveDate');
  const version = emailOnly ? PRIVACY_VERSION_EMAIL : PRIVACY_VERSION_BEFORE_EMAIL;
  // 1.1에는 변경 안내일을 시행일 옆에 둔다(시행 전후 모두 보인다). 1.0 문서는 이 줄을 바꾸지 않는다.
  const { head } = extras;
  const meta = head
    ? `시행일: ${head.effectiveDate} · 변경 안내일: ${head.noticeDate} · 버전 ${head.version}`
    : emailOnly
      ? `시행일: ${effective} · 변경 안내일: ${EMAIL_PRIVACY_NOTICE_DATE} · 버전 ${version}`
      : `시행일: ${effective} · 버전 ${version}`;
  return {
    title: '개인정보 처리방침',
    meta,
    intro: [
      ...(head?.intro ?? []),
      ...(emailOnly && !head
        ? [
            { kind: 'text' as const, text: EMAIL_CHANGE_NOTE },
            { kind: 'text' as const, text: EMAIL_PENDING_NOTE },
          ]
        : []),
      {
        kind: 'text',
        text: 'Ranikun Labs(개인 운영)가 제공하는 Dev AI 무료 Open Beta에 적용합니다. 이 문서는 개인정보를 어떻게 처리하는지 알리는 안내이며, 이 문서로 동의를 받지 않습니다.',
      },
    ],
    sections: [
      {
        title: '1. 처리하는 정보와 목적',
        blocks: [
          {
            kind: 'text',
            text: '아래 목적에 필요한 최소한의 정보만 처리합니다.',
          },
          {
            kind: 'table',
            head: ['언제', '정보', '목적', '근거(개인정보 보호법)'],
            rows: [
              [
                '가입·이용',
                options.emailOnly ? ACCOUNT_INFO_EMAIL_ONLY : ACCOUNT_INFO,
                '계정 만들기, 본인 확인, 이용 가능 여부 확인',
                '계약의 체결·이행(제15조 제1항 제4호)',
              ],
              [
                'Google로 가입·로그인하는 경우',
                'Google 계정의 이메일과 계정 식별값, 로그인 방법과 시각. Google로 가입한 경우에는 아이디와 비밀번호를 받지 않습니다.',
                '계정 만들기, 같은 이용자인지 확인, 로그인',
                '위와 같음',
              ],
              [
                '이메일 인증·비밀번호 재설정',
                '인증번호와 재설정 코드(원래 값은 저장하지 않음), 시도·발송 횟수, 인증·재설정 시각',
                '이메일 확인, 비밀번호 변경, 무작위 입력과 반복 발송 방지',
                '위와 같음',
              ],
              [
                '인증·안내 메일 발송 실패',
                '반송되거나 스팸으로 신고된 이메일 주소와 그 이유, 시각',
                '받을 수 없거나 받기를 원하지 않는 주소로 다시 보내지 않기',
                '정당한 이익(제15조 제1항 제6호)',
              ],
              [
                '로그인',
                '로그인 유지 정보, 실패 횟수, 로그인 기록',
                '로그인 유지, 계정 보호',
                '위와 같음',
              ],
              [
                '외부 AI 연결',
                '계정 번호, 연결한 앱, 허용한 범위와 시각, 연결 정보, 연결 화면을 진행한 기록과 연결 해제 요청 기록. Google로 로그인했다면 이메일로 보낸 연결 확인 코드(원래 값은 저장하지 않음)와 시도·발송 횟수',
                '이용자가 요청한 연결 제공',
                '위와 같음',
              ],
              ['도구 사용', copy.toolInfo, copy.toolPurpose, '계약의 이행(제15조 제1항 제4호)'],
              ...extras.infoRows,
              [
                '서버 요청',
                '접속 IP, 브라우저 정보, 요청 경로, 이전 페이지 주소, 시각, 처리 결과, 계정 번호나 이를 바꾼 값, 접속 IP를 바꾼 값과 요청 횟수',
                '장애 확인, 과도한 요청 방지, 서비스 보호',
                '정당한 이익(제15조 제1항 제6호)',
              ],
              [
                '운영자의 접근과 권한 변경',
                '운영자가 데이터 저장소에 접근한 시각과 작업, 대상 계정을 나타내는 값(계정 번호, 아이디, 이메일을 바꾼 값, Google 계정 식별값), 운영자의 권한 변경 내용',
                '운영자의 접근 통제, 기록의 위변조 확인',
                '법령상 의무(제15조 제1항 제2호, 제29조)',
              ],
              [
                '문의·권리 행사',
                '이메일 주소, 문의 내용, 보낸 답장, 처리 결과',
                '답변, 본인 확인, 요청 처리',
                '계약의 이행(제4호), 법령상 의무(제2호)',
              ],
            ],
          },
          {
            kind: 'list',
            items: [
              '가입할 때 이름, 생년월일, 전화번호를 입력받지 않습니다.',
              'Google로 로그인할 때 Google이 이름과 사진을 함께 보낼 수 있지만 저장하지 않습니다.',
              copy.toolBullet,
              '주민등록번호, 비밀번호, 건강 정보 같은 민감한 내용은 도구 입력이나 문의에 넣지 말아 주세요.',
              '운영자는 광고나 AI 학습에 쓰지 않습니다.',
            ],
          },
        ],
      },
      {
        title: '2. 보관 기간',
        blocks: [
          {
            kind: 'table',
            head: ['정보', '기간'],
            rows: [
              [
                '계정 정보(Google 계정 식별값 포함), 확인·동의 기록, 변경 이력, 로그인 기록',
                '탈퇴하거나 삭제를 요청할 때까지',
              ],
              [
                '이메일 인증을 마치지 않은 가입 정보',
                '자동으로 삭제되지 않습니다. 삭제를 요청하면 지웁니다. 처리 기록의 계정 번호는 지운 뒤 최대 40일 더 남습니다.',
              ],
              [
                '연결 화면을 진행한 기록과 연결 해제 요청 기록',
                `자동으로 삭제되지 않습니다. 계정과 연결된 기록은 탈퇴 처리일부터 ${WITHDRAWN_MARK_PERIOD} 안에 지웁니다. ${WITHDRAWN_MARK_EXCEPTION}`,
              ],
              [
                'Google 가입 확인을 마치지 않은 이메일과 계정 식별값',
                '확인 화면이 열린 때부터 10분 뒤에는 쓸 수 없고, 이후 자동으로 삭제됩니다.',
              ],
              [
                '인증번호·재설정 코드·연결 확인 코드, 시도·발송·요청 횟수(이메일이나 접속 IP를 바꾼 값 포함)',
                '사용 기한이나 제한 시간이 끝나면 쓸 수 없고, 만들어진 날(횟수는 마지막 시도일)부터 최대 약 2일 뒤 자동 삭제 대상이 됩니다. 실제로 지워지기까지 며칠 더 걸릴 수 있습니다.',
              ],
              [
                '반송되거나 스팸으로 신고된 이메일 주소',
                '메일 발송 서비스의 수신 거부 목록에 남으며 자동으로 삭제되지 않습니다. 탈퇴를 처리하거나 삭제 요청을 받으면 이 목록도 확인해 지웁니다.',
              ],
              ['로그인 유지 정보', '로그인한 날부터 최대 약 90일'],
              [
                '외부 AI를 연결할 때 만든 로그인 정보',
                '로그인한 때부터 최대 8시간 뒤에는 쓸 수 없고, 이후 자동으로 삭제됩니다.',
              ],
              ['외부 AI 연결 정보와 허용 기록', '마지막으로 허용한 날부터 최대 약 90일'],
              [
                '탈퇴한 계정의 번호와 이용 중단 표시',
                `탈퇴 처리일부터 ${WITHDRAWN_MARK_PERIOD} 안에 지웁니다. ${WITHDRAWN_MARK_EXCEPTION} 백업을 복원했을 때 다시 지우기 위한 처리 기록의 계정 번호는 마지막 삭제 뒤 최대 40일 더 남습니다.`,
              ],
              ['접속 IP와 브라우저 정보가 담긴 서버 기록', `최대 ${SERVER_LOG_RETENTION}`],
              [
                '운영자가 데이터 저장소에 접근한 기록',
                '접근한 날부터 400일. 개인정보의 안전성 확보조치 기준 제8조에 따라 1년 이상 보관해야 합니다.',
              ],
              [
                '운영자의 권한 변경 기록',
                '변경한 날부터 1,100일. 개인정보의 안전성 확보조치 기준 제5조에 따라 3년 이상 보관해야 합니다.',
              ],
              [
                '문의 메일과 보낸 답장',
                `답변과 이의 처리가 끝난 날부터 최대 ${INQUIRY_MAIL_PERIOD} 안에 메일함과 휴지통에서 지웁니다. Google의 저장 시스템에서 없어지기까지는 보통 약 2개월, 백업은 최대 6개월이 더 걸릴 수 있다고 Google이 안내합니다.`,
              ],
              ...extras.retentionRows,
              ['백업', '각 정보를 지운 날부터 최대 35일'],
            ],
          },
          {
            kind: 'text',
            text: `탈퇴해도 모든 정보가 ${WITHDRAWN_MARK_PERIOD} 안에 지워지는 것은 아닙니다. 운영자의 접근·권한 변경 기록, 문의 메일, 백업처럼 위 표에 기간을 따로 적은 정보는 그 기간을 따릅니다.`,
          },
          {
            kind: 'text',
            text: '기간이 끝난 정보가 실제로 지워지기까지 며칠 더 걸릴 수 있습니다. 만료된 로그인·연결 정보는 지워지기 전이라도 쓸 수 없습니다.',
          },
        ],
      },
      {
        title: '3. 삭제 방법',
        blocks: [
          {
            kind: 'list',
            items: [
              '지금은 화면에서 직접 탈퇴하거나 삭제할 수 없습니다. support@ranikunlabs.com으로 요청해 주세요.',
              '가입한 이메일로 본인인지 확인한 뒤 지체 없이 처리합니다.',
              '탈퇴가 처리되면 새로 로그인하거나 외부 AI 연결을 쓸 수 없습니다. 이미 열려 있던 웹 화면의 로그인 정보는 최대 약 30분 뒤 만료됩니다.',
              `이메일, 아이디, 비밀번호 정보 같은 가입 정보는 탈퇴를 처리할 때 먼저 지웁니다. ${WITHDRAWN_MARK_PERIOD}은 계정 번호와 이용 중단 표시, 연결 기록에만 적용합니다.`,
              `외부 AI 연결 정보와 허용 기록은 2절의 기간이 끝나면 자동으로 지워집니다. 계정 번호와 이용 중단 표시는 탈퇴 처리일부터 ${WITHDRAWN_MARK_PERIOD} 안에 지웁니다. ${WITHDRAWN_MARK_EXCEPTION} 백업을 복원했을 때 다시 지우기 위한 처리 기록의 계정 번호는 마지막 삭제 뒤 최대 40일 더 남습니다.`,
              '운영자가 데이터 저장소에 접근한 기록에 남은 계정 번호, 아이디, 이메일을 바꾼 값, Google 계정 식별값은 탈퇴해도 먼저 지우지 않고, 접근한 날부터 400일이 지나면 지웁니다.',
              ...extras.deleteItems,
              '운영 중인 저장소에서는 복구할 수 없게 지웁니다. 백업에 남은 정보는 복원 목적 외에는 쓰지 않으며 기간이 지나면 없어집니다.',
            ],
          },
        ],
      },
      {
        title: '4. 처리를 맡긴 업체',
        blocks: [
          {
            kind: 'table',
            head: ['업체', '맡긴 일', '다루는 정보'],
            rows: [
              [text('awsContractEntity'), '서버·저장소 운영, 인증 메일 발송', copy.ownerAwsInfo],
              [
                text('cloudflareContractName'),
                '웹 화면 제공과 보호, 문의 메일 전달',
                '접속 IP, 브라우저 정보, 요청 주소, 문의 메일',
              ],
            ],
          },
          {
            kind: 'text',
            text: copy.awsSeoul,
          },
          {
            kind: 'text',
            text: '이 업체들이 일을 다시 맡긴 업체는 aws.amazon.com/compliance/sub-processors 와 cloudflare.com/gdpr/subprocessors/cloudflare-services 에서 볼 수 있습니다.',
          },
          {
            // 메일 서비스의 종류를 바꾸면 이 문장과 5절의 표를 함께 고친다.
            kind: 'text',
            text: `support@ranikunlabs.com으로 온 메일은 Cloudflare가 전달하고, 보낸 답장과 함께 ${text('mailboxProvider')}에 보관합니다. 유료 업무용 서비스가 아닌 무료 Gmail이어서 개인정보 처리를 맡기는 별도 계약은 없으며, Google의 이용약관과 개인정보처리방침이 적용됩니다. Google은 메일 서비스 제공, 스팸·악용 방지, 맞춤 기능 제공을 위해 메일 내용을 자동으로 처리할 수 있습니다.`,
          },
        ],
      },
      {
        title: '5. 국외에서 처리될 수 있는 정보',
        blocks: [
          {
            kind: 'table',
            head: ['항목', 'Cloudflare', '문의 메일함(Gmail)'],
            rows: [
              [
                '정보',
                '접속 IP, 브라우저 정보, 요청 주소, 문의 메일',
                '이메일 주소, 문의 내용, 보낸 답장',
              ],
              [
                '국가',
                legalFieldCell(
                  fields,
                  'cloudflareCountries',
                  `미국, 유럽경제지역. 접속 위치에 따라 다른 나라의 서버를 거칠 수 있음 (국가 목록 ${LEGAL_BLANK_TEXT})`,
                ),
                `${text('mailboxCountry')}`,
              ],
              [
                '시기와 방법',
                '웹에 접속하거나 메일을 보낼 때 네트워크로 전송',
                '메일을 보낼 때 네트워크로 전송',
              ],
              ['받는 곳', text('cloudflareRecipient'), `${text('mailboxRecipient')}`],
              [
                '목적과 기간',
                legalFieldCell(
                  fields,
                  'cloudflareRetention',
                  `웹 제공·보호, 메일 전달. (보관 기간 ${LEGAL_BLANK_TEXT})`,
                ),
                `문의 메일과 보낸 답장의 보관과 처리. 답변과 이의 처리가 끝난 날부터 최대 ${INQUIRY_MAIL_PERIOD} 안에 지우며, Google의 시스템에서 없어지는 때는 2절과 같습니다.`,
              ],
              ['근거', text('cloudflareTransferBasis'), `${text('mailboxTransferBasis')}`],
              [
                '거부 방법과 영향',
                '웹 접속을 중단할 수 있습니다. 이 경우 웹에서 가입하거나 이용할 수 없습니다.',
                '문의 메일을 보내지 않을 수 있습니다. 이 경우 메일로 답변받을 수 없습니다.',
              ],
            ],
          },
        ],
      },
      {
        title: '6. 외부 AI 연결과 제공',
        blocks: [
          {
            kind: 'list',
            items: [
              '개인정보를 팔거나 광고를 위해 제공하지 않습니다.',
              copy.aiDelivery,
              'Google로 로그인하면 Google 화면으로 이동합니다. Google이 처리하는 정보에는 Google의 정책이 적용됩니다.',
              '외부 AI가 이미 받은 정보는 운영자가 직접 지울 수 없습니다. 그 회사에 요청해 주세요.',
              '법령에 따른 요구가 있으면 근거와 범위를 확인하고 필요한 정보만 제공합니다.',
            ],
          },
        ],
      },
      {
        title: '7. 이용자의 권리',
        blocks: [
          {
            kind: 'list',
            items: [
              '열람, 정정, 삭제, 처리 정지를 support@ranikunlabs.com으로 요청할 수 있습니다. 법정대리인이나 위임을 받은 사람도 요청할 수 있습니다.',
              '요청받은 날부터 10일 안에 결과를 알립니다. 들어줄 수 없으면 같은 기간 안에 이유와 이의제기 방법을 알립니다.',
              '개인정보침해신고센터(118)나 개인정보분쟁조정위원회(1833-6972)에 상담할 수 있습니다.',
            ],
          },
        ],
      },
      {
        title: '8. 만 14세 미만',
        blocks: [
          {
            kind: 'text',
            text: '만 14세 미만의 가입을 받지 않습니다. 가입 사실을 알게 되면 지체 없이 이용을 중단하고 3절에 따라 정보를 삭제합니다.',
          },
        ],
      },
      {
        title: '9. 쿠키와 브라우저 저장소',
        blocks: [
          {
            kind: 'text',
            text: '로그인 유지와 연결 확인에 필요한 쿠키를 쓰고, 언어 설정과 진행 상태를 브라우저에 저장합니다. 브라우저 설정에서 막거나 지울 수 있지만, 필수 쿠키를 막으면 로그인이나 연결이 되지 않을 수 있습니다.',
          },
          ...(ANALYTICS_NOTICE_TEXT === null
            ? []
            : [{ kind: 'text' as const, text: ANALYTICS_NOTICE_TEXT }]),
        ],
      },
      {
        title: '10. 보호 조치',
        blocks: [
          {
            kind: 'text',
            text: '비밀번호, 인증번호, 재설정 코드, 연결 확인 코드는 원래 값으로 저장하지 않습니다. 브라우저와 서비스 사이의 통신과 계정 정보 저장소를 암호화합니다.',
          },
        ],
      },
      {
        title: '11. 개인정보 보호책임자',
        blocks: [
          { kind: 'text', text: 'Ranikun Labs 개인정보 보호 담당 · support@ranikunlabs.com' },
          {
            kind: 'text',
            text: '열람 청구를 포함한 개인정보 요청, 계정 문의, 그 밖의 고객 문의를 모두 이 주소로 받습니다. 이 주소로 보낸 메일은 미국을 비롯한 국외의 Google 서버에 보관될 수 있습니다. 자세한 내용은 5절에 있습니다.',
          },
        ],
      },
      {
        title: '12. 변경 안내',
        blocks: [
          {
            kind: 'text',
            text: '내용이 바뀌면 시행 전에 이 화면에서 바뀌는 내용과 시행일을 알리고, 이전 내용을 확인할 수 있게 합니다.',
          },
        ],
      },
    ],
  };
}
