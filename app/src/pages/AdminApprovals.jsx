import { useAuth } from '../auth/AuthContext.jsx';

const STATUS = { pending: '승인 대기', approved: '승인', suspended: '중지' };

export default function AdminApprovals() {
  const { hospitals, setHospitalStatus } = useAuth();
  const sorted = [...hospitals].sort((a, b) => (a.status === 'pending' ? -1 : 0) - (b.status === 'pending' ? -1 : 0));
  return (
    <div className="page">
      <h1>가입 승인</h1>
      <p className="muted">운영자 전용 화면입니다. 목표값·lot은 상단 "목표값 · lot 관리"에서 관리합니다.</p>
      <div className="card table-card">
        <table className="table">
          <thead><tr><th>기관명</th><th>시·도</th><th>종류</th><th>상태</th><th /></tr></thead>
          <tbody>
            {sorted.map((h) => (
              <tr key={h.hospitalId}>
                <td>{h.name}</td><td>{h.sido}</td><td>{h.orgType}</td>
                <td><span className={`badge badge-${h.status}`}>{STATUS[h.status]}</span></td>
                <td className="row-actions">
                  {h.status !== 'approved' && <button type="button" className="btn btn-primary btn-small" onClick={() => setHospitalStatus(h.hospitalId, 'approved')}>승인</button>}
                  {h.status === 'approved' && <button type="button" className="btn btn-ghost btn-small" onClick={() => setHospitalStatus(h.hospitalId, 'suspended')}>중지</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
