// 공개된 처리방침·이용약관·가이드·연결 화면의 문구(RPL-633 이전 그대로). 문서 허브가 열렸는지와 무관하게 항상 쓴다.
// 이 파일은 후보 문구를 모른다. 후보는 document-hub-candidates.ts에만 있고, 허브가 열린 빌드에서만 번들에 들어간다.
export const PUBLISHED_COPY = {
  toolPurpose: '요청한 결과 제공(따로 저장하지 않음)',
  toolInfo: '도구에 보낸 내용과 결과',
  toolBullet: 'Dev AI 도구에 보낸 입력과 결과는 처리한 뒤 따로 저장하지 않습니다.',
  ownerAwsInfo: '계정·로그인·연결 정보, 도구 요청, 서버 기록, 인증 메일',
  awsSeoul: '계정·로그인·연결 정보는 AWS 서울 지역에 저장하고, 인증 메일도 서울 지역에서 보냅니다.',
  aiDelivery:
    '이용자가 Claude에 Dev AI를 연결하면, 이용자가 요청한 도구의 결과가 Claude로 전달됩니다. 그 뒤의 처리에는 그 회사의 정책이 적용됩니다.',
  termsUse:
    '① Dev AI는 이용자가 연결한 외부 AI에서 작업 절차 찾기, 절차 요약 보기, 보고서 형식 검사를 할 수 있게 합니다.',
  termsDisconnect:
    '① 외부 AI의 연결 설정에서 Dev AI를 끊을 수 있습니다. 이미 받은 접근 권한은 끊은 뒤에도 약 30분 동안 쓰일 수 있습니다. 연결을 끊어도 계정은 남습니다. 앱이 연결 종료를 알리지 않으면 연결 정보가 최대 약 90일 동안 유효할 수 있습니다. 걱정되면 문의해 주세요.',
  guideLead:
    'Dev AI는 업무 방법을 안내하고, 실제 작업은 연결한 AI가 해요. 필요한 부분부터 읽어 보세요.',
  guideWho:
    'Dev AI는 따로 여는 앱이 아니에요. 평소 쓰는 AI에 연결해 두면, 그 AI가 필요할 때 Dev AI에게 업무 방법을 물어보고 답을 참고해 일해요.',
  guideRole: 'Dev AI는 방법을 안내해요. 문서를 고치거나 보내는 일은 연결한 AI와 내가 해요.',
  connectRemove:
    'Claude 설정에서 Dev AI를 지우면 Claude가 더 이상 Dev AI 도구를 호출하지 않아요. 이 동작은 지금도 직접 할 수 있어요.',
} as const;

export type CopyKey = keyof typeof PUBLISHED_COPY;
export type CopyTable = Readonly<Record<CopyKey, string>>;
