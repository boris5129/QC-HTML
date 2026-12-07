# 나란히 — QC 피어그룹 비교 (프로토타입)

같은 장비·같은 QC 물질 lot을 쓰는 병원끼리 내부정도관리(QC) 결과를 익명으로 비교하는 웹 서비스의 HTML 프로토타입입니다.

- 외부정도관리를 대체하지 않는 자기 장비 관리용 보조 도구입니다.
- 이 저장소에는 **샘플 데이터와 mock 로그인만** 들어 있습니다. 실제 병원 데이터, 계정 정보, API 키, 환경 변수 파일은 올리지 않습니다.

## 실행 방법

- 빌드된 파일로 바로 보기: `app/dist/index.html`을 더블클릭 (빌드 후 생성)
- 개발 서버: `cd app && npm install && npm run dev`
- 빌드: `cd app && npm run build` → `app/dist/index.html` 한 파일로 생성

## 문서

- [1단계: 검사항목·단위](docs/01-qc-items.md)
- [2단계: 데이터 구조와 피어그룹 키](docs/02-data-model.md)
- [6단계: 목표값 등록과 미검증 표시](docs/06-target-import.md)
- [7단계: 체크리스트와 보고서](docs/07-checklist-report.md)
- [현재까지 적용된 기능 정리](docs/08-features-so-far.md)
- [8단계: 약관 초안](docs/terms/00-README.md)
