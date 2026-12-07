# 2단계: 데이터 구조와 피어그룹 키 (초안)

> 상태: 확정 (2026-12-07)
> DB 없이 동작하는 단계이므로, 아래 구조는 브라우저 안의 JSON(샘플 데이터 + localStorage)으로 구현하고 11단계에서 DB 테이블로 옮깁니다.

## 1. 카탈로그 (관리자가 관리, 저장소에 커밋 가능)

| 파일 | 내용 |
|---|---|
| `data/catalog/analytes-chemistry.json` | 검사항목 35개: 코드, 항목명, 측정법, 단위 |
| `data/catalog/instruments-chemistry.json` | 제조사 → 모델 → 비교 단위(modelGroup) |
| `data/catalog/qc-lots/*.json` | QC 물질 lot: 제품명, 레벨, lot, 유효기간, modelGroup별·항목별 평균/SD/인쇄 범위 |

- **modelGroup**: 제조사 Value Sheet의 열 단위. 예) BS-200과 BS-330은 `BS-200/330` 한 그룹.
- **검사항목 코드**: 시약·측정법이 달라 목표값이 다르면 별도 코드. 예) `HDL-C`, `HDL-C-JT`, `TBIL`, `TBIL-DSA`.
- 목표값 상태: `verified`(관리자 등록 제조사 자료) / `unverified`(입력값 집계로 만든 임시 기준, 화면에 "미검증").

## 2. 병원·계정·장비 (운영 데이터, 저장소에 커밋 금지: 샘플만 허용)

**Hospital**
| 필드 | 설명 | 화면 노출 |
|---|---|---|
| hospitalId | 내부 식별자 | ✗ |
| sido | 시·도 | ○ (익명 표시명) |
| orgType | `의원` 또는 `병원` (두 가지만) | ○ (익명 표시명) |
| name | 기관명 | 자기 병원 화면에만 |
| status | 가입 대기 / 승인 / 중지 | 관리자만 |

**Account** (병원 단위 로그인)
| 필드 | 설명 |
|---|---|
| loginId, hospitalId, role | role = `hospital` 또는 `admin` |
| (비밀번호) | mock 단계에서는 샘플 계정만, 실제 저장은 11단계 인증 저장소 |

**Operator** (입력자, 개인정보)
| 필드 | 설명 |
|---|---|
| operatorId, hospitalId, displayName | 최소 수집. 화면에는 자기 병원 안에서만 표시 |

**Instrument** (병원이 등록한 장비)
| 필드 | 설명 |
|---|---|
| instrumentId, hospitalId | 같은 병원에 같은 모델이 여러 대일 수 있어 장비 단위로 구분 |
| manufacturerId, model, modelGroup | modelGroup은 카탈로그에서 자동 결정 |
| label | 병원 내부 별칭 (예: "1호기"), 자기 병원에만 표시 |

## 3. QC 입력 1건 (QcEntry)

| 필드 | 필수 | 설명 |
|---|---|---|
| entryId | ✓ | |
| date | ✓ | 입력일자 (측정일) |
| hospitalId, instrumentId | ✓ | 로그인 병원과 선택 장비 |
| qcProduct, qcLevel, qcLot | ✓ | 예) ClinChem Multi Control / Level 1 / 159326013 |
| openedDays |  | QC 물질 개봉 후 경과일 |
| reagentLot |  | 시약 lot (선택) |
| analyteCode | ✓ | 카탈로그 코드 |
| value | ✓ | 측정값 |
| unit | ✓ | 카탈로그 단위로 고정 (다른 단위 입력은 받지 않음) |
| operatorId | ✓ | 입력자 |
| createdAt | ✓ | 시스템 기록 |

환자 정보, 검사 건수, 단가 등 경영 정보 필드는 두지 않습니다.

## 4. 피어그룹 키

```
peerKey = manufacturerId | modelGroup | qcProduct | qcLot | qcLevel | analyteCode
tabKey  = peerKey | date
```

- 탭 탐색: 제조사 → 장비 모델(modelGroup) → QC 레벨(L·N·H) → QC 종류·lot → 날짜 → 검사항목 (요약표에서 항목 선택)
- 탭 안에서는 `reagentLot`으로 묶어서 표시 (미입력은 "시약 lot 미입력" 묶음)
- 비교 대상: 같은 tabKey의 모든 병원 입력값

## 5. 집계 규칙

| 규칙 | 내용 |
|---|---|
| 하루 1건 | 같은 병원은 같은 날·같은 피어그룹 키(tabKey)에 1건만 입력. 다시 입력하면 기존 값을 수정 |
| 3건 규칙 | 집계 값(전체 평균, 시약 lot 평균, 임시 기준)은 **서로 다른 병원 수**가 3 미만이면 표시하지 않음 |
| 시약 lot 평균 행 | 같은 시약 lot이 3곳 이상일 때만 |
| 목표 대비 차이 | 차이 = 측정값 − 목표 평균, %차이 = 차이 ÷ 목표 평균 × 100, SD 배수 = 차이 ÷ 목표 SD. 허용범위는 기본 ±2SD |
| 색 표시 | \|SD 배수\| < 1 회색, 1–2 연주황, 2–3 주황, ≥ 3 빨강 (문구 없이 색과 숫자만) |
| 기간 평균 | 자기 병원 것만 조회 가능 |
| 익명 표시명 | "시·도 + 기관 종류 + 기호", 기호는 탭(날짜)마다 새로 부여. 지역 묶음 없음 |

## 6. 지표 기록 (전환 판단용, 처음부터 기록)

| 이벤트 | 용도 |
|---|---|
| `entry_created` (hospitalId, date) | 활성 병원 수(월 1회 이상), 6·12개월 유지율 |
| `tab_viewed` (tabKey, count≥3 여부) | 3건 조건 충족 피어그룹 비율 |
| `checklist_opened` (tabKey, SD 배수) | 차이 발생 시 체크리스트 열람 비율 |

## 7. 확정된 결정 (2026-12-07)

1. 같은 날 한 병원은 같은 항목(tabKey)에 1건만 입력 가능. 재입력은 수정으로 처리
2. 3건 규칙은 서로 다른 병원 수 기준
3. 기관 종류는 `병원`, `의원` 두 가지
4. 색 구간은 SD 배수 1 미만 회색, 1–2 연주황, 2–3 주황, 3 이상 빨강
