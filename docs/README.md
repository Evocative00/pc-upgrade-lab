# 프로젝트 문서

처음 합류한 팀원이 1주차 코드를 읽고 자신의 기능을 연결하기 위한 안내다.
현재 제공된 기능은 **Windows 사양 자동 인식, PC 저장 계층, 공통 데이터 규격**이다.
PC 등록·조회·수정 API와 전체 입력 화면은 이 기반에 연결할 작업이다.

2026-10-11 최신 중앙 가격 운영은 **315종·판매가 83종·기존 참고가 227종·가격 보류 5종**이다. 사용자 승인 후 파워 4종·케이스 3종과 정확한 판매가 2건을 실제 MySQL에 적재하고 Workers Free에 배포했다. V14→V15 기존 행 보존·적재 재실행·실제 Worker 및 Java HTTPS 검증을 통과했고 기존 설정으로 backend를 재시작한 뒤 Vite 프록시 로컬 API에서 전체 가격·신규 제원과 출처·호환성·인증·CSRF를 확인했다. 기존 환경변수와 팀 토큰은 유지한다. [파워·케이스 반영 결과와 공개 감사 기록](catalog-power-case-pilot-2026-10-11.md), [최신 Worker 실행 안내](../workers/catalog-prices/README.md)를 확인한다. 브라우저·OAuth 수동 검증과 별도 `mysqlTest`는 미실행이다. 다른 기기의 상품·가격은 pull이나 일반 서버 시작으로 적재되지 않으므로 각 DB 상태에 맞춰 명시적인 승인 적재 절차를 따른다.

## 처음 읽는 순서

[데스크톱 카탈로그 확장 v1](desktop-catalog.md)에서 쿨러·SSD·파워·케이스 13종의 제조사 근거, V17 스키마 준비, DB 없는 검증과 로컬 적재 방법, 시연용 비교 금액의 적용 범위를 확인한다.

Windows·IntelliJ 설정을 순서대로 따라 하려면 [팀원용 TXT 실행 매뉴얼](team-local-setup.txt)을 먼저 사용한다. 개인 환경변수와 DB 생성·카탈로그/가격 적재, 소셜 로그인 설정을 포함한다.

파워 4종·케이스 3종의 제원·가격 검토와 GPU·PSU·케이스 호환성 확장은 [파워 케이스 7종과 호환성 확장](catalog-power-case-pilot-2026-10-11.md)을 확인한다. DB 없는 미리보기와 원 검토 자료의 미승인 값은 보존하고, 별도의 DB·중앙 release 승인 파일로 실제 반영과 배포를 완료했다.

