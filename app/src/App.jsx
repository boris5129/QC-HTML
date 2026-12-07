import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './auth/AuthContext.jsx';
import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';
import Home from './pages/Home.jsx';
import AdminApprovals from './pages/AdminApprovals.jsx';
import Entry from './pages/Entry.jsx';
import MyInstruments from './pages/MyInstruments.jsx';
import Compare from './pages/Compare.jsx';
import MyStats from './pages/MyStats.jsx';
import { AdminLots, HospitalLots } from './pages/Lots.jsx';
import Report from './pages/Report.jsx';
import AdminMetrics from './pages/AdminMetrics.jsx';
import LotChange from './pages/LotChange.jsx';
import Terms from './pages/Terms.jsx';
import { DataProvider } from './data/DataContext.jsx';
import { BoardProvider, useBoardBadge } from './data/BoardContext.jsx';
import { AdminBoard, HospitalBoard } from './pages/Board.jsx';
import Help from './pages/Help.jsx';
import Backup from './pages/Backup.jsx';
import MonthlySummary from './pages/MonthlySummary.jsx';

// 해시 라우팅: GitHub Pages와 로컬 파일(file://) 모두에서 새로고침해도 동작
function useHashRoute() {
  const read = () => window.location.hash.replace(/^#/, '') || '/';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

import { go } from './nav.js';

function SampleBanner() {
  return (
    <div className="sample-banner no-print" role="note">
      이 화면은 프로토타입입니다. <strong>샘플 데이터와 mock 로그인만</strong> 사용하며, 실제 병원 데이터를 입력하지 마세요.
    </div>
  );
}

function Header() {
  const { session, hospital, logout } = useAuth();
  const badge = useBoardBadge(hospital?.hospitalId, session?.role === 'admin');
  const Badge = () => (badge ? <span className="nav-badge" aria-label={`새 소식 ${badge}건`}>{badge}</span> : null);
  return (
    <header className="app-header no-print">
      <div className="brand" onClick={() => go(session ? '/' : '/login')}>
        <span className="brand-mark" aria-hidden>QC</span>
        <span className="brand-name">나란히</span><span className="brand-sub">QC 피어그룹 비교</span>
      </div>
      {session && (
        <nav className="header-nav">
          {session.role === 'admin' ? (
            <>
              <a href="#/admin">가입 승인</a>
              <a href="#/admin/lots">목표값 · lot 관리</a>
              <a href="#/admin/metrics">운영 지표</a>
              <a href="#/admin/board">공지 · 문의<Badge /></a>
            </>
          ) : (
            <>
              <a href="#/entry">QC 입력</a>
              <a href="#/compare">피어그룹 비교</a>
              <a href="#/stats">기간 평균 · 추이</a>
              <a href="#/lotchange">lot 교체 비교</a>
              <a href="#/report">보고서</a>
              <a href="#/instruments">내 장비 · 입력자</a>
              <a href="#/lots">QC lot 등록</a>
              <a href="#/board">공지 · 문의<Badge /></a>
              <a href="#/help">도움말</a>
              <span className="who">{hospital?.name} <small>({hospital?.sido} · {hospital?.orgType})</small></span>
            </>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => { logout(); go('/login'); }}>로그아웃</button>
        </nav>
      )}
    </header>
  );
}

function Router() {
  const route = useHashRoute();
  const { session } = useAuth();

  if (route.startsWith('/terms')) return <Terms />;
  if (route === '/help') return <Help />;
  if (!session) {
    if (route === '/signup') return <Signup />;
    return <Login />;
  }
  if (session.role === 'admin') {
    if (route === '/admin/lots') return <AdminLots />;
    if (route === '/admin/metrics') return <AdminMetrics />;
    if (route === '/admin/board') return <AdminBoard />;
    return <AdminApprovals />;
  }
  if (route === '/board') return <HospitalBoard />;
  if (route === '/backup') return <Backup />;
  if (route === '/monthly') return <MonthlySummary />;
  if (route === '/lotchange') return <LotChange />;
  if (route === '/lots') return <HospitalLots />;
  if (route === '/report') return <Report />;
  if (route === '/entry') return <Entry />;
  if (route === '/instruments') return <MyInstruments />;
  if (route === '/compare') return <Compare />;
  if (route === '/stats') return <MyStats />;
  return <Home />;
}

export default function App() {
  return (
    <AuthProvider>
      <DataProvider>
      <BoardProvider>
      <SampleBanner />
      <Header />
      <main className="app-main">
        <Router />
      </main>
      <footer className="app-footer no-print">
        외부정도관리를 대체하지 않는 내부정도관리 보조 도구입니다. 제조사·업체로부터 비용을 받지 않습니다.
        <br /><a href="#/terms/tos">이용약관</a> · <a href="#/terms/privacy">개인정보 처리방침</a> · <a href="#/terms/consent">집계 데이터 이용 동의</a> <span className="muted">(초안)</span> · <a href="#/help">사용 안내</a>
      </footer>
      </BoardProvider>
      </DataProvider>
    </AuthProvider>
  );
}
