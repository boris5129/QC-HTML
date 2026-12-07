// 공지·문의, 사용 안내, 데이터 백업 점검
// 실행: node tests/e2e-board-help-backup.cjs [대상 URL] · 샘플 계정과 샘플 값만 사용
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const TARGET = process.argv[2] || `file://${path.resolve(__dirname, '../app/dist/index.html')}`;
const OTHER_NAMES = ['샘플가정의학과의원', '샘플병원', '샘플중앙병원', '샘플연합의원', '샘플요양병원', '샘플밝은의원', '샘플미래병원', '샘플바른병원', '샘플온누리의원'];
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-board-'));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const go = async (h) => { await p.goto(`${TARGET}#${h}`); await p.waitForTimeout(450); };
  const login = async (id) => {
    await go('/login');
    if (await p.locator('text=로그아웃').count()) { await p.click('text=로그아웃'); await p.waitForTimeout(200); }
    await p.fill('input[autocomplete=username]', id); await p.fill('input[type=password]', 'demo1234');
    await p.click('button[type=submit]'); await p.waitForTimeout(400);
  };
  const badge = async () => { const l = p.locator('.header-nav a:has-text("공지") .nav-badge'); return (await l.count()) ? Number(await l.innerText()) : 0; };

  // 사용 안내: 로그인 전에도 열림
  await go('/help');
  check('사용 안내: 로그인 전에도 열림', (await p.locator('h1').innerText()).includes('사용 안내'));
  const faqN = await p.locator('details.faq').count();
  await p.fill('.help-search', '붙여넣기'); await p.waitForTimeout(150);
  const cards = await p.locator('.help-card').count(); const faqF = await p.locator('details.faq').count();
  check('사용 안내: 검색으로 걸러짐', cards >= 1 && cards < 9 && faqF < faqN, `도움말 ${cards}개, 질문 ${faqF}/${faqN}`);
  check('사용 안내: 판단 문구 없음', !/(이상입니다|문제입니다|사용 중지하세요)/.test(await p.locator('.page').innerText()));

  // 병원: 공지 읽기 + 문의
  await login('sample01');
  check('첫 화면 공지 표시', await p.locator('.home-notices li').count() === 2);
  check('안 읽은 공지 배지', await badge() === 2, String(await badge()));
  await go('/board');
  check('공지 열면 배지 사라짐', await badge() === 0);
  await p.click('.board-tabs button:has-text("문의하기")');
  await p.fill('label:has-text("제목") input', '장비 추가 요청드립니다');
  await p.fill('label:has-text("내용") textarea', '테스트 문의 내용');
  await p.click('button:has-text("문의 등록")'); await p.waitForTimeout(200);
  check('문의 등록 후 답변 대기 표시', (await p.locator('.board-list').innerText()).includes('답변 대기'));

  // 관리자: 문의 답변 + 공지 등록
  await login('admin');
  check('관리자 배지: 답변 대기 1건', await badge() === 1);
  await go('/admin/board');
  check('관리자 문의 목록에 기관 표시', (await p.locator('.board-list').innerText()).includes('샘플내과의원'));
  await p.fill('textarea[aria-label="답변"]', '다음 주에 추가하겠습니다.');
  await p.click('button:has-text("답변 등록")'); await p.waitForTimeout(200);
  check('답변 후 대기 0건', await badge() === 0);
  await p.click('.board-tabs button:has-text("공지 관리")');
  await p.fill('label:has-text("제목") input', '12월 점검 안내');
  await p.fill('label:has-text("내용") textarea', '12월 20일 밤 10시부터 1시간 점검합니다.');
  await p.locator('label.check input').check();
  await p.click('button:has-text("공지 등록")'); await p.waitForTimeout(200);
  check('공지 등록', (await p.locator('.board-list').innerText()).includes('12월 점검 안내'));

  // 병원: 새 공지 + 새 답변 배지
  await login('sample01');
  check('새 공지·새 답변 배지 2', await badge() === 2, String(await badge()));
  await go('/board');
  check('고정 공지가 맨 위', (await p.locator('.board-item').first().innerText()).includes('12월 점검 안내'));
  await p.click('.board-tabs button:has-text("문의하기")'); await p.waitForTimeout(200);
  check('답변 보임', (await p.locator('.answer').innerText()).includes('다음 주에 추가'));
  check('모두 읽으면 배지 0', await badge() === 0);

  // 다른 병원은 남의 문의를 못 봄
  await login('sample02'); await go('/board'); await p.click('.board-tabs button:has-text("문의하기")');
  check('다른 병원 문의는 안 보임', !(await p.locator('.page').innerText()).includes('장비 추가 요청드립니다'));

  // 데이터 백업
  await login('sample01'); await go('/backup');
  const shown = Number((await p.locator('.stat strong').first().innerText()).replace(/[^0-9]/g, ''));
  const dl = p.waitForEvent('download'); await p.click('button:has-text("백업 내려받기")'); const d = await dl;
  const file = path.join(tmp, 'backup.xlsx'); await d.saveAs(file);
  const out = JSON.parse(execFileSync('python3', ['-I', '-c', `
import openpyxl,sys,json
import warnings; warnings.simplefilter('ignore'); wb=openpyxl.load_workbook(sys.argv[1])
txt=' '.join(str(c) for ws in wb.worksheets for r in ws.iter_rows(values_only=True) for c in r if c is not None)
print(json.dumps({'sheets':wb.sheetnames,'rows':wb['QC 입력값'].max_row-1,'txt':txt[:200000]}))`, file], { maxBuffer: 1 << 26 }).toString());
  check('백업: 시트 5장', out.sheets.join(',') === '안내,QC 입력값,장비,입력자,체크리스트', out.sheets.join(','));
  check('백업: 입력값 건수 일치', out.rows === shown && shown > 0, `${out.rows} / ${shown}`);
  check('백업: 다른 기관 이름 없음', !OTHER_NAMES.some((n) => out.txt.includes(n)));
  check('화면 오류 없음', errors.length === 0, errors.join(' | '));
  await b.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