승인·실제 DB·중앙 배포·재시작·API 검증을 연결한 공개 원자료는 [최종 반영 기록](../data/catalog-review/power-case-rollout-2026-10-11.json)이다. Git 커밋·push 미실행 값은 그 기록 생성 시점의 상태이며 후속 승인 업로드는 저장소 이력에서 확인한다. 다른 PC는 [V15 적용과 승인된 명시적 적재 순서](catalog-power-case-pilot-2026-10-11.md#다른-pc의-실제-db-적용-순서)를 따른다. 이 작업의 검증용 backend는 이후 종료해 8080 포트를 비웠으므로 다시 사용할 때는 본인의 기존 backend 실행 구성을 시작한다.

판매 구성 확인이 필요한 146종 조사와 첫 4종의 판매상품·가격 미리보기 이력은 [판매 구성 146종 후속 검토와 4종 미리보기](catalog-all-shared-prices-2026-10-10.md#판매-구성-146종-후속-검토와-4종-미리보기)를 확인한다. 이후 ASUS 보드 1종을 승인해 308종·판매가 81종으로 확장했고, 최신 315종 운영 상태는 위 파워·케이스 문서를 따른다. 해당 조사에서 보류한 CPU 2종·MSI 보드 1종은 추가하지 않았다.

가격 판단(등록 관측 기반 가격 수준 비교)의 별도 테이블(V16), API, `importPriceHistory`·`analyzePriceTrends` 작업은 [가격 판단 개발 안내](price-history-import.md)를 확인한다. 기존 카탈로그·가격 테이블은 조회만 한다.

1. [실행 방법](week1-setup.md): 최신 dev를 받아 내 PC에서 실행한다.
2. [공통 규격](week1-contract.md): 부품 필드, 단위, API 요청·응답을 확인한다.
3. 아래 표에서 담당 기능의 파일을 순서대로 읽는다.
4. [검증 현황](week1-progress.md)과 [MySQL 검사](week1-mysql-verification.md)에서 확인한 범위를 구분한다.

| 담당 작업 | 코드 읽는 순서 | 연결할 지점 |
| --- | --- | --- |
| 문경민: PC API | [PartInput](../backend/src/main/java/com/pcupgradelab/pc/PartInput.java) → [PcConfiguration](../backend/src/main/java/com/pcupgradelab/pc/PcConfiguration.java) → [PcPart](../backend/src/main/java/com/pcupgradelab/pc/PcPart.java) → [Repository](../backend/src/main/java/com/pcupgradelab/pc/PcConfigurationRepository.java) | 서비스의 트랜잭션 안에서 생성·조회·update를 사용하고, 응답 DTO를 만든다. |
| 김재훈: 화면·API 연결 | [types.ts](../frontend/src/features/pc-scan/types.ts) → [PcScanPanel](../frontend/src/features/pc-scan/PcScanPanel.tsx) → [usePcScan](../frontend/src/features/pc-scan/usePcScan.ts) | 부모 화면에서 onApply로 수집 결과를 입력 폼에 반영하고 PC API와 연결한다. |
| 김민성: API 예시·검증 | [PC 요청 예시](examples/pc-request.json) → [PC 저장 테스트](../backend/src/test/java/com/pcupgradelab/pc/PcPersistenceTests.java) → [스캔 HTTP 테스트](../backend/src/test/java/com/pcupgradelab/scan/ScanControllerTests.java) | 공통 규격을 기준으로 정상·잘못된 입력·수정 후 중복 여부 등을 확인한다. |
| 자동 인식 유지보수·통합 | [ScanController](../backend/src/main/java/com/pcupgradelab/scan/ScanController.java) → [ScanService](../backend/src/main/java/com/pcupgradelab/scan/ScanService.java) → [Invoke-Scan](../collector/windows/Invoke-Scan.ps1) → [PcInventory](../collector/windows/PcInventory.psm1) | 브라우저·서버·수집기가 같은 세션 ID와 공통 데이터 형식으로 통신하는지 확인한다. |

## 자동 인식은 어떻게 동작하나

1. 화면의 `PcScanPanel`이 `usePcScan.prepare()`를 호출한다.
2. 훅이 `ScanController`에 검사 생성을 요청하고, `ScanService`가 메모리에 임시 세션을 만든다.
3. 사용자가 실행 링크를 누르면 설치된 `Invoke-Scan.ps1`이 시작된다.
4. 수집기가 서버에 시작을 등록하고, `PcInventory.psm1`으로 사양을 읽어 결과를 보낸다.
5. 훅이 서버 상태를 반복 조회해 패널에 결과와 경고를 표시한다.
6. 입력 폼을 연결한 화면에서는 사용자가 '입력란에 반영'을 누를 때 `onApply(result)`가 호출된다.

이 과정은 **사양 수집과 결과 전달**이다. PC 구성을 MySQL에 자동 저장하지 않는다.
현재 `App.tsx`는 `onApply`를 생략한 결과 확인용 패널을 보여 준다.

## PC 저장은 어떻게 연결하나

팀원이 구현할 연결 흐름은 **입력 폼 → PC API의 Controller/Service → Repository → MySQL**이다.

- `PartInput`은 전달 형식(DTO), `PcConfiguration`과 `PcPart`는 DB 행에 대응하는 객체(엔티티)다.
- `Repository`는 엔티티를 저장·조회하는 창구다. 직접 SQL을 작성하지 않아도 Spring Data JPA가 구현을 제공한다.
- 서비스의 `@Transactional`은 DB 작업을 하나의 처리 단위로 묶는 선언이다. 조회·수정·응답 DTO 변환을 그 안에서 처리한다.
- PC 수정은 `pc.update(name, parts)`를 사용한다. 기존 PC ID를 유지하면서 **부품 목록 전체**를 교체한다.
- 목록 조회는 이름·날짜 등의 요약, 상세 조회는 부품까지 포함한다. 정확한 응답 형식과 코드 예시는 [공통 규격](week1-contract.md)에 있다.

## 연결할 때 지킬 데이터 규칙

- `quantity`는 장치 개수이고 `capacityBytes`는 **장치 한 개의 bytes 용량**이다. 이름이 같아도 RAM·저장장치를 임의로 합치지 않는다.
- 미확인 제원은 `null`이다. 미확인 값을 0으로 바꾸거나, GPU 이름만 보고 정확한 판매 제품을 확정하지 않는다.
- `UNMATCHED`는 카탈로그 미연결 상태다. 자동 수집 실패를 뜻하지 않는다.
- 수집 결과를 폼에 반영할 때 기존 `MANUAL` 부품은 보존하고 `AUTO` 항목은 교체한다. 편집 내용을 덮어쓸 때는 확인을 받는다. 이 처리는 부모 화면에서 구현한다.
- '화면에서 취소'는 화면의 대기를 끝낸다. 실행된 Windows 프로그램을 종료하거나 서버 세션을 취소하는 기능은 아니다.
- PC 소유자는 서버가 로그인 정보로 정한다(`user_id`). 요청 본문에서 소유자를 받지 않는다. 자세한 규칙은 [인증 ↔ PC 연결 규격](week2-auth-pc-contract.md).
- Java의 `PartInput`/`ScanDtos`, 프런트 `types.ts`, PowerShell 수집기, 공통 규격 문서는 같은 필드 이름과 의미를 사용한다.

## DB와 테스트를 읽을 때

[V1 SQL](../backend/src/main/resources/db/migration/V1__create_pc_configuration.sql)은 PC와 부품 테이블을 처음 만드는 파일이다.
`pc_part.pc_id`가 PC를 가리키고, 부품 제원은 `specs` JSON에 저장된다. 부품 목록의 저장·교체는 `PcConfiguration`이 관리한다.

**이미 적용한 V1 파일은 주석만 추가하는 경우에도 수정하지 않는다.** Flyway는 파일 체크섬을 저장해 변경 여부를 확인한다.
새로운 스키마 변경이 필요하면 후속 버전 파일을 추가하고, 설명은 엔티티 주석과 문서에 작성한다.

| 검사 | 확인하는 범위 | 준비물 |
| --- | --- | --- |
| `gradlew.bat test` | H2에서 저장 규칙, 스캔 상태, HTTP 요청·응답 규격 | JDK 21, Gradle 의존성 |
| `Test-Inventory.ps1` | 가짜 장치 데이터로 수집기 변환 규칙 검사 | PowerShell |
| `Verify-MySql.ps1` | 실제 MySQL 저장·수정·새 Spring 컨텍스트에서 재조회 | Windows, 기존 V1 테이블, 개인 DB 설정 |
| 실제 화면·수집기 실행 | 내 Windows 사양이 서버를 거쳐 화면에 도착하는지 확인 | 같은 PC의 MySQL·백엔드·프런트·설치된 수집기 |

H2 검사가 실제 MySQL 검사를 대신하지 않으며, 저장 계층 검사가 전체 화면 통합을 대신하지도 않는다.
검사별 실행 방법은 [실행 안내](week1-setup.md)와 [MySQL 검사 안내](week1-mysql-verification.md)를 참고한다.

## 그 밖의 문서

- [프로그램별 업그레이드 추천 기준](workload-ranking.md)에서 사양 판정, 성능 비교, 교체 비용과 회귀 테스트를 확인할 수 있다.
- [추천이 막혔을 때의 안내와 조건 변경](recommendation-recovery.md)에서 원인별 조치와 예산·목표 변경안의 검증 및 복원 범위를 확인할 수 있다.

- [전체 307종 중앙 가격 전환과 가격 확보](catalog-all-shared-prices-2026-10-10.md): 이전 307종·80가격 전환과 승인 5종 가격 추가 결과, 최초 MySQL 293개 공통 ID 연결·자료 보존 이력, 232종 조사 판정과 독립 가격 버전 갱신 방법.

- [로그인·PC 조립 스크롤 화면](../frontend/README.md): 최신 화면 변경, 팀원 실행 방법과 검증 범위.
- [PC 장면 제작 안내](../art/pc-assembly/README.md): Blender 원본, 고해상도 렌더와 홈페이지용 이미지 재현 방법.
- [인증 ↔ PC 연결 규격](week2-auth-pc-contract.md): 로그인 회원 전달, 인증 API, 리다이렉트, CSRF, 접근 규칙 (2주차, 이슈 #18).
- [회원별 PC 관리 인계](week2-pc-ownership-handoff.md): 이슈 #18에서 완료한 것과 이어서 할 일.

- [부품 데이터 조사](week1-data-review.md): 후보 데이터의 필드와 한계, 공동 선정할 사항.
- [로컬 DB 점검 기록](catalog-db-audit-2026-10-06.md): 카탈로그·가격·누락 제원·제품 식별 점검 결과.
- [300종 선정 검토표 원자료](../data/catalog-review/catalog-selection-2026-10-09.json): 2026-10-09 기준 저장소 자료의 제품별 식별 범위, 과거 가격 기록, 수요 근거와 추가 제원 확인 항목. 현재 DB·웹 판매 상태를 다시 점검한 자료는 아니다. 프로젝트 루트에서 `node data/catalog-review/review-catalog-selection.mjs`로 재생성하며 DB나 네트워크에 연결하지 않는다.
- [국내 데스크톱 부품 DB 보강 후보](catalog-expansion-candidates-2026-10-09.md): 구형 설치 참조부터 Intel Core Ultra 200S·Plus와 AMD 최신 X3D·800 계열 보드, 누락 GPU·RAM·SSD까지 후보 78종과 별도 보류 범위. 실제 DB에 반영한 목록은 아니다.
- [카탈로그·가격 DB 확장 설계안](catalog-db-expansion-design-2026-10-09.md): 모델/판매 구성 구분, 기존 UUID 유지·공통 ID, SSD·보드 슬롯·메모리 조건, 중앙 가격 API와 수집·신선도, 단계별 구현과 컨펌 범위.
- [카탈로그 확장 구현·적용·미리보기](catalog-expansion-implementation-2026-10-09.md): 승인한 V13·V14 로컬 MySQL 적용·기존 자료 보존, 백엔드 실행 구성과 팀원 준비, DB 없는 `previewCatalogExpansion`, 최신 우선 52종과 후속 자료 검토 범위.
- [파워 케이스 7종과 호환성 확장](catalog-power-case-pilot-2026-10-11.md): 승인한 V15·실제 MySQL 7종과 판매가 2종 적재·재실행 쓰기 0건·36테이블 보존 감사, 최신 중앙 315종·83판매가·227참고가 배포·실제 Worker/Java HTTPS·기존 설정 재시작·로컬 API 검증, 신규 출처 UTC 조회 수정과 원 미게시 자료 보존 및 호환성 검사 범위.
- [첫 부품 적용 후보 14종](catalog-pilot-selection-2026-10-10.md): 기존 7종·신규 7종의 선정안, AMD·Intel 대표 흐름, 가격 6종의 과거 근거와 8종 신규 확보 범위, 목록/실제 반영 컨펌.
- [14종 상세 검토와 승인된 수동 적재](catalog-pilot-review-2026-10-10.md): 승인된 로컬 MySQL 반영, 상품 307종·가격 보유 74종, H2 345개·기존 행 보존 감사·재검사 통과. `importPilotCatalog`의 기본 DB 없는 미리보기·`-PcheckPilotDb=true` 사전검사·`-PapplyPilotCatalog=true` 반영, V14/개인 DB 준비와 보류 SKU를 정리했다. 일반 backend의 새 설정은 필요 없으며 pull/서버 시작에서 자동 적재하지 않는다.
- [부품 가격과 합계](catalog-current-prices.md#화면과-합계)에서 검색·구성·추천의 공통 가격 규칙과 원자료 게시 이력을 확인할 수 있다.
- [부품 검색과 후보 선택](catalog-search.md)에서 제품과 모델의 검색 범위, 검색어 예시, 관련도와 페이지 순서, 검증 방법을 확인할 수 있다.
- [첫 14종 검색과 PC 연결 검증](catalog-pilot-search-pc-verification-2026-10-10.md): 실제 MySQL 읽기 전용 검색 14종·PN 9종, H2 검색·저장·재조회 39개, 승인한 분류 표시·연결 모델 조회·0건 검색 안내와 프론트 전체 124개 검사.
- [첫 14종 중앙 가격 공유 구현안](catalog-shared-prices-plan-2026-10-10.md): 사용자 직접 검수 후 다음 단계의 범위·완료 기준. 승인 14종·가격 8종으로 공통 ID 조회·로컬 연결·신선도·장애 표시를 검증하며 실제 배포와 정기 수집은 별도 컨펌한다.
- [첫 14종 중앙 가격 공유 실행 안내](catalog-shared-prices-2026-10-10.md): 최초 14종 API·로컬 연결·48시간/7일 정책·장애 표시와 DB 없는 제공 서버의 기록. 최신 315종 운영은 파워·케이스 반영 문서와 Worker 실행 안내를 따른다.
- [중앙 가격 API 최소비용 배포 추천안](catalog-price-api-deployment-options-2026-10-10.md): 10명 미만 내부 사용 기준 Workers 무료·Cloud Run·Railway·Render·Oracle 비교와 비용 조건, 승인한 무료 배포 방식과 팀용 토큰·스냅샷 운영의 선정 근거.
- [Cloudflare Worker와 팀 토큰 실행 안내](catalog-worker-prices-2026-10-10.md): 이전 308종 가격 자료(판매가 81·참고가 227), 무료 게시·기존 307종/v1 호환·Java HTTPS 검증과 변경 없는 환경변수 세 개. 최신 315종 실제 배포 결과는 [Worker README](../workers/catalog-prices/README.md)를 따른다.
- [스캔 결과 예시](examples/scan-result.json): 자동 인식 JSON 형식을 이해하기 위한 개발용 샘플.
