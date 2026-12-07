import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

// 공지사항·문의 저장소 (DB 연결 전: 이 브라우저 localStorage)
// 11단계에서 DB 호출로 바꿉니다.
const KEY = 'qc.mock.board.v1';

export const NOTICE_CATEGORIES = ['공지', '목표값 추가', '점검 안내', '약관·정책'];
export const INQUIRY_CATEGORIES = ['사용 방법', '목표값 · QC lot', '장비 추가 요청', '계정 · 가입', '오류 신고', '기타'];

const SAMPLE_NOTICES = [
  { id: 'N-sample-2', category: '목표값 추가', title: 'Mindray ClinChem Multi 목표값 2개 lot 등록', body: 'Level 1 lot 159326013, Level 2 lot 159426010의 제조사 목표값을 등록했습니다. 다른 lot은 "QC lot 등록" 화면에서 Value Sheet(PDF)나 표준 엑셀 양식으로 올려 주세요. 운영자 확인 후 정식 목표값으로 바뀝니다.', pinned: false, createdAt: '2026-12-01T09:00:00', sample: true },
  { id: 'N-sample-1', category: '공지', title: '나란히 프로토타입 안내', body: '지금은 샘플 데이터로 동작하는 프로토타입입니다. 실제 병원 데이터와 환자 정보는 입력하지 마세요. 출시일부터 1년 동안 무료로 운영합니다.', pinned: true, createdAt: '2026-11-25T09:00:00', sample: true },
];

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.notices)) return s;
  } catch { /* 초기화 */ }
  return { notices: SAMPLE_NOTICES, inquiries: [], reads: {} };
}
const newId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const BoardContext = createContext(null);

export function BoardProvider({ children }) {
  const [state, setState] = useState(load);
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(state)); }, [state]);

  const addNotice = useCallback((n) => setState((s) => ({ ...s, notices: [{ ...n, id: newId('N'), createdAt: new Date().toISOString() }, ...s.notices] })), []);
  const removeNotice = useCallback((id) => setState((s) => ({ ...s, notices: s.notices.filter((n) => n.id !== id) })), []);
  const togglePin = useCallback((id) => setState((s) => ({ ...s, notices: s.notices.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)) })), []);
  const markRead = useCallback((hospitalId, ids) => setState((s) => {
    const prev = new Set(s.reads[hospitalId] || []);
    if (ids.every((i) => prev.has(i))) return s;
    return { ...s, reads: { ...s.reads, [hospitalId]: [...new Set([...prev, ...ids])] } };
  }), []);
  const addInquiry = useCallback((q) => setState((s) => ({ ...s, inquiries: [{ ...q, id: newId('Q'), status: 'open', createdAt: new Date().toISOString() }, ...s.inquiries] })), []);
  const answerInquiry = useCallback((id, answer) => setState((s) => ({ ...s, inquiries: s.inquiries.map((q) => (q.id === id ? { ...q, answer, status: 'answered', answeredAt: new Date().toISOString(), seenAnswer: false } : q)) })), []);
  const markAnswerSeen = useCallback((hospitalId) => setState((s) => (s.inquiries.some((q) => q.hospitalId === hospitalId && q.status === 'answered' && !q.seenAnswer)
    ? { ...s, inquiries: s.inquiries.map((q) => (q.hospitalId === hospitalId && q.status === 'answered' ? { ...q, seenAnswer: true } : q)) } : s)), []);

  const notices = useMemo(() => [...state.notices].sort((a, b) => (b.pinned - a.pinned) || b.createdAt.localeCompare(a.createdAt)), [state.notices]);
  const value = useMemo(() => ({
    notices, inquiries: state.inquiries, reads: state.reads,
    addNotice, removeNotice, togglePin, markRead, addInquiry, answerInquiry, markAnswerSeen,
  }), [notices, state.inquiries, state.reads, addNotice, removeNotice, togglePin, markRead, addInquiry, answerInquiry, markAnswerSeen]);
  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>;
}

export function useBoard() {
  return useContext(BoardContext);
}

// 머리글 배지용: 안 읽은 공지 + 새 답변
export function useBoardBadge(hospitalId, isAdmin) {
  const { notices, inquiries, reads } = useBoard();
  if (isAdmin) return inquiries.filter((q) => q.status === 'open').length;
  const read = new Set(reads[hospitalId] || []);
  return notices.filter((n) => !read.has(n.id)).length + inquiries.filter((q) => q.hospitalId === hospitalId && q.status === 'answered' && !q.seenAnswer).length;
}
