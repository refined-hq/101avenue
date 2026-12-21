/*
 * 101애비뉴 — API 어댑터 (admin.html 이 사용)
 * ------------------------------------------------------------
 * admin.html 은 아래 다섯 가지 함수가 들어 있는 "어댑터"만 알면 됩니다.
 *
 *   adapter.fetchState()      -> Promise<{ updated, sample, products: [...] }>
 *   adapter.saveState(state)  -> Promise<state>
 *   adapter.uploadPhoto(photo)-> Promise<{ image: "파일명 또는 사진 주소" }>
 *   adapter.id / adapter.label / adapter.isLocalDemo
 *
 * 사진(photo)은 preparePhoto() 가 만든 { dataUrl, blob, filename, mime } 모양입니다.
 * 연습(local)에서는 localStorage, 배포 후에는 Cloudflare KV · GitHub · Google Drive 를
 * 같은 모양으로 갈아 끼울 수 있습니다.
 */
(function (global) {
  "use strict";

  var KEYS = global.AVENUE_STORAGE_KEYS || {
    products: "101avenue.products.v1",
    adminKey: "101avenue.adminKey.v1"
  };

  function text(value) {
    return value === null || value === undefined ? "" : String(value).trim();
  }

  function todayISO() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }

  function makeId() {
    return "p_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
  }

  function normalizeState(raw) {
    var src = raw && typeof raw === "object" ? raw : {};
    var list = Array.isArray(src.products) ? src.products : [];
    var out = {
      updated: text(src.updated) || todayISO(),
      sample: src.sample === true,
      products: []
    };
    for (var i = 0; i < list.length; i++) {
      var p = list[i] && typeof list[i] === "object" ? list[i] : {};
      var status = text(p.status);
      if (status !== "available" && status !== "last_one" && status !== "sold_out") {
        // 예전 자료(soldout: true)도 판매완료로 이어 받습니다.
        status = p.soldout === true ? "sold_out" : "available";
      }
      out.products.push({
        id: text(p.id) || makeId(),
        name: text(p.name),
        size: text(p.size),
        color: text(p.color),
        price: text(p.price),
        image: text(p.image),
        featured: p.featured === true,
        sample: p.sample === true,
        status: status,
        soldout: status === "sold_out",
        note: text(p.note),
        createdAt: text(p.createdAt)
      });
    }
    return out;
  }

  /* ---------------------------------------------------------
     사진 준비: 휴대폰 사진을 페이지에 올리기 좋게 줄입니다.
     (긴 쪽 최대 1280px, JPEG)
     --------------------------------------------------------- */
  function loadImageElement(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("사진을 읽지 못했어요."));
      };
      img.src = url;
    });
  }

  function drawToJpeg(img, maxSide, quality) {
    var w = img.width || img.naturalWidth;
    var h = img.height || img.naturalHeight;
    if (!w || !h) throw new Error("사진 크기를 알 수 없어요.");
    var scale = Math.min(1, maxSide / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    return canvas.toDataURL("image/jpeg", quality);
  }

  async function shrinkImage(file) {
    var img;
    try {
      if (global.createImageBitmap) {
        img = await global.createImageBitmap(file, { imageOrientation: "from-image" });
      } else {
        img = await loadImageElement(file);
      }
    } catch (e) {
      img = await loadImageElement(file);
    }

    var dataUrl = drawToJpeg(img, 1280, 0.82);
    if (dataUrl.length > 1100000) dataUrl = drawToJpeg(img, 1080, 0.72);
    if (dataUrl.length > 1400000) dataUrl = drawToJpeg(img, 900, 0.66);
    if (img.close) img.close();
    return dataUrl;
  }

  function dataUrlToBlob(dataUrl) {
    var parts = dataUrl.split(",");
    var mime = (parts[0].match(/:(.*?);/) || [null, "image/jpeg"])[1];
    var bin = atob(parts[1]);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  async function preparePhoto(file) {
    if (!file) throw new Error("사진을 골라 주세요.");
    if (!/^image\//.test(file.type || "")) {
      // 일부 휴대폰은 type 이 비어 있을 수 있어 한 번 더 확인합니다.
      if (!/\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(file.name || "")) {
        throw new Error("사진 파일만 올릴 수 있어요.");
      }
    }
    var dataUrl = await shrinkImage(file);
    var blob = dataUrlToBlob(dataUrl);
    var filename = "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + ".jpg";
    return { dataUrl: dataUrl, blob: blob, filename: filename, mime: blob.type };
  }

  /* ---------------------------------------------------------
     공통: 글자를 base64 로, base64 를 글자로 (한글 깨짐 방지)
     --------------------------------------------------------- */
  function utf8ToBase64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = "";
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    var bin = atob((b64 || "").replace(/\s/g, ""));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  /* ---------------------------------------------------------
     1) 연습용 어댑터 — 이 브라우저(localStorage)에만 저장
     --------------------------------------------------------- */
  function makeLocalAdapter() {
    return {
      id: "local",
      label: "연습용 (이 폰에만 저장)",
      isLocalDemo: true,

      async fetchState() {
        try {
          var raw = global.localStorage.getItem(KEYS.products);
          if (raw) return normalizeState(JSON.parse(raw));
        } catch (e) { /* 저장된 값이 깨졌으면 아래에서 새로 씨앗을 만듭니다 */ }

        // 처음 열었을 때는 products.json 의 샘플 상품에서 시작합니다.
        try {
          var res = await fetch("products.json", { cache: "no-store" });
          if (res.ok) return normalizeState(await res.json());
        } catch (e) { /* 아래 빈 상태로 */ }
        return normalizeState({ updated: todayISO(), products: [] });
      },

      async saveState(state) {
        try {
          global.localStorage.setItem(KEYS.products, JSON.stringify(state));
        } catch (e) {
          var err = new Error("이 폰의 저장 공간이 가득 찼어요. 안 쓰는 상품을 몇 개 내려 주세요.");
          err.code = "quota";
          throw err;
        }
        return state;
      },

      async uploadPhoto(photo) {
        return { image: photo.dataUrl };
      }
    };
  }

  /* ---------------------------------------------------------
     2) Cloudflare Workers + KV 어댑터
        server/cloudflare-worker.js 계약:
          GET  {baseUrl}/api/products            -> { updated, sample, products }
          PUT  {baseUrl}/api/products            -> X-Admin-Key, 본문 state
          POST {baseUrl}/api/photos (FormData)   -> X-Admin-Key, { image: "https://.../api/photos/..." }
     --------------------------------------------------------- */
  function makeCloudflareAdapter(cfg) {
    var base = text(cfg.baseUrl).replace(/\/+$/, "");
    var adminKey = text(cfg.adminKey);

    function requireConfig() {
      if (!base) throw new Error("Cloudflare 주소(baseUrl)가 설정되지 않았어요.");
      if (!adminKey) throw new Error("관리 비밀번호가 필요해요.");
    }

    async function readJson(res) {
      var data = null;
      try { data = await res.json(); } catch (e) { /* 본문 없음 */ }
      if (!res.ok) {
        var message = (data && (data.error || data.message)) || ("요청에 실패했어요 (" + res.status + ")");
        if (res.status === 401 || res.status === 403) message = "관리 비밀번호가 맞지 않아요.";
        throw new Error(message);
      }
      return data;
    }

    return {
      id: "cloudflare",
      label: "Cloudflare Workers + KV",
      isLocalDemo: false,

      async fetchState() {
        requireConfig();
        var res = await fetch(base + "/api/products", { cache: "no-store" });
        return normalizeState(await readJson(res));
      },

      async saveState(state) {
        requireConfig();
        var res = await fetch(base + "/api/products", {
          method: "PUT",
          headers: { "Content-Type": "application/json", "X-Admin-Key": adminKey },
          body: JSON.stringify(state)
        });
        await readJson(res);
        return state;
      },

      async uploadPhoto(photo) {
        requireConfig();
        var form = new FormData();
        form.append("file", photo.blob, photo.filename);
        var res = await fetch(base + "/api/photos", {
          method: "POST",
          headers: { "X-Admin-Key": adminKey },
          body: form
        });
        var data = await readJson(res);
        if (!data || !data.image) throw new Error("사진 주소를 받지 못했어요.");
        return { image: data.image };
      }
    };
  }

  /* ---------------------------------------------------------
     3) GitHub Contents API 어댑터
        products.json 과 photos/파일명 을 저장소에 커밋합니다.
        (GitHub Pages가 자동으로 새로 배포되면 고객 페이지에 반영됩니다.)
        * token 은 이 기기의 localStorage에만 보관합니다. 공용 기기에서는 쓰지 마세요.
     --------------------------------------------------------- */
  function makeGitHubAdapter(cfg) {
    var owner = text(cfg.owner);
    var repo = text(cfg.repo);
    var branch = text(cfg.branch) || "main";
    var productsPath = text(cfg.productsPath) || "products.json";
    var photosPath = (text(cfg.photosPath) || "photos").replace(/\/+$/, "");
    var token = text(cfg.token) || text(global.localStorage.getItem(KEYS.adminKey));
    var apiBase = "https://api.github.com/repos/" + owner + "/" + repo + "/contents";

    function headers() {
      var h = { "Accept": "application/vnd.github+json", "Content-Type": "application/json" };
      if (token) h["Authorization"] = "Bearer " + token;
      return h;
    }

    function encodePath(path) {
      return path.split("/").map(encodeURIComponent).join("/");
    }

    async function readJson(res) {
      var data = null;
      try { data = await res.json(); } catch (e) { /* 본문 없음 */ }
      if (!res.ok) {
        var message = (data && data.message) || ("GitHub 요청 실패 (" + res.status + ")");
        if (res.status === 401 || res.status === 403) message = "GitHub 토큰이 맞지 않거나 권한이 없어요.";
        if (res.status === 409) message = "GitHub 저장소가 바뀌었어요. 잠시 뒤 다시 해 주세요.";
        throw new Error(message);
      }
      return data;
    }

    async function getFile(path) {
      var res = await fetch(apiBase + "/" + encodePath(path) + "?ref=" + encodeURIComponent(branch), {
        headers: headers(),
        cache: "no-store"
      });
      if (res.status === 404) return null;
      return await readJson(res);
    }

    async function putFile(path, base64Content, message, sha) {
      var body = { message: message, content: base64Content, branch: branch };
      if (sha) body.sha = sha;
      var res = await fetch(apiBase + "/" + encodePath(path), {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify(body)
      });
      return await readJson(res);
    }

    return {
      id: "github",
      label: "GitHub 저장소",
      isLocalDemo: false,

      async fetchState() {
        if (!owner || !repo) throw new Error("GitHub 저장소 정보가 없어요.");
        var file = await getFile(productsPath);
        if (!file) return normalizeState({ updated: todayISO(), products: [] });
        return normalizeState(JSON.parse(base64ToUtf8(file.content)));
      },

      async saveState(state) {
        if (!token) throw new Error("GitHub 토큰이 필요해요.");
        var file = await getFile(productsPath);
        var json = JSON.stringify(state, null, 2) + "\n";
        await putFile(productsPath, utf8ToBase64(json), "101애비뉴 상품 업데이트", file && file.sha);
        return state;
      },

      async uploadPhoto(photo) {
        if (!token) throw new Error("GitHub 토큰이 필요해요.");
        var path = photosPath + "/" + photo.filename;
        await putFile(path, photo.dataUrl.split(",")[1], "101애비뉴 사진 추가: " + photo.filename, null);
        // 고객 페이지(index.html)는 photos/ 기준 상대 경로로 사진을 찾습니다.
        return { image: photo.filename };
      }
    };
  }

  /* ---------------------------------------------------------
     4) Google Drive (Apps Script 웹앱) 어댑터
        웹앱 계약(JSON, text/plain 으로 POST):
          { action: "state",  adminKey }                       -> { updated, products }
          { action: "save",   adminKey, state }                -> { ok: true }
          { action: "upload", adminKey, filename, mime, dataBase64 } -> { image: "사진 주소" }
     --------------------------------------------------------- */
  function makeGDriveAdapter(cfg) {
    var url = text(cfg.webAppUrl);
    var adminKey = text(cfg.adminKey);

    async function call(payload) {
      if (!url) throw new Error("Google Drive 웹앱 주소가 설정되지 않았어요.");
      var res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });
      var data = null;
      try { data = await res.json(); } catch (e) { /* 본문 없음 */ }
      if (!res.ok || (data && data.error)) {
        throw new Error((data && data.error) || ("Google Drive 요청 실패 (" + res.status + ")"));
      }
      return data;
    }

    return {
      id: "gdrive",
      label: "Google Drive",
      isLocalDemo: false,

      async fetchState() {
        return normalizeState(await call({ action: "state", adminKey: adminKey }));
      },

      async saveState(state) {
        await call({ action: "save", adminKey: adminKey, state: state });
        return state;
      },

      async uploadPhoto(photo) {
        var data = await call({
          action: "upload",
          adminKey: adminKey,
          filename: photo.filename,
          mime: photo.mime,
          dataBase64: photo.dataUrl.split(",")[1]
        });
        if (!data || !data.image) throw new Error("사진 주소를 받지 못했어요.");
        return { image: data.image };
      }
    };
  }

  function createAdapter(cfg) {
    var config = cfg || global.AVENUE_API_CONFIG || {};
    var kind = text(config.adapter) || "local";
    if (kind === "cloudflare") {
      var cf = config.cloudflare || {};
      return makeCloudflareAdapter({ baseUrl: cf.baseUrl, adminKey: cf.adminKey });
    }
    if (kind === "github") {
      var gh = config.github || {};
      return makeGitHubAdapter({
        owner: gh.owner, repo: gh.repo, branch: gh.branch,
        productsPath: gh.productsPath, photosPath: gh.photosPath,
        token: gh.token || global.localStorage.getItem(KEYS.adminKey)
      });
    }
    if (kind === "gdrive") {
      var gd = config.gdrive || {};
      return makeGDriveAdapter({ webAppUrl: gd.webAppUrl, adminKey: gd.adminKey });
    }
    return makeLocalAdapter();
  }

  global.AvenueApi = {
    createAdapter: createAdapter,
    preparePhoto: preparePhoto,
    normalizeState: normalizeState,
    todayISO: todayISO,
    makeId: makeId,
    KEYS: KEYS
  };
})(window);
