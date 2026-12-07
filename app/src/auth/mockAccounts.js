// ⚠️ 샘플 전용 mock 계정입니다. 실제 병원·계정 정보가 아닙니다.
// 11단계(DB·인증 저장소 연동)에서 이 파일은 실제 인증 호출로 대체됩니다.

export const SAMPLE_PASSWORD = 'demo1234';

export const MOCK_HOSPITALS = [
  { hospitalId: 'H001', name: '샘플내과의원', sido: '부산', orgType: '의원', status: 'approved' },
  { hospitalId: 'H002', name: '샘플가정의학과의원', sido: '부산', orgType: '의원', status: 'approved' },
  { hospitalId: 'H003', name: '샘플병원', sido: '서울', orgType: '병원', status: 'approved' },
  { hospitalId: 'H004', name: '샘플중앙병원', sido: '경기', orgType: '병원', status: 'approved' },
  { hospitalId: 'H005', name: '샘플연합의원', sido: '대구', orgType: '의원', status: 'approved' },
  { hospitalId: 'H006', name: '샘플요양병원', sido: '경남', orgType: '병원', status: 'pending' },
  // 아래는 로그인 계정 없이 비교 화면용 샘플 입력만 있는 가상 기관
  { hospitalId: 'H007', name: '샘플밝은의원', sido: '부산', orgType: '의원', status: 'approved' },
  { hospitalId: 'H008', name: '샘플미래병원', sido: '인천', orgType: '병원', status: 'approved' },
  { hospitalId: 'H009', name: '샘플바른병원', sido: '광주', orgType: '병원', status: 'approved' },
  { hospitalId: 'H010', name: '샘플온누리의원', sido: '대전', orgType: '의원', status: 'approved' },
];

export const MOCK_ACCOUNTS = [
  { loginId: 'admin', role: 'admin', hospitalId: null, displayName: '운영자' },
  { loginId: 'sample01', role: 'hospital', hospitalId: 'H001' },
  { loginId: 'sample02', role: 'hospital', hospitalId: 'H002' },
  { loginId: 'sample03', role: 'hospital', hospitalId: 'H003' },
  { loginId: 'sample04', role: 'hospital', hospitalId: 'H004' },
  { loginId: 'sample05', role: 'hospital', hospitalId: 'H005' },
  { loginId: 'sample06', role: 'hospital', hospitalId: 'H006' },
];

export const SIDO = [
  '서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종',
  '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주',
];

export const ORG_TYPES = ['의원', '병원'];
