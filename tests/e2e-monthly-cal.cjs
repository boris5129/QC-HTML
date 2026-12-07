// 월간 QC 요약표 · Calibrator lot 기록 점검
// 실행: node tests/e2e-monthly-cal.cjs [대상 URL] · 샘플 계정과 샘플 값만 사용
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const TARGET = process.argv[2] || `file://${path.resolve(__dirname, '../app/dist/index.html')}`;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const py = (code, ...args) => JSON.parse(execFileSync('python3', ['-I', '-c', `import warnings; warnings.simplefilter('ignore')\nimport openpyxl,sys,json\n${code}`, ...args], { maxBuffer: 1 << 26 }).toString());

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-monthly-'));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const go = async (h) => { await p.goto(`${TARGET}#${h}`); await p.waitForTimeout(450); };
  const save = async (name) => { const f = path.join(tmp, name); const d = p.waitForEvent('download'); return { f, d }; };
  await go('/login');
  await p.fill('input[autocomplete=username]', 'sample01'); await p.fill('input[type=password]', 'demo1234');
  await p.click('button[type=submit]'); await p.waitForTimeout(400);

  // Calibrator lot: 입력 화면 열, 지난 값 자동 채움, 저장
  await go('/entry');
  check('입력 화면에 Calibrator lot 열', (await p.locator('.entry-table thead').innerText()).includes('Calibrator lot'));
  const calInput = p.locator('.entry-table tbody tr').first().locator('input[aria-label$="Calibrator lot"]');
  check('Calibrator lot 지난 값 자동 채움', (await calInput.inputValue()) === 'C2510', await calInput.inputValue());
  await p.locator('label:has-text("입력자") select').selectOption({ index: 1 });
  await calInput.fill('C2601X');
  await p.locator('.entry-table tbody tr').first().locator('input.cell-input.num').first().fill('3.1');
  await p.click('.sticky-actions button:has-text("저장")'); await p.waitForTimeout(300);
  const savedCal = await p.evaluate(() => JSON.parse(localStorage.getItem('qc.mock.data.v1')).entries.find((e) => e.hospitalId === 'H001' && e.calLot === 'C2601X')?.analyteCode);
  check('Calibrator lot 저장', savedCal === 'ALB', String(savedCal));

  // 한 번에 입력: Calibrator 열 자동 인식
  await p.click('.bulk .seg button:has-text("장비 파일")');
  await p.setInputFiles('.bulk input[type=file]', { name: 'qc.csv', mimeType: 'text/csv', buffer: Buffer.from('Test,Level 1,Calibrator Lot\nGLU,101,CAL-77\n') });
  await p.waitForTimeout(300);
  const roles = await p.locator('.map-table select').evaluateAll((s) => s.map((x) => x.value));
  check('파일 열 역할: Calibrator lot 인식', roles[2] === 'cal', JSON.stringify(roles));
  await p.click('.bulk button:has-text("미리보기")'); await p.waitForTimeout(150);
  await p.click('.bulk button:has-text("건 저장")'); await p.waitForTimeout(300);
  const bulkCal = await p.evaluate(() => JSON.parse(localStorage.getItem('qc.mock.data.v1')).entries.some((e) => e.calLot === 'CAL-77' && e.analyteCode === 'GLU-G'));
  check('파일로 넣은 Calibrator lot 저장', bulkCal);

  // 입력 양식에 Calibrator 열
  await p.click('.bulk .seg button:has-text("입력 양식")');
  let { f, d } = await save('tpl.xlsx'); await p.click('text=입력 양식 내려받기'); await (await d).saveAs(f);
  const hdr = py("ws=openpyxl.load_workbook(sys.argv[1]).active\nr=[r for r in ws.iter_rows(values_only=True) if r and str(r[0] or '').startswith('측정일')][0]\nprint(json.dumps([str(x) for x in r]))", f);
  check('입력 양식에 Calibrator lot 열', hdr.includes('Calibrator lot (선택)'), hdr.join(' | '));

  // 보고서·백업에 Calibrator lot
  await go('/report'); await p.click('.seg button:has-text("전체 항목")'); await p.waitForTimeout(200);
  check('보고서 표에 Calibrator lot', (await p.locator('.report-table thead').first().innerText()).includes('Calibrator lot'));
  await go('/backup');
  ({ f, d } = await save('backup.xlsx')); await p.click('button:has-text("백업 내려받기")'); await (await d).saveAs(f); const bf = f;
  const bk = py("wb=openpyxl.load_workbook(sys.argv[1]); ws=wb['QC 입력값']\nrows=list(ws.iter_rows(values_only=True)); h=list(rows[0]); i=h.index('Calibrator lot')\nprint(json.dumps({'has':True,'vals':sorted(set(r[i] for r in rows[1:] if r[i]))}))", f);
  check('백업에 Calibrator lot 열', bk.vals.includes('C2601X') && bk.vals.includes('C2510'), bk.vals.join(','));

  // 월간 요약표
  await go('/monthly');
  const month = await p.locator('label:has-text("월") select').inputValue();
  const sections = await p.locator('.report-section').count();
  check('월간 요약표: 장비·lot별 표', sections >= 2, `${month}, ${sections}개 표`);
  check('월간 요약표: 서명란', (await p.locator('.sign-row').innerText()).includes('확인자'));
  check('월간 요약표: 판단 문구 없음', !/(이상|문제|사용 중지|부적합|불합격)/.test(await p.locator('.monthly-sheet').innerText()));
  await p.locator('label.check-inline:has-text("시약·Calibrator") input').uncheck(); await p.waitForTimeout(150);
  check('월간 요약표: lot 열 끄기', !(await p.locator('.monthly-table thead').first().innerText()).includes('Calibrator'));
  await p.locator('label.check-inline:has-text("시약·Calibrator") input').check();
  ({ f, d } = await save('monthly.xlsx')); await p.click('button:has-text("엑셀 내려받기")'); const mf = f; await (await d).saveAs(mf);
  // 백업 원자료로 다시 계산해 월간 요약 엑셀과 비교 (1호기 Level 1 GLU-G)
  const cmp = py(`
import statistics as st
m=sys.argv[3]
bk=list(openpyxl.load_workbook(sys.argv[1])['QC 입력값'].iter_rows(values_only=True)); h=list(bk[0])
vals=[r[h.index('측정값')] for r in bk[1:] if str(r[0]).startswith(m) and r[h.index('장비')]=='1호기' and r[h.index('항목코드')]=='GLU-G' and r[h.index('QC lot')]=='159326013']
ws=openpyxl.load_workbook(sys.argv[2]).active; rows=list(ws.iter_rows(values_only=True))
hi=[i for i,r in enumerate(rows) if r and r[0]=='장비'][0]; H=list(rows[hi])
row=[r for r in rows[hi+1:] if r and r[0]=='1호기' and r[H.index('QC lot')]=='159326013' and r[H.index('항목')]=='GLU-G'][0]
print(json.dumps({'n':len(vals),'mean':st.mean(vals),'sd':st.stdev(vals),'xn':row[H.index('건수')],'xmean':row[H.index('평균')],'xsd':row[H.index('SD')]}))`, bf, mf, month);
  check('월간 요약 수치 = 원자료 계산', cmp.n === cmp.xn && Math.abs(cmp.mean - cmp.xmean) < 0.01 && Math.abs(cmp.sd - cmp.xsd) < 0.01, `n ${cmp.n}/${cmp.xn}, 평균 ${cmp.mean.toFixed(3)}/${cmp.xmean}, SD ${cmp.sd.toFixed(3)}/${cmp.xsd}`);
  check('화면 오류 없음', errors.length === 0, errors.join(' | '));
  await b.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
