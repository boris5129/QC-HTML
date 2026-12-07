import { useMemo, useState } from 'react';
import { ANALYTES, ANALYTE_BY_CODE, levelNo } from '../data/catalog.js';
import { entryKey } from '../data/DataContext.jsx';
import {
  ROLES, downloadEntryTemplate, extractRows, findHeaderRow, guessAnalyte, guessLevel, guessRoles, isTemplate,
  loadMapping, normName, parseNumber, readTable, readTemplate, saveMapping, signatureOf, splitText,
} from '../import/qcResults.js';

const TYPO_SD = 5;
const MAX_PREVIEW = 300;

// QC 결과 한 번에 입력: 붙여넣기 · 파일 올리기 · 입력 양식
// 저장 전에 항상 미리보기를 보여 주고, 하루 1건(다시 넣으면 수정)·최근 7일·±5SD 확인 규칙을 그대로 적용합니다.
export default function BulkImport({ ins, levels, lotSel, insLots, rows, date, range, operatorId, hospital, entries, targetFor, saveEntries, onSaved }) {
  const [mode, setMode] = useState('paste'); // paste | file | template
  const [text, setText] = useState('');
  const [src, setSrc] = useState(null); // { table, kind: 'paste'|'file'|'template', fileName, template? }
  const [roles, setRoles] = useState([]);
  const [headerRow, setHeaderRow] = useState(-1);
  const [nameMap, setNameMap] = useState({}); // normName -> code ('' = 무시)
  const [levelMap, setLevelMap] = useState({}); // normName(levelText) -> '1'|'2'|''
  const [allLevel, setAllLevel] = useState('1');
  const [step, setStep] = useState('input'); // input | map | preview
  const [usedSaved, setUsedSaved] = useState(false);
  const [error, setError] = useState('');
  const [typoOk, setTypoOk] = useState(false);
  const [done, setDone] = useState('');

  const reset = () => { setSrc(null); setStep('input'); setError(''); setTypoOk(false); setUsedSaved(false); };

  // ---------- 1. 표 받기 ----------
  function begin(table, kind, fileName) {
    setError(''); setDone(''); setTypoOk(false);
    if (!table.length) { setError('읽을 내용이 없습니다.'); return; }
    if (isTemplate(table)) {
      const t = readTemplate(table);
      if (t.instrumentId !== ins.instrumentId) { setError(`이 양식은 다른 장비(${t.instrumentId || '알 수 없음'})용입니다. 위에서 그 장비를 고르거나, 이 장비의 양식을 새로 내려받아 주세요.`); return; }
      setSrc({ table, kind: 'template', fileName, template: t });
      setStep('preview');
      return;
    }
    let hr = findHeaderRow(table);
    let r;
    if (hr < 0) {
      // 제목 줄이 없는 붙여넣기: 첫 열 = 항목명, 숫자 열 = Level 1, Level 2 순
      hr = -1;
      const width = Math.max(...table.map((x) => x.length));
      let vn = 0;
      r = Array.from({ length: width }, (_, i) => {
        if (i === 0) return 'analyte';
        const nums = table.filter((x) => parseNumber(x[i]) != null).length;
        return nums >= table.length / 2 && vn < levels.length ? `v${levels[vn++]}` : '';
      });
    } else r = guessRoles(table[hr]);
    const saved = loadMapping(ins.instrumentId);
    const sig = hr >= 0 ? signatureOf(table[hr]) : '';
    if (saved?.signature && saved.signature === sig && saved.roles?.length === r.length) { r = saved.roles; setUsedSaved(true); } else setUsedSaved(false);
    setRoles(r); setHeaderRow(hr);
    setSrc({ table, kind, fileName });
    // 항목명·레벨 자동 매칭
    const rowsX = extractRows(table, hr, r);
    const nm = {}; const lm = {};
    for (const x of rowsX) {
      const k = normName(x.name); if (!(k in nm)) nm[k] = guessAnalyte(x.name, saved?.analytes || {});
      if (x.levelText) { const lk = normName(x.levelText); if (!(lk in lm)) lm[lk] = saved?.levels?.[lk] ?? guessLevel(x.levelText); }
    }
    setNameMap(nm); setLevelMap(lm);
    const allKnown = Object.values(nm).every((c) => c !== undefined) && Object.keys(nm).every((k) => saved?.analytes && k in saved.analytes) && Object.keys(lm).every((k) => saved?.levels && k in saved.levels);
    setStep(saved?.signature === sig && allKnown && hr >= 0 ? 'preview' : 'map');
  }

  async function onFile(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try { begin(await readTable(f), 'file', f.name); } catch (err) { setError(err.message || '파일을 읽지 못했습니다.'); }
  }

  // ---------- 2. 결과 행 만들기 ----------
  const lotByLevel = useMemo(() => Object.fromEntries(levels.map((lv) => [lv, insLots.find((l) => l.id === lotSel[lv])])), [levels, insLots, lotSel]);
  const existingKeys = useMemo(() => new Set(entries.filter((e) => e.hospitalId === hospital.hospitalId).map(entryKey)), [entries, hospital.hospitalId]);

  const plan = useMemo(() => {
    if (!src || step !== 'preview') return null;
    let raw; let lotOf;
    if (src.kind === 'template') {
      raw = src.template.rows.map((x) => ({ ...x, code: ANALYTE_BY_CODE[x.name] ? x.name : '' }));
      lotOf = (lv) => insLots.find((l) => levelNo(l.level) === lv && l.lot === src.template.lots[lv]) || lotByLevel[lv];
    } else {
      raw = extractRows(src.table, headerRow, roles).map((x) => ({ ...x, code: nameMap[normName(x.name)] || '' }));
      lotOf = (lv) => lotByLevel[lv];
    }
    const hasLevelCol = roles.includes('level');
    const items = raw.map((x) => {
      let lv = x.level;
      let lot = null;
      if (!lv && x.lotText) { lot = insLots.find((l) => l.lot === x.lotText || normName(l.lot) === normName(x.lotText)); if (lot) lv = levelNo(lot.level); }
      if (!lv && hasLevelCol) lv = levelMap[normName(x.levelText)] || '';
      if (!lv && src.kind !== 'template' && !hasLevelCol && !roles.includes('lot')) lv = allLevel;
      lot = lot || (lv ? lotOf(lv) : null);
      const d = x.date || date;
      const value = parseNumber(x.raw);
      const it = { ...x, lv, lot, date: d, value, status: 'ok', note: '' };
      if (!x.code) return { ...it, status: 'skip', note: '항목 매칭 안 됨' };
      if (value == null) return { ...it, status: 'skip', note: '숫자가 아님' };
      if (!lv || !lot) return { ...it, status: 'skip', note: lv ? '이 장비에 그 레벨 lot 없음' : '레벨 모름' };
      if (d < range.min || d > range.max) return { ...it, status: 'skip', note: `입력 가능 기간(${range.min} ~ ${range.max}) 밖` };
      const t = targetFor(lot.id, ins.modelGroup, x.code);
      if (t && Math.abs(value - t.mean) > TYPO_SD * t.sd) { it.typo = true; it.note = `목표 평균 ${t.mean}에서 ${TYPO_SD}SD 넘음`; }
      it.t = t;
      return it;
    });
    // 같은 날 같은 항목·lot이 여러 번이면 마지막 값만
    const lastIdx = new Map();
    items.forEach((it, i) => { if (it.status === 'ok') lastIdx.set(`${it.date}|${it.lot.id}|${it.code}`, i); });
    items.forEach((it, i) => { if (it.status === 'ok' && lastIdx.get(`${it.date}|${it.lot.id}|${it.code}`) !== i) { it.status = 'skip'; it.note = '같은 날 중복 (마지막 값 사용)'; } });
    const list = items.filter((it) => it.status === 'ok').map((it) => {
      const a = ANALYTE_BY_CODE[it.code];
      const e = {
        date: it.date, hospitalId: hospital.hospitalId, instrumentId: ins.instrumentId, manufacturerId: ins.manufacturerId, modelGroup: ins.modelGroup,
        qcProduct: it.lot.product, qcLevel: it.lot.level, qcLot: it.lot.lot, qcLotId: it.lot.id, openedDays: null, reagentLot: it.reagent || '', calLot: it.cal || '',
        analyteCode: it.code, value: it.value, unit: a.unit, operatorId,
      };
      it.edit = existingKeys.has(entryKey(e));
      return e;
    });
    return { items, list, typos: items.filter((it) => it.status === 'ok' && it.typo).length, edits: items.filter((it) => it.edit).length, skips: items.filter((it) => it.status === 'skip').length };
  }, [src, step, roles, headerRow, nameMap, levelMap, allLevel, insLots, lotByLevel, date, range, ins, hospital.hospitalId, operatorId, existingKeys, targetFor]);

  function save() {
    setError('');
    if (!operatorId) { setError('입력자를 먼저 선택해 주세요.'); return; }
    if (!plan.list.length) { setError('저장할 값이 없습니다.'); return; }
    if (plan.typos && !typoOk) { setError(`목표에서 ${TYPO_SD}SD 넘게 떨어진 값 ${plan.typos}건을 확인했다고 체크해 주세요.`); return; }
    saveEntries(plan.list);
    if (src.kind !== 'template') saveMapping(ins.instrumentId, { signature: headerRow >= 0 ? signatureOf(src.table[headerRow]) : '', roles, analytes: nameMap, levels: levelMap });
    const days = new Set(plan.list.map((e) => e.date)).size;
    setDone(`${plan.list.length}건 저장 (${days}일치${plan.edits ? `, 기존 값 수정 ${plan.edits}건` : ''})${plan.skips ? ` · 제외 ${plan.skips}건` : ''}`);
    setText(''); reset();
    onSaved?.();
  }

  // ---------- 화면 ----------
  const header = src && headerRow >= 0 ? src.table[headerRow] : null;
  const sampleRows = src ? src.table.slice(headerRow + 1, headerRow + 4) : [];
  const names = Object.keys(nameMap);
  const firstName = (k) => extractRows(src.table, headerRow, roles).find((x) => normName(x.name) === k)?.name || k;
  const levelKeys = Object.keys(levelMap);
  const needAllLevel = src && src.kind !== 'template' && !roles.includes('level') && !roles.includes('lot') && roles.includes('value');

  return (
    <div className="card bulk">
      <div className="bulk-head">
        <h2>한 번에 입력</h2>
        <div className="seg">
          {[['paste', '붙여넣기'], ['file', '장비 파일 올리기'], ['template', '입력 양식']].map(([k, l]) => (
            <button key={k} type="button" className={mode === k ? 'on' : ''} onClick={() => { setMode(k); reset(); }}>{l}</button>
          ))}
        </div>
      </div>

      {step === 'input' && mode === 'paste' && (
        <div className="bulk-body">
          <p className="muted small">엑셀이나 LIS 화면에서 결과를 복사해 붙여넣으세요. 예: <code>항목 · Level 1 · Level 2</code> 세 열, 또는 <code>날짜 · 항목 · 레벨 · 결과</code>처럼 한 줄에 한 값. 표 안 입력칸에 바로 붙여넣어도 아래 방향으로 채워집니다.</p>
          <textarea className="bulk-text" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'GLU\t103\t241\nALT\t32\t118'} />
          <div className="actions left"><button type="button" className="btn btn-primary" disabled={!text.trim()} onClick={() => begin(splitText(text), 'paste')}>읽기</button></div>
        </div>
      )}
      {step === 'input' && mode === 'file' && (
        <div className="bulk-body">
          <p className="muted small">장비나 LIS에서 내보낸 CSV·엑셀(.xlsx) 파일을 올리세요. 열 제목(항목, 결과, 레벨, lot, 날짜)을 보고 자동으로 맞추고, 처음 한 번만 확인하면 이 장비에서는 다음부터 그대로 적용합니다.</p>
          <label className="btn btn-ghost file-btn">파일 고르기<input type="file" accept=".csv,.txt,.tsv,.xlsx,.xls" onChange={onFile} hidden /></label>
        </div>
      )}
      {step === 'input' && mode === 'template' && (
        <div className="bulk-body">
          <p className="muted small">이 장비와 지금 고른 QC lot이 미리 채워진 엑셀 양식입니다. 측정값만 채워서 올리면 매칭 확인 없이 미리보기로 바로 갑니다.</p>
          <div className="actions left">
            <button type="button" className="btn btn-ghost" onClick={() => downloadEntryTemplate({ ins, lotsByLevel: lotByLevel, rows, date })}>입력 양식 내려받기 (.xlsx)</button>
            <label className="btn btn-primary file-btn">채운 양식 올리기<input type="file" accept=".xlsx" onChange={onFile} hidden /></label>
          </div>
        </div>
      )}

      {step === 'map' && src && (
        <div className="bulk-body">
          <p className="info-line">{src.fileName ? `${src.fileName} · ` : ''}처음 보는 형식이라 매칭을 확인해 주세요. 저장하면 이 장비에서는 다음부터 자동으로 적용됩니다.</p>
          <h3>1. 열 역할</h3>
          <div className="table-scroll">
            <table className="table map-table">
              <thead><tr>{roles.map((_, i) => <th key={i}>{header ? String(header[i] ?? '') || `${i + 1}열` : `${i + 1}열`}</th>)}</tr></thead>
              <tbody>
                <tr>{roles.map((r, i) => (
                  <td key={i}><select value={r} aria-label={`${i + 1}열 역할`} onChange={(e) => setRoles(roles.map((x, j) => (j === i ? e.target.value : x)))}>
                    {ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select></td>
                ))}</tr>
                {sampleRows.map((row, ri) => <tr key={ri} className="muted small">{roles.map((_, i) => <td key={i}>{String(row[i] ?? '')}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
          {needAllLevel && (
            <label className="check-inline">레벨 열이 없습니다. 모든 값의 레벨:
              <select value={allLevel} onChange={(e) => setAllLevel(e.target.value)}>{levels.map((lv) => <option key={lv} value={lv}>Level {lv}</option>)}</select>
            </label>
          )}
          {roles.includes('analyte') && (
            <>
              <h3>2. 항목명 매칭 <span className="muted small">파일에 적힌 이름 → 나란히 항목</span></h3>
              <div className="name-map">
                {names.map((k) => (
                  <label key={k} className={nameMap[k] ? '' : 'unmatched'}>
                    <span>{firstName(k)}</span>
                    <select value={nameMap[k] || ''} onChange={(e) => setNameMap({ ...nameMap, [k]: e.target.value })}>
                      <option value="">무시</option>
                      {ANALYTES.map((a) => <option key={a.code} value={a.code}>{a.label} · {a.nameKo}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </>
          )}
          {roles.includes('level') && levelKeys.length > 0 && (
            <>
              <h3>3. 레벨 매칭</h3>
              <div className="name-map">
                {levelKeys.map((k) => (
                  <label key={k} className={levelMap[k] ? '' : 'unmatched'}><span>{k}</span>
                    <select value={levelMap[k] || ''} onChange={(e) => setLevelMap({ ...levelMap, [k]: e.target.value })}>
                      <option value="">무시</option>{levels.map((lv) => <option key={lv} value={lv}>Level {lv}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </>
          )}
          <div className="actions left">
            <button type="button" className="btn btn-ghost" onClick={reset}>취소</button>
            <button type="button" className="btn btn-primary" disabled={!roles.includes('analyte') || !roles.some((r) => /^v|^value$/.test(r))} onClick={() => setStep('preview')}>미리보기</button>
          </div>
        </div>
      )}

      {step === 'preview' && plan && (
        <div className="bulk-body">
          <p className="info-line">
            {src.kind === 'template' ? '나란히 입력 양식을 읽었습니다.' : usedSaved ? '이 장비에 저장된 매칭을 적용했습니다.' : '매칭을 적용했습니다.'}
            {' '}저장 {plan.list.length}건{plan.edits ? ` (기존 값 수정 ${plan.edits}건)` : ''} · 제외 {plan.skips}건
            {src.kind !== 'template' && <button type="button" className="btn btn-ghost btn-small" onClick={() => setStep('map')}>매칭 수정</button>}
          </p>
          <div className="table-scroll preview-scroll">
            <table className="table preview-table">
              <thead><tr><th>줄</th><th>측정일</th><th>항목</th><th>레벨 · lot</th><th className="num">값</th><th>상태</th></tr></thead>
              <tbody>
                {plan.items.slice(0, MAX_PREVIEW).map((it, i) => (
                  <tr key={i} className={it.status === 'skip' ? 'row-skip' : it.typo ? 'row-typo' : ''}>
                    <td className="small muted">{it.rowNo}</td>
                    <td>{it.date}</td>
                    <td>{it.code ? ANALYTE_BY_CODE[it.code].label : <span className="muted">{it.name}</span>}</td>
                    <td className="small">{it.lot ? `${it.lot.level} · ${it.lot.lot}` : '–'}</td>
                    <td className="num">{it.value ?? String(it.raw ?? '')}</td>
                    <td className="small">{it.status === 'skip' ? `제외: ${it.note}` : it.typo ? `확인 필요: ${it.note}` : it.edit ? '수정' : '새로 저장'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {plan.items.length > MAX_PREVIEW && <p className="muted small">앞 {MAX_PREVIEW}줄만 보여 줍니다. 저장은 전체에 적용됩니다.</p>}
          </div>
          {plan.typos > 0 && (
            <label className="check-inline warn-line"><input type="checkbox" checked={typoOk} onChange={(e) => setTypoOk(e.target.checked)} /> 목표에서 {TYPO_SD}SD 넘게 떨어진 값 {plan.typos}건의 자릿수·단위를 확인했습니다</label>
          )}
          <div className="actions left">
            <button type="button" className="btn btn-ghost" onClick={reset}>취소</button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={!plan.list.length}>{plan.list.length}건 저장</button>
          </div>
        </div>
      )}

      {error && <p className="form-error" role="alert">{error}</p>}
      {done && <p className="form-ok" role="status">{done}</p>}
    </div>
  );
}
