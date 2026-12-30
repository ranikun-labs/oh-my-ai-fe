// 개인정보 처리방침 1.2(RPL-633). 1.1에 문서 허브(글 저장) 안내를 더한 판이다.
// 게시는 법률 확인 기록(document-hub-legal.ts)으로만 정하고 허브가 열렸는지와 무관하다. 기록이 확정되기 전에는 결과물에 들어가지 않는다.
// 법률 확인이 끝나지 않은 사실은 [확인 중]으로 둔다. {백업} 같은 자리는 법률 기록의 기간으로 채운다.
import { PUBLISHED_COPY, type CopyKey } from './document-hub-copy';
import {
  HUB_LEGAL_BLANK,
  hubEffectiveLabel,
  PRIVACY_HUB_LEGAL,
  legalPeriodText,
  type HubLegalRecord,
} from './document-hub-legal';
import type { LegalDocument } from './legal-document';
import type { LegalOwnerFields } from './legal-owner-fields';
import { buildPrivacyPolicyWith, PRIVACY_VERSION_HUB } from './privacy-policy';

export const HUB_PRIVACY_COPY = {
  toolPurpose: '요청한 결과 제공(글 저장을 요청한 경우가 아니면 따로 저장하지 않음)',
  toolBullet:
    '글 기능으로 저장하는 제목, 본문, 카테고리, 만든 시각과 고친 시각, 저장한 곳(웹 또는 AI 연결)은 이용자가 지우거나 탈퇴할 때까지 보관합니다. 그 밖의 도구 입력과 결과는 처리한 뒤 따로 저장하지 않습니다. 문서 제목과 본문은 서비스 기록에 남기지 않도록 설계했습니다. 문서에 비밀번호나 주민등록번호, 건강 정보처럼 민감한 정보와 다른 사람의 개인정보를 적지 마세요.',
  ownerAwsInfo:
    '계정·로그인·연결 정보, 도구 요청, 글(제목·본문·카테고리·만든 시각과 고친 시각·저장한 곳), 서버 기록, 인증 메일',
  awsSeoul:
    '계정·로그인·연결 정보는 AWS 서울 지역에 저장하고, 인증 메일도 서울 지역에서 보냅니다. 글도 AWS 서울 지역의 저장소에 저장합니다.',
  aiDelivery:
    '이용자가 AI 앱에 Dev AI를 연결하면, 이용자가 요청한 도구의 결과가 그 앱의 회사로 전달됩니다. 저장된 글은 AI 앱의 글 기능이 열린 뒤부터, 이용자가 AI 앱 연결에서 문서 권한을 따로 허용한 때에만 그 AI가 찾아 읽거나 새로 만들 수 있습니다. 허용하지 않으면 저장된 글은 AI 앱에 전달되지 않습니다. AI로는 글을 고치거나 지울 수 없습니다. AI가 읽은 내용은 그 회사에 전달되며, 그 뒤의 처리와 보관 기간에는 그 회사의 정책이 적용됩니다. 운영자는 그 회사가 받은 내용을 지울 수 없습니다. 개인 요금제에서는 연결한 앱에서 가져온 내용이 그 회사의 모델 개선(학습)에 쓰일 수 있고, 이용자가 각 서비스 설정에서 끌 수 있습니다. 피드백으로 보낸 대화는 끈 뒤에도 쓰일 수 있습니다. ChatGPT 개인 계정은 기본값이 켜져 있습니다. Claude를 운영하는 Anthropic과 ChatGPT를 운영하는 OpenAI는 모두 미국을 포함한 해외에서 처리합니다. 자세한 내용은 연결한 앱을 운영하는 회사의 개인정보처리방침을 보세요: Anthropic https://www.anthropic.com/legal/privacy , OpenAI https://openai.com/policies/privacy-policy',
} as const satisfies Partial<Record<CopyKey, string>>;

// 1절 표에 더하는 줄: 언제, 정보, 목적, 근거. 근거는 법률 확인 전이다.
const INFO_ROW: string[] = [
  '글 저장(문서 허브)',
  '글 제목, 본문(Markdown 원문), 카테고리 이름, 만든 시각과 고친 시각, 글을 만든 곳(웹 또는 AI 연결)',
  '이용자가 웹에서 글을 쓰고 관리할 수 있게 함. AI 앱의 글 기능이 열린 뒤에는, 이용자가 AI 앱 연결에서 문서 권한을 따로 허용한 때에만 그 AI가 글을 찾아 읽거나 새로 만들 수 있게 함',
  '계약의 이행',
];

const RETENTION_ROWS: string[][] = [
  [
    '글(제목, 본문), 카테고리, 글 사용량, 만든 시각과 고친 시각, 저장한 곳',
    '이용자가 지우거나 탈퇴 처리할 때까지 보관합니다. 글은 자동으로 사라지지 않습니다. 지운 뒤 운영 백업에는 최대 {백업} 남습니다.',
  ],
  [
    '글 요청 기록(같은 요청 중복 방지)',
    '24시간 뒤에는 새 요청으로 봅니다. 실제로 지워지기까지 며칠 더 걸릴 수 있습니다.',
  ],
  [
    '문서 허브 호출 횟수 기록',
    '호출을 세는 구간(1분 또는 하루)이 끝난 뒤 약 1분 뒤에 지우도록 설정합니다. 실제로 지우는 시점은 이보다 늦을 수 있습니다.',
  ],
  ['탈퇴 때 남기는 삭제 기록(계정 번호 포함, 제목과 본문 없음)', '마지막 삭제 뒤 40일 보관합니다.'],
];

