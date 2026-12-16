# 데스크톱 카탈로그 확장 v1

2026년 12월 15일 검토한 공랭 쿨러·SSD·파워·케이스 **13종**의 제원과 제조사 근거를 로컬 카탈로그에 추가하는 방법이다. 기존 315종이 모두 있는 DB에 신규 13종을 처음 적용하면 총 328종이 된다. 다른 DB에서는 기존 상품 수와 중복 여부에 따라 결과가 달라진다. 중앙 가격 서버의 기존 315종 목록은 그대로 유지한다.

## 제품 범위와 출처

[제품 원본](../backend/src/main/resources/catalog/desktop-expansion-v1.json)의 각 항목에는 제품 식별자(`canonicalId`), 제조사, 모델명, 품번, 제조사 제원 링크(`sourceUrl`)와 제원이 들어 있다. 문서의 제품명은 카탈로그 검색에 사용할 수 있다.

| 종류 | 추가 | 대상 | 확인할 점 |
| --- | ---: | --- | --- |
| CPU 쿨러 | 3 | Noctua NH-U12S, NH-L9a-AM5, DeepCool AK400 ZERO DARK | 팬을 장착한 높이와 너비·깊이, 팬 지름, 지원 소켓 |
| SSD | 5 | Samsung 870 EVO 500GB, 970 EVO Plus 1TB, 990 PRO 2TB, 9100 PRO 1TB, KIOXIA EXCERIA PLUS G3 1TB | 2.5형 SATA와 M.2 2280 PCIe 3.0·4.0·5.0, 장치별 용량 |
| 파워 | 3 | MSI MAG A550BN, MAG A750BN PCIE5, Corsair RM850x ATX 3.1 | 정격 출력, 본체 깊이, 전원 단자와 배선 근거 |
| 케이스 | 2 | Fractal Design Pop Mini Air RGB Black TG Clear Tint, Pop 2 Air Black TG | 보드 규격과 파워·그래픽카드 장착 공간 |

PC 구성 화면에서 부품을 검색하고 후보 상세의 **제원 출처**를 열면 제조사 자료를 확인할 수 있다. **가격 판단 및 이력**에서는 비교 금액 안내와 관측 자료를 확인한다. 제조사 링크는 제품 제원을 뒷받침한다. 시연용 금액은 프로젝트에서 별도로 정했다.

## 로컬 실행

프로젝트 루트의 PowerShell에서 JDK 21과 저장소의 Gradle Wrapper를 사용한다. [Gradle 작업](../backend/build.gradle)은 세 경로 중 하나만 실행한다.

### 1. DB 없이 제품 자료 확인

```powershell
.\backend\gradlew.bat --project-dir .\backend importDesktopCatalog
```

[자료 검증기](../backend/src/main/java/com/pcupgradelab/catalog/desktop/DesktopCatalog.java)가 제품 수, 공통 ID, 제조사별 모델명과 품번 중복, HTTPS 제조사 도메인, 종류별 제원 형식을 확인한다. 실제 웹 페이지나 DB를 조회하지 않는다. 성공하면 종류별 수와 `DESKTOP_CATALOG_PREVIEW databaseAccess=0 databaseWrites=0`이 출력된다. 개인 설정과 DB 비밀번호가 필요 없다.

### 2. 스키마 준비와 읽기 전용 대조

- DB를 처음 준비하거나 기존 DB가 V17 이전이면 최신 코드로 일반 백엔드(`bootRun` 또는 IDE)를 재시작한다. 이때 Flyway가 아직 적용되지 않은 변경을 실행한다. 실제 DB 변경이 승인된 환경에서만 진행한다. [V17](../backend/src/main/resources/db/migration/V17__add_cooler_catalog_support.sql)은 `cooler_spec`과 `cooler_supported_socket` 테이블을 만든다. 서버 재시작만으로 13종을 등록하지는 않는다.
- [기존 로컬 설정](week1-setup.md)의 MySQL, 개인 `application-local.properties`와 실행 환경의 `DB_PASSWORD`를 사용한다. IDE에만 등록한 값은 별도 PowerShell에 자동 전달되지 않는다. 일반 서버의 기존 OAuth 설정은 유지한다.
- [가져오기 프로그램](../backend/src/main/java/com/pcupgradelab/catalog/desktop/DesktopCatalogImportApplication.java)은 DB 대조와 적용 시 `local` 프로필로 JPA 스키마를 검증한다. 별도의 웹 서버, Flyway, 다른 카탈로그 적재, 중앙 가격 조회, OAuth 클라이언트를 실행하지 않는다.

```powershell
.\backend\gradlew.bat --project-dir .\backend importDesktopCatalog -PcheckDesktopCatalogDb=true
```

`DESKTOP_CATALOG_READ_ONLY` 뒤에서 일치하는 기존 제품 수(`existing`)와 누락 수(`missing`)를 읽는다. 이 경로의 `inserted`는 항상 0이다. 예를 들어 해당 제품이 하나도 없는 경우 `existing=0, missing=13, inserted=0`이 예상된다.

### 3. 승인된 로컬 DB에만 적용

