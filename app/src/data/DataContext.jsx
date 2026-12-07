import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BUILTIN_QC_LOTS, findModel } from './catalog.js';
import { SAMPLE_INSTRUMENTS, SAMPLE_OPERATORS, SAMPLE_QC_LOTS, buildSampleEntries } from './sampleData.js';
import { MIN_HOSPITALS, mean as avg, sd as stdev } from '../lib/stats.js';
import { lotSlug } from '../import/formats.js';

export const PROVISIONAL_MIN_DAYS = 5;
export const RETENTION_YEARS = 3; // QC 입력값 보관 기간 (측정일 기준)

// DB 없는 단계의 데이터 저장소.
// - 샘플 입력값: 매번 고정 시드로 생성 (저장하지 않음, 용량 절약)
// - 사용자가 입력·등록한 값: localStorage에 저장, 같은 키의 샘플 값을 덮어씀
// 11단계에서 이 파일의 함수들을 DB 호출로 바꿉니다.

const KEY = 'qc.mock.data.v1';

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.entries)) return s;
  } catch { /* 초기화 */ }
  return { instruments: [], removedInstrumentIds: [], operators: [], removedOperatorIds: [], entries: [], qcLots: [], events: [], checklists: {}, deletedHospitalIds: [], withdrawnHospitalIds: [] };
}

// 하루 1건 규칙의 키: 같은 병원·날짜·장비 묶음·QC lot(레벨 포함)·항목
export function checklistKey(e) {
  return [e.hospitalId, e.date, e.modelGroup, e.qcLotId, e.analyteCode].join('|');
}

export function entryKey(e) {
  return [e.hospitalId, e.date, e.manufacturerId, e.modelGroup, e.qcLotId, e.analyteCode].join('|');
}

const DataContext = createContext(null);

