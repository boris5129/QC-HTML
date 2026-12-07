import { useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useData } from '../data/DataContext.jsx';

const STATUS = { pending: '승인 대기', approved: '승인', suspended: '중지', withdrawn: '탈퇴' };
const ORDER = { pending: 0, approved: 1, suspended: 2, withdrawn: 3 };

export default function AdminApprovals() {
  const { hospitals, setHospitalStatus, withdrawHospital } = useAuth();
  const { markWithdrawn, deleteHospitalData, deletedHospitalIds } = useData();
  const [confirm, setConfirm] = useState(null); // { id, kind }
  const sorted = [...hospitals].sort((a, b) => ORDER[a.status] - ORDER[b.status]);

  const doConfirm = () => {
    if (confirm.kind === 'withdraw') { withdrawHospital(confirm.id); markWithdrawn(confirm.id); }
    if (confirm.kind === 'delete') deleteHospitalData(confirm.id);
    setConfirm(null);
  };

  return (
    <div className="page">
      <h1>가입 승인 · 기관 관리</h1>
      <p className="muted">운영자 전용 화면입니다. 목표값·lot은 상단 "목표값 · lot 관리"에서 관리합니다.</p>
      <p className="muted small">탈퇴 처리: 계정·입력자 정보를 삭제하고, QC 입력값은 기관을 알아볼 수 없게 통계에 남깁니다. 입력값 삭제: 탈퇴 시 삭제를 요청한 기관의 QC 입력값과 체크리스트를 삭제합니다(운영자만 가능, 되돌릴 수 없음).</p>
      {confirm && (
        <div className="card warn-card" role="alertdialog">
          <p><strong>{hospitals.find((h) => h.hospitalId === confirm.id)?.name}</strong>
            {confirm.kind === 'withdraw' ? ' 기관을 탈퇴 처리할까요? 계정과 입력자 정보가 삭제됩니다.' : '의 QC 입력값과 체크리스트를 모두 삭제할까요? 되돌릴 수 없습니다.'}</p>
          <div className="actions">
            <button type="button" className="btn btn-ghost" onClick={() => setConfirm(null)}>취소</button>
            <button type="button" className="btn btn-primary" onClick={doConfirm}>{confirm.kind === 'withdraw' ? '탈퇴 처리' : '삭제'}</button>
          </div>
        </div>
      )}
      <div className="card table-card">
        <table className="table">
          <thead><tr><th>기관명</th><th>시·도</th><th>종류</th><th>고지용 이메일</th><th>상태</th><th /></tr></thead>
          <tbody>
            {sorted.map((h) => {
              const deleted = deletedHospitalIds.includes(h.hospitalId);
              return (
                <tr key={h.hospitalId}>
                  <td>{h.name}</td><td>{h.sido}</td><td>{h.orgType}</td><td className="small">{h.contactEmail || <span className="muted">샘플</span>}</td>
                  <td><span className={`badge badge-${h.status === 'withdrawn' ? 'suspended' : h.status}`}>{STATUS[h.status]}</span>{deleted && <span className="muted small"> · 입력값 삭제됨</span>}</td>
                  <td className="row-actions">
                    {(h.status === 'pending' || h.status === 'suspended') && <button type="button" className="btn btn-primary btn-small" onClick={() => setHospitalStatus(h.hospitalId, 'approved')}>승인</button>}{' '}
                    {h.status === 'approved' && <button type="button" className="btn btn-ghost btn-small" onClick={() => setHospitalStatus(h.hospitalId, 'suspended')}>중지</button>}{' '}
                    {h.status !== 'withdrawn' && <button type="button" className="btn btn-ghost btn-small" onClick={() => setConfirm({ id: h.hospitalId, kind: 'withdraw' })}>탈퇴 처리</button>}{' '}
                    {h.status === 'withdrawn' && !deleted && <button type="button" className="btn btn-ghost btn-small" onClick={() => setConfirm({ id: h.hospitalId, kind: 'delete' })}>입력값 삭제</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
