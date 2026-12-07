// 10단계 전체 흐름 점검 (Playwright)
// 실행: node tests/e2e-full-flow.cjs [대상 URL]  (기본: app/dist/index.html)
// 샘플 데이터와 mock 계정만 사용합니다.
const path = require('path');
const fs = require('fs');
const os = require('os');
const { chromium } = require('playwright');

const TARGET = process.argv[2] || `file://${path.resolve(__dirname, '../app/dist/index.html')}`;
const SAMPLE_NAMES = ['샘플내과의원', '샘플가정의학과의원', '샘플병원', '샘플중앙병원', '샘플연합의원', '샘플요양병원', '샘플밝은의원', '샘플미래병원', '샘플바른병원', '샘플온누리의원'];
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-e2e-'));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && !/ERR_TUNNEL|ERR_CONNECTION|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  const go = async (hash) => { await p.goto(`${TARGET}#${hash}`); await p.waitForTimeout(500); };
  const login = async (id, pw = 'demo1234') => {
    await go('/login');
    if (await p.locator('text=로그아웃').count()) { await p.click('text=로그아웃'); await p.waitForTimeout(200); }
    await p.fill('input[autocomplete=username]', id); await p.fill('input[type=password]', pw);
    await p.click('button[type=submit]'); await p.waitForTimeout(400);
  };
  const logout = async () => { if (await p.locator('text=로그아웃').count()) await p.click('text=로그아웃'); await p.waitForTimeout(200); };

  // 0. 초기 화면
  await go('/');
  check('첫 화면: 샘플 안내 배너 표시', (await p.locator('.sample-banner').innerText()).includes('샘플 데이터'));
  check('약관 화면 열림', (await (await go('/terms/privacy'), p.locator('.terms h1')).innerText()).includes('개인정보'));

  // 1. 가입 신청 → 승인 대기
  await go('/signup');
  await p.fill('label:has-text("기관명") input', '점검용의원');
  await p.selectOption('label:has-text("시·도") select', '제주');
  await p.selectOption('label:has-text("기관 종류") select', '의원');
  await p.fill('input[type=email]', 'lab@example.com');
  await p.fill('label:has-text("아이디") input', 'e2eclinic');
  await p.fill('label:has-text("비밀번호") input', 'password1');
  await p.locator('.agree-box input[type=checkbox]').nth(0).check();
  await p.locator('.agree-box input[type=checkbox]').nth(1).check();
  await p.click('button:has-text("가입 신청")');
  check('가입 신청 완료', (await p.locator('h1').innerText()).includes('완료'));
  await login('e2eclinic', 'password1');
  check('승인 전 로그인 차단', (await p.locator('.form-error').innerText()).includes('승인'));

  // 2. 운영자 승인
  await login('admin');
  await p.locator('tr:has-text("점검용의원") button:has-text("승인")').click();
  check('운영자 승인', (await p.locator('tr:has-text("점검용의원")').innerText()).includes('승인'));
  await logout();

  // 3. 장비·입력자 등록, QC 입력
  await login('e2eclinic', 'password1');
  check('승인 후 로그인', await p.locator('text=로그아웃').count() > 0);
  await go('/instruments');
  await p.click('text=장비 추가');
  await p.selectOption('label:has-text("모델") select', 'BS-240');
  await p.fill('label:has-text("별칭") input', '1호기');
  await p.locator('.lot-pick input').nth(0).check(); await p.locator('.lot-pick input').nth(1).check();
  await p.click('form.card button[type=submit]'); await p.waitForTimeout(200);
  await p.fill('.inline-form input', 'TST'); await p.click('.inline-form button'); await p.waitForTimeout(200);
  check('장비·입력자 등록', (await p.locator('.table tbody').innerText()).includes('BS-240') && (await p.locator('.chip').count()) === 1);
  await go('/entry');
  await p.selectOption('label:has-text("입력자") select', { label: 'TST' });
  const row = p.locator('.entry-table tbody tr:has-text("GLU-G")');
  await row.locator('input.cell-input.num').nth(0).fill('103');
  await row.locator('input.cell-input.num').nth(1).fill('241');
  await row.locator('input.cell-input').first().fill('R2509A');
  await p.click('.sticky-actions button');
  check('QC 입력 저장', (await p.locator('.form-ok').innerText()).includes('2건'));
  await row.locator('input.cell-input.num').nth(0).fill('1030');
  await p.click('.sticky-actions button');
  check('오타 확인(±5SD) 표시', await p.locator('.warn-card').count() === 1);
  await p.click('text=다시 입력');
  await row.locator('input.cell-input.num').nth(0).fill('104');
  await p.click('.sticky-actions button');
  check('같은 날 재입력은 수정', (await p.locator('.form-ok').innerText()).includes('수정'));

  // 4. 비교: 오늘은 1곳뿐 → 평균 숨김
  await go('/compare');
  const glu = await p.locator('.compare-table tbody tr:has-text("GLU-G")').innerText();
  check('3곳 미만이면 전체 평균 숨김', glu.includes('3곳 미만'), glu.replace(/\s+/g, ' '));
  await logout();

  // 5. 익명성: sample01로 어제 상세를 열어 다른 기관 이름이 보이지 않는지
  // 오늘은 점검용의원만 입력했으므로 어제(두 번째 날짜) 기준으로 확인
  var pickDate = async (i) => { const ds = await p.locator('label:has-text("날짜") select option').allInnerTexts(); await p.selectOption('label:has-text("날짜") select', ds[i]); await p.waitForTimeout(200); };
  await login('sample01');
  await go('/compare');
  await pickDate(1);
  await p.click('.compare-table tbody tr:has-text("GLU-G")'); await p.waitForTimeout(300);
  const detail = await p.locator('main').innerText();
  const leaked = SAMPLE_NAMES.filter((n) => n !== '샘플내과의원' && detail.includes(n));
  check('다른 기관 이름 비노출', leaked.length === 0, leaked.join(','));
  check('우리 병원 행 강조', await p.locator('tr.mine').count() === 1);
  check('시약 lot 평균 행(3곳 이상)', await p.locator('.avg-row:not(.total)').count() >= 1);
  const lettersDay1 = await p.locator('.compare-table tbody tr:not(.group-head):not(.avg-row) td:first-child').allInnerTexts();
  await p.click('text=← 전체 항목');
  await pickDate(2);
  await p.click('.compare-table tbody tr:has-text("GLU-G")'); await p.waitForTimeout(300);
  const lettersDay2 = await p.locator('.compare-table tbody tr:not(.group-head):not(.avg-row) td:first-child').allInnerTexts();
  check('익명 기호가 날짜마다 새로 부여', lettersDay1.join() !== lettersDay2.join());

  // 6. 기간 평균: 우리 병원 값만
  await go('/stats');
  const stats = await p.locator('main').innerText();
  check('기간 평균 화면 표시', stats.includes('Levey-Jennings'));
  check('기간 평균에 다른 기관 이름 없음', !SAMPLE_NAMES.filter((n) => n !== '샘플내과의원').some((n) => stats.includes(n)));
  await logout();

  // 7. 체크리스트 → 보고서 (sample02: 포도당 치우침)
  await login('sample02');
  await go('/compare');
  await pickDate(1);
  await p.click('.compare-table tbody tr:has-text("GLU-G")'); await p.waitForTimeout(300);
  check('±2SD 초과 시 체크리스트 표시', await p.locator('.checklist').count() === 1);
  await p.locator('.check-item:has-text("장비 보정") input.cell-input').fill('2026-11-20');
  await p.click('text=체크리스트 저장');
  await go('/report');
  check('보고서에 체크리스트 반영', (await p.locator('.report-table').first().innerText()).includes('장비 보정'));
  const reportText = await p.locator('.report').innerText();
  check('보고서에 다른 기관 이름 없음', !SAMPLE_NAMES.some((n) => reportText.includes(n)));
  const dl = p.waitForEvent('download'); await p.click('text=엑셀 내려받기'); const d = await dl;
  const xlsx = path.join(tmp, 'report.xlsx'); await d.saveAs(xlsx);
  check('보고서 엑셀 내려받기', fs.statSync(xlsx).size > 1000);
  // 보고서 출력 선택: 항목 직접 선택 + 포함할 내용 끄기
  await p.click('.seg button:has-text("직접 선택")'); await p.waitForTimeout(150);
  await p.click('button:has-text("모두 해제")');
  const chip = p.locator('.pick-chip').first(); const chipName = (await chip.innerText()).trim(); await chip.click();
  await p.locator('label.check-inline:has-text("그래프") input').uncheck();
  await p.locator('label.check-inline:has-text("피어그룹 평균") input').uncheck(); await p.waitForTimeout(200);
  const secs = await p.locator('.report-section').count();
  check('보고서 항목 직접 선택', secs >= 1 && (await p.locator('.report-section h2').allInnerTexts()).every((t) => t.startsWith(chipName)), `${chipName} ${secs}개 구역`);
  check('보고서 내용 끄기(그래프·피어그룹 평균)', (await p.locator('.report svg').count()) === 0 && !(await p.locator('.report-table thead').first().innerText()).includes('피어그룹'));
  const dl3 = p.waitForEvent('download'); await p.click('text=엑셀 내려받기'); const d3 = await dl3;
  const xlsx3 = path.join(tmp, 'report-pick.xlsx'); await d3.saveAs(xlsx3);
  const ss = require('child_process').execSync(`unzip -p ${xlsx3} xl/sharedStrings.xml`).toString();
  check('선택 보고서 엑셀에 고른 열만', !/>피어그룹 평균</.test(ss) && />체크리스트</.test(ss));

  // 8. lot 업로드(병원 → 미검증) → 운영자 승인
  await go('/lots');
  const dl2 = p.waitForEvent('download'); await p.click('text=표준 엑셀 양식 내려받기'); const t = await dl2;
  const tpl = path.join(tmp, 'template.xlsx'); await t.saveAs(tpl);
  await p.setInputFiles('input[type=file]', tpl); await p.waitForTimeout(800);
  check('표준 엑셀 양식 다시 읽기', await p.locator('.preview').count() === 1);
  await p.click('text=확인했습니다, 저장');
  check('정식 목표값은 병원이 덮어쓰지 못함', (await p.locator('.form-ok').innerText()).includes('건너뜀'));
  await logout();

  // 9. 탈퇴 → 로그인 차단
  await login('admin');
  await p.locator('tr:has-text("점검용의원") button:has-text("탈퇴 처리")').click();
  await p.click('.warn-card button:has-text("탈퇴 처리")');
  await logout();
  await login('e2eclinic', 'password1');
  check('탈퇴 후 로그인 차단', await p.locator('.form-error').count() === 1);

  check('화면 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
  await b.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 통과`);
  process.exit(failed.length ? 1 : 0);
})();
