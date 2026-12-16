# 국내 신품 상품가

검색과 PC 구성, 업그레이드 추천에는 상품마다 하나의 **비교용 가격**을 사용한다. [화면과 합계](#화면과-합계)에서 계산 규칙을 확인할 수 있다. 이 문서의 신품 판매가와 참고가는 계산에 사용하는 원자료다. 배송료·쿠폰·카드 할인·적립금은 계산에 포함하지 않는다. 기존 `catalog_reference_price`의 장기 기준가격과 별도로 저장한다.

2026-10-11 기준 중앙 조회는 **315종·확인한 판매가 83종·별도 참고가 227종·가격 보류 5종**이다. 사용자 승인 후 PSU 4종·케이스 3종을 DB에 반영하고 중앙 Worker에 게시했다. 새 상품 중 A650BN과 Pop Air Black Solid 두 상품에만 정확한 판매가를 추가했다. [7종 반영·중앙 배포와 최신 실행 안내](catalog-power-case-pilot-2026-10-11.md)를 확인한다.

[데스크톱 카탈로그 확장 v1](desktop-catalog.md)은 로컬 DB에 제품 13종을 별도로 추가할 수 있다. 중앙 Worker의 상품 수와 관측 기록은 유지한다. 시연용 비교 금액을 적용해도 아래의 판매가·참고가 집계는 달라지지 않는다.

기존 참고가 227종은 모델 가격 5종·공식 출시가 3종·추정가 219종이며 금액과 근거를 보존했다. 서버의 48시간 신선도 판정과 7일 만료 기준은 관측 상태에 적용한다. 판매처 자동 수집·정기 갱신은 아직 없다. [이전 Worker 실행 안내](catalog-worker-prices-2026-10-10.md)와 [307종 전환 기록](catalog-all-shared-prices-2026-10-10.md), 아래 로컬 DB 적재 기록은 당시 적용 범위의 이력이다.

## 참고가 227종 게시 완료

사용자가 실시간 가격보다 빈칸 보완을 우선하고 과거가·출시가·추정 참고가를 허용했다. 실제 게시·재시작 승인 후 현재가 81종을 보존하며 **227종 전부의 별도 참고가를 게시했다**. MySQL 변경 없이 기존 Worker를 재배포하고 backend를 재시작했다. 검토 원본의 `publicationApproved=false`는 보존하며, [운영 승인본](../data/catalog-shared/active-reference-prices.json)은 승인 플래그만 `true`로 다르다. 227종의 금액·근거·버전은 검토본과 동일하다.

| 종류 | 수량 | 의미 |
| --- | ---: | --- |
| 모델 참고가 | 5 | 같은 모델의 확인한 가격. 유통사·판매 구성까지 같은 상품이라고 확정하지 않음 |
| 공식 출시 참고가 | 3 | LG 국내 모델 발표의 원가격·날짜. 지역별 품번을 같은 판매 SKU로 확정하지 않음 |
| 추정 참고가 | 219 | 같은 부품 종류의 가까운 제원과 공개 원가격으로 계산한 참고 금액 |

추가 대상은 GPU 67종·RAM 58종·CPU 36종·모니터 15종·메인보드 51종이다. [227종 원자료](../data/catalog-shared/reference-prices-preview-2026-10-10.json)와 [원가격·제원·계산식 감사](../data/catalog-review/reference-price-preview-2026-10-10.json)를 함께 검토한다. 기존 81종의 실제 판매가·관측시각은 그대로다.

예를 들어 27GL850 모델의 출시 참고가는 799,000원이며 공식 발표 날짜는 2019-08-07이다. 27GP950은 1,090,000원(2021-04-26), 32GQ950은 1,690,000원(2022-05-25)이다. 각각 [LG 원문 2019](https://www.lg.co.kr/media/release/20871), [2021](https://www.lg.co.kr/media/release/23308), [2022](https://www.lg.co.kr/media/release/24845)에 근거하며 현재 구매가를 뜻하지 않는다. LG 원문 모델은 `MODEL` 범위이고 출처의 `canonicalId`는 `null`이다. 카탈로그의 `-B` 지역 품번은 보존한다.

추정치는 제품 종류를 넘어서 비교하지 않는다. CPU는 코어·클럭·소켓, GPU는 칩 계열·VRAM, 보드는 소켓·메모리·칩셋·크기, 모니터는 해상도·주사율·크기를 이용한다. GPU 모델명의 숫자는 비교용 대용값이며 성능 벤치마크가 아니다. RAM은 같은 DDR 세대만 이용하고 원가격의 실제 모듈 수와 총용량으로 환산한다. 단일 8GB 가격을 2×8GB 키트에 사용해 계산해도 실제 키트 판매가로 승격하지 않는다. 원출처 금액·판매 단위·URL과 계산 근거를 보존한다.

금액은 100만 원 미만에서 1,000원, 그 이상에서 10,000원 단위로 반올림하고 참고 범위를 데이터에 보존한다. 이 범위는 계산 민감도를 보여주는 값이며 통계적 신뢰구간이나 현재 시장가격 검증 결과가 아니다. 예를 들어 RTX 5090 VENTUS 추정치는 약 2,940,000원, 범위는 1,580,000~4,880,000원이다. 관측된 고가·품귀 가격을 근거로 한 추정도 있으므로 실제 구매 시에는 판매 상품을 다시 확인한다. 계산일을 시장 관측일로 만들지 않으며 추정의 `sourceDate`는 `null`이다. 배송료·할인·프로모션은 포함하지 않는다.

### 화면과 합계

상품 목록·상세·모델 확인 화면에서는 내부 자료 분류와 제원 검토 상태를 표시하지 않는다. `식별 범위 미확인`은 상품 자료가 모델·실물 변형·판매 키트 중 어느 범위인지 아직 분류되지 않았다는 뜻이고, `용도 미분류`는 설치 참조·구매 후보 용도를 아직 지정하지 않았다는 뜻이다. `미검증`은 카탈로그 제원 검토 상태이며 상품의 품질 인증 결과가 아니다. 이 분류값은 API와 데이터에 보존한다.

[공통 단가](../frontend/src/features/catalog/projectPrice.ts)는 아래 순서로 상품당 금액 하나를 선택한다.

1. [시연용 가격표](../frontend/src/features/catalog/comparisonPrices.ts)에서 공통 ID·종류·제조사·모델명·품번이 모두 일치하고 가격 상태가 유효한지 확인한다. 신규 13종과 기존 가격 보류 5종은 관측·참고 금액이 모두 없을 때만 임시 금액을 쓴다. 기존 CPU 3종과 GPU 4종은 원자료의 특정 금액과 관측 또는 검토 시각까지 일치할 때만 보정한다.
2. 위 조건에 해당하지 않으면 상품에 남아 있는 유효한 관측 금액을 쓴다. 로컬 가격, 만료된 관측, 일시적 조회 장애 시 남은 마지막 성공 관측도 사용한다.
3. 쓸 수 있는 관측이 없으면 같은 상품의 `referenceEstimate`를 확인한다. 적용 가능한 값이 없으면 `가격 미확인`으로 표시한다.

- PC 구성에는 합계 하나와 반영한 항목 수를 표시한다. 모델만 확인한 항목, 가격이 없거나 장착 수량과 판매 묶음이 맞지 않는 항목은 제외하고 별도로 안내한다. RAM은 같은 상품 ID의 장착 모듈 수를 합쳐 판매 묶음 단위로 계산한다.
- 추천은 교체하는 부품만 합산한다. 기존 보드 유지, 보드 교체 대안, 조건 변경 모두 단가의 출처에 따른 우선순위가 없다. 모델 확인 전용 상품은 교체 대상으로 쓰지 않는다.
- `includedInTotal`은 서버의 현재가 집계 기준이다. 비교용 합계에서는 해당 플래그로 가격을 제외하지 않는다. 상품 상세의 **가격 판단 및 이력**에서 비교 금액 안내와 원자료를 확인한다. [시계열 분석](price-history-import.md)은 기존 관측 기록만 사용한다. 시연용 금액을 판매가나 가격 이력으로 저장하지 않는다.

### 검증과 적용 순서

`node backend/tools/generate-reference-prices.mjs --check`는 원자료·금액·버전을 DB 없이 재현 검사한다. 재생성은 같은 도구의 `--generated-at` 옵션으로 수행하며 기존 입력 근거를 유지한다. Worker의 `test:reference-preview`는 가짜 팀 토큰을 쓰는 임시 loopback Worker와 실제 Java 클라이언트로 308종·기존 가격 81종·참고가 227종을 대조한다. 개인 MySQL·Cloudflare 배포·실행 중인 backend에는 접근하지 않는다.

미리보기의 backend 63개·Worker 634개·프론트 전체 141개·자료 생성 12개와 타입 검사·lint·빌드가 통과했다. 운영 승인본의 로더·게시 검증까지 추가한 최종 backend 66개·Worker 637개도 통과했다. 기존 Java HTTP 응답 1,532건과 일치하며 실제 Java HTTPS client가 227종 근거·기존 현재가 81종·이전 307종/80가격 호환성을 확인했다. 홈페이지 프록시의 실제 API와 프론트 응답 검증 결과 **중앙 308종·로컬 0종·가격 자료 없음 0종·연결 실패 0종**이고, 올바른 판매 수량으로 참고 합산할 때 단위 불일치는 0건이었다. 기존 상품 ID·모델 연결·제원 식별 자료는 보존했고 Flyway는 V14에서 새 마이그레이션 없이 시작했다. [게시 검증 기록](../data/catalog-review/reference-price-publication-2026-10-10.json)과 [승인 전 미리보기 기록](../data/catalog-review/reference-price-preview-verification-2026-10-10.json)을 구분한다. 실제 브라우저 수동 검수·OAuth 로그인·PC 저장·전체 backend 테스트 재실행은 이 가격 게시 단계에서 하지 않았다.

실제 게시 승인 후에만 원본 미리보기와 금액·근거가 동일한 `active-reference-prices.json`을 준비하고 `node scripts/export-reference-preview.mjs --approved`로 Worker 승인본을 생성한다. active 자료가 있으면 backend·Worker는 이를 우선하며, 잘못된 승인본을 미리보기로 대체하지 않는다. 이후 기존 무료 Worker를 재배포하며 backend를 재시작한다. MySQL 마이그레이션·가격 적재·제품 추가는 필요 없다. backend 환경변수 세 개(`CATALOG_SHARED_PRICES_ENABLED`, `CATALOG_SHARED_PRICES_BASE_URL`, `CATALOG_SHARED_PRICES_API_TOKEN`)와 기존 팀 토큰을 그대로 사용한다. 유료 자원·예약 수집·GitHub 업로드는 이 변경의 적용 범위에 포함하지 않는다.

## 팀원이 pull한 뒤 가격이 없을 때

**Git은 각 PC의 MySQL 데이터를 공유하지 않는다.** 저장소에 있는 관측 파일과 다른 개발자의 DB에 저장한 관측 행은 별개다. 카탈로그 300종이 이미 보여도 `catalog_price_mapping`·`catalog_price_observation`에 가격을 가져오지 않았다면 `currentPrice`는 `null`이다. 화면의 가격 새로고침은 저장된 API 값을 다시 읽을 뿐, DB를 채우거나 판매처를 새로 수집하지 않는다.

2026-10-10 첫 14종 보강용 `importPilotCatalog`는 아래 기존 72종 준비 경로에 이어 실행하는 별도 작업이다. 기존 6종 가격을 재관측하고 정확 PN의 Samsung SSD 2종 가격을 추가하는 승인된 자료를 사용한다. 기본 실행은 DB 없는 검증, `-PcheckPilotDb=true`는 실제 DB 읽기 전용 대조, `-PapplyPilotCatalog=true`는 신규 상품·식별·호환 근거와 8종 관측을 함께 반영한다. 자세한 명령·승인 범위·보류 항목은 [첫 14종 상세 검토와 적용 안내](catalog-pilot-review-2026-10-10.md)를 따른다. 관측 파일의 시각을 유지하며 현재 판매처를 다시 수집하거나 자동 갱신하지 않는다.

2026-10-10 02:35(한국 시간), 명시적 승인 후 로컬 MySQL에 첫 보강을 반영했다. 카탈로그는 **307종**, 가격이 있는 제품은 **74종**, 전체 가격 관측은 **80건**이다. 기존 72건의 관측·매핑은 모두 보존했고, 같은 자료의 반영 후 미리보기는 추가 대상 0을 확인했다. 14종을 자동 활성화하지 않았으며 정확한 판매 구성이 부족한 가격은 보류했다. [실제 DB 적용 감사](../data/catalog-review/pilot-applied-2026-10-10.json)는 이 로컬 DB의 결과다.

2026-10-08 추가한 Gradle 작업 `importCatalogPrices`는 검토한 기존 22종과 추가 50종, **총 72종**을 한 번 실행하고 종료한다. 웹 서버를 띄우지 않으므로 일반 서버의 8080 포트와 겹치지 않는다. JDK 21, 실행 중인 MySQL, 개인 `application-local.properties`의 DB URL·계정과 실행 환경의 `DB_PASSWORD`를 준비한다. 가격 작업에는 Google/Kakao/Naver 키가 필요 없으며 OAuth 등록 설정을 사용하지 않는다. IntelliJ `bootRun`에 넣은 환경변수는 PowerShell이나 다른 실행 구성에 자동 전달되지 않고 `.env`도 자동으로 읽히지 않는다.

현재 코드의 가격 미리보기와 실제 DB 반영에는 **V14까지 적용된 DB**가 필요하다. JPA 검증은 가격 테이블 외에 V13·V14의 식별·저장장치 테이블도 검사하지만, 가져오기 작업은 Flyway를 실행하지 않는다. 처음 만든 MySQL DB와 V14 이전의 기존 DB는 개인 설정을 확인하고, 승인된 DB 변경 범위에서 일반 `bootRun`을 재시작해 최신 마이그레이션을 적용한 뒤 종료한다. 그다음 `importCatalogPrices`나 `setupDevCatalog -PapplyDevCatalog=true`를 실행한다. 기존 DB는 이력과 소유자를 확인하며 초기화하지 않는다. 일반 `bootRun`, pull, build/test에서는 카탈로그·가격을 자동 적재하지 않는다. 아래 `setupDevCatalog`의 기본 미리보기에는 DB가 필요 없다.

### 새 DB 또는 300종 카탈로그 준비가 끝나지 않은 DB

`setupDevCatalog`는 승인된 카탈로그 300종·호환 근거·상품가 72종을 함께 준비하는 별도 작업이다. JDK 21에서 기본 미리보기로 사용할 검토 자료를 확인한다. 기본 실행은 DB에 연결하지 않으며 `DB_PASSWORD`와 OAuth 키 없이 실행할 수 있다.

```powershell
.\backend\gradlew.bat --project-dir .\backend setupDevCatalog
```

`CATALOG PREVIEW: reviewedProducts=300, reviewedPrices=72, databaseWrites=0`을 확인한다. 이 미리보기는 검토 자료의 건수를 확인하며 기존 제품과의 충돌을 검사하지 않는다. **내 개발 DB 준비를 선택한 경우에만** V14까지 적용된 DB, 개인 DB 설정과 해당 실행 환경의 `DB_PASSWORD`를 준비하고 명시적인 옵션으로 반영한다. OAuth 키는 반영에도 필요 없다.

```powershell
.\backend\gradlew.bat --project-dir .\backend setupDevCatalog -PapplyDevCatalog=true
```

카탈로그·호환 근거·가격을 한 트랜잭션으로 검증·적재한다. 기존 식별·제원과 충돌하는 경우 중단하며 PC 데이터와 개인 설정을 초기화하지 않는다. 테이블이 없는 DB에 마이그레이션을 자동 적용하는 작업은 아니다. 준비를 마치면 일반 백엔드를 다시 실행한다.

### 기존 300종 카탈로그에 가격만 추가

`importCatalogPrices`는 기존 제품을 참조하며 제품·호환 근거를 새로 만들지 않는다. 다른 seed·가격 자동 가져오기를 켜지 않고 기존 스키마와 제품 식별을 확인한다. 테이블이 없거나 제품 준비가 끝나지 않았으면 위 준비 순서를 먼저 따른다.

최신 `dev`를 받은 뒤 프로젝트 루트에서 먼저 미리보기를 실행한다.

```powershell
.\backend\gradlew.bat --project-dir .\backend importCatalogPrices
```

`PREVIEW`의 `checked=72`, `newMappings`, `newObservations`, `unchanged`를 확인한다. 아직 가격이 없는 동일 카탈로그 DB라면 새 매핑·관측이 각각 72개다. 기존 22종만 적용돼 있다면 각각 50개가 추가 대상이다. 미리보기는 가격 행을 저장하지 않으며, 실제 반영은 **명시적인 옵션**으로만 실행한다.

```powershell
.\backend\gradlew.bat --project-dir .\backend importCatalogPrices -PapplyPrices=true
```

`COMMITTED`가 나온 뒤 같은 미리보기를 다시 실행하면 `newMappings=0`, `newObservations=0`, `unchanged=72`가 나온다. 전체 배치의 제품 식별·판매 단위·충돌을 검증해 한 트랜잭션으로 반영하며, 같은 관측을 재실행해도 중복 행을 추가하지 않는다. 제품의 내부 ID를 하드코딩하지 않고 각 DB의 BuildCores 원본 식별과 제조사·모델·부품번호를 대조한다. 기존의 다른 가격·제품 제원·장기 기준가격은 초기화하지 않는다. 더 최근에 저장한 관측이 있으면 API는 그 값을 계속 선택한다.

이 자료는 **2026-10-06·2026-10-08에 실제 확인한 관측 스냅샷**이며 실행일의 실시간 최저가가 아니다. 승인된 300종 중 가격 미확인 228종은 계속 `null`이다. 다른 가격을 만들거나 새 판매가를 반영하려면 별도의 수집·제품 식별 검토가 필요하다. 개인 DB 설정·비밀번호·OAuth 키를 커밋하거나 공유 파일에 넣지 않는다.

아래 날짜별 수집·적용·검증 기록은 당시 결과를 보존한다. 팀원이 자신의 DB에 가져오기를 실행한 사실이나 실제 로그인 검증을 대신하지 않는다.

### 팀원용 명령 검증 기록 (2026-10-08)

백엔드 H2 전체 테스트 288개(신규 11개 포함)가 실패·오류·건너뜀 없이 통과했다. 빈 카탈로그와 부분 카탈로그 준비, 재실행, 최신 가격·기준가격·기존 PC 보존, 실패 시 전체 롤백을 검사했다. 최초 전체 실행은 테스트 JVM 메모리 부족으로 중단됐으며, 테스트 최대 힙을 1GB로 지정한 뒤 전체를 다시 실행해 통과했다.

`setupDevCatalog` 기본 미리보기와 `bootJar`가 성공했고, JAR에 포함한 두 관측 파일의 내용이 검토한 원본과 일치했다. 이 데스크톱의 기존 MySQL에서는 OAuth 키 없이 가격 미리보기를 실행해 `checked=72`, `newMappings=0`, `newObservations=0`, `unchanged=72`를 확인했다. 웹 실행 환경변수가 있어도 별도 웹 서버를 시작하지 않았다. **새 빈 MySQL에 전체 카탈로그를 적재하는 실행과 실제 소셜 계정 로그인은 이 검증에 포함되지 않는다.**

## 저장과 조회

V12는 두 테이블을 추가한다. 기존 마이그레이션과 기준가격 행은 변경하지 않는다.

| 테이블 | 역할 | 주요 제약 |
| --- | --- | --- |
| `catalog_price_mapping` | 내부 제품과 검토한 판매 제품의 연결, SKU, 판매 단위, 검토 시각 | 판매처 코드 + 외부 ID는 하나의 내부 제품에만 연결 |
| `catalog_price_observation` | 상품가, 실제 확인 시각, 근거 URL의 관측 이력 | 양의 정수 KRW, 매핑 + 시각 유일, 매핑과 제품의 복합 FK |

제품 목록·상세 API의 `product.currentPrice`는 다음 형태이며, 관측이 없으면 `null`이다.

```json
{
  "amountKrw": 215990,
  "sourceName": "DANAWA",
  "sourceUrl": "https://prod.danawa.com/info/?pcode=16101353",
  "observedAt": "2026-10-06T12:00:00Z"
}
```

위 값은 형식 예시다. API는 가장 최근에 **저장한 관측**을 반환하며, 요청할 때 판매처를 다시 조회하지 않는다. 같은 확인 시각이면 관측 ID로 순서를 결정한다. 여러 판매처가 추가되더라도 최신 관측을 선택하는 현재 정책이 전체 판매처의 최저가 계산을 뜻하지는 않는다.

상품 가격의 출처와 확인 시각은 API 데이터에 보존하며 상세에서 펼쳐 볼 수 있다. 가격 새로고침은 저장된 최신 API 값을 다시 읽는다. 가격 미확인은 0원으로 대체하지 않으며, 일부만 계산된 합계에는 미확인 항목 수를 표시한다. RAM 가격은 판매 키트 전체 가격이다. 동일 제품의 실제 장착 모듈 수가 `moduleCount`의 정수 배수일 때만 키트 수로 환산한다.

## 첫 매핑과 수집

[`initial-danawa-mappings.json`](../data/catalog-current-prices/initial-danawa-mappings.json)은 BuildCores 외부 ID와 정확한 제조사·모델·부품번호를 국내 판매 페이지에 연결한다. `review`에는 예상 상품명과 제품 식별 근거를 남긴다. CPU의 정품 박스와 벌크·멀티팩, GPU의 OC·색상·냉각판 변형, RAM의 RGB·타이밍·키트 용량은 구분한다. 하드웨어 리비전이 확인되지 않은 후보는 수집 대상에서 제외한다.

2026-10-06 21:39(한국 시간)에 CPU 6·GPU 5·메인보드 9·RAM 2, **22종 모두** 실제 페이지에서 수집했다. [관측 파일](../data/catalog-current-prices/observations-2026-10-06.json)과 [수집 보고서](../data/catalog-current-prices/observations-2026-10-06.report.json)에 확인 시각과 URL을 기록했다. 이어서 로컬 MySQL을 읽기 전용으로 조회해 22종의 기존 제품 식별과 판매 단위가 모두 일치함을 확인했다.

**2026-10-06 21:50(한국 시간), 사용자의 명시적 승인에 따라 실제 로컬 MySQL에 V12와 22종의 상품가를 반영했다.** Flyway V12 적용과 가격 가져오기 `COMMITTED`를 확인했다. 판매처 매핑 22행·가격 관측 22행이 저장됐으며, CPU 6·GPU 5·메인보드 9·RAM 2종이다. 전체 카탈로그 300종 중 22종에 현재 상품가가 있고 나머지 278종은 `null`이다. 적용과 후속 검증은 [적용 보고서](../data/catalog-current-prices/applied-2026-10-06.json)에 기록한다.

Node.js 24에서 프로젝트 루트 기준으로 실행한다. 이 명령은 JSON 파일만 만들며 DB에 접속하지 않는다.

```powershell
node backend/tools/collect-danawa-prices.mjs --manifest data/catalog-current-prices/initial-danawa-mappings.json --output backend/build/catalog-prices/current-prices.json
node --test backend/tools/collect-danawa-prices.test.mjs
```

수집기는 검토한 상품명이 일치하는 페이지의 일반 판매 영역에서 활성 구매 링크가 있는 `data-base-price`를 읽는다. 배송료 포함 대표값이나 멤버십·카드 혜택가는 사용하지 않는다. 표시된 일반 판매 행 중 가장 낮은 상품가를 기록한다. 이는 페이지의 모든 판매처를 별도로 탐색한 결과는 아니다.

품절, 제목 불일치, 형식 변화, 요청 실패는 오류 보고서에 남기고 해당 제품의 가격을 생성하지 않는다. 일부 실패 시 성공 항목 파일과 보고서를 함께 남기고 종료 코드 2를 반환한다. 오류를 검토한 뒤 성공 항목을 사용할 수 있다. 웹 검색의 캐시 가격은 관측 파일에 넣지 않는다. 매핑의 `verifiedAt`은 재수집 때 유지하고 관측의 `observedAt`만 갱신한다.

## 추가 50종 반영

**2026-10-08 19:37(한국 시간), 기존 카탈로그의 가격 미확인 제품 50종에 국내 신품 상품가를 추가했다.** 제품 자체를 새로 생성한 것은 아니며, 전체 카탈로그는 300종이다. 이번 배치는 CPU 27·메인보드 12·GPU 7·모니터 4종이다. 기존 22종과 합쳐 현재 상품가가 있는 제품은 **72종**, 미확인은 **228종**이다.

[검토한 매핑](../data/catalog-current-prices/expansion50-danawa-mappings-2026-10-08.json), [실제 관측 50종](../data/catalog-current-prices/observations-expansion50-2026-10-08.json), [수집·선정 보고서](../data/catalog-current-prices/observations-expansion50-2026-10-08.report.json), [DB 적용 보고서](../data/catalog-current-prices/applied-expansion50-2026-10-08.json)에 제품 식별, 가격, URL과 시각을 기록했다. 관측은 2026-10-08 19:18~19:29(한국 시간)의 실제 페이지에서 수집한 값이다. 숫자 PN이 국내 페이지에 직접 표시되지 않는 CPU는 공식 박스 PN과 정확한 모델·정품 포장·쿨러 구성을 대조했고, 그 근거 범위를 매핑의 `review`에 명시했다. 기존 PN 미확인 값은 그대로 유지했다.

실제 페이지 114개를 확인해 일반 신품 상품가 57개를 확보했다. 그중 희소 고가 6개는 [보류 기록](../data/catalog-current-prices/deferred-expansion50-2026-10-08.json)에 실제 관측값을 보존하고 이번 배치에서 제외했다. 판매가 없는 페이지, 용량·OC·냉각판이 다른 GPU, 하드웨어 리비전 미확정 제품과 PN·키트 구성이 불명확한 RAM도 적용하지 않았다. 기존 22종의 가격은 다시 수집하거나 갱신하지 않았다.

V12가 이미 적용된 로컬 MySQL에서 신규 매핑 50행·관측 50행의 `COMMITTED`를 확인했다. 재실행 미리보기는 `checked=50`, `newMappings=0`, `newObservations=0`, `unchanged=50`이었다. 저장된 72종의 제품 식별·SKU·판매 단위·금액·근거 URL·UTC 절대 시각이 입력과 모두 일치했다. 기존 22종 가격과 기준가격 300행의 데이터 digest도 이전과 같았다.

실제 목록·상세 API 72종을 대조하고 가격 미확인 228종의 `null`을 확인했다. 프론트엔드 응답 검증과 72종 각각의 가격 합계 계산을 통과했다. 새 가격을 포함한 CPU·보드·GPU·모니터·RAM 5개 부품의 상품가 합계는 3,609,210원이었다. RAM 키트 환산과 불완전 키트·미확인 항목 처리도 확인했다. 수집기 테스트 14개를 통과했으며, 이번 데이터 확대에는 애플리케이션 코드를 변경하지 않아 백엔드 H2·프론트엔드 전체 테스트는 다시 실행하지 않았다. 브라우저 화면과 Google 로그인은 이번 검증 범위에 포함하지 않았다.

추가 50종을 재수집할 때는 다음 매핑 파일을 사용한다. 이 명령도 관측 파일만 생성하며 DB 가격을 자동으로 갱신하지 않는다.

```powershell
node backend/tools/collect-danawa-prices.mjs --manifest data/catalog-current-prices/expansion50-danawa-mappings-2026-10-08.json --output backend/build/catalog-prices/expansion50-current-prices.json
```

## 검증과 DB 반영

입력 파일은 `schemaVersion: 1`, `items` 배열이며 각 항목에 `product`, `offer`, `price`가 있다. 수집 파일에는 `review`를 넣지 않는다. 가져오기 검증은 다음을 확인한다.

- 카탈로그의 제조사·모델·부품번호 일치와 판매처 ID의 중복 연결 방지
- RAM 키트의 정확한 모듈 수, 일반 부품의 1개 단위
- 양의 정수 상품가, 과거 또는 현재 시각, HTTPS 근거 URL
- `condition: "NEW"`, `inStock: true`, 알 수 없는 필드·JSON 중복 키·타입 변환 거절
- 같은 관측 재실행은 건너뛰고, 같은 시각에 다른 값이면 전체 배치 실패

가져오기는 기본 비활성이며, 활성화해도 `dry-run` 기본값은 `true`다. 배치 전체를 검증한 뒤 하나의 트랜잭션으로 반영한다. 가격 반영이 제품의 제원 검증 상태나 장기 기준가격을 확정하지는 않는다.

실제 MySQL 스키마 변경과 가격 반영은 별도 실행 단계다. 위 팀원용 `importCatalogPrices`는 Flyway를 실행하지 않는다. 직접 **`bootRun`으로 가져오기를 켜는 기존 경로는 미리보기 모드에서도 시작 시 Flyway로 마이그레이션을 적용할 수 있다.** 따라서 그 경로는 실제 DB 변경 실행을 요청받은 뒤 실행한다. 첫 22종은 위 승인·반영 기록에 따라 적용했으며, 다음은 이후 검토한 다른 관측 파일을 가져올 때 사용하는 설정이다.

```text
--catalog.price-import.enabled=true
--catalog.price-import.file=<검토한 JSON의 절대 경로>
--catalog.price-import.dry-run=true
```

현재 코드에서는 V14 적용 후 미리보기 결과의 `checked`, `newMappings`, `newObservations`, `unchanged`를 확인하고, 실제 반영 시에만 `dry-run=false`를 사용한다. DB 비밀번호는 기존 개인 설정과 환경변수로 전달하며 파일이나 명령 인수에 넣지 않는다.

## 적용 후 검증

첫 22종 반영 당시 실제 로컬 MySQL과 API에서 다음 검증을 완료했다. 추가 50종의 검증 결과는 위 확대 기록을 따른다. 브라우저 화면 조작 검증은 하지 않았으며 `browserVerified=false`다.

- 동일 관측 파일의 재실행 미리보기는 `checked=22`, `newMappings=0`, `newObservations=0`, `unchanged=22`였다.
- 목록 API에서 전체 300종과 가격 22종·미확인 278종을 확인했다. 가격이 있는 22종의 목록·상세 API에서 금액, 출처 URL, `observedAt`이 모두 일치했다.
- 실제 API 응답을 프론트엔드 `catalogClient`에 넣어 가격 22종의 응답 검증을 통과했다. 실가격을 사용한 4개 부품 합계는 **2,483,010원**이었다. RAM 2개 모듈 키트와 분리된 모듈 행의 합계가 같았고, 불완전 키트는 합계에서 제외되며 미확인 항목은 유지됐다.

MySQL 세션의 `SYSTEM` 한국 시간과 Hibernate의 UTC 바인딩 차이로 신규 가격의 절대 시각에 9시간 오차가 있음을 발견했다. 신규 가격 서비스에만 트랜잭션 연결의 UTC 세션 범위를 적용하고, 종료 시 원래 시간대로 복원하도록 보완했다. 기존 설정과 테이블은 변경하지 않았으며, 신규 매핑 22행의 `verified_at`과 관측 22행의 `observed_at`만 올바른 UTC 절대 시각으로 원자적으로 보정했다. DB의 절대 시각과 API 응답을 다시 대조했다. 금액·제품 연결은 유지됐고, 기존 기준가격 300행의 `UNCONFIRMED`·금액 NULL 상태와 데이터 digest도 보존됐다.

최초 코드 검증은 백엔드 H2 269개(신규 가격 10개 포함), 프론트엔드 78개, 수집기 14개 테스트와 프론트엔드 lint·build를 통과했다. 시간대 보완 직후에는 관련 18개 테스트와 `bootJar` 재빌드가 성공했으며, 당시 전체 H2 테스트는 다시 실행하지 않았다. 이후 전체 재검증 결과는 아래에 기록한다. 이 자동 검증과 실제 MySQL·API 검증은 별도 결과다.

## GitHub 반영 전 최종 검증

2026-10-08, 시간대 보완을 포함한 최종 코드로 백엔드 일반 H2 테스트를 `test --rerun-tasks`로 다시 실행해 **277개 모두 통과**했다(실패·오류·건너뜀 0). 프론트엔드 테스트 78개와 lint·build, 수집기 테스트 14개도 통과했다. 커밋할 관측 파일의 SHA-256이 적용 보고서와 일치하고, 개인 설정·비밀값·빌드 결과물이 커밋 대상에 포함되지 않은 것을 확인했다. 실제 로컬 MySQL·API 72종 검증은 위 적용 기록을 따른다.

## 이어서 할 일

1. 같은 식별 검토를 거쳐 현재 판매 중인 제품으로 매핑을 확대한다. 수집 실패·품절·오래된 관측의 화면 처리 정책도 정한다.
2. 가격 수집의 주기와 운영 위치를 정한 뒤 자동 실행을 연결한다.
3. 브라우저에서 가격 표시·새로고침·구성 합계 흐름을 확인한다.
4. STORAGE·PSU·CASE·COOLER 카탈로그와 장착·전력 관련 누락 제원을 보완한다. DB 점검 내역은 [감사 기록](catalog-db-audit-2026-10-06.md)을 참고한다.
