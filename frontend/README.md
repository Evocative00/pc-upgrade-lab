# PC 업그레이드 실험실 프론트엔드

React 19·TypeScript·Vite 기반 화면이다. 의존성·명령은 `package.json`과 `package-lock.json`, 전체 실행 환경은 [프로젝트 실행 안내](../docs/week1-setup.md)를 기준으로 한다.

## 데스크톱 PC 3D 보기

PC 구성의 **부품 배치도** 또는 저장된 PC 상세의 **부품 구성**에서 **3D 보기**를 연다. 드래그로 회전하고 휠로 확대한다. 부품을 클릭하거나 오른쪽 목록에서 선택하면 해당 부품만 보인다. 캔버스에 포커스가 있으면 방향키, `+`·`-`, `Home`으로 조작한다. `Esc`로 닫는다. 입력한 내부 부품이 없으면 예시 PC로 시작한다. 예시 선택은 입력값과 저장 상태에 영향을 주지 않는다.

- 기존 체크아웃에서는 `frontend`에서 `npm.cmd ci`로 Three.js 의존성을 맞춘다. WebGL 2가 필요하며 뷰어를 열 때만 렌더러와 모델을 요청한다. 3D 로드가 실패해도 기본 배치도와 부품 입력은 계속 사용할 수 있다.
- [viewerModel.ts](src/features/pc-viewer/viewerModel.ts)는 입력 부품과 카탈로그 상세를 읽어 표시 목록을 만든다. 사용자 구성에서 전용 외형은 상품 연결 상태, 제품 분류, 로컬 상품 ID, 공통 식별자, 품번이 모두 맞을 때 적용한다. 등록된 모델 및 기존 미분류 메인보드와 [목록](src/features/pc-viewer/componentDesigns.ts)에 등록된 기존 미분류 CPU·그래픽카드·RAM은 **모델 참고**로 구분한다. 미분류 상품은 공통 식별자, 제조사, 모델명, 품번과 등록된 제원을 대조한다. 서로 다른 RAM이 섞이면 공통 외형을 쓴다. 이름만 일치하거나 상세 조회에 실패한 부품은 공통 외형으로 표시한다.
- [MSI RTX 5060 VENTUS 2X OC](https://www.msi.com/Graphics-Card/GeForce-RTX-5060-8G-VENTUS-2X-OC/Specification), [SAPPHIRE PULSE RX 9060 XT OC 16GB](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-9060-xt-16g-gddr6), [MSI MAG A650BN](https://www.msi.com/Power-Supply/MAG-A650BN/Specification), [Samsung 990 PRO 1TB](https://www.samsung.com/sec/memory-storage/990-pro-nvme-ssd-d2c2/MZ-V9P1T0BW/)의 공표 제원과 사진을 참고해 형상을 직접 제작했다. 세부 곡면, 표기, 케이블 경로와 장착 위치는 근사치다. 제조사 CAD나 실측 조립 검증에 해당하지 않는다.
- 모니터는 제외한다. 케이스와 메인보드를 입력하지 않으면 위치를 보여 주는 예시를 추가한다. RAM은 보드 외형에 따라 최대 2개 또는 4개, 다른 종류는 첫 장치 1개를 표시한다. 공통 저장장치는 M.2 형태다. 수량이나 외형은 호환성 판정, 가격 계산, PC 저장에 사용하지 않는다.

### 제품 외형 비교

**내 구성**이나 상단의 예시 PC에서 오른쪽 부품 목록을 누르면 해당 부품만 회전해 볼 수 있다. 그래픽카드, RAM, CPU, 케이스, 메인보드, 쿨러에 다른 외형이 있으면 상단 **외형 비교**에서 전환한다. 예를 들어 GTX 1660 SUPER를 선택한 뒤 RTX 3080으로 바꾸면 두 제품의 팬 수와 두께 차이를 볼 수 있다. **전체 보기**를 누르면 원래 구성으로 돌아온다. 비교는 저장 데이터와 추천 결과에 영향을 주지 않는다. 전용 케이스의 측면 패널은 처음에는 열려 있다.

| 종류 | 제조사 사진과 제원 | 표시 기준 |
| 그래픽카드 | [MSI GTX 1660 SUPER](https://www.msi.com/Graphics-Card/GeForce-GTX-1660-SUPER-VENTUS-XS-OC/Specification), [RTX 3080](https://www.msi.com/Graphics-Card/GeForce-RTX-3080-VENTUS-3X-PLUS-10G-OC-LHR/Specification), [ASRock Arc B580](https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20B580%20Challenger%2012GB%20OC/index.us.asp), [A580](https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20A580%20Challenger%208GB%20OC/index.us.asp), [Sapphire RX 7600](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-7600-8g-gddr6), [RX 7900 XT](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-7900-xt-20g-gddr6), [RX 9070](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-9070-16g-gddr6) | 기존 RTX 5060과 RX 9060 XT를 포함해 [9종의 치수](src/features/pc-viewer/gpuProfiles.ts), 팬 수, 보조전원과 영상 출력을 구분한다. |
| CPU | [Intel Core i7-12700F](https://www.intel.com/content/www/us/en/products/sku/134592/intel-core-i712700f-processor-25m-cache-up-to-4-90-ghz/specifications.html) | 쿨러에 가려지는 금속 덮개와 각인, 뒷면 접점은 단독 보기에서 확인할 수 있다. |
| RAM | [Kingston FURY Beast 2×8GB](https://www.kingston.com/datasheets/KF432C16BBK2_16.pdf), [G.SKILL Ripjaws V 2×16GB](https://www.gskill.com/specification/165/184/1536110922/F4-3200C16D-32GVK-Specification) | 방열판 높이와 모양을 구분한다. 내 구성에서는 입력한 모듈 수를 따르고 다른 키트를 미리 볼 때만 2개를 표시한다. |
| --- | --- | --- |
| 케이스 | [Fractal Pop Air Black Solid](https://www.fractal-design.com/products/cases/pop-series/pop-air/pop-air-black-solid/), [ASUS Prime AP201 Mesh](https://www.asus.com/sg/motherboards-components/cases/prime/asus-prime-ap201-microatx-case/techspec/), [Cooler Master NR200](https://www.coolermaster.com/en-us/products/masterbox-nr200.html) | 승인 목록의 검은색 3종을 품번까지 대조한다. 강판과 타공망, 후면 슬롯 수와 팬 위치를 구분한다. |
| 메인보드 | [MSI PRO B760M-P DDR4](https://www.msi.com/Motherboard/PRO-B760M-P-DDR4/Specification), [TUF B860-PLUS WIFI](https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b860-plus-wifi/techspec/), [B650M MORTAR WIFI](https://www.msi.com/Motherboard/MAG-B650M-MORTAR-WIFI/Specification), [B860M MORTAR WIFI](https://www.msi.com/Motherboard/MAG-B860M-MORTAR-WIFI/Specification), [B850M Pro RS](https://www.asrock.com/mb/AMD/B850M%20Pro%20RS/index.asp#Specification), [B650I EDGE WIFI](https://www.msi.com/Motherboard/MPG-B650I-EDGE-WIFI/Specification) | TUF 판매 상품과 참조 행을 구분한다. 모델 참조 4종과 EDGE·PRO B760M-P DDR4의 기존 미분류 행은 모델 참고로만 표시한다. |
| CPU 쿨러 | [Noctua NH-U12S](https://www.noctua.at/en/products/nh-u12s/specifications), [DeepCool AK400 ZERO DARK](https://global.deepcool.com/products/Cooling/cpuaircoolers/AK400-ZERO-DARK-Performance-CPU-Cooler-1700-AM5/2022/16140.shtml), [Noctua NH-L9a-AM5](https://www.noctua.at/en/products/nh-l9a-am5/specifications) | [데스크톱 카탈로그 확장 v1](../docs/desktop-catalog.md) 적용 후 해당 제품을 연결하면 전용 외형을 표시한다. 이름만 입력하면 공통 외형을 쓴다. |

[외형 등록부](src/features/pc-viewer/catalogDesigns.ts)에서는 [승인 상품](../workers/catalog-prices/generated/catalog-power-case-approved.json)과 [추가 쿨러](../backend/src/main/resources/catalog/desktop-expansion-v1.json)의 상품 공통 ID, [모델 검토 목록](../data/catalog-review/pilot-import-preview-2026-10-10.json)의 모델 공통 ID를 구분한다. 예시의 SFX 파워는 특정 상품과 연결되지 않은 공통 모델이다. 전용 케이스와 메인보드의 장착점이 맞지 않거나 NR200에 전용 ATX 파워, NH-U12S 또는 AK400 ZERO DARK를 조합하면 분해 상태로 표시한다. 이 동작은 뷰어의 장착 위치 제약을 반영한다. 호환성 검사는 쿨러 장착과 간섭 여부를 판정하지 않는다.

### MSI PRO B760M-P DDR4 시연

PC 구성에서 카탈로그의 **MSI PRO B760M-P DDR4**를 연결하고 **3D 보기 → 메인보드**를 연다. 미분류 상품이므로 **모델 참고**로 표시한다. 이름만 입력했거나 DDR5 등 확인된 제원이 충돌하면 공통 외형을 유지한다. 이때도 **외형 비교**에서 직접 미리 볼 수 있다.

- [공식 정면·사선·후면 단자 사진](https://www.msi.com/Motherboard/PRO-B760M-P-DDR4/Gallery)과 [제조사 규격](https://www.msi.com/Motherboard/PRO-B760M-P-DDR4/Specification)을 참고했다. 243.84 mm 정사각 기판에 LGA1700, DDR4 슬롯 4개, PCIe x16 1개와 x1 2개, M.2 2개, SATA 4개를 배치했다. 슬롯과 헤더 좌표는 사진에서 추정한 값이다.
- [기존 수집 원본](../backend/src/main/resources/catalog/seed/week2-expand300/buildcores/395770a4-6600-4987-ae26-8fad86f5b553.json)은 M.2 길이별 항목을 네 줄로 기록하고 SATA 6 Gb/s를 0으로 표시한다. 뷰어는 제조사가 명시한 물리 슬롯 수를 따른다. 3D 표시 값은 카탈로그나 호환성 판정에 전달하지 않는다.
- [기판 앞뒤 인쇄](src/features/pc-viewer/proB760Artwork.ts), [소켓과 전원부](src/features/pc-viewer/proB760.ts), [후면 단자와 실드](src/features/pc-viewer/proB760Ports.ts)를 분리했다. PCB 뒷면은 앞쪽 부품의 관통 위치를 기준으로 근사했다. 후면 단자 간격은 기존 케이스의 개구부에 맞췄다.
- 조립 화면에서는 CPU를 설치하면 보호 캡을 숨기고, SSD가 있으면 제품이 보이도록 첫 번째 M.2 방열판을 숨긴다. 두 장의 RAM은 A2와 B2에 배치한다. 메인보드 단독 보기에서는 두 덮개를 다시 표시한다.

### 조명과 냉각 장치

조립 상태에서 **팬 회전**을 켜면 케이스별 기본 팬과 쿨러의 날개가 각 장착 축을 따라 돈다. 제품별 그래픽카드 9종도 허브와 날개가 함께 회전한다. 실제 RPM과 냉각 성능은 재현하지 않는다. 처음에는 꺼져 있고, 분해 화면이나 팬이 없는 부품을 볼 때 또는 탭이 숨겨질 때는 회전을 멈춘다. 팬이 꺼진 정지 화면에서는 연속 렌더링을 하지 않는다.

- [Pop Air 실조립 사진](https://www.comptoir-hardware.com/actus/boitiers-alimentations/46238-test-fractal-pop-air-pop-silent-a-pop-mini.html?start=3)과 [The Big Box 조립 사례](https://builds.gg/builds/the-big-box-33761)를 참고해 타워형 쿨러 방향, 히트파이프 마감, 확장 슬롯과 전원선 배치를 조정했다. [cooling.ts](src/features/pc-viewer/cooling.ts)와 [powerRouting.ts](src/features/pc-viewer/powerRouting.ts)는 공통 모델을 불러올 때 한 번 실행한다. 팬은 회전축 중심에 별도 노드를 두고 `userData.fanAxis`에 로컬 축을 지정한다.
- [studio.ts](src/features/pc-viewer/studio.ts)에서 반사용 면광원과 본체 안쪽의 빛, 고무발 접지 그림자를 설정한다. [finishes.ts](src/features/pc-viewer/finishes.ts)는 라벨용 UV를 유지하면서 두 번째 UV 채널에 금속과 플라스틱의 표면결을 투영한다. [contactShadows.ts](src/features/pc-viewer/contactShadows.ts)는 부품 유무와 그래픽카드 범위에 따라 조립 상태의 접촉 음영을 근사한다. 유리와 타공망, 공통 I/O 패널도 시각화용이다.
- [AP201 조립 사례](https://www.microcenter.com/product/651914/asus-prime-ap201-microatx-mini-tower-computer-case-black)와 [NR200 조립 사진](https://aphnetworks.com/reviews/cooler-master-masterbox-nr200/4)에서 금속 모서리의 좁은 반사와 케이블이 묶인 뒤 휘는 모양을 비교했다. [Pop Air 조립 사진](https://pcper.com/2022/06/fractal-pop-series-air-and-mini-air-case-review/)은 색상과 팬이 다른 모델이므로 덮개 주변 명암만 참고했다.
- [interiorOcclusion.ts](src/features/pc-viewer/interiorOcclusion.ts)는 케이스 안쪽 깊이와 그래픽카드·쿨러·파워·메모리의 경계 상자로 주변광이 가려지는 정도를 근사한다. 분해하거나 부품 하나만 볼 때는 이 효과를 끈다. Three.js를 변경할 때는 [조명 테스트](tests/viewerLighting.test.ts)와 브라우저에서 표준 재질 셰이더가 정상적으로 컴파일되는지 확인한다.
- [mountLeads.ts](src/features/pc-viewer/mountLeads.ts)는 전용 케이스마다 CPU 보조전원 8가닥, 보드 주전원 24가닥, 그래픽카드 보조전원 단자마다 8가닥을 묶어 배치한다. [배선 테스트](tests/mountLeads.test.ts)는 전용 예시 3종에서 각 가닥의 양 끝과 경로를 따라 잡은 표본 지점의 피복 반경을 검사한다. 모든 조합의 물리적 간섭이나 실제 배선 가능성을 보장하지 않는다.
- 배포 전에는 다섯 예시 PC를 조립·분해하고, 옆면·후면·단일 부품을 번갈아 보며 유리 반사와 포트 표시, 팬의 회전축, 분해 후 잔여 그림자를 확인한다. `npm.cmd run build` 결과에서 3D 렌더러가 별도 파일로 유지되는지도 확인한다.

### 모델 관리

[assembly.ts](src/features/pc-viewer/assembly.ts)는 케이스 내부의 부품 위치와 분해 시점을 관리한다. 전용 부품은 mm 기준으로 제작하고 100 mm를 1단위로 환산한다. +Y는 위, +Z는 케이스 전면, -X는 측면 유리 방향이다. [siliconModels.ts](src/features/pc-viewer/siliconModels.ts)에서 CPU와 RAM을 만든다. [graphicsCards.ts](src/features/pc-viewer/graphicsCards.ts)와 [productModels.ts](src/features/pc-viewer/productModels.ts)에 그래픽카드와 전원공급장치, 저장장치 형상이 있다. [caseModels.ts](src/features/pc-viewer/caseModels.ts)의 케이스 장착점과 [boardModels.ts](src/features/pc-viewer/boardModels.ts)의 소켓·슬롯 위치로 [mountAssembly.ts](src/features/pc-viewer/mountAssembly.ts)에서 부품을 배치한다. [coolerModels.ts](src/features/pc-viewer/coolerModels.ts)의 원점은 CPU 접촉면이다. 제품 외곽은 공표 치수를 따르고 기판 인쇄, 방열판, 나사, 커넥터 위치와 배선은 사진을 참고한 근사치다. 새 제품을 추가할 때는 식별 근거와 제조사 링크, 장착 위치, 치수 및 식별 실패 시 공통 외형으로 돌아가는 테스트를 함께 추가한다.

공통 모델은 저장소 루트에서 Blender 4.5 LTS로 재생성할 수 있다. 원본 장면과 홈 화면의 이미지 시퀀스는 유지한다.

```powershell
blender --background --factory-startup --disable-autoexec art/pc-assembly/pc-assembly-v4.blend --python-exit-code 1 --python art/pc-assembly/export_viewer.py
```

`frontend/public/pc-viewer/assembly-v2.glb`는 2.75 MiB, gzip 800 KiB, 75,000개 삼각형, 100개 메시 이내로 관리한다. 런타임에서 만드는 전면 팬과 CPU 쿨러는 조립 기준점만 저장하고 후면 팬은 공용 날개와 확산판을 함께 저장한다. 이 수치는 GLB에 담긴 형상에만 적용한다. 실제 화면에는 선택한 제품의 형상과 배선이 추가된다. 모델 구조를 바꾸면 파일명 버전과 [로더](src/features/pc-viewer/viewerAssets.ts)를 함께 갱신한다.

### 뷰어 성능 확인

- `frontend`에서 `npm.cmd test`를 실행하면 [배포 파일 검사](tests/bundleBudget.test.mjs)가 Vite로 메모리에 빌드한다. 각 JS 파일과 초기 화면에서 정적으로 불러오는 JS 합계는 각각 500 kB 이내로 유지한다. Three.js와 추천 화면이 초기 파일에 포함되어도 실패한다. `npm.cmd run build`에서 표시되는 크기는 원본과 gzip을 구분해 비교한다.
- [Vite 설정](vite.config.ts)은 Three.js의 코어와 WebGL을 별도 파일로 분리한다. 3D 보기를 열면 이 두 파일과 전용 렌더러가 모두 필요하다. 첫 사용 비용은 세 파일의 합계와 GLB로 비교한다. 추천 화면과 성능표는 사용자가 플랜을 열 때 불러온다.
- [공통 부품](src/features/pc-viewer/assembly.ts)은 첫 사용 시 준비하고 뷰어를 닫을 때 해제한다. 전용 케이스에서 공통 케이스로 전환하는 경로도 검사한다. [형상 병합](src/features/pc-viewer/geometryBatches.ts)은 기존 인덱스를 유지한다. 같은 위치에서도 법선이나 UV가 다른 정점은 각각 보존한다.
- `frontend`에서 `npm.cmd run bench:viewer`로 실행한 뒤 [로컬 측정 페이지](http://127.0.0.1:41996/)를 연다. 배포 설정으로 측정 화면만 메모리에 빌드하며 DB와 로그인은 필요 없다. 창을 앞에 두고 같은 구성에서 5회 새로고침해 중앙값을 비교한다. 브라우저, 표시 배율, 화면 주사율을 동일하게 유지한다. 종료는 `Ctrl+C`다.
- 첫 렌더 제출 시간은 코드와 GLB 로드 시작부터 첫 WebGL 렌더 호출이 반환될 때까지다. GPU 표시 완료 시간과는 차이가 있다. 카메라와 팬을 각각 50프레임 구동해 마지막 40개 프레임 간격의 중앙값과 95백분위수, 그리기 호출과 삼각형 수를 기록한다. 첫 표시와 팬 정지 후의 추가 렌더도 별도로 확인한다. 기기별 측정 시간에는 자동 테스트의 고정 상한을 두지 않는다.

## 뒤로가기와 임시 입력 복원

같은 탭에서 화면 이동·브라우저 뒤로가기·앞으로가기·새로고침을 해도 작성 상태를 이어 간다. `sessionStorage`를 사용하는 탭 단위 보관이며, 서버에 PC를 저장하는 기능과는 별개다. 새 의존성·환경변수·DB 마이그레이션은 필요 없다.

- PC 이름·부품별 입력·개수·개당 용량·카탈로그/모델 연결과 AUTO 보완 여부를 보관한다. 입력 중의 잘못된 값도 정상 값이나 미확인 `null`로 바꾸지 않고 복원한다.
- PC별 업그레이드 예산·목적·게임·프로그램·해상도·목표 프레임·작업 규모와 아직 추가하지 않은 게임 이름을 보관한다. 플랜 단계는 `#/pcs/new?step=3`, `#/pcs/17/edit?step=2`, `#/upgrade/pcs/17?step=4`처럼 주소에 기록해 브라우저 뒤로가기·앞으로가기도 직전 단계로 이동한다.
- 내 PC 목록·플랜의 저장 PC 목록 페이지 번호, 부품 검색창의 제품·모델별 검색어와 마지막 페이지, 미리 본 후보 ID를 보관한다. 검색창은 부품 행과 새 자리별로 구분한다. 가격·검색 결과·PC 상세·호환성 응답은 복귀 시 다시 조회한다.
- 일반 화면과 홈페이지 내부 스크롤 위치를 복원한다. 비동기 조회로 화면 높이가 늘어나는 동안 복원을 기다리고, 사용자가 직접 스크롤하면 대기를 중단한다.
- 승인한 동작: PC 저장 성공·초기화·삭제 시 해당 PC의 임시 구성·플랜·검색 상태를 비운다. 저장 중 다른 화면에서 새로 작성한 내용은 늦은 저장 응답이 지우지 않는다.
- 비회원에서 로그인하면 이어서 작성한다. 로그아웃·확인된 회원 변경 시 화면 임시 상태를 비우고 개인 화면을 다시 연다. 인증 서버 장애 시 기존 회원의 입력은 지우거나 표시하지 않고 재확인을 안내한다. 기존 로그인 왕복용 `draftBridge`의 보관 규칙과 로그인 후 자동 저장하지 않는 규칙은 유지한다.

자동 인식에서 **입력란에 반영된 부품**은 복원 대상이다. 검사 토큰·실행 링크·진행 중 네트워크 요청은 보관하지 않는다. 저장소가 차단되거나 꽉 차면 현재 앱 안의 화면 왕복은 메모리로 유지하지만 새로고침 후 복원은 보장하지 않는다.

구현은 `src/lib/pageState.ts`, `usePageState.ts`, `usePageScroll.ts`, `router.ts`와 각 기능의 입력 상태 연결에 있다. 검증은 `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run build`를 사용한다. 실제 MySQL·소셜 로그인·Windows 수집기 통합 검증은 별도로 수행해야 한다.

## 로그인 화면

- Google·카카오·네이버의 공식 브랜드 자산과 색상을 사용하는 버튼, 반응형 소개 영역과 로그인 카드를 적용했다. 출처는 [브랜드 자산 안내](src/features/auth/assets/NOTICE.txt)에 기록했다.
- 서버의 제공자 목록에 따라 활성화된 로그인 버튼을 표시한다. 목록 조회에 실패하거나 목록이 비어 있으면 Google 버튼만 기본으로 표시한다. 실제 OAuth 사용에는 각 PC의 개인 설정과 제공자 콘솔 등록이 필요하다.
- 로그인 전 PC 초안 복구와 돌아갈 화면을 유지한다. 로그인 후 사용자가 저장 버튼을 눌러야 PC를 계정에 저장한다.
- 로그인 성공·실패 화면도 같은 스타일로 정리했다.

## 구성·플랜·내 PC 화면

PC 구성, PC 수정, 내 PC 목록·상세와 업그레이드 플랜은 같은 왼쪽 메뉴를 사용한다. PC 등록과 수정에서는 입력란 또는 배치도에서 같은 부품 선택 창을 연다.

- 왼쪽 목록과 오른쪽 제원은 독립적으로 스크롤된다. 검색창을 열면 바로 조회하고, 한글 조합이 끝나고 입력이 250ms 멈추면 다시 검색한다. Enter와 검색 버튼은 즉시 조회한다.
- 검색창에서 ↓로 후보에 초점을 옮긴다. ↑·↓ 및 Home·End로 현재 페이지의 후보를 살펴볼 수 있다. Esc는 적용하지 않고 창을 닫는다.
- 미리보기는 입력을 바꾸지 않는다. 제품 연결, 모델·규격군 기록, 직접 입력은 각각 버튼으로 확정한다. 모델과 직접 입력은 기존 판매 제품과 가격 연결을 해제한다. PC 저장은 별도 동작이다.
- 배치도의 RAM 두 자리는 각 모듈의 원래 입력 행을 가리킨다. 한 행의 수량이 2개이면 어느 쪽을 눌러도 같은 행을 편집한다. 판매 묶음의 수량·용량으로 장착 정보를 덮어쓰지 않는다.

구성 화면과 플랜의 열 수는 사이드바를 제외한 **본문 폭**을 기준으로 바뀐다. 구성 화면은 본문 1100px 이하에서 두 열, 760px 이하에서 한 열로 표시한다. 플랜은 본문 800px 이하에서 한 열로 표시한다. 모바일의 저장 버튼 줄은 공간이 부족하면 다음 줄로 내려가고, PC 목록 카드와 선택 표시도 화면 안에 들어오게 한다.

## 부품 선택과 추천 결과의 제품 이미지

- [제품 자료 목록](src/features/planner/productMediaCatalog.ts)은 카탈로그의 CPU·그래픽카드별 제조사 페이지와 확인한 사진을 관리한다. [연결 규칙](src/features/planner/productMedia.ts)은 공통 식별자, 부품 종류, 제조사, 전체 모델명, 품번이 모두 일치할 때만 자료를 노출한다. 품번이 양쪽 모두 미기재인 경우에도 나머지 값이 일치해야 한다. 로컬 DB의 상품 번호나 이름만으로 사진을 추정하지 않는다.
- [제품별 참고 이미지 11종](../art/planner-products/README.md)은 부품 선택 상세와 추천 카드에서 **AI 렌더**로 표시한다. [렌더 목록](src/features/catalog/productRenders.ts)은 실물 사진과 분리한다. RAM은 모듈 수와 개당 용량을 필수로 확인한다. CPU 소켓, GPU 칩셋·VRAM, RAM 세대·전송률이 제공되면 등록한 제원과 충돌하지 않는지도 확인한다.
- 선택한 이미지 한 장을 로컬에서 읽는다. 부품 선택에서는 이미지를 눌러 확대하고 다시 눌러 축소한다. 추천 카드의 확대 창은 실물 사진에는 출처와 라이선스를, 렌더에는 제작 방식과 실물 차이 안내를 표시한다. **참고 3D**에서는 기존 앞뒷면과 지원 모델의 360° 회전을 사용한다. 로드에 실패하면 선택 상세에서는 이미지를 숨기고 추천 카드에서는 참고 외형을 보여 준다. 제조사 페이지는 링크를 눌렀을 때만 연다.
- 새 사진은 각인·제품 표기와 제조사 제원을 대조하고 사용 범위를 확인한 뒤 [사진 폴더](public/planner-products/photos)에 WebP로 넣는다. 목록의 해당 제품에만 `photo`를 추가하고 [출처 안내](public/planner-products/photos/NOTICE.txt)에 저자, 원본 주소, 라이선스, 변경 내역을 함께 기록한다. `silhouette`은 카드에서 배경을 가릴 때 쓰는 선택 속성이다. 확대 창은 저장된 사진 전체를 보여 준다.
- `node --test tests/planProductVisual.test.ts tests/recommendationProducts.test.ts tests/plannerNavigation.test.mjs`로 등록 자료와 카탈로그·제조사 출처의 일치, 이미지 파일, 플랜 전환과 로딩 실패를 확인한다.

## 부품 가격과 추천 비용

- [공통 단가](src/features/catalog/projectPrice.ts)는 [시연용 가격표](src/features/catalog/comparisonPrices.ts)에 지정된 상품과 적용 조건이 맞으면 해당 금액을 쓴다. 신규 13종과 기존 5종의 빈 가격을 보완하고, 기존 CPU·GPU 7종은 지정한 금액과 시각이 일치하는 기록에만 보정을 적용한다. 나머지는 마지막 유효 관측, 해당 상품의 참고 금액 순으로 확인한다. 모두 없으면 가격 미확인으로 표시한다.
- 부품 검색, PC 구성 합계, 기존 보드 유지 추천, 보드 교체 대안, 예산 조정에 같은 가격을 쓴다. 추천은 가격 출처로 후보를 제한하지 않는다. 장착 확인 전용 모델은 교체 후보에서 제외한다.
- 현재 구성은 입력한 수량을 반영하며 RAM은 동일 제품의 모듈 수를 판매 묶음 수로 환산한다. 묶음이 맞지 않으면 확인이 필요한 항목으로 분리한다. 추천 비용에는 교체하는 제품만 포함한다.
- 제품 상세의 **가격 판단 및 이력**에서 비교 금액 안내와 원자료를 확인한다. 시연용 금액을 서버에 기록하지 않으며 가격 판단에는 기존 관측 자료만 사용한다.

## 호환성 안내

PC 구성과 추천 플랜, 메인보드 교체 대안은 [공통 표시 규칙](src/features/builder/compatibilityGuide.ts)을 사용한다. 요약은 해결할 원인을 세고, ‘검사 내역’은 서버와 입력 검증에서 받은 개별 결과를 모두 보여 준다.

| 화면 표시 | 기준 |
| --- | --- |
| 비호환 | 길이 초과, 최소 출력 미달 등 독립된 충돌을 각각 표시한다. 추천에서는 충돌에 포함된 교체 상품만 다시 추천할 때 제외한다. |
| 확인 필요 | BIOS 버전, 보드 리비전, 전원 배선, 장착 조건, 입력 수량처럼 사용자가 확인할 일이다. 같은 장착 조건에 종속된 치수는 함께 안내한다. |
| 입력 대기 | 부품 선택이나 상품 연결이 선행되는 검사를 묶어 다음 행동을 안내한다. 개별 RAM의 검사 번호는 실제 서버에 보낸 순서를 따른다. |
| 일부 미확인 | 제조사 자료가 없어 결론을 내릴 수 없는 규격을 표시한다. 미입력과 미확인 항목을 호환 통과로 계산하지 않는다. |

검사 범위는 선택한 부품의 일부 규격에 한정된다. 새 검사 코드가 추가되면 원문을 우선 표시하고, [회귀 테스트](tests/compatibilityGuide.test.ts)에 근거와 예외를 추가한 뒤 묶음 규칙을 적용한다.

## PC 조립 스크롤 랜딩

왼쪽에는 진단 시작 링크와 재생 버튼, 오른쪽에는 분해된 PC와 위치를 조절하는 눈금을 배치한다. 스크롤하거나 ‘조립 보기’를 누르면 부품 이름과 진행률이 표시된다. 진단 시작 링크는 항상 같은 자리에 있다. 조립 화면 아래에는 그래픽카드와 650W 파워를 예시로 호환성 확인 방법을 설명하고 자주 묻는 질문을 제공한다.

블랙·실버, 유리 케이스와 은은한 아이스 블루 LED를 사용한 자체 제작 3D 장면을 스크롤에 연결했다. 메인보드의 전원부·실드·소켓·슬롯과 CPU 쿨러의 방열핀·히트파이프·고정 장치를 보강했으며, GPU·RAM·CPU·SSD·케이블 등을 21개 독립 그룹으로 분해·조립한다.

- 버튼으로 재생하면 조립 약 4초와 전원·완료 안내 약 0.8초가 이어진다. ‘처음으로’는 완료 안내를 건너뛰고 바로 되감는다. ‘일시 정지’ 후에는 같은 방향으로 이어서 재생한다. 휠, 키보드, 눈금을 조작하면 자동 재생을 취소한다.
- 스크롤할 때는 경과 시간에 따라 이동하고 큰 입력은 속도를 제한한다. 원한 장면이 아직 준비되지 않았으면 직전 표시 위치와 현재 목표 사이에서 가장 가까운 장면을 고른다.
- 데스크톱에서도 이동 중에는 동일한 Blender 장면 240장의 경량 WebP(기존 manifest의 `mobile` 경로, 960×720)를 쓴다. 같은 위치에서 160ms 이상 멈추면 해당 장면의 `desktop` 원본(2560×1920)을 화면 크기에 맞춰 디코딩한다. 캔버스는 DPR 최대 2배를 지원한다. 양 끝에는 별도 HD 정지 컷을 사용하고 요청 실패 시 기존 조립 이미지로 대체한다.
- 전체 구간에 걸친 기준 장면 최대 64장과 진행 방향을 우선한 주변 장면 최대 48장을 준비한다. 경량 이미지 요청은 동시에 4개까지 진행한다. 정지용 HD 한 장을 포함한 캐시의 픽셀 예산은 320MiB이고, 현재 원본 크기에서 최대 약 314.1MiB다. 캔버스·GPU·진행 중인 디코더의 메모리는 별도다. 화면 밖이나 비활성 탭에서는 요청·재시도 타이머·캐시를 정리한다.
- 모션 감소 설정에서는 완성된 정지 장면을 바로 보여 준다. 사용자가 해당 페이지에서만 애니메이션 표시를 선택할 수 있다.
- 640px 이하에서는 조립 장면을 마운트하지 않고 캐치프레이즈와 구성 버튼을 바로 표시한다. 시작 화면의 이미지 미리받기도 같은 경계에서 생략한다. 기존 모바일 자산은 보존한다.
- 형태 참고 자료는 manifest와 제작 안내에 보존한다. 특정 제품의 정밀 CAD나 브랜드 로고를 복제한 장면은 아니다.

완성 이미지와 manifest는 `public/pc-assembly/`에 포함되어 pull 후 렌더 없이 사용할 수 있다. 원본 Blender 장면과 제작·재렌더 방법은 [PC 장면 제작 안내](../art/pc-assembly/README.md), 상세 검토 기록은 [장면 규격](../art/pc-assembly/scene-spec.json)에 있다. 왕복 480단계 중 분해에서 조립까지 240장을 사용한다. 실제 표시 속도는 장치와 이미지 로드 상태에 따라 달라진다.

## 실행·검증

Node.js 24.x와 npm을 준비한 뒤 `frontend/`에서 실행한다.

```powershell
npm.cmd ci
npm.cmd run dev
```

개발 서버 주소는 `http://127.0.0.1:5173`이다. 로그인·저장 등 서버 기능에는 별도 백엔드 실행과 개인 설정이 필요하다. 개인 OAuth 키와 DB 데이터는 pull로 공유되지 않는다. 상품가 준비는 [국내 신품 상품가 안내](../docs/catalog-current-prices.md)를 참고한다.

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

2026-10-09 기준 프론트엔드 테스트 106개, ESLint, TypeScript·Vite 빌드를 통과했다. 실제 브라우저에서 일반 데스크톱과 2560×1440 화면의 급격한 왕복 스크롤을 확인했다. 기준·근처 포즈의 표시 해상도가 같고, 큰 화면의 저장된 bitmap 합계는 330,240,000 bytes로 예산 안에 있었다. 첫 화면 공백과 두 번째 조립 구간을 유지했고 하단 부품 이미지 영역이 표시되지 않는 것도 확인했다. 고정 FPS·실제 모니터 간 이동·외부 네트워크 시험은 하지 않았다.

당시 모바일 전용 최적화·검증은 작업 범위에서 제외했다. 최초 로딩 중에는 기준 포즈 준비 상태와 네트워크에 따라 잠깐 기다릴 수 있다. 당시 1600×1200보다 큰 실제 이미지 표시 영역에서는 원본 해상도 자체의 한계가 있었다. 백엔드·DB를 수정하지 않았으며 실제 MySQL·OAuth 로그인 통합 시험도 새로 실행하지 않았다.

2026-11-02 PR #45 검토에서는 위 기존 검증에 더해 프론트엔드 테스트 252개·린트·빌드를 통과했다. 320/375/640px 시작 화면의 이미지 미리받기 생략, 641px 이상 미리받기 유지, 모바일 랜딩의 조립 컴포넌트 제외, 모션 감소 정지 화면과 명시적 애니메이션 선택을 자동 테스트했다. 브라우저에서는 데스크톱 키보드 접근의 문구 겹침 수정, 1440px 화이트 모드와 새로고침 후 테마 유지, 375px 모바일 화면을 확인했다. 실제 OS의 모션 감소 설정과 MySQL·OAuth·Windows 수집기 통합은 새로 검증하지 않았다. 기존 500kB 초과 번들 경고는 남아 있다.

2026-11-02 PR #47 검토에서도 테스트 252개·린트·빌드를 통과했다. 실제 브라우저의 320~1920px 화면에서 구성·플랜 배치와 가로 넘침을 확인했다. 1200px에서 입력칸이 사이드바 뒤로 가려지는 문제, 모바일 버튼 넘침, 좁은 플랜의 예산 입력 배치, 메뉴 선택 점과 계정 안내 줄바꿈을 보완했다. 읽기 전용 가짜 API 응답과 밝음·어두움 CSS 조건을 고정한 별도 검증 서버로 PC 수정·상세·목록을 확인했으며, 검색 모달의 Escape·초점 복귀와 480px 패널, 이름·부품 수량·개당 용량·미완성 검색어의 뒤로가기·새로고침 복원도 확인했다. 실제 OS 테마 변경·MySQL 저장·OAuth·Windows 수집기 통합은 실행하지 않았다. 기존 번들 크기 경고는 남아 있다.
