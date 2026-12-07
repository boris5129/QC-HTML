// 한 번에 입력 점검: 표 칸 붙여넣기, 붙여넣기 상자, 장비 CSV 파일, 나란히 입력 양식
// 실행: node tests/e2e-bulk-entry.cjs [대상 URL]  (기본: app/dist/index.html) · 샘플 계정과 샘플 값만 사용
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const TARGET = process.argv[2] || `file://${path.resolve(__dirname, '../app/dist/index.html')}`;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-bulk-'));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const go = async (h) => { await p.goto(`${TARGET}#${h}`); await p.waitForTimeout(500); };
  await go('/login');
  await p.fill('input[autocomplete=username]', 'sample01'); await p.fill('input[type=password]', 'demo1234');
  await p.click('button[type=submit]'); await p.waitForTimeout(400);
  await go('/entry');
  const opSel = p.locator('label:has-text("입력자") select');
  await opSel.selectOption({ index: 1 });
  const status = () => p.locator('.bulk .info-line').innerText();
  const savedCount = async (date) => p.evaluate((d) => JSON.parse(localStorage.getItem('qc.mock.data.v1') || '{}').entries?.filter((e) => e.hospitalId === 'H001' && e.date === d).length || 0, date);

  // 1. 표 칸에 여러 칸 붙여넣기
  await p.evaluate(() => {
    const input = document.querySelector('.entry-table tbody tr input.cell-input.num');
    const dt = new DataTransfer(); dt.setData('text/plain', '11\t22\n33\t44\n');
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await p.waitForTimeout(150);
  const grid = await p.evaluate(() => [...document.querySelectorAll('.entry-table tbody tr')].slice(0, 2).map((tr) => [...tr.querySelectorAll('input.cell-input.num')].map((i) => i.value)));
  check('표 칸 붙여넣기: 아래·오른쪽으로 채움', JSON.stringify(grid) === JSON.stringify([['11', '22'], ['33', '44']]), JSON.stringify(grid));
  await go('/entry'); await opSel.selectOption({ index: 1 });

  // 2. 붙여넣기 상자: 한 줄에 한 값, 처음 보는 이름 포함 → 매칭 확인
  const t0 = day(0); const t1 = day(-1); const old = day(-10);
  const pasted = ['검사일\t검사항목\t레벨\t결과', `${t0}\tGlucose\tLevel 1\t101`, `${t0}\tGlucose\tLevel 2\t243`, `${t0}\tGOT\tN\t40`, `${t0}\tXYZ\t1\t5`,
    `${t1}\tGlucose\t1\t99`, `${old}\tGlucose\t1\t98`, `${t0}\tGlucose\tLevel 1\t102`].join('\n');
  await p.fill('.bulk-text', pasted); await p.click('.bulk button:has-text("읽기")'); await p.waitForTimeout(200);
  check('처음 보는 형식은 매칭 확인 단계', await p.locator('.bulk h3:has-text("항목명 매칭")').count() === 1);
  const glu = await p.locator('.name-map label:has(span:text-is("Glucose")) select').inputValue();
  const got = await p.locator('.name-map label:has(span:text-is("GOT")) select').inputValue();
  check('항목명 자동 매칭 (Glucose→GLU, GOT→AST)', glu === 'GLU-G' && got === 'AST', `${glu}, ${got}`);
  check('모르는 이름은 무시로 표시', await p.locator('.name-map label.unmatched:has(span:text-is("XYZ"))').count() === 1);
  await p.click('.bulk button:has-text("미리보기")'); await p.waitForTimeout(200);
  const skipTxt = await p.locator('.preview-table').innerText();
  check('미리보기: 기간 밖·중복·매칭 안 됨 제외', skipTxt.includes('입력 가능 기간') && skipTxt.includes('같은 날 중복') && skipTxt.includes('항목 매칭 안 됨'));
  const before0 = await savedCount(t0);
  await p.click('.bulk button:has-text("건 저장")'); await p.waitForTimeout(300);
  const ok1 = await p.locator('.bulk .form-ok').innerText();
  check('붙여넣기 저장 (2일치 4건)', ok1.startsWith('4건 저장 (2일치'), ok1);
  check('저장 데이터 반영', (await savedCount(t0)) === before0 + 3);
  const vGlu = await p.evaluate((d) => JSON.parse(localStorage.getItem('qc.mock.data.v1')).entries.find((e) => e.hospitalId === 'H001' && e.date === d && e.analyteCode === 'GLU-G' && e.qcLevel.includes('1'))?.value, t0);
  check('같은 날 중복이면 마지막 값 사용', vGlu === 102, String(vGlu));

  // 3. 같은 형식 다시 붙여넣기 → 저장된 매칭으로 바로 미리보기, 다시 넣으면 수정
  await p.fill('.bulk-text', pasted); await p.click('.bulk button:has-text("읽기")'); await p.waitForTimeout(200);
  check('두 번째부터 매칭 자동 적용', (await status()).includes('저장된 매칭'));
  check('다시 넣으면 수정으로 표시', (await p.locator('.preview-table').innerText()).includes('수정'));
  await p.click('.bulk button:has-text("취소")');

  // 4. 장비 CSV 파일 (제목 다른 가로형, 오타 값 포함)
  await p.click('.bulk .seg button:has-text("장비 파일")');
  const csv = '﻿Test Name,Lv1,Lv2,Reagent Lot\nGLU,100,240,R1\nALT,35,120,R2\nCREA,1.0,99999,R3\n';
  await p.setInputFiles('.bulk input[type=file]', { name: 'analyzer_qc.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await p.waitForTimeout(300);
  const roles = await p.locator('.map-table select').evaluateAll((s) => s.map((x) => x.value));
  check('CSV 열 역할 자동 추정', JSON.stringify(roles) === JSON.stringify(['analyte', 'v1', 'v2', 'reagent']), JSON.stringify(roles));
  await p.click('.bulk button:has-text("미리보기")'); await p.waitForTimeout(200);
  check('±5SD 넘는 값은 확인 필요', (await p.locator('.preview-table').innerText()).includes('확인 필요'));
  await p.click('.bulk button:has-text("건 저장")'); await p.waitForTimeout(200);
  check('확인 체크 전에는 저장 안 됨', (await p.locator('.bulk .form-error').innerText()).includes('확인했다고'));
  await p.locator('.warn-line input').check(); await p.click('.bulk button:has-text("건 저장")'); await p.waitForTimeout(300);
  check('CSV 저장', (await p.locator('.bulk .form-ok').innerText()).startsWith('6건 저장'));

  // 5. 나란히 입력 양식: 내려받기 → 값 채우기 → 올리기 (매칭 확인 없이 미리보기)
  await p.click('.bulk .seg button:has-text("입력 양식")');
  const dl = p.waitForEvent('download'); await p.click('text=입력 양식 내려받기'); const d = await dl;
  const tpl = path.join(tmp, 'template.xlsx'); await d.saveAs(tpl);
  const filled = path.join(tmp, 'filled.xlsx');
  execFileSync('python3', ['-I', '-c', `
import openpyxl,sys
wb=openpyxl.load_workbook(sys.argv[1]); ws=wb.active
hr=[r for r in range(1,ws.max_row+1) if str(ws.cell(r,1).value or '').startswith('측정일')][0]
n=0
for r in range(hr+1, ws.max_row+1):
    if ws.cell(r,2).value in ('GLU-G','ALT','TG'):
        cols=[c for c in range(1,ws.max_column+1) if str(ws.cell(hr,c).value or '').startswith('Level')]
        ws.cell(r,cols[0]).value=100+n; ws.cell(r,cols[1]).value=200+n; n+=1
wb.save(sys.argv[2])`, tpl, filled]);
  await p.setInputFiles('.bulk input[type=file]', filled); await p.waitForTimeout(300);
  check('입력 양식은 바로 미리보기', (await status()).includes('입력 양식을 읽었습니다') && await p.locator('.map-table').count() === 0);
  if (await p.locator('.warn-line input').count()) await p.locator('.warn-line input').check();
  await p.click('.bulk button:has-text("건 저장")'); await p.waitForTimeout(300);
  const ok3 = await p.locator('.bulk .form-ok').innerText();
  check('입력 양식 저장 (값 채운 칸만)', ok3.startsWith('6건 저장'), ok3);

  // 6. 다른 장비 양식은 거부
  const ins = p.locator('label:has-text("장비") select').first();
  if ((await ins.locator('option').count()) > 1) {
    await ins.selectOption({ index: 1 }); await p.waitForTimeout(200);
    await p.click('.bulk .seg button:has-text("입력 양식")');
    await p.setInputFiles('.bulk input[type=file]', filled); await p.waitForTimeout(300);
    check('다른 장비 양식은 거부', (await p.locator('.bulk .form-error').innerText()).includes('다른 장비'));
  }
  check('화면 오류 없음', errors.length === 0, errors.join(' | '));
  await b.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