export function DataProvider({ children }) {
  const [state, setState] = useState(load);
  const sampleEntries = useMemo(() => buildSampleEntries(), []);

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(state)); }, [state]);

  const instruments = useMemo(() => {
    const removed = new Set(state.removedInstrumentIds);
    const own = new Map(state.instruments.map((i) => [i.instrumentId, i]));
    const merged = SAMPLE_INSTRUMENTS.filter((i) => !removed.has(i.instrumentId)).map((i) => own.get(i.instrumentId) || i);
    for (const i of state.instruments) if (!SAMPLE_INSTRUMENTS.some((s) => s.instrumentId === i.instrumentId) && !removed.has(i.instrumentId)) merged.push(i);
    return merged.map((i) => ({ ...i, modelGroup: findModel(i.manufacturerId, i.model)?.modelGroup || i.model }));
  }, [state.instruments, state.removedInstrumentIds]);

  const operators = useMemo(() => {
    const removed = new Set(state.removedOperatorIds);
    const gone = new Set([...(state.withdrawnHospitalIds || []), ...(state.deletedHospitalIds || [])]);
    return [...SAMPLE_OPERATORS, ...state.operators].filter((o) => !removed.has(o.operatorId) && !gone.has(o.hospitalId));
  }, [state.operators, state.removedOperatorIds, state.withdrawnHospitalIds, state.deletedHospitalIds]);

  const entries = useMemo(() => {
    const map = new Map(sampleEntries.map((e) => [entryKey(e), e]));
    for (const e of state.entries) map.set(entryKey(e), e);
    const deleted = new Set(state.deletedHospitalIds || []);
    const cutoff = new Date(); cutoff.setFullYear(cutoff.getFullYear() - RETENTION_YEARS);
    const minDate = cutoff.toISOString().slice(0, 10);
    return [...map.values()].filter((e) => !deleted.has(e.hospitalId) && e.date >= minDate);
  }, [sampleEntries, state.entries, state.deletedHospitalIds]);

  // QC lot: 내장(제조사 자료) + 샘플 + 업로드. 같은 id면 업로드 쪽이 덮어씀
  const qcLots = useMemo(() => {
    const map = new Map([...BUILTIN_QC_LOTS, ...SAMPLE_QC_LOTS].map((l) => [l.id, l]));
    for (const l of state.qcLots) map.set(l.id, { ...map.get(l.id), ...l });
    return [...map.values()];
  }, [state.qcLots]);
  const lotById = useMemo(() => Object.fromEntries(qcLots.map((l) => [l.id, l])), [qcLots]);

  // 임시 기준용 입력값 색인 (lot|묶음|항목 → 값 목록)
  const aggIndex = useMemo(() => {
    const idx = new Map();
    for (const e of entries) {
      const k = `${e.qcLotId}|${e.modelGroup}|${e.analyteCode}`;
      if (!idx.has(k)) idx.set(k, { values: [], hospitals: new Set(), dates: new Set() });
      const x = idx.get(k); x.values.push(e.value); x.hospitals.add(e.hospitalId); x.dates.add(e.date);
    }
    return idx;
  }, [entries]);

  // 목표값 찾기: 파일 목표값 → 관리자 승인 집계 기준 → 임시 기준(미검증) 순서
  const targetFor = useCallback((lotId, group, code) => {
    const lot = lotById[lotId];
    if (!lot) return null;
    const t = lot.targets?.[group]?.[code];
    if (t) return { ...t, status: lot.groupStatus?.[group] === 'verified' ? 'verified' : 'unverified', source: 'file' };
    const a = lot.approvedAggregate?.[group]?.[code];
    if (a) return { ...a, status: 'verified', source: 'aggregate' };
    if (lot.targets?.[group] && code in lot.targets[group]) return null; // 시트에 공란으로 명시된 항목
    const x = aggIndex.get(`${lotId}|${group}|${code}`);
    if (x && x.hospitals.size >= MIN_HOSPITALS && x.dates.size >= PROVISIONAL_MIN_DAYS && x.values.length > 1) {
      return { mean: avg(x.values), sd: stdev(x.values), status: 'unverified', source: 'aggregate', n: x.values.length, hospitals: x.hospitals.size, days: x.dates.size };
    }
    return null;
  }, [lotById, aggIndex]);

  // 임시 기준 후보 목록 (관리자 승인 화면용)
  const provisionalList = useMemo(() => {
    const out = [];
    for (const k of aggIndex.keys()) {
      const [lotId, group, code] = k.split('|');
      const t = targetFor(lotId, group, code);
      if (t && t.source === 'aggregate' && t.status === 'unverified') out.push({ lotId, group, code, ...t });
    }
    return out;
  }, [aggIndex, targetFor]);

  const logEvent = useCallback((type, data) => {
    setState((s) => ({ ...s, events: [...s.events.slice(-4999), { type, at: new Date().toISOString(), ...data }] }));
  }, []);

  const upsertInstrument = useCallback((ins) => {
    setState((s) => {
      const instrumentId = ins.instrumentId || `U${Date.now().toString(36)}`;
      const rest = s.instruments.filter((i) => i.instrumentId !== instrumentId);
      return { ...s, instruments: [...rest, { ...ins, instrumentId }] };
    });
  }, []);

  const removeInstrument = useCallback((instrumentId) => {
    setState((s) => ({ ...s, instruments: s.instruments.filter((i) => i.instrumentId !== instrumentId), removedInstrumentIds: [...s.removedInstrumentIds, instrumentId] }));
  }, []);

  const addOperator = useCallback((hospitalId, name) => {
    setState((s) => ({ ...s, operators: [...s.operators, { operatorId: `UO${Date.now().toString(36)}`, hospitalId, name }] }));
  }, []);

  const removeOperator = useCallback((operatorId) => {
    setState((s) => ({ ...s, operators: s.operators.filter((o) => o.operatorId !== operatorId), removedOperatorIds: [...s.removedOperatorIds, operatorId] }));
  }, []);

  // 저장: 같은 키가 있으면 수정(하루 1건 규칙)
  const saveEntries = useCallback((list) => {
    const now = new Date().toISOString();
    setState((s) => {
      const map = new Map(s.entries.map((e) => [entryKey(e), e]));
      for (const e of list) {
        const k = entryKey(e);
        const prev = map.get(k);
        map.set(k, { ...e, entryId: prev?.entryId || `E${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, createdAt: prev?.createdAt || now, updatedAt: now });
      }
      const events = [...s.events.slice(-4999), { type: 'entry_created', at: now, hospitalId: list[0]?.hospitalId, date: list[0]?.date, count: list.length }];
      return { ...s, entries: [...map.values()], events };
    });
  }, []);

  // 파일에서 읽은 lot 등록: 같은 제품·레벨·lot이면 장비 묶음 단위로 합침
  // 관리자 → 정식, 병원 → 미검증. 이미 정식인 묶음은 병원이 덮어쓰지 못함
  const registerLots = useCallback((parsed, { role, hospitalId }) => {
    const report = [];
    const list = [...state.qcLots];
    for (const p of parsed) {
      const existing = qcLots.find((l) => l.product === p.product && l.level === p.level && String(l.lot) === String(p.lot));
      const base = existing || {
        id: lotSlug(p), manufacturer: p.manufacturer, manufacturerId: p.manufacturerId, product: p.product, level: p.level, levelClass: p.levelClass,
        lot: String(p.lot), expiry: p.expiry, targets: {}, groupStatus: {}, source: `${role === 'admin' ? '운영자' : '병원'} 업로드`, uploadedBy: hospitalId || 'admin', uploadedAt: new Date().toISOString(),
      };
      const targets = { ...base.targets }; const groupStatus = { ...base.groupStatus };
      const added = []; const skipped = [];
      for (const [g, vals] of Object.entries(p.targets)) {
        if (groupStatus[g] === 'verified' && role !== 'admin') { skipped.push(g); continue; }
        targets[g] = vals; groupStatus[g] = role === 'admin' ? 'verified' : 'unverified'; added.push(g);
      }
      const lot = { ...base, levelClass: p.levelClass || base.levelClass, targets, groupStatus, expiry: base.expiry || p.expiry };
      const i = list.findIndex((l) => l.id === lot.id);
      if (i >= 0) list[i] = lot; else list.push(lot);
      report.push({ lotId: lot.id, label: `${lot.product} ${lot.level} lot ${lot.lot}`, added, skipped, merged: !!existing });
    }
    setState((s) => ({ ...s, qcLots: list }));
    return report;
  }, [qcLots, state.qcLots]);

  // 목표값 없이 lot만 등록 (임시 기준으로 운영)
  const registerBareLot = useCallback((info, { role, hospitalId }) => {
    const lot = { ...info, lot: String(info.lot), id: lotSlug(info), targets: {}, groupStatus: {}, source: `${role === 'admin' ? '운영자' : '병원'} 등록 (목표값 자료 없음)`, uploadedBy: hospitalId || 'admin', uploadedAt: new Date().toISOString() };
    if (qcLots.some((l) => l.id === lot.id || (l.product === lot.product && l.level === lot.level && String(l.lot) === lot.lot))) return { ok: false, message: '이미 등록된 lot입니다.' };
    setState((s) => ({ ...s, qcLots: [...s.qcLots, lot] }));
    return { ok: true, lotId: lot.id };
  }, [qcLots]);

  const approveLot = useCallback((lotId) => {
    const cur = lotById[lotId];
    setState((s) => {
      const rest = s.qcLots.filter((l) => l.id !== lotId);
      const own = s.qcLots.find((l) => l.id === lotId) || {};
      const merged = { ...cur, ...own };
      const groupStatus = Object.fromEntries(Object.keys(merged.targets || {}).map((g) => [g, 'verified']));
      return { ...s, qcLots: [...rest, { ...merged, groupStatus, approvedAt: new Date().toISOString() }] };
    });
  }, [lotById]);

  const approveAggregate = useCallback((lotId, group, code, t) => {
    const cur = lotById[lotId];
    setState((s) => {
      const rest = s.qcLots.filter((l) => l.id !== lotId);
      const own = s.qcLots.find((l) => l.id === lotId) || {};
      const merged = { ...cur, ...own };
      const approvedAggregate = { ...(merged.approvedAggregate || {}) };
      approvedAggregate[group] = { ...(approvedAggregate[group] || {}), [code]: { mean: +t.mean.toFixed(4), sd: +t.sd.toFixed(4), basis: `입력값 집계 ${t.n}건 · ${t.hospitals}곳 · ${t.days}일`, approvedAt: new Date().toISOString() } };
      return { ...s, qcLots: [...rest, { ...merged, approvedAggregate }] };
    });
  }, [lotById]);

  // 원인 점검 체크리스트: 병원·날짜·장비 묶음·lot·항목 단위로 우리 병원에만 저장
  const saveChecklist = useCallback((key, data) => {
    setState((s) => ({ ...s, checklists: { ...(s.checklists || {}), [key]: { ...data, savedAt: new Date().toISOString() } } }));
  }, []);

  // 탈퇴 기관: 입력자 정보 즉시 삭제(입력값은 익명 통계로 유지)
  const markWithdrawn = useCallback((hospitalId) => {
    setState((s) => ({ ...s, withdrawnHospitalIds: [...new Set([...(s.withdrawnHospitalIds || []), hospitalId])], operators: s.operators.filter((o) => o.hospitalId !== hospitalId) }));
  }, []);

  // 운영자 전용: 기관의 QC 입력값·체크리스트 삭제 (탈퇴 시 삭제 요청 처리)
  const deleteHospitalData = useCallback((hospitalId) => {
    setState((s) => ({
      ...s,
      deletedHospitalIds: [...new Set([...(s.deletedHospitalIds || []), hospitalId])],
      entries: s.entries.filter((e) => e.hospitalId !== hospitalId),
      checklists: Object.fromEntries(Object.entries(s.checklists || {}).filter(([k]) => !k.startsWith(`${hospitalId}|`))),
    }));
  }, []);

  const removeLot = useCallback((lotId) => {
    setState((s) => ({ ...s, qcLots: s.qcLots.filter((l) => l.id !== lotId) }));
  }, []);

  const resetData = useCallback(() => {
    localStorage.removeItem(KEY);
    setState(load());
  }, []);

  const value = useMemo(() => ({
    instruments, operators, entries, qcLots, lotById, events: state.events, checklists: state.checklists || {}, saveChecklist, markWithdrawn, deleteHospitalData, deletedHospitalIds: state.deletedHospitalIds || [], targetFor, provisionalList,
    upsertInstrument, removeInstrument, addOperator, removeOperator, saveEntries, registerLots, registerBareLot, approveLot, approveAggregate, removeLot, logEvent, resetData,
  }), [instruments, operators, entries, qcLots, lotById, state.events, state.checklists, saveChecklist, markWithdrawn, deleteHospitalData, state.deletedHospitalIds, targetFor, provisionalList, upsertInstrument, removeInstrument, addOperator, removeOperator, saveEntries, registerLots, registerBareLot, approveLot, approveAggregate, removeLot, logEvent, resetData]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  return useContext(DataContext);
}
