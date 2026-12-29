// 이용약관 화면 문구의 단일 원본(RPL-626). 화면(TermsPage)은 이 파일만 읽는다.
// 운영자가 채우는 값은 여기에 적지 않고 legal-owner-fields.ts 한 곳에서 가져온다.
import {
  legalFieldText,
  type LegalOwnerFieldKey,
  type LegalOwnerFields,
} from './legal-owner-fields';
import type { LegalBlock, LegalDocument } from './legal-document';
import { TERMS_VERSION } from './terms-version';
import { PUBLISHED_COPY, type CopyTable } from './document-hub-copy';

export function buildTerms(fields: LegalOwnerFields): LegalDocument {
  return buildTermsWith(fields, PUBLISHED_COPY);
}

// 새 버전의 머리말. 없으면 지금 공개된 1.0 규칙 그대로다.
export interface TermsHead {
  version: string;
  effectiveDate: string;
  noticeDate: string;
  intro: LegalBlock[];
}

export function buildTermsWith(
  fields: LegalOwnerFields,
  copy: CopyTable,
  head?: TermsHead,
): LegalDocument {
  const text = (key: LegalOwnerFieldKey) => legalFieldText(fields, key);
  return {
    title: 'Dev AI 이용약관',
    meta: head
      ? `시행일: ${head.effectiveDate} · 변경 안내일: ${head.noticeDate} · 버전 ${head.version}`
      : `시행일: ${text('effectiveDate')} · 버전 ${TERMS_VERSION}`,
    intro: head?.intro ?? [],
    sections: [
      {
        title: '꼭 읽어 주세요',
        blocks: [
          {
            kind: 'list',
            items: [
              '무료 Open Beta입니다. 결제 기능이 없고, 동의 없이 요금을 받지 않습니다.',
              '만 14세 이상만 가입할 수 있습니다.',
              '화면에서 직접 탈퇴하는 기능은 아직 없습니다. 이메일로 요청할 수 있습니다.',
            ],
          },
        ],
      },
      {
        title: '제1조 (운영자)',
        blocks: [
          {
            kind: 'text',
            text: '이 약관은 Ranikun Labs(개인 운영, 이하 "운영자")가 제공하는 Dev AI의 이용 조건을 정합니다. 문의: support@ranikunlabs.com',
          },
        ],
      },
      {
        title: '제2조 (가입)',
        blocks: [
          {
            kind: 'text',
            text: '① 만 14세 이상인 사람이 약관에 동의하고 가입한 뒤 이메일 인증 또는 Google 계정 확인을 마치면 계약이 성립합니다.',
          },
          {
            kind: 'text',
            text: '② 다른 사람의 정보를 쓰거나, 이용 제한을 피하려고 다시 가입하면 가입을 받지 않을 수 있습니다.',
          },
          {
            kind: 'text',
            text: '③ 서비스의 안정적인 운영에 필요하면 신규 가입을 잠시 멈출 수 있습니다.',
          },
        ],
      },
      {
        title: '제3조 (서비스)',
        blocks: [
          {
            kind: 'text',
            text: copy.termsUse,
          },
          {
            kind: 'text',
            text: '② 현재 연결을 안내하는 외부 AI는 Claude입니다. 외부 AI는 그 회사가 제공하며, 별도 요금이나 조건이 있을 수 있습니다.',
          },
          {
            kind: 'text',
            text: '③ Beta 기간에는 오류가 있거나 기능이 바뀔 수 있습니다. 결과를 쓰기 전에 확인하고, 중요한 자료는 따로 보관해 주세요.',
          },
          {
            kind: 'text',
            text: '④ 유료 서비스를 시작하면 가격과 해지 방법을 먼저 알리고, 이용자가 따로 동의한 경우에만 요금을 받습니다.',
          },
        ],
      },
      {
        title: '제4조 (계정과 금지 행위)',
        blocks: [
          {
            kind: 'text',
            text: '① 비밀번호를 다른 사람과 공유하지 말아 주세요. 도용이 의심되면 알려 주세요.',
          },
          {
            kind: 'text',
            text: '② 다른 사람의 계정이나 정보를 허락 없이 쓰는 일, 보안 장치를 피하거나 과도한 요청으로 서비스를 방해하는 일, 법을 어기거나 다른 사람의 권리를 침해하는 일을 하면 안 됩니다.',
          },
        ],
      },
      {
        title: '제5조 (이용 제한)',
        blocks: [
          {
            kind: 'text',
            text: '① 제4조를 어기면 위반 정도에 맞춰 이용을 제한하거나 계약을 해지할 수 있습니다.',
          },
          {
            kind: 'text',
            text: '② 사유와 이의제기 방법을 먼저 알립니다. 급한 위험이 있으면 먼저 조치하고 지체 없이 알립니다.',
          },
          {
            kind: 'text',
            text: '③ 이의는 문의 메일로 낼 수 있습니다. 조치가 잘못됐다면 지체 없이 되돌립니다.',
          },
        ],
      },
      {
        title: '제6조 (연결 해제와 탈퇴)',
        blocks: [
          {
            kind: 'text',
            text: copy.termsDisconnect,
          },
          {
            kind: 'text',
            text: '② 언제든지 이유를 적지 않고 문의 메일로 탈퇴를 요청할 수 있습니다. 본인인지 확인한 뒤 지체 없이 처리합니다. 지우는 정보와 남는 정보는 개인정보 처리방침에서 안내합니다.',
          },
        ],
      },
      {
        title: '제7조 (변경과 종료)',
        blocks: [
          {
            kind: 'text',
            text: '① 약관을 바꾸면 시행 7일 전까지, 이용자에게 불리하거나 중요한 변경은 30일 전까지 내용과 이유를 알립니다. 불리하거나 중요한 변경은 이메일로도 알립니다.',
          },
          {
            kind: 'text',
            text: '② 불리하거나 중요한 변경은 이용자가 직접 동의한 경우에만 그 이용자에게 적용합니다. 답이 없거나 계속 이용한다는 이유로 동의한 것으로 보지 않습니다.',
          },
          {
            kind: 'text',
            text: '③ 서비스를 끝낼 때는 30일 전까지 이메일로 알리고, 개인정보를 지우는 시점을 함께 안내합니다.',
          },
          {
            kind: 'text',
            text: '④ 장애나 보안 문제로 급히 멈춰야 하면 조치한 뒤 지체 없이 알립니다.',
          },
        ],
      },
      {
        title: '제8조 (책임과 권리)',
        blocks: [
          {
            kind: 'text',
            text: '① 운영자의 고의나 과실로 이용자에게 손해가 생기면 법에 따라 배상합니다. 무료 Beta라는 이유만으로 책임을 면하지 않습니다.',
          },
          {
            kind: 'text',
            text: '② 운영자에게 고의나 과실이 없는 천재지변이나 외부 AI의 장애로 생긴 손해는 책임지지 않습니다.',
          },
          {
            kind: 'text',
            text: '③ 이용자가 입력한 내용의 권리는 이용자나 원래 권리자에게 있습니다.',
          },
        ],
      },
      {
        title: '제9조 (분쟁)',
        blocks: [
          {
            kind: 'text',
            text: '대한민국 법을 적용합니다. 소송은 민사소송법에 따른 관할 법원에서 진행합니다.',
          },
        ],
      },
    ],
  };
}
