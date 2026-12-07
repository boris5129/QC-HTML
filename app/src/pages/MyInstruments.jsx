import { useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useData } from '../data/DataContext.jsx';
import { MANUFACTURERS, findModel, lotStatus, manufacturerName } from '../data/catalog.js';

function lotLabel(l) {
  return `${l.product} · ${l.level} · lot ${l.lot}${lotStatus(l) === 'unverified' ? ' (미검증)' : ''}`;
}

function InstrumentForm({ initial, onSave, onCancel, qcLots }) {
  const [f, setF] = useState(initial || { manufacturerId: 'mindray', model: '', label: '', qcLotIds: [] });
  const models = MANUFACTURERS.find((m) => m.id === f.manufacturerId)?.models || [];
  const group = findModel(f.manufacturerId, f.model)?.modelGroup;
  const usable = qcLots.filter((l) => !group || l.targets?.[group] || l.manufacturerId === f.manufacturerId);
  const toggle = (id) => setF({ ...f, qcLotIds: f.qcLotIds.includes(id) ? f.qcLotIds.filter((x) => x !== id) : [...f.qcLotIds, id] });
  const ok = f.model && f.label.trim();
  return (
    <form className="form grid-2 card inset" onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ ...f, label: f.label.trim() }); }}>
      <label>제조사
        <select value={f.manufacturerId} onChange={(e) => setF({ ...f, manufacturerId: e.target.value, model: '', qcLotIds: [] })}>
          {MANUFACTURERS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
      <label>모델
        <select value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} required>
          <option value="">선택</option>
          {models.map((m) => <option key={m.model}>{m.model}</option>)}
        </select>
      </label>
      <label>별칭 (병원 내부용)
        <input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="예: 1호기" required />
      </label>
      <div className="field-note">{group && <>비교 묶음: <strong>{group}</strong></>}</div>
      <fieldset className="span-2 lot-pick">
        <legend>사용 중인 QC lot</legend>
        {usable.length === 0 && <p className="muted">이 장비에 등록된 QC lot 목표값이 아직 없습니다. 운영자가 lot을 등록하면 선택할 수 있습니다.</p>}
        {usable.map((l) => (
          <label key={l.id} className="check">
            <input type="checkbox" checked={f.qcLotIds.includes(l.id)} onChange={() => toggle(l.id)} />
            <span>{lotLabel(l)} <small className="muted">유효기간 {l.expiry}</small></span>
          </label>
        ))}
      </fieldset>
      <div className="span-2 actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>취소</button>
        <button type="submit" className="btn btn-primary" disabled={!ok}>저장</button>
      </div>
    </form>
  );
}

export default function MyInstruments() {
  const { hospital } = useAuth();
  const { instruments, operators, qcLots, upsertInstrument, removeInstrument, addOperator, removeOperator } = useData();
  const mine = instruments.filter((i) => i.hospitalId === hospital.hospitalId);
  const myOps = operators.filter((o) => o.hospitalId === hospital.hospitalId);
  const [editing, setEditing] = useState(null); // null | 'new' | instrument
  const [opName, setOpName] = useState('');
  const lotById = Object.fromEntries(qcLots.map((l) => [l.id, l]));

  return (
    <div className="page">
      <h1>내 장비 · 입력자</h1>
      <p className="muted">장비와 입력자 정보는 우리 병원 화면에서만 보입니다.</p>

      <section className="section">
        <div className="section-head">
          <h2>장비</h2>
          {editing === null && <button type="button" className="btn btn-primary btn-small" onClick={() => setEditing('new')}>장비 추가</button>}
        </div>
        {editing === 'new' && (
          <InstrumentForm qcLots={qcLots} onCancel={() => setEditing(null)}
            onSave={(f) => { upsertInstrument({ ...f, hospitalId: hospital.hospitalId }); setEditing(null); }} />
        )}
        <div className="card table-card">
          <table className="table">
            <thead><tr><th>별칭</th><th>제조사 · 모델</th><th>비교 묶음</th><th>QC lot</th><th /></tr></thead>
            <tbody>
              {mine.length === 0 && <tr><td colSpan={5} className="muted">등록된 장비가 없습니다.</td></tr>}
              {mine.map((i) => (editing?.instrumentId === i.instrumentId ? (
                <tr key={i.instrumentId}><td colSpan={5}>
                  <InstrumentForm initial={i} qcLots={qcLots} onCancel={() => setEditing(null)}
                    onSave={(f) => { upsertInstrument({ ...i, ...f }); setEditing(null); }} />
                </td></tr>
              ) : (
                <tr key={i.instrumentId}>
                  <td><strong>{i.label}</strong></td>
                  <td>{manufacturerName(i.manufacturerId)} {i.model}</td>
                  <td>{i.modelGroup}</td>
                  <td className="small">{i.qcLotIds.map((id) => lotById[id]).filter(Boolean).map((l) => <div key={l.id}>{l.level} · {l.lot}</div>)}</td>
                  <td className="row-actions">
                    <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(i)}>수정</button>{' '}
                    <button type="button" className="btn btn-ghost btn-small" onClick={() => removeInstrument(i.instrumentId)}>삭제</button>
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <h2>입력자</h2>
        <p className="muted small">개인정보 최소 수집: 이름 또는 이니셜만 등록합니다. 연락처는 받지 않습니다.</p>
        <div className="chip-row">
          {myOps.map((o) => (
            <span key={o.operatorId} className="chip">{o.name}
              <button type="button" aria-label={`${o.name} 삭제`} onClick={() => removeOperator(o.operatorId)}>×</button>
            </span>
          ))}
        </div>
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (opName.trim()) { addOperator(hospital.hospitalId, opName.trim()); setOpName(''); } }}>
          <input value={opName} onChange={(e) => setOpName(e.target.value)} placeholder="이름 또는 이니셜" maxLength={20} />
          <button type="submit" className="btn btn-ghost btn-small">추가</button>
        </form>
      </section>
    </div>
  );
}
