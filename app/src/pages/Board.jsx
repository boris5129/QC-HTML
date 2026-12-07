import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { INQUIRY_CATEGORIES, NOTICE_CATEGORIES, useBoard } from '../data/BoardContext.jsx';

const fmtTime = (iso) => (iso ? iso.slice(0, 16).replace('T', ' ') : '');
const PRIVACY_NOTE = '환자 정보, 실제 병원 QC 원본 파일, 비밀번호는 적지 마세요.';

function NoticeList({ notices, admin, onRemove, onPin, readSet }) {
  const [open, setOpen] = useState(notices[0]?.id || null);
  if (!notices.length) return <p className="muted">공지가 없습니다.</p>;
  return (
    <ul className="board-list">
      {notices.map((n) => (
        <li key={n.id} className={`board-item${open === n.id ? ' open' : ''}`}>
          <button type="button" className="board-title" onClick={() => setOpen(open === n.id ? null : n.id)} aria-expanded={open === n.id}>
            {n.pinned && <span className="badge badge-approved">고정</span>}
            <span className="badge badge-cat">{n.category}</span>
            <strong>{n.title}</strong>
            {readSet && !readSet.has(n.id) && <span className="new-dot" aria-label="새 공지">N</span>}
            <span className="muted small board-date">{fmtTime(n.createdAt).slice(0, 10)}</span>
          </button>
          {open === n.id && (
            <div className="board-body">
              <p>{n.body}</p>
              {admin && (
                <div className="actions left">
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => onPin(n.id)}>{n.pinned ? '고정 해제' : '위에 고정'}</button>
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => onRemove(n.id)}>삭제</button>
                </div>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function InquiryItem({ q, admin, hospitalName, onAnswer }) {
  const [text, setText] = useState(q.answer || '');
  return (
    <li className="board-item open">
      <div className="board-title static">
        <span className={`badge ${q.status === 'answered' ? 'badge-approved' : 'badge-pending'}`}>{q.status === 'answered' ? '답변 완료' : '답변 대기'}</span>
        <span className="badge badge-cat">{q.category}</span>
        <strong>{q.title}</strong>
        {admin && <span className="muted small">{hospitalName}</span>}
        <span className="muted small board-date">{fmtTime(q.createdAt)}</span>
      </div>
      <div className="board-body">
        <p>{q.body}</p>
        {q.answer && !admin && <div className="answer"><strong>운영자 답변</strong> <span className="muted small">{fmtTime(q.answeredAt)}</span><p>{q.answer}</p></div>}
        {admin && (
          <div className="answer-form">
            <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="답변을 적어 주세요" aria-label="답변" />
            <div className="actions left">
              <button type="button" className="btn btn-primary btn-small" disabled={!text.trim()} onClick={() => onAnswer(q.id, text.trim())}>{q.answer ? '답변 수정' : '답변 등록'}</button>
              {q.answeredAt && <span className="muted small">답변 {fmtTime(q.answeredAt)}</span>}
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

// 병원 화면: 공지 읽기 + 문의 남기기
export function HospitalBoard() {
  const { hospital } = useAuth();
  const { notices, inquiries, reads, markRead, addInquiry, markAnswerSeen } = useBoard();
  const [tab, setTab] = useState('notice');
  const [form, setForm] = useState({ category: INQUIRY_CATEGORIES[0], title: '', body: '' });
  const [ok, setOk] = useState('');
  const mine = inquiries.filter((q) => q.hospitalId === hospital.hospitalId);
  const [readSnapshot] = useState(() => new Set(reads[hospital.hospitalId] || []));

  useEffect(() => { markRead(hospital.hospitalId, notices.map((n) => n.id)); }, [hospital.hospitalId, notices, markRead]);
  useEffect(() => { if (tab === 'inquiry') markAnswerSeen(hospital.hospitalId); }, [tab, hospital.hospitalId, markAnswerSeen, inquiries]);

  const submit = (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.body.trim()) return;
    addInquiry({ hospitalId: hospital.hospitalId, category: form.category, title: form.title.trim().slice(0, 80), body: form.body.trim().slice(0, 2000) });
    setForm({ ...form, title: '', body: '' });
    setOk('문의를 남겼습니다. 답변이 달리면 메뉴에 표시됩니다.');
  };
  const newAnswers = mine.filter((q) => q.status === 'answered' && !q.seenAnswer).length;

  return (
    <div className="page">
      <h1>공지 · 문의</h1>
      <div className="seg board-tabs">
        <button type="button" className={tab === 'notice' ? 'on' : ''} onClick={() => setTab('notice')}>공지사항</button>
        <button type="button" className={tab === 'inquiry' ? 'on' : ''} onClick={() => setTab('inquiry')}>문의하기{newAnswers ? ` (새 답변 ${newAnswers})` : ''}</button>
      </div>
      {tab === 'notice' ? (
        <div className="card section"><NoticeList notices={notices} readSet={readSnapshot} /></div>
      ) : (
        <>
          <form className="card section form" onSubmit={submit}>
            <h2>문의 남기기</h2>
            <p className="muted small">{PRIVACY_NOTE}</p>
            <label>종류
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{INQUIRY_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
            </label>
            <label>제목<input value={form.title} maxLength={80} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></label>
            <label>내용<textarea rows={5} value={form.body} maxLength={2000} onChange={(e) => setForm({ ...form, body: e.target.value })} required /></label>
            <div className="actions"><button type="submit" className="btn btn-primary">문의 등록</button></div>
            {ok && <p className="form-ok" role="status">{ok}</p>}
          </form>
          <section className="card section">
            <h2>내 문의 <span className="muted small">{mine.length}건</span></h2>
            {mine.length ? <ul className="board-list">{mine.map((q) => <InquiryItem key={q.id} q={q} />)}</ul> : <p className="muted">남긴 문의가 없습니다.</p>}
          </section>
        </>
      )}
    </div>
  );
}

// 관리자 화면: 공지 등록·관리 + 문의 답변
export function AdminBoard() {
  const { hospitals } = useAuth();
  const { notices, inquiries, addNotice, removeNotice, togglePin, answerInquiry } = useBoard();
  const [tab, setTab] = useState('inquiry');
  const [filter, setFilter] = useState('open');
  const [form, setForm] = useState({ category: NOTICE_CATEGORIES[0], title: '', body: '', pinned: false });
  const [ok, setOk] = useState('');
  const nameOf = (id) => hospitals.find((h) => h.hospitalId === id)?.name || '알 수 없는 기관';
  const openCount = inquiries.filter((q) => q.status === 'open').length;
  const shown = filter === 'open' ? inquiries.filter((q) => q.status === 'open') : inquiries;

  const submit = (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.body.trim()) return;
    addNotice({ category: form.category, title: form.title.trim().slice(0, 80), body: form.body.trim().slice(0, 4000), pinned: form.pinned });
    setForm({ ...form, title: '', body: '', pinned: false });
    setOk('공지를 올렸습니다.');
  };

  return (
    <div className="page">
      <h1>공지 · 문의 관리</h1>
      <div className="seg board-tabs">
        <button type="button" className={tab === 'inquiry' ? 'on' : ''} onClick={() => setTab('inquiry')}>문의 답변{openCount ? ` (대기 ${openCount})` : ''}</button>
        <button type="button" className={tab === 'notice' ? 'on' : ''} onClick={() => setTab('notice')}>공지 관리</button>
      </div>
      {tab === 'inquiry' ? (
        <section className="card section">
          <div className="section-head">
            <h2>문의 <span className="muted small">전체 {inquiries.length}건</span></h2>
            <div className="seg">
              <button type="button" className={filter === 'open' ? 'on' : ''} onClick={() => setFilter('open')}>답변 대기</button>
              <button type="button" className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>전체</button>
            </div>
          </div>
          {shown.length ? <ul className="board-list">{shown.map((q) => <InquiryItem key={q.id} q={q} admin hospitalName={nameOf(q.hospitalId)} onAnswer={answerInquiry} />)}</ul> : <p className="muted">{filter === 'open' ? '답변 대기 중인 문의가 없습니다.' : '문의가 없습니다.'}</p>}
        </section>
      ) : (
        <>
          <form className="card section form" onSubmit={submit}>
            <h2>공지 올리기</h2>
            <p className="muted small">모든 승인 기관에 보입니다. 판단 문구(이상, 문제, 사용 중지 등)는 쓰지 않습니다.</p>
            <label>분류<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{NOTICE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label>제목<input value={form.title} maxLength={80} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></label>
            <label>내용<textarea rows={6} value={form.body} maxLength={4000} onChange={(e) => setForm({ ...form, body: e.target.value })} required /></label>
            <label className="check"><input type="checkbox" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} /> 목록 위에 고정</label>
            <div className="actions"><button type="submit" className="btn btn-primary">공지 등록</button></div>
            {ok && <p className="form-ok" role="status">{ok}</p>}
          </form>
          <section className="card section"><h2>올린 공지 <span className="muted small">{notices.length}건</span></h2><NoticeList notices={notices} admin onRemove={removeNotice} onPin={togglePin} /></section>
        </>
      )}
    </div>
  );
}
