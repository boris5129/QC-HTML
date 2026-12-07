import { useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { ORG_TYPES, SIDO } from '../auth/mockAccounts.js';

export default function Signup() {
  const { requestSignup } = useAuth();
  const [f, setF] = useState({ loginId: '', password: '', name: '', sido: '', orgType: '', agreed: false });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const submit = (e) => {
    e.preventDefault();
    const r = requestSignup(f);
    if (!r.ok) setError(r.message); else setDone(true);
  };

  if (done) {
    return (
      <div className="auth-wrap">
        <section className="card auth-card">
          <h1>가입 신청 완료</h1>
          <p>운영자 승인 후 로그인할 수 있습니다.</p>
          <a className="btn btn-primary btn-block" href="#/login">로그인 화면으로</a>
        </section>
      </div>
    );
  }

  return (
    <div className="auth-wrap">
      <section className="card auth-card wide">
        <h1>가입 신청</h1>
        <p className="muted">병원(기관) 단위로 신청합니다. 시·도와 기관 종류는 익명 표시명(예: "부산 의원 A")에 쓰이며, 기관명은 다른 병원에 보이지 않습니다.</p>
        <form onSubmit={submit} className="form grid-2">
          <label>기관명<input value={f.name} onChange={set('name')} required /></label>
          <label>시·도
            <select value={f.sido} onChange={set('sido')} required>
              <option value="">선택</option>
              {SIDO.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label>기관 종류
            <select value={f.orgType} onChange={set('orgType')} required>
              <option value="">선택</option>
              {ORG_TYPES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label>아이디<input value={f.loginId} onChange={set('loginId')} placeholder="영문 소문자·숫자 4~20자" required /></label>
          <label>비밀번호<input type="password" value={f.password} onChange={set('password')} placeholder="8자 이상" required /></label>
          <div className="span-2 agree-box">
            <label className="check">
              <input type="checkbox" checked={f.agreed} onChange={set('agreed')} />
              <span>이용약관, 개인정보 처리방침, 집계·통계 목적의 데이터 이용에 동의합니다.
                <small className="muted"> (약관 본문은 8단계에서 작성 예정 · 변호사 검토 항목)</small></span>
            </label>
          </div>
          {error && <p className="form-error span-2" role="alert">{error}</p>}
          <div className="span-2 actions">
            <a className="btn btn-ghost" href="#/login">취소</a>
            <button type="submit" className="btn btn-primary">가입 신청</button>
          </div>
        </form>
      </section>
    </div>
  );
}
