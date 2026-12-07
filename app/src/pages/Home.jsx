import { useAuth } from '../auth/AuthContext.jsx';
import { useBoard } from '../data/BoardContext.jsx';

// 3단계 범위: 로그인 후 첫 화면 틀. 입력(4단계)·비교(5단계) 화면이 이 자리에 들어갑니다.
export default function Home() {
  const { hospital } = useAuth();
  const { notices } = useBoard();
  const latest = notices.slice(0, 3);
  return (
    <div className="page">
      <h1>{hospital?.name}</h1>
      <p className="muted">익명 표시: {hospital?.sido} {hospital?.orgType} (기호는 비교 화면에서 날짜마다 새로 붙습니다)</p>
      {latest.length > 0 && (
        <section className="card section home-notices">
          <div className="section-head"><h2>공지사항</h2><a href="#/board">전체 보기</a></div>
          <ul>{latest.map((n) => <li key={n.id}><span className="badge badge-cat">{n.category}</span> <a href="#/board">{n.title}</a> <span className="muted small">{n.createdAt.slice(0, 10)}</span></li>)}</ul>
        </section>
      )}
      <div className="tile-grid">
        <a className="card tile" href="#/entry"><h2>QC 입력</h2><p className="muted">오늘의 QC 측정값을 입력합니다.</p></a>
        <a className="card tile" href="#/report"><h2>보고서 내보내기</h2><p className="muted">기간 데이터를 업체 전달용 엑셀·PDF로 내보냅니다.</p></a>
        <a className="card tile" href="#/instruments"><h2>내 장비 · 입력자</h2><p className="muted">장비, 사용 중인 QC lot, 입력자를 관리합니다.</p></a>
        <a className="card tile" href="#/compare"><h2>피어그룹 비교</h2><p className="muted">같은 장비·QC lot을 쓰는 기관과 그날 값을 비교합니다.</p></a>
        <a className="card tile" href="#/stats"><h2>우리 병원 기간 평균 · 추이</h2><p className="muted">기간 평균, CV, Levey-Jennings 차트, 월간 추이를 봅니다.</p></a>
        <a className="card tile" href="#/lotchange"><h2>lot 교체 비교</h2><p className="muted">이전 lot과 새 lot을 함께 측정한 값을 나란히 봅니다.</p></a>
        <a className="card tile" href="#/monthly"><h2>월간 QC 요약표</h2><p className="muted">항목별 월 평균·SD·CV·건수를 한 장으로 뽑습니다.</p></a>
        <a className="card tile" href="#/backup"><h2>데이터 백업</h2><p className="muted">우리 병원 입력 전체를 엑셀로 내려받습니다.</p></a>
        <a className="card tile" href="#/help"><h2>사용 안내</h2><p className="muted">화면별 도움말과 자주 묻는 질문입니다.</p></a>
      </div>
    </div>
  );
}
