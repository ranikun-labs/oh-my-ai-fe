import { DEV_AI_AVAILABILITY_ROWS, type FeatureAvailability } from '@/constants/availability';

// `/status` Dev AI 가용성. 실시간 상태 API가 아니라 availability.ts에 수동으로 적은 값을 보여준다.
const LABEL: Record<FeatureAvailability | 'unconfirmed', string> = {
  available: '사용 가능',
  preparing: '준비 중',
  unconfirmed: '확인 안 됨',
};

export function StatusPage() {
  return (
    <div className="beta-section">
      <section aria-labelledby="status-title" className="beta-panel">
        <span className="beta-pill">서비스 상태</span>
        <h1 id="status-title" className="beta-h2">
          Dev AI 가용성
        </h1>
        <p className="beta-lead">지금 쓸 수 있는 기능과 아직 준비 중인 기능을 구분해 보여줘요.</p>
        <p className="beta-note">
          이 표는 운영자가 직접 관리하는 값이에요. 실시간 상태가 아니에요.
        </p>
      </section>

      <section aria-labelledby="table-title" className="beta-panel">
        <h2 id="table-title" className="beta-h3">
          항목별 상태
        </h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="beta-table">
            <caption className="beta-sr-only">항목별 가용성 상태</caption>
            <thead>
              <tr>
                <th scope="col">항목</th>
                <th scope="col">상태</th>
                <th scope="col">설명</th>
              </tr>
            </thead>
            <tbody>
              {DEV_AI_AVAILABILITY_ROWS.map((row) => (
                <tr key={row.item}>
                  <th scope="row">{row.item}</th>
                  <td>
                    <span className={`beta-status beta-status-${row.status}`}>
                      {LABEL[row.status]}
                    </span>
                  </td>
                  <td>{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
