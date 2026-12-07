import { useAuth } from '../auth/AuthContext.jsx';

// 3단계 범위: 로그인 후 첫 화면 틀. 입력(4단계)·비교(5단계) 화면이 이 자리에 들어갑니다.
export default function Home() {
  const { hospital } = useAuth();
  return (
    <div className="page">
      <h1>{hospital?.name}</h1>
      <p className="muted">익명 표시: {hospital?.sido} {hospital?.orgType} (기호는 비교 화면에서 날짜마다 새로 붙습니다)</p>
      <div className="tile-grid">
        <div className="card tile disabled"><h2>QC 입력</h2><p>4단계에서 구현</p></div>
        <div className="card tile disabled"><h2>피어그룹 비교</h2><p>5단계에서 구현</p></div>
        <div className="card tile disabled"><h2>내 병원 기간 평균</h2><p>5단계에서 구현</p></div>
      </div>
    </div>
  );
}
