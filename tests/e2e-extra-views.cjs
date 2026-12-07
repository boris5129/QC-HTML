// 운영 지표 · lot 교체 비교 · 월간 추이 · 모바일 화면 점검
// 실행: node tests/e2e-extra-views.cjs [대상 URL]  · 샘플 계정과 샘플 값만 사용
const path = require('path');
const { chromium, devices } = require('playwright');

const TARGET = process.argv[2] || `file://${path.resolve(__dirname, '../app/dist/index.html')}`;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };

(async () => {
  const b = await chromium.launch();
  const errors = [];
  async function page(opts) { const c = await b.newContext(opts); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p; }
  async function login(p, id) {
    await p.goto(`${TARGET}#/login`); await p.waitForTimeout(300);
    await p.fill('input[autocomplete=username]', id); await p.fill('input[type=password]', 'demo1234');
    await p.click('button[type=submit]'); await p.waitForTimeout(400);
  }
  const go = async (p, h) => { await p.goto(`${TARGET}#${h}`); await p.waitForTimeout(500); };

  const p = await page({ viewport: { width: 1280, height: 1000 } });
  await login(p, 'admin'); await go(p, '/admin/metrics');
  const tiles = await p.locator('.metric').allInnerTexts();
  check('운영 지표: 6개 지표 표시', tiles.length === 6 && tiles[0].includes('활성 기관'), tiles.map((t) => t.split('\n')[1]).join(' / '));
  check('운영 지표: 기관 이름 없음', !/샘플(내과|가정|병원|중앙|연합|요양|밝은|미래|바른|온누리)/.test(await p.locator('.page').innerText()));
  check('운영 지표: 월별 막대', await p.locator('.bars rect.bar').count() === 12);

  await go(p, '/login'); await p.click('text=로그아웃').catch(() => {});
  await login(p, 'sample01'); await go(p, '/lotchange');
  const rows = await p.locator('.compare-table tbody tr').count();
  check('lot 교체 비교: 함께 측정한 항목 표', rows >= 30, `${rows}개 항목`);
  check('lot 교체 비교: 날짜별 그래프 두 줄', await p.locator('.mini-line .ml-path').count() === 2);
  check('lot 교체 비교: 판단 문구 없음', !/(이상|문제|사용 중지)/.test(await p.locator('.page').innerText()));
  await go(p, '/stats');
  const mrows = await p.locator('.monthly tbody tr').count();
  check('월간 추이: 월별 표와 그래프', mrows >= 1 && await p.locator('.monthly .mini-line').count() === 2, `${mrows}개월`);
  check('월간 추이: 피어그룹 평균은 3곳 이상만', (await p.locator('.monthly tbody').innerText()).includes('곳)'));

  const m = await page({ ...devices['iPhone 13'] });
  await login(m, 'sample01');
  for (const h of ['/', '/entry', '/compare', '/stats', '/lotchange', '/report']) {
    await go(m, h);
    const w = await m.evaluate(() => document.documentElement.scrollWidth);
    check(`모바일 ${h}: 가로 넘침 없음`, w <= 390, `${w}px`);
  }
  await go(m, '/entry');
  const fs = await m.locator('.entry-table input.cell-input.num').first().evaluate((el) => getComputedStyle(el).fontSize);
  check('모바일 입력칸 글자 16px (확대 방지)', fs === '16px', fs);
  check('화면 오류 없음', errors.length === 0, errors.join(' | '));
  await b.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
