// 카탈로그 스냅샷과 제조사 자료를 대조한 항목만 등록한다. null은 품번 미기재이며 와일드카드가 아니다.
import { productRenders } from '../catalog/productRenders.ts'
import type { ProductMedia } from './productMedia.ts'

export const productMediaCatalog: ProductMedia[] = [
  ...productRenders,
  {
    canonicalId: '799483d5-14f5-3d52-9004-4098e8aefae7', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 3 3100', partNumber: '100-100000284BOX',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-3000-series/amd-ryzen-3-3100.html',
  },
  {
    canonicalId: '72a91279-3934-3fee-b462-644b802f2ba5', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 3 3300X', partNumber: '100-100000159BOX',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-3000-series/amd-ryzen-3-3300x.html',
  },
  {
    canonicalId: '924bc232-0b05-30f8-874e-a1f584d4c75f', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 5 3600', partNumber: '100-100000031BOX',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-3000-series/amd-ryzen-5-3600.html',
    photo: {
      file: 'amd-ryzen-5-3600.webp', author: 'Fritzchens Fritz',
      license: 'CC0 1.0', changes: '웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:AMD@7nm(12nmIO)@Zen2@Matisse@Ryzen_5_3600@100-000000031_BF_1923SUT_9HM6935R90062_DSCx1.jpg',
    },
  },
  {
    canonicalId: 'a1dc1ad4-c777-3829-a22f-4052ef3731a7', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 5 3600X', partNumber: '100-100000022BOX',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-3000-series/amd-ryzen-5-3600x.html',
  },
  {
    canonicalId: '0bbcce00-3eea-35a8-8f0d-b44a751de098', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 5 4500', partNumber: '100-100000644BOX',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-4000-series/amd-ryzen-5-4500.html',
  },
  {
    canonicalId: 'd42f53fd-ef2b-391d-938e-3bfe2214578d', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 5 4600G', partNumber: '100-100000147BOX',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-4000-series/amd-ryzen-5-4600g.html',
  },
  {
    canonicalId: 'bf8e8b8a-6f0f-39a1-a633-bdc7bd405322', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 5 5500', partNumber: '100-100000457BOX',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-5-5500.html',
  },
  {
    canonicalId: '6d64a381-65e9-3bbd-b98b-ed14f1b4214a', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 5 5600', partNumber: '100-100000927BOX',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-5-5600.html',
  },
  {
    canonicalId: '6f0637b3-487d-3e03-9b02-e502f0c2e535', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 5 5600G', partNumber: '100-100000252BOX',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-5-5600g.html',
    photo: {
      file: 'amd-ryzen-5-5600g.webp', author: 'FritzchensFritz',
      license: 'CC0 1.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:AMD@7nm@Zen3@Cezanne@Ryzen_5_5600G@100-000000252_EF_2127SUS_9JP9827S10002_DSCx1.jpg',
    },
  },
  {
    canonicalId: '145b141f-3c6b-3108-9939-82a17435b944', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 5 5600X', partNumber: '100-100000065BOX',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-5-5600x.html',
    photo: {
      file: 'amd-ryzen-5-5600x.webp', author: 'Phiarc',
      license: 'CC BY-SA 4.0', changes: '웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:AMD_Ryzen_5_5600X.jpg',
    },
  },
  {
    canonicalId: '13a50823-a1b5-3741-998d-362ccfbab984', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 5 7500F', partNumber: '100-100000597BOX',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7500f.html',
  },
  {
    canonicalId: '05a1b875-7aa0-34cf-8ff5-b59a31733119', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 5 7600', partNumber: '100-100001015BOX',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html',
    photo: {
      file: 'amd-ryzen-5-7600.webp', author: 'Rainer Knäpper',
      license: 'Free Art License', changes: '웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:AMD_Ryzen_5_7600_top_IMGP6773_smial_wp.jpg',
    },
  },
  {
    canonicalId: '06ecc17a-ea57-34be-879d-7364e2f52797', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 5 7600X', partNumber: '100-100000593WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600x.html',
  },
  {
    canonicalId: '10039536-d228-3f0c-a740-ea75a2df6b05', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 5 8600G', partNumber: '100-100001237BOX',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/8000-series/amd-ryzen-5-8600g.html',
  },
  {
    canonicalId: '0af25373-4f49-3301-851c-2989163fbf91', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 5 9600X', partNumber: '100-100001405WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-5-9600x.html',
    photo: {
      file: 'amd-ryzen-5-9600x.webp', author: '极客湾Geekerwan',
      silhouette: 'polygon(7% 2%,98% 2%,94% 99%,1% 99%)',
      license: 'CC BY 3.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/w/index.php?oldid=1227244852',
    },
  },
  {
    canonicalId: 'efd1a48f-dd70-3e1d-9080-a5c061835dd6', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 7 3700X', partNumber: '100-100000071BOX',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-3000-series/amd-ryzen-7-3700x.html',
    photo: {
      file: 'amd-ryzen-7-3700x.webp', author: 'Rainer Knäpper',
      license: 'Free Art License', changes: '웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:AMD_Ryzen_7_3700X_top_IMGP3165_smial_wp.jpg',
    },
  },
  {
    canonicalId: '3f8a80d4-ebdb-33e1-83c2-8a0c026ab129', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 7 3800X', partNumber: '100-100000025BOX',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-3000-series/amd-ryzen-7-3800x.html',
  },
  {
    canonicalId: '771337ca-07bf-388e-b6a9-236a09b9064f', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 7 5700G', partNumber: '100-100000263BOX',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-7-5700g.html',
  },
  {
    canonicalId: '9a23895c-b762-3076-b92f-430fa22bd53a', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 7 5700X', partNumber: '100-100000926WOF',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-7-5700x.html',
    photo: {
      file: 'amd-ryzen-7-5700x.webp', author: 'Qurren',
      license: 'CC BY-SA 4.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:AMD_Ryzen_7_5700X_1.jpg',
    },
  },
  {
    canonicalId: 'dda7f599-9514-39db-bc64-03d1c288a1d3', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 7 5700X3D', partNumber: '100-100001503WOF',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-7-5700x3d.html',
  },
  {
    canonicalId: 'f34b5452-6798-3592-b027-2722230886bd', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 7 5800X', partNumber: '100-100000063WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-7-5800x.html',
    photo: {
      file: 'amd-ryzen-7-5800x.webp', author: 'Michael Wolf, Penig',
      silhouette: 'polygon(8% 1%,94% 1%,99% 99%,1% 99%)',
      license: 'CC BY-SA 3.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:AMD_Ryzen_7_5800X_19339.jpg',
    },
  },
  {
    canonicalId: '4f86bcec-6d33-3b5c-80bc-d99991927a5e', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 7 5800X3D', partNumber: '100-100000651POF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-7-5800x3d.html',
    photo: {
      file: 'amd-ryzen-7-5800x3d.webp', author: 'Phiarc',
      license: 'CC BY-SA 4.0', changes: '웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:AMD_Ryzen_7_5800X3D.jpg',
    },
  },
  {
    canonicalId: 'a12d4ede-564b-3aa8-a935-9f0c20a7c199', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 7 7700', partNumber: null,
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7700.html',
  },
  {
    canonicalId: '239bd464-14e0-3068-9bee-8d7c7c6a0d42', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 7 7700X', partNumber: '100-100000591WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7700x.html',
    photo: {
      file: 'amd-ryzen-7-7700x.webp', author: '极客湾Geekerwan',
      license: 'CC BY 3.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/w/index.php?oldid=1227251196',
    },
  },
  {
    canonicalId: 'c3416109-b2e6-3940-a634-5c6be4cad172', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 7 7800X3D', partNumber: '100-100000910WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7800x3d.html',
    photo: {
      file: 'amd-ryzen-7-7800x3d.webp', author: 'FritzchensFritz',
      license: 'CC0 1.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:AMD@5nmCCD(6nmIOD)@Zen4@Raphael@Ryzen_7_7800X3D@100-000000910_BS_2312PGY_9LW3390030138_DSCx01.jpg',
    },
  },
  {
    canonicalId: '1e55de48-6d9e-3b3b-b638-b1c257ccd2d4', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 7 8700G', partNumber: null,
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/8000-series/amd-ryzen-7-8700g.html',
  },
  {
    canonicalId: 'ac896892-a9c3-35cd-a368-6f0bb78daffa', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 7 9700X', partNumber: '100-100001404WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-7-9700x.html',
    photo: {
      file: 'amd-ryzen-7-9700x.webp', author: '极客湾Geekerwan',
      license: 'CC BY 3.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/w/index.php?oldid=1227244797',
    },
  },
  {
    canonicalId: '7aea13b4-2885-3187-b5ae-7e9134dc6c20', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 7 9800X3D', partNumber: '100-100001084WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-7-9800x3d.html',
    photo: {
      file: 'amd-ryzen-7-9800x3d.webp', author: '极客湾Geekerwan',
      license: 'CC BY 3.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/w/index.php?oldid=953654514',
    },
  },
  {
    canonicalId: '1aaff72f-29fa-38c4-888a-c654a54c81a9', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 9 3900X', partNumber: '100-100000023BOX',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-3000-series/amd-ryzen-9-3900x.html',
    photo: {
      file: 'amd-ryzen-9-3900x.webp', author: 'Phillip Voß',
      silhouette: 'polygon(4% 26%,57% 2%,66% 2%,97% 61%,97% 67%,35% 98%,29% 98%)',
      license: 'CC BY-SA 4.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:AMD_Ryzen_9_3900X_-_ISO_by_Phillip_Voss.jpg',
    },
  },
  {
    canonicalId: 'bef6a894-1407-3185-8f2c-2cc1745a042d', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 9 3950X', partNumber: '100-100000051WOF',
    manufacturerUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-3000-series/amd-ryzen-9-3950x.html',
  },
  {
    canonicalId: 'e2add2ba-c999-35bf-b886-3f30eb60cacc', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 9 5900X', partNumber: '100-100000061WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-9-5900x.html',
    photo: {
      file: 'amd-ryzen-9-5900x.webp', author: 'BugWarp',
      license: 'CC0 1.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:AMD_Ryzen_9_5900X_by_BugWarp_01.jpg',
    },
  },
  {
    canonicalId: 'd7d4c8ed-ad62-30d6-afe4-aedf46847f75', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 9 5950X', partNumber: '100-100000059WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-9-5950x.html',
  },
  {
    canonicalId: 'ef545658-d152-34d2-8fc6-dcd29c1a843f', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 9 7900', partNumber: null,
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-9-7900.html',
  },
  {
    canonicalId: 'afb95bd9-493b-35cd-99e7-318fdfdd6fe4', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 9 7900X', partNumber: '100-100000589WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-9-7900x.html',
    photo: {
      file: 'amd-ryzen-9-7900x.webp', author: 'CristoCalis',
      license: 'CC BY-SA 4.0', changes: '웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:AMD_Ryzen_9_7900X.jpg',
    },
  },
  {
    canonicalId: 'd0cf5632-a21f-3b86-9c7a-48ecffb36897', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 9 7900X3D', partNumber: '100-100000909WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-9-7900x3d.html',
  },
  {
    canonicalId: 'cb11f240-2d1d-32a8-af69-ae3645dd8037', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 9 7950X', partNumber: '100-100000514WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-9-7950x.html',
    photo: {
      file: 'amd-ryzen-9-7950x.webp', author: '极客湾Geekerwan',
      license: 'CC BY 3.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/w/index.php?oldid=1227251196',
    },
  },
  {
    canonicalId: '9ce7cb18-f9e8-34cc-92e3-1bd8cc5e2b4b', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 9 7950X3D', partNumber: '100-100000908WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-9-7950x3d.html',
  },
  {
    canonicalId: '9412268f-4244-3280-832e-34c66bfa04fa', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 9 9900X', partNumber: '100-100000662WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-9-9900x.html',
  },
  {
    canonicalId: '35780283-9b60-394d-b493-b2c399df54d2', kind: 'CPU', manufacturer: 'AMD',
    modelName: 'Ryzen 9 9950X', partNumber: '100-100001277WOF',
    manufacturerUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-9-9950x.html',
  },
  {
    canonicalId: '88c5f3db-a216-3f67-aeda-4daf489975de', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i3-12100', partNumber: null,
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/134584/intel-core-i312100-processor-12m-cache-up-to-4-30-ghz/specifications.html',
  },
  {
    canonicalId: '50b2c159-97b3-3fcd-a9d4-4adf55fed18e', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i3-12100F', partNumber: 'BX8071512100F',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/132223/intel-core-i312100f-processor-12m-cache-up-to-4-30-ghz/specifications.html',
  },
  {
    canonicalId: '9826be6d-0f41-365c-ac84-a648dd1f0c29', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i3-13100F', partNumber: 'BX8071513100F',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/230576/intel-core-i313100f-processor-12m-cache-up-to-4-50-ghz/specifications.html',
  },
  {
    canonicalId: 'cebd476e-b75c-38ba-8e4b-3d409f726f08', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i3-14100F', partNumber: 'BX8071514100F',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/236786/intel-core-i3-processor-14100f-12m-cache-up-to-4-70-ghz/specifications.html',
  },
  {
    canonicalId: 'c975c12a-a628-3da5-977d-67b3ee13a086', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-12400', partNumber: null,
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html',
  },
  {
    canonicalId: 'f96023ad-1edd-3f46-8428-8b18c379cde6', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-12400F', partNumber: 'BX8071512400F',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/134587/intel-core-i512400f-processor-18m-cache-up-to-4-40-ghz/specifications.html',
    photo: {
      file: 'intel-core-i5-12400f.webp', author: 'Fritzchens Fritz',
      license: 'CC0 1.0', changes: '자르기 · 회전 · 웹용 변환',
      source: 'https://commons.wikimedia.org/w/index.php?oldid=955092208',
    },
  },
  {
    canonicalId: 'f3a9f7bc-a2de-3159-bd19-e39ba19f0677', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-12600K', partNumber: null,
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/134589/intel-core-i512600k-processor-20m-cache-up-to-4-90-ghz/specifications.html',
  },
  {
    canonicalId: '81c90402-61f5-31e0-bb0d-d3413467ec55', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-12600KF', partNumber: 'BX8071512600KF',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/134590/intel-core-i512600kf-processor-20m-cache-up-to-4-90-ghz/specifications.html',
  },
  {
    canonicalId: '5996dc23-be6c-306c-a096-e8d496e8b7be', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-13400', partNumber: 'BX8071513400',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/230495/intel-core-i513400-processor-20m-cache-up-to-4-60-ghz/specifications.html',
  },
  {
    canonicalId: 'ef4d800b-64de-3b03-bc45-5d3df765df7c', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-13400F', partNumber: null,
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/230501/intel-core-i513400f-processor-20m-cache-up-to-4-60-ghz/specifications.html',
  },
  {
    canonicalId: '130709c1-c1ef-3f32-8be8-0d94b75fe159', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-13500', partNumber: null,
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/230580/intel-core-i513500-processor-24m-cache-up-to-4-80-ghz/specifications.html',
  },
  {
    canonicalId: 'da9c1c4e-aa54-3000-b096-70016e8d26c6', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-13600K', partNumber: null,
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/230493/intel-core-i513600k-processor-24m-cache-up-to-5-10-ghz/specifications.html',
  },
  {
    canonicalId: 'ac4a793f-7e5c-370f-8008-6b5e3f2e1df7', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-13600KF', partNumber: 'BX8071513600KF',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/230494/intel-core-i513600kf-processor-24m-cache-up-to-5-10-ghz/specifications.html',
  },
  {
    canonicalId: '514a4b22-669e-3948-af40-efce1118f4db', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-14400', partNumber: 'BX8071514400',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/236788/intel-core-i5-processor-14400-20m-cache-up-to-4-70-ghz/specifications.html',
  },
  {
    canonicalId: 'ad36492b-b8c9-30f7-900c-f9d2641611bd', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-14400F', partNumber: null,
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/236777/intel-core-i5-processor-14400f-20m-cache-up-to-4-70-ghz/specifications.html',
  },
  {
    canonicalId: '88cc5502-0ab6-3cf4-9de2-a884961e88d4', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-14500', partNumber: 'BX8071514500',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/236784/intel-core-i5-processor-14500-24m-cache-up-to-5-00-ghz/specifications.html',
  },
  {
    canonicalId: '84383a81-b64f-3b7a-b584-22310d0050e3', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-14600K', partNumber: 'BX8071514600K',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/236799/intel-core-i5-processor-14600k-24m-cache-up-to-5-30-ghz/specifications.html',
  },
  {
    canonicalId: '618f0714-cd13-3538-b6bd-6d9af22ab673', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i5-14600KF', partNumber: 'BX8071514600KF',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/236778/intel-core-i5-processor-14600kf-24m-cache-up-to-5-30-ghz/specifications.html',
  },
  {
    canonicalId: '555561b1-58f4-30a6-a86b-f4520f09f464', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i7-12700K', partNumber: null,
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/134594/intel-core-i712700k-processor-25m-cache-up-to-5-00-ghz/specifications.html',
    photo: {
      file: 'intel-core-i7-12700k.webp', author: 'Eric Gaba – Wikimedia Commons user: Sting',
      license: 'CC BY-SA 4.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File%3AIntel_CPU_Core_i7_12700K_Alder_Lake_top.jpg',
    },
  },
  {
    canonicalId: 'fcf16199-884c-36a3-94c1-b36b1abc206c', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i7-12700KF', partNumber: 'BX8071512700KF',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/134595/intel-core-i712700kf-processor-25m-cache-up-to-5-00-ghz/specifications.html',
  },
  {
    canonicalId: 'ac7fc5b7-6b70-3ebe-9a84-1685bf4b664f', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i7-13700F', partNumber: 'BX8071513700F',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/230491/intel-core-i713700f-processor-30m-cache-up-to-5-20-ghz/specifications.html',
  },
  {
    canonicalId: '03548f5c-69a1-3c02-8559-ca66a5b3a98c', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i7-13700K', partNumber: 'BX8071513700K',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/230500/intel-core-i713700k-processor-30m-cache-up-to-5-40-ghz/specifications.html',
    photo: {
      file: 'intel-core-i7-13700k.webp', author: '4300streetcar',
      license: 'CC BY 4.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/w/index.php?oldid=1236483136',
    },
  },
  {
    canonicalId: '0f41a56a-4b08-3997-9ed9-0e61402c91c3', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i7-13700KF', partNumber: 'BX8071513700KF',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/230489/intel-core-i713700kf-processor-30m-cache-up-to-5-40-ghz/specifications.html',
  },
  {
    canonicalId: '659e4765-b545-31cb-b0f2-c634e8c2fd98', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i7-14700F', partNumber: 'BX8071514700F',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/236854/intel-core-i7-processor-14700f-33m-cache-up-to-5-40-ghz/specifications.html',
  },
  {
    canonicalId: '74b7abd1-57e3-3a8d-be18-46385f01fa74', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i7-14700K', partNumber: null,
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/236783/intel-core-i7-processor-14700k-33m-cache-up-to-5-60-ghz/specifications.html',
  },
  {
    canonicalId: '552d1ccf-b992-3036-a621-d5ffacec288a', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i7-14700KF', partNumber: 'BX8071514700KF',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/236789/intel-core-i7-processor-14700kf-33m-cache-up-to-5-60-ghz/specifications.html',
    photo: {
      file: 'intel-core-i7-14700kf.webp', author: 'Мой Компьютер',
      license: 'CC BY 3.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/w/index.php?oldid=1082242813',
    },
  },
  {
    canonicalId: '27486789-220e-3cbc-8964-0b8061436f67', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i9-12900K', partNumber: null,
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/134599/intel-core-i912900k-processor-30m-cache-up-to-5-20-ghz/specifications.html',
  },
  {
    canonicalId: '9b064051-a89c-3219-bee9-acaaeb98bb94', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i9-13900K', partNumber: 'BX8071513900K',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/230496/intel-core-i913900k-processor-36m-cache-up-to-5-80-ghz/specifications.html',
  },
  {
    canonicalId: 'ea414acf-cb38-3edc-a09c-b59caf469c57', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i9-14900K', partNumber: null,
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/236773/intel-core-i9-processor-14900k-36m-cache-up-to-6-00-ghz/specifications.html',
    photo: {
      file: 'intel-core-i9-14900k.webp', author: 'ArtyomK2707',
      silhouette: 'polygon(1.3% 39.3%,48.5% 1%,98.5% 55%,50.2% 98.6%)',
      license: 'CC BY-SA 4.0', changes: '원본',
      source: 'https://commons.wikimedia.org/wiki/File:Intel_i9-14900K.webp',
    },
  },
  {
    canonicalId: 'fb1f1225-8530-3b82-b6d7-1f49fb9c0585', kind: 'CPU', manufacturer: 'Intel',
    modelName: 'Core i9-14900KF', partNumber: 'BX8071514900KF',
    manufacturerUrl: 'https://www.intel.com/content/www/us/en/products/sku/236787/intel-core-i9-processor-14900kf-36m-cache-up-to-6-00-ghz/specifications.html',
    photo: {
      file: 'intel-core-i9-14900kf.webp', author: 'Phil Strahl (Pstrahl)',
      license: 'CC BY-SA 4.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/w/index.php?oldid=1305627162',
    },
  },
  {
    canonicalId: '02cfa9ff-9f6d-333a-92ed-b59cac56c96f', kind: 'GPU', manufacturer: 'ASRock',
    modelName: 'Intel Arc A380 Challenger ITX 6GB OC', partNumber: 'A380 CLI 6GO',
    manufacturerUrl: 'https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20A380%20Challenger%20ITX%206GB%20OC/index.us.asp',
  },
  {
    canonicalId: '583dac20-fd9d-3cca-841b-13179996f494', kind: 'GPU', manufacturer: 'ASRock',
    modelName: 'Intel Arc A750 Challenger D 8GB OC', partNumber: 'A750 CLD 8GO',
    manufacturerUrl: 'https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20A750%20Challenger%20D%208GB%20OC/index.asp',
  },
  {
    canonicalId: '3668c7fb-058a-3b6d-91de-ba789660a74e', kind: 'GPU', manufacturer: 'ASRock',
    modelName: 'Intel Arc A770 Phantom Gaming 16GB OC', partNumber: 'A770 PG 16GO',
    manufacturerUrl: 'https://pg.asrock.com/Graphics-Card/Intel/Intel%20Arc%20A770%20Phantom%20Gaming%2016GB%20OC/',
  },
  {
    canonicalId: '735abfc6-d1c9-381c-9ae1-384d2f1980ba', kind: 'GPU', manufacturer: 'ASRock',
    modelName: 'Intel Arc A770 Phantom Gaming D 8GB OC', partNumber: 'A770 PGD 8GO',
    manufacturerUrl: 'https://pg.asrock.com/Graphics-Card/Intel/Intel%20Arc%20A770%20Phantom%20Gaming%20D%208GB%20OC/',
  },
  {
    canonicalId: '78d99e2c-ba65-3d8a-9306-53f357cb4076', kind: 'GPU', manufacturer: 'ASRock',
    modelName: 'Intel Arc B570 Challenger 10GB OC', partNumber: 'B570 CL 10GO',
    manufacturerUrl: 'https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20B570%20Challenger%2010GB%20OC/index.asp',
  },
  {
    canonicalId: '554a644d-a688-3354-83a6-3da061aa7fcc', kind: 'GPU', manufacturer: 'ASRock',
    modelName: 'Radeon RX 6500 XT Challenger ITX 4GB', partNumber: 'RX6500XT CLI 4G',
    manufacturerUrl: 'https://www.asrock.com/Graphics-Card/AMD/Radeon%20RX%206500%20XT%20Challenger%20ITX%204GB/',
  },
  {
    canonicalId: '69fcef0f-2651-3828-85d4-808dc590192e', kind: 'GPU', manufacturer: 'ASRock',
    modelName: 'Radeon RX 6500 XT Phantom Gaming 8GB OC', partNumber: 'RX6500XT PG 8GO',
    manufacturerUrl: 'https://pg.asrock.com/Graphics-Card/AMD/Radeon%20RX%206500%20XT%20Phantom%20Gaming%208GB%20OC/',
  },
  {
    canonicalId: '8c5b9d44-168a-33ba-a272-0c5e583f956b', kind: 'GPU', manufacturer: 'ASUS',
    modelName: 'Dual GeForce RTX 4070 OC Edition 12GB GDDR6X', partNumber: 'DUAL-RTX4070-O12G',
    manufacturerUrl: 'https://www.asus.com/motherboards-components/graphics-cards/dual/dual-rtx4070-o12g/techspec/',
  },
  {
    canonicalId: '7f435ee6-bd37-3d92-9495-fad578b28a05', kind: 'GPU', manufacturer: 'ASUS',
    modelName: 'TUF Gaming GeForce RTX 4070 Ti SUPER OC Edition 16GB GDDR6X', partNumber: 'TUF-RTX4070TIS-O16G-GAMING',
    manufacturerUrl: 'https://www.asus.com/motherboards-components/graphics-cards/tuf-gaming/tuf-rtx4070tis-o16g-gaming/techspec/',
  },
  {
    canonicalId: 'ca47b242-f9a9-3c8b-9363-42bfdabe6b37', kind: 'GPU', manufacturer: 'ASUS',
    modelName: 'TUF Gaming GeForce RTX 4080 OC Edition 16GB GDDR6X', partNumber: 'TUF-RTX4080-O16G-GAMING',
    manufacturerUrl: 'https://www.asus.com/us/motherboards-components/graphics-cards/tuf-gaming/tuf-rtx4080-o16g-gaming/techspec/',
  },
  {
    canonicalId: '0a7c9121-27bf-35c3-be06-1b2054961fb4', kind: 'GPU', manufacturer: 'Gigabyte',
    modelName: 'GeForce RTX 5070 Ti WINDFORCE OC SFF 16G', partNumber: 'GV-N507TWF3OC-16GD',
    manufacturerUrl: 'https://www.gigabyte.com/Graphics-Card/GV-N507TWF3OC-16GD/sp',
  },
  {
    canonicalId: 'd44e3d51-41d7-32d1-b361-82ee267ff3d0', kind: 'GPU', manufacturer: 'Gigabyte',
    modelName: 'GeForce RTX 5080 WINDFORCE OC SFF 16G', partNumber: 'GV-N5080WF3OC-16GD',
    manufacturerUrl: 'https://www.gigabyte.com/Graphics-Card/GV-N5080WF3OC-16GD/sp',
  },
  {
    canonicalId: 'a3073742-8bc1-3837-8263-7bbdc597f50c', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce GTX 1050 Ti GAMING X 4G', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-GTX-1050-Ti-GAMING-X-4G/Specification',
  },
  {
    canonicalId: '57e59ff9-f742-3f79-b623-bbcc5a1d0438', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce GTX 1060 GAMING X 6G', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-GTX-1060-GAMING-X-6G/Specification',
  },
  {
    canonicalId: 'df179c5b-aa92-301d-956a-8a3eb24325f2', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce GTX 1070 GAMING X 8G', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-GTX-1070-GAMING-X-8G/Specification',
    photo: {
      file: 'msi-geforce-gtx-1070-gaming-x-8g.webp', author: 'Doyagoz',
      silhouette: 'polygon(3% 21%,9% 22%,9% 10%,16% 9%,23% 7%,23% 3%,48% 5%,92% 7%,95% 9%,99% 42%,98% 85%,94% 87%,56% 90%,55% 93%,51% 93%,51% 96%,21% 96%,21% 92%,18% 92%,18% 89%,10% 88%,10% 91%,7% 91%,5% 100%,2% 100%,3% 81%,1% 79%,6% 26%)',
      license: 'CC BY-SA 4.0', changes: '자르기 · 웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:Gtx660_%26_Gtx1070.jpg',
    },
  },
  {
    canonicalId: '29b482ea-bc69-3456-803b-7214c5551a39', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce GTX 1070 Ti GAMING 8G', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-GTX-1070-Ti-GAMING-8G/Specification',
  },
  {
    canonicalId: '62571053-cdfa-34fb-828f-bc138f080fb4', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce GTX 1080 GAMING X 8G', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-GTX-1080-GAMING-X-8G/Specification',
  },
  {
    canonicalId: 'b588c48e-d605-3a0a-9f68-6b56f8a1ffcf', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce GTX 1080 Ti GAMING X 11G', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-GTX-1080-Ti-GAMING-X-11G/Specification',
  },
  {
    canonicalId: '2d3b4395-adbc-359f-b848-8b467847051c', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce GTX 1650 D6 VENTUS XS OCV1', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-GTX-1650-D6-VENTUS-XS-OCV1/Specification',
  },
  {
    canonicalId: '0af96b52-7b1c-3135-8f91-1a9f5bf4f38c', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce GTX 1650 SUPER VENTUS XS OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-GTX-1650-SUPER-VENTUS-XS-OC/Specification',
  },
  {
    canonicalId: '8058771f-34d2-397f-8411-bd3912bc405f', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce GTX 1660 Ti VENTUS XS 6G OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-GTX-1660-Ti-VENTUS-XS-6G-OC/Specification',
  },
  {
    canonicalId: '7a728150-5468-396b-bf5a-c0e01d0e6218', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce GTX 970 GAMING 4G', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GTX-970-GAMING-4G/Specification',
  },
  {
    canonicalId: '88bfa1f6-8c99-3db1-8572-051096be3142', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce GTX 980 GAMING 4G', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GTX-980-GAMING-4G/Specification',
  },
  {
    canonicalId: '9a1293a0-f3b7-34bc-b4c3-5d3630510bc5', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 2060 SUPER VENTUS OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-2060-SUPER-VENTUS-OC/Specification',
  },
  {
    canonicalId: 'e04db3f9-6471-3f00-9c48-729a0ad4e31c', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 2060 VENTUS 6G', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-2060-VENTUS-6G/Specification',
  },
  {
    canonicalId: 'a3b7764c-0977-32d3-a06f-0c34b633e274', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 2070 SUPER VENTUS OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-2070-SUPER-VENTUS-OC/Specification',
  },
  {
    canonicalId: 'a5c9b0f2-fdbe-35c8-9c9d-c2ae0ebe93d5', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 2070 VENTUS 8G', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-2070-VENTUS-8G/Specification',
  },
  {
    canonicalId: '2f68c7b4-52fd-3dfb-bff2-3bd9b25937af', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 2080 SUPER VENTUS XS OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-2080-SUPER-VENTUS-XS-OC/Specification',
  },
  {
    canonicalId: 'c89fdf39-8f7d-3f98-8e8a-591bd4482980', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 2080 Ti VENTUS 11G OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-2080-Ti-VENTUS-11G-OC/Specification',
  },
  {
    canonicalId: 'c3a66e1c-d876-3804-9617-febbab9946fe', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 2080 VENTUS 8G', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-2080-VENTUS-8G/Specification',
  },
  {
    canonicalId: '387dd3fc-46e7-3843-8c92-7176ddf22da5', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 3060 Ti VENTUS 2X 8G OCV1 LHR', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-3060-Ti-VENTUS-2X-8G-OCV1-LHR/Specification',
  },
  {
    canonicalId: '50b201c4-22b1-38b9-8eca-e69dee4cc94b', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 3060 VENTUS 2X 12G OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-3060-VENTUS-2X-12G-OC/Specification',
  },
  {
    canonicalId: '1c295333-8053-351c-82cd-071dc4f131db', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 3060 VENTUS 2X 8G OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-3060-VENTUS-2X-8G-OC/Specification',
  },
  {
    canonicalId: '0bb3374e-367d-32fd-9dc0-31a599364bae', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 3070 Ti VENTUS 3X 8G OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-3070-Ti-VENTUS-3X-8G-OC/Specification',
  },
  {
    canonicalId: '0061ef8b-a78d-3e0d-aa66-dec6cb35a3d6', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 3070 VENTUS 2X 8G OC LHR', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-3070-VENTUS-2X-8G-OC-LHR/Specification',
  },
  {
    canonicalId: '75d2442c-6d77-3513-bc2e-26d581478840', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 3080 Ti VENTUS 3X 12G OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-3080-Ti-VENTUS-3X-12G-OC/Specification',
  },
  {
    canonicalId: 'a16507c2-1263-3a9f-8215-115d20d766c6', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 3080 VENTUS 3X PLUS 12G OC LHR', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-3080-VENTUS-3X-PLUS-12G-OC-LHR/Specification',
  },
  {
    canonicalId: 'e0738d12-6827-3fb9-8efd-529b860bd3fa', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 3090 Ti GAMING X TRIO 24G', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-3090-Ti-GAMING-X-TRIO-24G/Specification',
  },
  {
    canonicalId: '23203fbf-e6c2-326c-a5f3-91a54718e795', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 3090 VENTUS 3X 24G OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-3090-VENTUS-3X-24G-OC/Specification',
  },
  {
    canonicalId: '37fc3104-4e16-3596-9971-0f99c046529b', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 4060 Ti VENTUS 2X BLACK 16G OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4060-Ti-VENTUS-2X-BLACK-16G-OC/Specification',
  },
  {
    canonicalId: 'e89ddb34-5ca3-3e7f-8c7a-dbfea6ee1c01', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 4060 Ti VENTUS 2X BLACK 8G OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4060-Ti-VENTUS-2X-BLACK-8G-OC/Specification',
  },
  {
    canonicalId: 'ffb58e45-2d30-356c-a6f5-debae51c7f2f', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 4060 VENTUS 2X BLACK 8G OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification',
  },
  {
    canonicalId: 'fae66290-3aa7-3a85-bfd2-f02663dcd8da', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 4070 SUPER 12G VENTUS 2X OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4070-SUPER-12G-VENTUS-2X-OC/Specification',
  },
  {
    canonicalId: '3a36fd25-b2b9-36c1-894d-f35cc9070d2d', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 4070 Ti VENTUS 3X 12G OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4070-Ti-VENTUS-3X-12G-OC/Specification',
  },
  {
    canonicalId: '87b97ff1-55de-3ce1-b27c-371cdb58fbe3', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 4080 SUPER 16G VENTUS 3X OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4080-SUPER-16G-VENTUS-3X-OC/Specification',
  },
  {
    canonicalId: '41716480-b206-3334-b2cf-3beeaf658c24', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 4090 VENTUS 3X 24G OC', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4090-VENTUS-3X-24G-OC/Specification',
  },
  {
    canonicalId: 'aea9bf5b-906e-30fc-a562-22b3e81be7e6', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 5060 Ti 16G VENTUS 2X OC PLUS', partNumber: null,
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-5060-Ti-16G-VENTUS-2X-OC-PLUS/Specification',
  },
  {
    canonicalId: 'b2415c54-0dc2-3b9c-96e8-f54deace89ea', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 5060 Ti 8G VENTUS 2X OC PLUS', partNumber: 'G506T-8V2CP',
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-5060-Ti-8G-VENTUS-2X-OC-PLUS/Specification',
  },
  {
    canonicalId: '3d19b5e9-07fc-36c1-8a45-c56a9f084685', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 5070 12G VENTUS 2X OC', partNumber: 'G5070-12V2C',
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-5070-12G-VENTUS-2X-OC/Specification',
  },
  {
    canonicalId: '39530f38-3f56-3efa-91de-408a44a95004', kind: 'GPU', manufacturer: 'MSI',
    modelName: 'GeForce RTX 5090 32G VENTUS 3X OC', partNumber: 'G5090-32V3C',
    manufacturerUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-5090-32G-VENTUS-3X-OC/Specification',
  },
  {
    canonicalId: '5dd1bc9e-00c1-3967-907f-2d513f35b9c7', kind: 'GPU', manufacturer: 'PowerColor',
    modelName: 'Red Devil Radeon RX 6900 XT 16GB', partNumber: 'AXRX 6900XT 16GBD6-3DHE/OC',
    manufacturerUrl: 'https://powercolor.com.cn/product-detail175.htm',
  },
  {
    canonicalId: 'c133e8de-5e07-36e5-8b99-87924d7bc2c2', kind: 'GPU', manufacturer: 'PowerColor',
    modelName: 'Red Devil Radeon RX 6950 XT 16GB', partNumber: 'AXRX 6950XT 16GBD6-3DHE/OC',
    manufacturerUrl: 'https://powercolor.com.cn/product-detail199.htm',
  },
  {
    canonicalId: '576a6a38-dd39-34c2-b49e-1133956d646b', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 5500 XT 4GB', partNumber: '11295-03-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-5500-xt-4g-gddr6',
  },
  {
    canonicalId: '18d0b72f-a9ec-356f-8613-b64fba7082d8', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 5500 XT 8GB', partNumber: '11295-01-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-5500-xt-8g-gddr6',
  },
  {
    canonicalId: 'ac80da62-8723-3d82-84a3-1cda1290a5d2', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 5600 XT 6GB', partNumber: '11296-01-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-5600-xt-6g-gddr6',
  },
  {
    canonicalId: '83b139a5-1b56-364b-8dfd-682b964a6f57', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 5700 XT 8GB', partNumber: '11293-01-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-5700-xt-8g-gddr6',
  },
  {
    canonicalId: '0e7b83f0-23e2-3592-9863-c5b63ffbb4b6', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 580 8GB', partNumber: null,
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-rx-580-8g-g5',
  },
  {
    canonicalId: 'fc69f051-b104-306c-8198-95bc24813bad', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 6600 8GB', partNumber: '11310-01-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-6600-8g-gddr6',
  },
  {
    canonicalId: '6eb144f3-c888-3176-bb2a-1355abc9a970', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 6600 XT 8GB', partNumber: '11309-03-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-6600-xt-8g-gddr6',
  },
  {
    canonicalId: '59e6c128-012e-3407-8259-6149b0cbfbbb', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 6650 XT 8GB', partNumber: '11319-03-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-6650-xt-8g-gddr6',
  },
  {
    canonicalId: '96754245-9598-38d5-ac44-fe4479d71c7b', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 6700 XT 12GB', partNumber: '11306-02-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-6700-xt-12g-gddr6',
  },
  {
    canonicalId: 'f05943d1-2581-3194-b08f-654eb79fa4a1', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 6750 XT 12GB', partNumber: '11318-03-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-6750-xt-12g-gddr6',
  },
  {
    canonicalId: 'cdf792d4-bcad-3dd2-92d2-40fa73b80798', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 6800 16GB', partNumber: '11305-02-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-6800-16g-gddr6',
  },
  {
    canonicalId: '8e713589-3999-3585-b166-931072c9b476', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 7600 XT 16GB', partNumber: '11339-04-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-7600-xt-16g-gddr6',
  },
  {
    canonicalId: '90170e03-e70f-3ec6-b609-7df0095e1d7b', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 7700 XT 12GB', partNumber: null,
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-7700-xt-12g-gddr6',
  },
  {
    canonicalId: '0ed8f96d-70eb-3763-8c60-1e3387dd2d96', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 7800 XT 16GB', partNumber: '11330-02-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-7800-xt-16g-gddr6',
  },
  {
    canonicalId: 'f6084d47-48b0-3277-ac5f-338c0daf6eb0', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 7900 GRE 16GB', partNumber: null,
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-7900-gre-16g-gddr6',
  },
  {
    canonicalId: '99337e8a-a145-39e7-bc81-fa16ec4828ea', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 7900 XTX 24GB', partNumber: '11322-02-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-7900-xtx-24g-gddr6',
  },
  {
    canonicalId: 'efc601b5-a186-32e7-9a0a-a201f0ad1bb5', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 9060 XT 8GB', partNumber: '11350-05-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-9060-xt-8g-m-gddr6',
  },
  {
    canonicalId: '74721e70-72ea-3613-8e19-4455485a72e3', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 9060 XT OC 16GB', partNumber: '11350-03-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-9060-xt-16g-gddr6',
  },
  {
    canonicalId: '4c2d0c51-c1cc-37ce-bdcf-2aa8675b2f02', kind: 'GPU', manufacturer: 'Sapphire',
    modelName: 'PULSE Radeon RX 9070 XT 16GB', partNumber: '11348-03-20G',
    manufacturerUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-9070-xt-16g-gddr6',
    photo: {
      file: 'sapphire-pulse-radeon-rx-9070-xt-16gb.webp', author: 'Chaddy',
      silhouette: 'polygon(1% 21%,5.6% 21%,5.9% 6%,6.5% 4.5%,30% 4.8%,32% 6.8%,66% 7%,67% 5%,97% 5%,97.8% 7%,98.8% 56%,98% 71%,97% 73%,68% 75%,66% 73%,55% 74%,55% 75%,45% 75%,45% 79%,24% 80%,24% 78%,11% 79%,10.5% 90%,9.8% 91%,9.3% 85%,8% 92%,7% 93%,6.5% 87%,5.5% 95%,4.2% 97%,3.5% 89%,4.4% 22%)',
      license: 'CC BY-SA 4.0', changes: '웹용 변환',
      source: 'https://commons.wikimedia.org/wiki/File:Sapphire_Pulse_Radeon_RX_9070_XT_-_L%C3%BCfter_1.jpg',
    },
  },
  {
    canonicalId: '3493c365-a3cd-318c-97fa-0e8fd2b586cb', kind: 'GPU', manufacturer: 'XFX',
    modelName: 'Speedster MERC 319 Radeon RX 6800 XT CORE 16GB', partNumber: 'RX-68XTALFD9',
    manufacturerUrl: 'https://www.xfxforce.com/shop/xfx-speedster-merc-319-amd-radeon-tm-rx-6800-xt-core-gaming-graphics-card-with-16gb-gddr6-amd-rdna-tm-2',
  },
]
