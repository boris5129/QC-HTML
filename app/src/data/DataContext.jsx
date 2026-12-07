import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BUILTIN_QC_LOTS, findModel } from './catalog.js';
import { SAMPLE_INSTRUMENTS, SAMPLE_OPERATORS, buildSampleEntries } from './sampleData.js';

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
  return { instruments: [], removedInstrumentIds: [], operators: [], removedOperatorIds: [], entries: [], qcLots: [], events: [] };
}

// 하루 1건 규칙의 키: 같은 병원·날짜·장비 묶음·QC lot(레벨 포함)·항목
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
    return [...SAMPLE_OPERATORS, ...state.operators].filter((o) => !removed.has(o.operatorId));
  }, [state.operators, state.removedOperatorIds]);

  const entries = useMemo(() => {
    const map = new Map(sampleEntries.map((e) => [entryKey(e), e]));
    for (const e of state.entries) map.set(entryKey(e), e);
    return [...map.values()];
  }, [sampleEntries, state.entries]);

  const qcLots = useMemo(() => [...BUILTIN_QC_LOTS, ...state.qcLots], [state.qcLots]);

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

  const addQcLot = useCallback((lot) => {
    setState((s) => ({ ...s, qcLots: [...s.qcLots.filter((l) => l.id !== lot.id), lot] }));
  }, []);

  const resetData = useCallback(() => {
    localStorage.removeItem(KEY);
    setState(load());
  }, []);

  const value = useMemo(() => ({
    instruments, operators, entries, qcLots, events: state.events,
    upsertInstrument, removeInstrument, addOperator, removeOperator, saveEntries, addQcLot, logEvent, resetData,
  }), [instruments, operators, entries, qcLots, state.events, upsertInstrument, removeInstrument, addOperator, removeOperator, saveEntries, addQcLot, logEvent, resetData]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  return useContext(DataContext);
}
