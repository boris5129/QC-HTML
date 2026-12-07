import { useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useData } from '../data/DataContext.jsx';
import { ANALYTE_BY_CODE, LEVEL_CLASSES, MANUFACTURERS, lotStatus } from '../data/catalog.js';
import { SUPPORTED_FORMATS, defaultLevelClass, downloadTemplate, readTargetFile } from '../import/formats.js';
import { fmt } from '../lib/stats.js';

function StatusBadge({ status }) {
  return status === 'verified' ? <span className="badge badge-approved">정식</span> : <span className="badge badge-pending">미검증</span>;
}

// 파일 올리기 → 미리보기 → 저장
function LotUpload({ role }) {
  const { session } = useAuth();
  const { registerLots } = useData();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [report, setReport] = useState(null);

  const onFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true); setReport(null);
    const r = await readTargetFile(file);
    setResult({ ...r, fileName: file.name });
    setBusy(false);
  };

  const save = () => {
    setReport(registerLots(result.lots, { role, hospitalId: session.hospitalId }));
    setResult(null);
  };

  const setLevelClass = (i, v) => setResult({ ...result, lots: result.lots.map((l, k) => (k === i ? { ...l, levelClass: v } : l)) });

  return (
    <section className="card section">
      <h2>목표값 파일 올리기</h2>
      <p className="muted small">읽을 수 있는 양식: {SUPPORTED_FORMATS.join(' · ')}. 양식이 다른 파일은 읽지 않습니다.
        {role === 'admin' ? ' 운영자가 올린 목표값은 바로 정식 기준이 됩니다.' : ' 병원이 올린 목표값은 "미검증"으로 바로 쓸 수 있고, 운영자 승인 후 정식 기준이 됩니다.'}</p>
      <div className="upload-row">
        <label className="btn btn-primary file-btn">
          {busy ? '읽는 중…' : '파일 선택 (.pdf, .xlsx)'}
          <input type="file" accept=".pdf,.xlsx" onChange={onFile} disabled={busy} hidden />
        </label>
        <button type="button" className="btn btn-ghost" onClick={downloadTemplate}>표준 엑셀 양식 내려받기</button>
      </div>

      {result && !result.ok && (
        <div className="form-error" role="alert"><strong>{result.fileName}</strong>: 읽지 못했습니다.<ul>{result.errors.slice(0, 10).map((e) => <li key={e}>{e}</li>)}</ul>{result.errors.length > 10 && <p>외 {result.errors.length - 10}건</p>}</div>
      )}

      {result?.ok && (
        <div className="preview">
          <p><strong>{result.fileName}</strong> · 읽은 양식: {result.format}. 아래 내용을 확인한 뒤 저장해 주세요.</p>
          {result.warnings?.length > 0 && <ul className="muted small">{result.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          {result.lots.map((l, i) => {
            const groups = Object.keys(l.targets);
            const codes = [...new Set(groups.flatMap((g) => Object.keys(l.targets[g])))];
            const lvNum = String(l.level).replace(/[^0-9]/g, '');
            return (
              <div key={l.lot + l.level} className="preview-lot">
                <div className="preview-head">
                  <strong>{l.product} · {l.level} · lot {l.lot}</strong>
                  <span className="muted small">유효기간 {l.expiry || '–'} · 장비 묶음 {groups.length}개 · 항목 {codes.length}개</span>
                  <label className="small">레벨 구분{' '}
                    <select value={l.levelClass} onChange={(e) => setLevelClass(i, e.target.value)} disabled={lvNum === '1'}>
                      {LEVEL_CLASSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                    {lvNum === '1' && <span className="muted"> (Level 1은 항상 N)</span>}
                  </label>
                </div>
                <div className="table-scroll">
                  <table className="table mini">
                    <thead><tr><th>항목</th>{groups.map((g) => <th key={g} className="num">{g}</th>)}</tr></thead>
                    <tbody>
                      {codes.map((c) => (
                        <tr key={c}>
                          <td>{ANALYTE_BY_CODE[c]?.label || c} <span className="muted small">{ANALYTE_BY_CODE[c]?.unit}</span></td>
                          {groups.map((g) => {
                            const t = l.targets[g][c];
                            return <td key={g} className="num small">{t ? `${t.mean} ± ${fmt(2 * t.sd, String(t.sd).split('.')[1]?.length || 0)}` : '–'}</td>;
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
          <div className="actions">
            <button type="button" className="btn btn-ghost" onClick={() => setResult(null)}>취소</button>
            <button type="button" className="btn btn-primary" onClick={save}>확인했습니다, 저장</button>
          </div>
        </div>
      )}

      {report && (
        <div className="form-ok" role="status">
          {report.map((r) => (
            <div key={r.lotId}>{r.label}: {r.merged ? '기존 lot에 합침' : '새 lot 등록'} · 장비 묶음 {r.added.length}개 저장
              {r.skipped.length > 0 && <> · 이미 정식 목표값이 있어 건너뜀: {r.skipped.join(', ')}</>}</div>
          ))}
        </div>
      )}
    </section>
  );
}

function BareLotForm({ role }) {
  const { session } = useAuth();
  const { registerBareLot } = useData();
  const [f, setF] = useState({ manufacturer: '', manufacturerId: 'mindray', product: '', level: 'Level 1', lot: '', expiry: '' });
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    const r = registerBareLot({ ...f, manufacturer: f.manufacturer || MANUFACTURERS.find((m) => m.id === f.manufacturerId)?.name, levelClass: defaultLevelClass(f.level) }, { role, hospitalId: session.hospitalId });
    setMsg(r.ok ? { ok: true, text: '등록했습니다. 내 장비 화면에서 이 lot을 선택하면 입력할 수 있습니다. 3곳 이상·5일 이상 입력이 쌓이면 임시 기준(미검증)이 만들어집니다.' } : { ok: false, text: r.message });
    if (r.ok) setF({ ...f, lot: '', expiry: '' });
  };
  return (
    <section className="card section">
      <h2>목표값 자료 없이 lot만 등록</h2>
      <p className="muted small">제조사 목표값 파일이 없을 때 사용합니다. 입력값이 쌓이면 집계로 임시 기준을 만들고 "미검증"으로 표시합니다.</p>
      <form className="form grid-3" onSubmit={submit}>
        <label>장비 제조사
          <select value={f.manufacturerId} onChange={set('manufacturerId')}>{MANUFACTURERS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        </label>
        <label>QC 물질 제조사<input value={f.manufacturer} onChange={set('manufacturer')} placeholder="예: Bio-Rad" /></label>
        <label>제품명<input value={f.product} onChange={set('product')} required placeholder="예: Lyphochek Assayed Chemistry" /></label>
        <label>레벨
          <select value={f.level} onChange={set('level')}>{['Level 1', 'Level 2', 'Level 3'].map((l) => <option key={l}>{l}</option>)}</select>
        </label>
        <label>lot<input value={f.lot} onChange={set('lot')} required /></label>
        <label>유효기간<input type="date" value={f.expiry} onChange={set('expiry')} /></label>
        <div className="span-3 actions"><button type="submit" className="btn btn-primary">lot 등록</button></div>
      </form>
      {msg && <p className={msg.ok ? 'form-ok' : 'form-error'}>{msg.text}</p>}
    </section>
  );
}

function LotList({ admin }) {
  const { qcLots, approveLot, removeLot } = useData();
  return (
    <section className="section">
      <h2>등록된 QC lot</h2>
      <div className="card table-card">
        <table className="table">
          <thead><tr><th>제품 · 레벨</th><th>lot</th><th>구분</th><th>유효기간</th><th className="num">장비 묶음</th><th>출처</th><th>상태</th>{admin && <th />}</tr></thead>
          <tbody>
            {qcLots.map((l) => {
              const st = lotStatus(l);
              return (
                <tr key={l.id}>
                  <td>{l.product} · {l.level}</td>
                  <td className="num">{l.lot}</td>
                  <td>{l.levelClass}</td>
                  <td className="small">{l.expiry || '–'}</td>
                  <td className="num">{Object.keys(l.targets || {}).length}</td>
                  <td className="small muted">{l.builtin ? '제조사 Value Sheet (내장)' : l.source}</td>
                  <td><StatusBadge status={st} />{!Object.keys(l.targets || {}).length && <span className="muted small"> 목표값 없음</span>}</td>
                  {admin && (
                    <td className="row-actions">
                      {st === 'unverified' && Object.keys(l.targets || {}).length > 0 && <button type="button" className="btn btn-primary btn-small" onClick={() => approveLot(l.id)}>정식 승인</button>}{' '}
                      {!l.builtin && !l.sample && <button type="button" className="btn btn-ghost btn-small" onClick={() => removeLot(l.id)}>삭제</button>}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ProvisionalList() {
  const { provisionalList, lotById, approveAggregate } = useData();
  return (
    <section className="section">
      <h2>임시 기준 (입력값 집계, 미검증)</h2>
      <p className="muted small">목표값 파일이 없는 lot에서 서로 다른 병원 3곳 이상·5일 이상 입력이 쌓인 항목입니다. 승인하면 그 시점의 값으로 정식 기준이 됩니다.</p>
      <div className="card table-card">
        <table className="table">
          <thead><tr><th>lot</th><th>장비 묶음</th><th>항목</th><th className="num">평균</th><th className="num">SD</th><th className="num">근거</th><th /></tr></thead>
          <tbody>
            {provisionalList.length === 0 && <tr><td colSpan={7} className="muted">승인 대기 중인 임시 기준이 없습니다.</td></tr>}
            {provisionalList.map((p) => {
              const l = lotById[p.lotId];
              return (
                <tr key={`${p.lotId}|${p.group}|${p.code}`}>
                  <td>{l?.product} · {l?.level} · {l?.lot}</td>
                  <td>{p.group}</td>
                  <td>{ANALYTE_BY_CODE[p.code]?.label}</td>
                  <td className="num">{fmt(p.mean, 3)}</td>
                  <td className="num">{fmt(p.sd, 3)}</td>
                  <td className="num small">{p.n}건 · {p.hospitals}곳 · {p.days}일</td>
                  <td className="row-actions"><button type="button" className="btn btn-primary btn-small" onClick={() => approveAggregate(p.lotId, p.group, p.code, p)}>정식 승인</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function HospitalLots() {
  return (
    <div className="page">
      <h1>QC lot 등록</h1>
      <p className="muted">목록에 없는 QC lot을 등록합니다. 등록한 lot은 "내 장비 · 입력자" 화면에서 장비에 연결해 사용합니다.</p>
      <LotUpload role="hospital" />
      <BareLotForm role="hospital" />
      <LotList admin={false} />
    </div>
  );
}

export function AdminLots() {
  return (
    <div className="page">
      <h1>목표값 · lot 관리</h1>
      <p className="muted">운영자 전용. 제조사 목표값 등록, 병원이 올린 미검증 lot 승인, 임시 기준 승인을 합니다.</p>
      <LotUpload role="admin" />
      <ProvisionalList />
      <LotList admin />
      <BareLotForm role="admin" />
    </div>
  );
}
