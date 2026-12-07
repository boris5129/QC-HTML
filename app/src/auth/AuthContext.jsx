import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { MOCK_ACCOUNTS, MOCK_HOSPITALS, SAMPLE_PASSWORD } from './mockAccounts.js';

// mock 인증: 브라우저 저장소만 사용 (DB 없음).
// - 병원·계정 목록: localStorage (가입 신청·승인 상태 유지)
// - 로그인 세션: sessionStorage (브라우저 탭을 닫으면 로그아웃), 8시간 후 만료

const STORE_KEY = 'qc.mock.directory.v2';
const SESSION_KEY = 'qc.mock.session.v1';
const SESSION_HOURS = 8;

function loadDirectory() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved?.hospitals && saved?.accounts) return saved;
  } catch { /* 손상된 값은 초기화 */ }
  return { hospitals: MOCK_HOSPITALS, accounts: MOCK_ACCOUNTS.map((a) => ({ ...a, password: SAMPLE_PASSWORD })) };
}

function loadSession() {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY));
    if (s && s.expiresAt > Date.now()) return s;
  } catch { /* 무시 */ }
  sessionStorage.removeItem(SESSION_KEY);
  return null;
}

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [directory, setDirectory] = useState(loadDirectory);
  const [session, setSession] = useState(loadSession);

  useEffect(() => { localStorage.setItem(STORE_KEY, JSON.stringify(directory)); }, [directory]);
  useEffect(() => {
    if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(SESSION_KEY);
  }, [session]);

  // 만료 확인 (1분마다)
  useEffect(() => {
    if (!session) return undefined;
    const t = setInterval(() => { if (session.expiresAt <= Date.now()) setSession(null); }, 60000);
    return () => clearInterval(t);
  }, [session]);

  const hospitalOf = useCallback(
    (hospitalId) => directory.hospitals.find((h) => h.hospitalId === hospitalId) || null,
    [directory],
  );

  const login = useCallback((loginId, password) => {
    const acc = directory.accounts.find((a) => a.loginId === loginId.trim());
    if (!acc || acc.password !== password) return { ok: false, message: '아이디 또는 비밀번호가 맞지 않습니다.' };
    if (acc.role === 'hospital') {
      const h = hospitalOf(acc.hospitalId);
      if (!h || h.status === 'pending') return { ok: false, message: '가입 승인 대기 중입니다. 운영자 승인 후 이용할 수 있습니다.' };
      if (h.status === 'suspended') return { ok: false, message: '이용이 중지된 계정입니다. 운영자에게 문의해 주세요.' };
      if (h.status === 'withdrawn') return { ok: false, message: '탈퇴한 기관입니다.' };
    }
    setSession({ loginId: acc.loginId, role: acc.role, hospitalId: acc.hospitalId, expiresAt: Date.now() + SESSION_HOURS * 3600e3 });
    return { ok: true };
  }, [directory, hospitalOf]);

  const logout = useCallback(() => setSession(null), []);

  const requestSignup = useCallback(({ loginId, password, name, sido, orgType, contactEmail, agreedTerms, agreedData }) => {
    if (!agreedTerms || !agreedData) return { ok: false, message: '필수 동의 항목(이용약관·개인정보 처리방침, 집계 데이터 이용·유료 전환 안내)에 모두 동의해야 가입 신청을 할 수 있습니다.' };
    if (!/^[a-z0-9_-]{4,20}$/.test(loginId)) return { ok: false, message: '아이디는 영문 소문자·숫자 4~20자로 입력해 주세요.' };
    if (password.length < 8) return { ok: false, message: '비밀번호는 8자 이상으로 입력해 주세요.' };
    if (!name.trim() || !sido || !orgType) return { ok: false, message: '기관명, 시·도, 기관 종류를 모두 입력해 주세요.' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail || '')) return { ok: false, message: '담당자 업무용 이메일을 올바르게 입력해 주세요.' };
    if (directory.accounts.some((a) => a.loginId === loginId)) return { ok: false, message: '이미 사용 중인 아이디입니다.' };
    const hospitalId = `H${String(directory.hospitals.length + 1).padStart(3, '0')}-${Date.now().toString(36)}`;
    setDirectory((d) => ({
      hospitals: [...d.hospitals, { hospitalId, name: name.trim(), sido, orgType, contactEmail: contactEmail.trim(), status: 'pending', requestedAt: new Date().toISOString() }],
      accounts: [...d.accounts, { loginId, password, role: 'hospital', hospitalId }],
    }));
    return { ok: true };
  }, [directory]);

  const setHospitalStatus = useCallback((hospitalId, status) => {
    setDirectory((d) => ({ ...d, hospitals: d.hospitals.map((h) => (h.hospitalId === hospitalId ? { ...h, status } : h)) }));
  }, []);

  // 탈퇴: 계정 삭제, 기관명 삭제(시·도·기관 종류만 남겨 익명 통계 유지)
  const withdrawHospital = useCallback((hospitalId) => {
    setDirectory((d) => ({
      hospitals: d.hospitals.map((h) => (h.hospitalId === hospitalId ? { hospitalId, sido: h.sido, orgType: h.orgType, name: '탈퇴 기관', contactEmail: undefined, status: 'withdrawn', withdrawnAt: new Date().toISOString() } : h)),
      accounts: d.accounts.filter((a) => a.hospitalId !== hospitalId),
    }));
  }, []);

  const resetDemo = useCallback(() => {
    localStorage.removeItem(STORE_KEY);
    setDirectory(loadDirectory());
    setSession(null);
  }, []);

  const value = useMemo(() => ({
    session,
    hospital: session?.hospitalId ? hospitalOf(session.hospitalId) : null,
    hospitals: directory.hospitals,
    login, logout, requestSignup, setHospitalStatus, withdrawHospital, resetDemo,
  }), [session, directory, hospitalOf, login, logout, requestSignup, setHospitalStatus, withdrawHospital, resetDemo]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
