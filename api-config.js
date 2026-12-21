/*
 * 101애비뉴 — 관리 화면(admin.html) 저장소 설정
 * ------------------------------------------------------------
 * adapter:
 *   "local"      지금 기본값. 이 폰 브라우저(localStorage)에만 저장되는 연습 모드.
 *                index.html?preview=1 을 열면 방금 올린 상품이 바로 보입니다.
 *   "cloudflare" Cloudflare Workers + KV. server/cloudflare-worker.js 를 배포한 뒤
 *                baseUrl 을 넣으면 admin.html 코드는 그대로 동작합니다.
 *   "github"     GitHub Contents API. 저장소의 products.json 과 photos/ 에 바로 올립니다.
 *   "gdrive"     Google Apps Script 웹앱(구글 드라이브)과 통신합니다.
 *
 * 비밀번호(관리 키)는 여기 파일에 적지 않습니다.
 *   배포 후 admin.html 을 처음 열 때 한 번 입력하면 그 폰의 localStorage에만 기억합니다.
 */
window.AVENUE_API_CONFIG = {
  adapter: "local",

  cloudflare: {
    baseUrl: ""            // 예: "https://101avenue-api.<내 계정>.workers.dev"
  },

  github: {
    owner: "refined-hq",
    repo: "101avenue",
    branch: "main",
    productsPath: "products.json",
    photosPath: "photos",
    token: ""              // Fine-grained PAT (이 저장소 Contents: Read and write). 이 기기에만 저장됨.
  },

  gdrive: {
    webAppUrl: ""          // Apps Script 웹앱 배포 주소
  }
};

// 관리 화면이 기기에만 저장해 두는 값의 키 (개인정보 아님)
window.AVENUE_STORAGE_KEYS = {
  products: "101avenue.products.v1",
  adminKey: "101avenue.adminKey.v1"
};
