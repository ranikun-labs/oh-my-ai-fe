# AGENTS.md

## PR 작성 및 본문 갱신

- PR 생성 또는 본문 수정 전에 대상 base 브랜치의 `.github/PULL_REQUEST_TEMPLATE.md` 실제 내용을 확인한다.
- 저장소에 작업 유형별 전용 PR 템플릿이 있으면 현재 작업과 맞는 형식을 우선한다.
- `/핵심정리` 형식은 한국어로 `목적`, `변경`, `검증`, `Finding`, `Source Merge`, `Production Gate`, `참조`를 구분해 작성한다.
- 실제 실행한 검증과 근거만 기록하고, 실행하지 않은 항목은 `PASS`가 아니라 `NOT_RUN`으로 표시한다.
- 작성자(Writer)의 검증 결과와 독립 Reviewer의 판정을 구분한다. 독립 `PASS`는 검수한 코드 HEAD가 명시되고 근거가 일치할 때만 기록한다.
- 코드 HEAD, base 브랜치, 테스트 명령·결과·링크가 실제 ref와 실행 근거에 맞는지 확인한다.
- Source Merge 승인과 Production 배포 승인을 별도 Gate로 기록한다. PR 본문 작성만으로 Merge 승인을 간주하지 않는다.
  - 예외(공개 웹 자동 배포 스위치가 켜진 뒤에만, RPL-393 Owner 결정 2026-12-30): `DEVAI_WEB_RELEASE_ENABLED`가 켜진 저장소에서는 Owner의 main 병합 승인이 그 merge commit SHA 하나의 공개 배포 승인을 함께 뜻한다. 단 법률 문구 변경이 포함되면 main 병합만으로는 공개되지 않고, 환경 `devai-web-legal` 승인(Owner)이 한 번 더 필요하다. 법률 변경 판정은 마지막 success 배포 SHA 대비 법률 목록·기준 파일의 변경으로 한다(`web-release.yml`의 check job). 스위치가 꺼져 있으면 기존처럼 두 Gate를 따로 기록한다.
  - 이 승인에 들어가지 않는 것: 자동 배포 스위치를 처음 켜는 일, 배포 권한·토큰·도메인·route 변경, 서버 배포, 법률 문서의 시행. AI는 Owner 승인 없이 main에 병합하지 않는다.
- 새 기능은 배포되면 바로 공개한다(Owner 결정 2026-12-30). 미래 공개 시각(예약 공개)을 코드에 넣지 않고, 버전을 따로 승격하는 단계를 두지 않는다. 약관 변경의 사전 안내처럼 이미 게시한 의무가 있을 때만 예외이며, 먼저 Owner에게 알린다.
- 법률 문구 파일(`scripts/legal-hash.mjs`의 `LEGAL_FILES`)을 바꾼 PR은 Owner 승인 뒤 같은 PR에서 `scripts/legal-approved.json`의 `sha256`을 `pnpm legal:hash` 값으로 맞춘다(Owner 2026-12-30). 자동으로 파일을 고쳐 통과시키는 코드는 없다. 이 파일은 로그인 서버의 법률 목록으로 옮기면 삭제하는 임시 기준이다.
- Secret, PII, 민감한 SQL 파라미터를 본문에 기록하지 않는다. 필요한 설명에는 비식별·마스킹한 예시만 사용한다.

## 시작 안내

- 이 저장소에서 작업을 시작하기 전에 `AI_START_HERE.md`를 먼저 읽는다.
