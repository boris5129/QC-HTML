import { useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { SAMPLE_PASSWORD } from '../auth/mockAccounts.js';
import { go } from '../nav.js';

export default function Login() {
  const { login, resetDemo } = useAuth();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const submit = (e) => {
    e.preventDefault();
    const r = login(loginId, password);
    if (!r.ok) setError(r.message);
    else go('/');
  };

  const fill = (id) => { setLoginId(id); setPassword(SAMPLE_PASSWORD); setError(''); };

  return (
    <div className="auth-wrap">
      <section className="card auth-card">
        <h1>병원 로그인</h1>
        <p className="muted">병원(기관) 단위 계정으로 로그인합니다.</p>
        <form onSubmit={submit} className="form">
          <label>아이디
            <input value={loginId} onChange={(e) => setLoginId(e.target.value)} autoComplete="username" required />
          </label>
          <label>비밀번호
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary btn-block">로그인</button>
        </form>
        <p className="auth-alt">계정이 없나요? <a href="#/signup">가입 신청</a></p>
      </section>

      <aside className="card demo-card">
        <h2>샘플 계정</h2>
        <p className="muted">비밀번호는 모두 <code>{SAMPLE_PASSWORD}</code> 입니다. 누르면 자동 입력됩니다.</p>
        <ul className="demo-list">
          <li><button type="button" onClick={() => fill('sample01')}>sample01</button> 부산 · 의원</li>
          <li><button type="button" onClick={() => fill('sample03')}>sample03</button> 서울 · 병원</li>
          <li><button type="button" onClick={() => fill('sample05')}>sample05</button> 대구 · 의원</li>
          <li><button type="button" onClick={() => fill('sample06')}>sample06</button> 경남 · 병원 (승인 대기)</li>
          <li><button type="button" onClick={() => fill('admin')}>admin</button> 운영자</li>
        </ul>
        <button type="button" className="btn btn-ghost btn-small" onClick={resetDemo}>샘플 데이터 초기화</button>
      </aside>
    </div>
  );
}
