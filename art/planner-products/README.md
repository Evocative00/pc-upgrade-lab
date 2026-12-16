# 부품 선택과 교체안의 제품별 참고 이미지

이 폴더에는 이미지의 제작 기록을 남긴다. 앱에서 사용하는 WebP는 [제품 렌더 폴더](../../frontend/public/planner-products/renders/)에 있다. [연결 목록](../../frontend/src/features/catalog/productRenders.ts)은 각 이미지와 카탈로그 식별 정보, 제원을 연결한다.

시연에서 처음 구성하는 CPU, 그래픽카드와 메모리, 게임과 영상 편집 교체안, 가격 이력을 확인할 RTX 5060 및 별도 비교 후보 RX 7600을 포함한다. 제품 외형을 참고한 생성 이미지다. 팬 모양, 커넥터, 각인과 색상 등은 실제 제품과 다를 수 있다. 크기와 호환성은 카탈로그 제원으로 판단한다.

| 제품과 제조사 자료 | 품번 | 웹 파일 |
| --- | --- | --- |
| [Intel Core i7-12700F](https://www.intel.com/content/www/us/en/products/sku/134592/intel-core-i712700f-processor-25m-cache-up-to-4-90-ghz/specifications.html) | 미기재 | [i7-12700f.webp](../../frontend/public/planner-products/renders/i7-12700f.webp) |
| [MSI GeForce GTX 1660 SUPER VENTUS XS OC](https://www.msi.com/Graphics-Card/GeForce-GTX-1660-SUPER-VENTUS-XS-OC/Specification) | 미기재 | [gtx-1660-super.webp](../../frontend/public/planner-products/renders/gtx-1660-super.webp) |
| [Kingston FURY Beast DDR4-3200 CL16 16GB (2x8GB)](https://www.kingston.com/datasheets/KF432C16BBK2_16.pdf) | KF432C16BBK2/16 | [kingston-beast-16.webp](../../frontend/public/planner-products/renders/kingston-beast-16.webp) |
| [ASRock Intel Arc B580 Challenger 12GB OC](https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20B580%20Challenger%2012GB%20OC/index.us.asp) | B580 CL 12GO | [arc-b580.webp](../../frontend/public/planner-products/renders/arc-b580.webp) |
| [MSI GeForce RTX 3080 VENTUS 3X PLUS 10G OC LHR](https://www.msi.com/Graphics-Card/GeForce-RTX-3080-VENTUS-3X-PLUS-10G-OC-LHR/Specification) | 미기재 | [rtx-3080.webp](../../frontend/public/planner-products/renders/rtx-3080.webp) |
| [Sapphire PULSE Radeon RX 7900 XT 20GB](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-7900-xt-20g-gddr6) | 11323-02-20G | [rx-7900-xt.webp](../../frontend/public/planner-products/renders/rx-7900-xt.webp) |
| [Sapphire PULSE Radeon RX 9070 16GB](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-9070-16g-gddr6) | 11349-03-20G | [rx-9070.webp](../../frontend/public/planner-products/renders/rx-9070.webp) |
| [G.SKILL Ripjaws V DDR4-3200 32GB (2x16GB)](https://www.gskill.com/specification/165/184/1536110922/F4-3200C16D-32GVK-Specification) | F4-3200C16D-32GVK | [ripjaws-v-32.webp](../../frontend/public/planner-products/renders/ripjaws-v-32.webp) |
| [ASRock Intel Arc A580 Challenger 8GB OC](https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20A580%20Challenger%208GB%20OC/index.us.asp) | A580 CL 8GO | [arc-a580.webp](../../frontend/public/planner-products/renders/arc-a580.webp) |
| [MSI GeForce RTX 5060 8G VENTUS 2X OC](https://www.msi.com/Graphics-Card/GeForce-RTX-5060-8G-VENTUS-2X-OC/Specification) | G5060-8V2C | [rtx-5060.webp](../../frontend/public/planner-products/renders/rtx-5060.webp) |
| [Sapphire PULSE Radeon RX 7600 8GB](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-7600-8g-gddr6) | 11324-01-20G | [rx-7600.webp](../../frontend/public/planner-products/renders/rx-7600.webp) |

## 제작 방식

- 내장 이미지 생성 도구로 모델마다 한 장씩 제작했다. 배경은 투명하게 설정했고 제조사 사진 파일은 포함하지 않았다.
- 원본의 종횡비와 투명도를 유지한 채 최대 1152 × 740px로 축소했다. WebP 변환에는 sharp의 `quality: 88`, `alphaQuality: 95`, `effort: 6` 설정을 사용했다.
- [실물 사진의 저작자 및 이용 조건](../../frontend/public/planner-products/photos/NOTICE.txt)은 별도로 관리한다. 이 이미지에는 실물 사진이나 공식 제조사 이미지라는 표시를 사용하지 않는다.

## 생성 프롬프트

모든 제품에 공통 문단을 먼저 사용한다. 그래픽카드와 메모리에는 각 부품군의 문단을 추가하고 마지막에 해당 제품 문단을 붙인다. 문단 사이는 공백 한 칸으로 연결했다.

### 공통

Use case: product-mockup. Asset: original, physically realistic product visualization for an educational desktop PC parts planner. Isolated on a fully transparent alpha background; no floor or reflection, no external shadows. Soft neutral studio softboxes with bright clean edges and small specular highlights. Make a clean high-end product render, crisp realistic imperfections and self-shadowing, subtle occlusion, sharp focus on the entire item, no stylization. No boxes, hands, characters, text outside the hardware, no framing or watermarks. Show the COMPLETE silhouette with even narrow clear margin on every side.

### 그래픽카드 공통

Landscape catalog packshot. One complete desktop graphics card. The fan face is nearly front-facing, from very slightly above so the top plane is visible, long edge horizontal running slightly up to the right, with a little of the brushed metal I/O bracket on the LEFT and the foreshortened top edge, toward the viewer, in a natural orthographic three-quarter view. Bright neutral highlights on the dark plastic. Exposed gold PCIe x16 contacts and notch at bottom left, steel bracket lower tab, accurate matte black PCB thickness, realistic sliver of tightly packed silver aluminum fin stack, individual small recessed screws. Sharp separate curved blades, precise round fan hubs, no spinning. No cables. No RGB. No printed specs, no invented lettering.

### 메모리 공통

Landscape isolated catalog cutout of exactly TWO complete identical full-size desktop DDR4 UDIMMs, a matched two-stick memory kit. Both sticks in landscape orientation, in parallel across the width. One stick in front lower left and the other at back upper right, offset about half a stick height and one tenth width with slight overlap. Front one's entire label visible. Both long edges recede just slightly to the right showing the heat spreader ridges and thickness. Realistic repeating tiny gold contacts with one correct off center DDR4 notch, black PCB, knurled matte anodized aluminum, sharp stamped detail. No glow or RGB, no cords, both modules fully visible and fully in frame. Realistic DDR4 desktop proportions.

### i7-12700f.webp

One desktop Intel Core i7-12700F processor, no cooler. Square composition. Extremely close sharp macro, near-orthographic from the top with just a subtle three-quarter elevation revealing its thickness. Portrait-oriented 37.5 by 45 mm Alder Lake LGA1700 package, slightly rotated clockwise by 10 degrees. Thin dark teal green PCB frame with two small cutouts, a tiny gold alignment triangle. Large softly brushed silver nickel heat spreader with realistic radiused corners, stepped wide shoulders and lateral clamping ledges halfway down on both sides. Accurate proportions. Small dark charcoal etched wording ONLY on upper-left of metal top in two restrained lines, exact strings 'INTEL® CORE™ i7' and 'i7-12700F'. This is 12700F, no K. Leave the remaining lid as clean brushed nickel; omit batch codes and serials.

### gtx-1660-super.webp

MSI GeForce GTX 1660 SUPER VENTUS XS OC 6GB. Quite compact with 204x128mm dimensions, only 42mm thickness, TWO large black cooling fans almost touching, black centers with white lower case italic 'msi' surrounded by thin light lime green rings, silver metallic double octagonal shroud like a squared-off figure of eight, exposed black corner facets, a central black triangle at top and its mirror at bottom, distinct even silver horizontal grooves molded into geometric plastic. One single eight pin socket on top, small white 'GEFORCE GTX' on the upper edge. Avoid any RTX lettering.

### kingston-beast-16.webp

Kingston FURY Beast Black DDR4-3200 CL16 16GB 2x8 GB, KF432C16BBK2/16. Long low profile 133.35x34mm black heat spreaders. A stepped ridged angular top with shallow cutouts, broad angular raised black panels and tabs. Silver stylized italic 'FURY' badge large left of center with tiny 'Kingston' above it, small white italic 'BEAST' on right. No additional text, no colors.

### arc-b580.webp

ASRock Intel Arc B580 Challenger 12GB OC, B580 CL 12GO. Short 249x132mm black angular compact rectangular stepped shroud. Exactly TWO large black striped axial fans almost touching, metal dark hubs with slim silver border. On the left fan hub, white word 'ASRock'. Right fan hub, white word 'CHALLENGER'. Thin short turquoise-to-lime illuminated line above left fan at top edge, with four white diagonal slashes underneath. Partial white CHALLENGER lettering clipped into the bottom edge of the bezel under the left fan, two small white curved racing stripes and tiny short slashes above the right fan. Matte black molded multi-faceted plastic. 41mm thickness. Single 8-pin power connector, small 'intel ARC' along top edge.

### rtx-3080.webp

MSI GeForce RTX 3080 Ventus 3X PLUS 10G OC LHR. 305x120mm long 57mm thick matte charcoal black and graphite gray shroud. THREE evenly sized tightly spaced black TORX fans, small black hubs with white lowercase 'msi' logos. Raised gunmetal angular diagonal facets shaped as two very clear broad Xs between the three fans. Polygonal dark plastic surround. Muted white 'GEFORCE RTX' on the top edge. Two 8-pin power sockets visible near right top end. No decorative color.

### rx-7900-xt.webp

Sapphire PULSE AMD Radeon RX 7900 XT 20GB (11323-02-20G), ratio 313x133.75, 52.67mm thick, long rectangular matte dark graphite angular fan shroud, exactly THREE equal diameter black axial fans with outer ring and black hubs with thin red perimeter and small white italic 'PULSE' lettering. All three fan housings almost touch. A thin red pinstripe traces along the top and bottom edges of the shroud, with little changes in angle in the gaps between fans. Dual 8-pin power sockets along top edge toward the right end. Restrained black, brushed graphite, sparse thin red pinstripes only. Top edge mark 'RADEON'.

### rx-9070.webp

Sapphire PULSE AMD Radeon RX 9070 16GB 11349-03-20G non-XT, 280x120mm, 51.5mm thick. Exactly TWO oversized black ringed fans, each with brushed light silver circular metal center with red perimeter ring and dark italic 'PULSE' lettering. Dark graphite angular rectangular shroud with 5 short diagonal etched slashes at the top center. The wide space between fans is separated into facets with thin diagonal and horizontal red line segments. Squared corners. Two 8-pin sockets along upper edge. Miniature white 'RADEON' marking on upper edge. Dark graphite, silver, sparse red accents.

### ripjaws-v-32.webp

G.SKILL Ripjaws V black DDR4-3200 32GB 2x16 GB kit F4-3200C16D-32GVK. Tall 133x42mm black heatsinks. Broad high angular shoulders slope lower toward both ends, broad shallow FLAT recessed center on top (avoid pointy teeth, avoid sawtooth). Strong angular raised V-shaped ridges surround a long glossy black trapezoid center decal, with thin ridged horizontal grooves along both wings on either side of the decal. On the decal, small red G.SKILL on left, italic white silver 'RIPJAWS' in center and larger silver V on right with tiny white DDR4 directly above the V. No red except the G.SKILL lettering. Precise grooves. Do not crop edges.

### arc-a580.webp

ASRock Intel Arc A580 Challenger 8GB OC, A580 CL 8GO. 271x132mm 48mm thick, TWO large symmetrical black striped axial fans, silver edged circular dark metal hubs with small white 'ASRock' on left fan and 'CHALLENGER' on right fan. Graphite charcoal satin brushed finish thin flat rectangular metal shroud, with two parallel diagonal black cut lines rising from bottom left towards top right on either side of each fan. No white stripes. Very restrained, stealthy black and charcoal body. TWO eight-pin sockets along the top towards right end. Small white 'intel ARC' along top.

### rtx-5060.webp

MSI GeForce RTX 5060 Ventus 2X OC 8GB 197x120mm compact card 41mm thick with exactly TWO large black TORX fans. Circular brushed silver metal hubs with small italic lowercase black 'msi' lettering. The shroud has crisp clean silver-gray faceted corners with horizontal fine texture molding, long narrow black diagonal streaks between the two fans, black areas in the corners. White uppercase 'GEFORCE RTX' on top, small single eight pin power connector. No colors other than black, silver, white and gold on the connector.

### rx-7600.webp

Sapphire PULSE Radeon RX 7600 8GB, model 11324-01-20G. Short black angular shroud, 240x107x44 mm. Exactly TWO large black fans with black hubs ringed with thin red perimeter and small white italic 'PULSE' lettering. In the narrow center divider between fans a distinctive diagonal bundle of very thin vivid red parallel lines rises towards the upper right, continues to the long outer edges of the black shroud, narrowing towards the ends. One single 8-pin power socket on top. Small 'RADEON' lettering on top edge.
