// 날짜는 사용자 컴퓨터의 현지 날짜(YYYY-MM-DD) 기준
export function isoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function today() {
  return isoDate(new Date());
}

export const EDIT_WINDOW_DAYS = 7;

export function editableRange() {
  const now = new Date();
  return { min: isoDate(addDays(now, -EDIT_WINDOW_DAYS)), max: isoDate(now) };
}