```powershell
.\backend\gradlew.bat --project-dir .\backend importDesktopCatalog -PapplyDesktopCatalog=true
```

[가져오기 서비스](../backend/src/main/java/com/pcupgradelab/catalog/desktop/DesktopCatalogImportService.java)는 제품·제원·제조사 출처·식별 연결과 미확정 기준가격 행을 한 트랜잭션에 추가한다. 기존 제품과 저장한 PC, 관측 가격, 가격 분석 결과는 수정하지 않는다.

- 새 상품의 로컬 ID는 DB마다 달라질 수 있다. 공통 ID와 제조사 근거로 실물 제품(`PHYSICAL_VARIANT`) 및 장착·교체 양쪽 용도(`BOTH`)를 연결한다. 상품의 초기 상태는 미검증·비활성이다.
- 기존 제품은 공통 ID, 제조사와 모델명·품번, 출처와 시점, 제원 등 검증 항목이 일치할 때만 건너뛴다. 같은 이름에 다른 식별자가 연결돼 있거나 자료가 충돌하면 중단한다. 실패한 트랜잭션의 신규 등록은 모두 롤백된다. 기존 행을 지우거나 임의로 연결하지 말고 원본과 충돌 제품을 대조한다.
- 성공 출력은 `DESKTOP_CATALOG_COMMITTED`로 시작한다. 적용 뒤 2단계 읽기 전용 대조를 다시 실행하면 `existing=13, missing=0, inserted=0`을 기대할 수 있다. 두 옵션을 동시에 지정할 수 없다. 이 작업은 기본 카탈로그를 복원하거나 중앙 Worker를 배포하지 않는다.

## 비교 금액과 이력

[비교용 가격표](../frontend/src/features/catalog/comparisonPrices.ts)는 데스크톱 시연에 쓰는 임시 금액이다. 서버의 제품 등록과 별도로 프론트엔드에 포함된다. 제품이 검색 결과에 없으면 이 표만으로 추가되지 않는다.

- **신규 13종과 기존 5종**은 관측 금액과 참고 금액이 모두 없을 때만 표의 금액을 쓴다. 기존 5종은 MAG A750GL PCIE5 II, MAG A850GL PCIE5 II, SF1000 Platinum (2024), Prime AP201 Mesh Black, MasterBox NR200 Black이다.
- **기존 CPU 3종과 GPU 4종**은 가격과 성능 순서가 크게 어긋난 일부 기록에만 보정 금액을 적용한다. 원래 금액과 관측 또는 검토 시각이 일치해야 한다. 금액 또는 시각이 바뀐 새 기록에는 보정을 적용하지 않는다.
- 공통 ID·종류·제조사·모델명·품번이 일치해야 하며, [공통 단가](../frontend/src/features/catalog/projectPrice.ts)가 유효한 금액과 가격 상태를 확인한다. 임시 금액은 제품 검색, 구성 합계와 추천 계산에 쓰인다. [가격 판단](price-history-import.md)은 실제 관측 자료만 사용한다. 따라서 제품의 화면 금액과 이력의 최근 관측 금액이 다를 수 있다.

## 검증과 한계

```powershell
.\backend\gradlew.bat --project-dir .\backend test --tests com.pcupgradelab.catalog.desktop.DesktopCatalogImportTests --tests com.pcupgradelab.catalog.CatalogCoolerSpecificationTests --tests com.pcupgradelab.catalog.CatalogControllerTests
Set-Location frontend
npm.cmd test
```

[H2 가져오기 테스트](../backend/src/test/java/com/pcupgradelab/catalog/desktop/DesktopCatalogImportTests.java)는 등록·재실행, 출처와 제원 재조회, 충돌 중단·롤백, 파워 길이 판정과 SSD 용량을 검사한다. 실제 MySQL의 적재 여부는 위 읽기 전용 대조에서 확인한다.

| 화면에서 재현할 상황 | 확인 기준 |
| --- | --- |
| 쿨러에서 `AK400 ZERO DARK`를 찾아 제품을 연결하고 **3D 보기** 열기 | 높이 155 mm와 지원 소켓이 표시된다. 제품 식별이 일치할 때 전용 외형을 쓴다. |
| 저장장치에서 `MZ-V9P2T0BW` 검색 | 990 PRO 2TB의 장치 한 개 용량은 2,000,000,000,000 bytes다. 1TB 제품과 구분한다. |
| `CP-9020270-KR` 파워에 두 케이스를 차례로 연결 | 파워 깊이 160 mm가 Pop Mini Air의 150 mm 한도를 초과한다. Pop 2 Air의 180 mm 한도에는 들어간다. 이 결과는 파워 길이 항목에 한정된다. |

쿨러 지원 소켓 목록은 제조사 자료를 표시하며 빈 목록은 미확인이다. 현재 호환성 검사는 쿨러 장착 키트, 메모리 간섭, 케이스와 쿨러 사이의 여유 공간이나 냉각 성능까지 판정하지 않는다. 3D에서 특정 조합을 분해 상태로 보여 주는 동작은 모델의 표현 한계다. SSD는 제품별 연결 규격과 보드 슬롯 설명을 함께 확인한다.