// 백업을 복원하면 탈퇴한 이용자의 문서를 다시 지운다.
const DELETE_ITEMS: string[] = [
  '문서를 웹에서 하나씩 지우면 화면에서 바로 볼 수 없게 되고, 문서 번호와 지운 시각만 담은 삭제 표시가 남습니다. 삭제 표시는 제목·본문 없이 {삭제표시} 보관합니다. 지운 문서는 운영 백업에 최대 {백업} 남습니다. 백업을 되살리면, 되살아난 문서 가운데 이미 지운 것은 지운 기록을 보고 다시 지웁니다. 이 방법은 {백업} 안의 백업에서 작동합니다.',
  '지운 카테고리도 운영 백업에 최대 {백업} 남습니다.',
  '탈퇴 처리 뒤 지체 없이, 늦어도 5일 안에 지웁니다. 탈퇴가 처리되면 바로 글을 볼 수 없게 합니다. 지운 뒤 운영 백업에는 최대 {백업} 남을 수 있습니다. 백업을 복원하면 탈퇴한 이용자의 문서를 다시 지웁니다.',
  '외부 AI 연결을 끊어도 글은 지워지지 않습니다.',
  '글에 적은 다른 사람의 정보를 지워 달라는 요청은 문의 메일로 보내 주세요. 요청을 받으면 확인한 뒤 처리합니다.',
  '글이나 카테고리 이름을 처음 저장하기 전에 저장 안내를 보여 주고 확인을 받습니다. 확인한 기록은 화면을 여는 동안 메모리에만 두며 서버나 브라우저 저장소에는 남기지 않습니다. 화면을 새로고침하거나 다시 열면 안내가 다시 나옵니다.',
];

const CHANGE_NOTE =
  '1.2에서 바뀐 점: 문서 허브(글 저장) 안내를 더했습니다. 시행 시각은 처음 안내한 18:00에서 17:00으로 앞당겼습니다. 아래 표에 변경 전과 변경 후를 나란히 적습니다.';
const PENDING_NOTE = '시행일 전까지는 이 화면 아래의 1.1이 적용됩니다.';

// 표의 항목 이름. 변경 전은 1.1 본문이 쓰는 문구, 변경 후는 이 파일의 문구를 그대로 가져와 어긋나지 않는다.
const CHANGED_ITEMS: [keyof typeof HUB_PRIVACY_COPY, string][] = [
  ['toolPurpose', '1절 도구 사용: 목적'],
  ['toolBullet', '1절 도구 입력과 결과'],
  ['ownerAwsInfo', '4절 AWS가 다루는 정보'],
  ['awsSeoul', '4절 저장 지역'],
  ['aiDelivery', '6절 외부 AI로 전달'],
];

export function buildHubPrivacyPolicy(
  fields: LegalOwnerFields,
  legal: HubLegalRecord = PRIVACY_HUB_LEGAL,
): LegalDocument {
  const fill = (text: string) =>
    text
      .replaceAll('{백업}', legalPeriodText(legal.periods.backup))
      .replaceAll('{삭제표시}', legalPeriodText(legal.periods.deletionMark));
  const retentionRows = RETENTION_ROWS.map((row) => row.map(fill));
  const deleteItems = DELETE_ITEMS.map(fill);
  return buildPrivacyPolicyWith(
    fields,
    { ...PUBLISHED_COPY, ...HUB_PRIVACY_COPY },
    {
      infoRows: [INFO_ROW],
      retentionRows,
      deleteItems,
      head: {
        version: PRIVACY_VERSION_HUB,
        effectiveDate: hubEffectiveLabel(legal) ?? HUB_LEGAL_BLANK,
        noticeDate: legal.noticeDate ?? HUB_LEGAL_BLANK,
        intro: [
          { kind: 'text', text: CHANGE_NOTE },
          { kind: 'text', text: PENDING_NOTE },
          {
            kind: 'table',
            head: ['바뀐 항목', '변경 전(1.1)', '변경 후(1.2)'],
            rows: [
              ...CHANGED_ITEMS.map(([key, label]) => [
                label,
                PUBLISHED_COPY[key],
                HUB_PRIVACY_COPY[key],
              ]),
              [`1절 ${INFO_ROW[0]}`, '1.1에는 안내 없음', INFO_ROW.slice(1).join(' / ')],
              ...retentionRows.map(([info, period]) => [
                `2절 ${info}`,
                '1.1에는 안내 없음',
                period,
              ]),
              ['3절 삭제 방법에 더한 내용', '1.1에는 안내 없음', deleteItems.join(' ')],
            ],
          },
        ],
      },
    },
    // 1.1의 아이디 설명을 그대로 이어받는다.
    { emailOnly: true },
  );
}
