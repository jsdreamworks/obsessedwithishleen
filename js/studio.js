/* =====================================================================
   studio.js: the private Site Studio (product-studio.html)
   ---------------------------------------------------------------------
   GitHub Pages can't save files, so this page talks to GitHub directly
   (the GitHub API), using your access key. Every save changes the
   website's files in the repository, and GitHub Pages republishes the
   site, usually within a minute.

   Sections:
     Products            -> data/products.json (saves as soon as you change something)
     Stats & brands      -> data/settings.json
     Videos              -> index.html + data/settings.json (+ thumbnail photos)
     Shop setup          -> shop.html + data/settings.json (categories, storefronts)
     Photos              -> assets/images/*.jpg (replaced in place)
     Announcement        -> every page + data/settings.json
     Contact & social    -> every page + js/main.js + data/settings.json
     Search & sharing    -> the <head> of each page

   The website pages have marked areas such as
     <!-- studio:videos:start --> ... <!-- studio:videos:end -->
   The studio replaces what's between those lines, so the text stays real
   page text that Google and link previews can read.

   Your access key is kept only in this browser (localStorage) if you tick
   "Remember on this device". It is never written into the repository.
   ===================================================================== */

(function () {
  "use strict";

  const API = "https://api.github.com";
  const STORAGE_KEY = "productStudio";
  const PRODUCTS_PATH = "data/products.json";
  const SETTINGS_PATH = "data/settings.json";
  const PRODUCT_IMAGE_FOLDER = "assets/images/products";
  const VIDEO_IMAGE_FOLDER = "assets/images/videos";
  const MAX_VIDEOS = 6;

  // Every public page of the site (the 404 page uses links that start with "/")
  const ALL_PAGES = ["index.html", "shop.html", "work-with-me.html", "about.html", "contact.html", "planner.html", "404.html"];
  const SEO_PAGES = [
    { path: "index.html", name: "Home" },
    { path: "shop.html", name: "Shop" },
    { path: "work-with-me.html", name: "Work with me" },
    { path: "about.html", name: "About" },
    { path: "contact.html", name: "Contact" },
    { path: "planner.html", name: "Planner" }
  ];
  const SITE_PHOTOS = [
    { path: "assets/images/portrait.webp", name: "Portrait", where: "Home page, top", w: 800, h: 1000 },
    { path: "assets/images/about-photo.jpg", name: "About photo", where: "About page", w: 800, h: 1000 },
    { path: "assets/images/planner-preview.jpg", name: "Planner preview", where: "Planner page", w: 800, h: 1000 },
    { path: "assets/images/og-image.jpg", name: "Link preview image", where: "Shown when your link is shared", w: 1200, h: 630 }
  ];
  const DEFAULT_CATEGORIES = [
    { key: "lips", label: "Lips" }, { key: "makeup", label: "Makeup" },
    { key: "skincare", label: "Skincare" }, { key: "hair", label: "Hair" }
  ];
  const SIGNUP_FIELD_NAMES = { kit: "email_address", mailchimp: "EMAIL", mailerlite: "fields[email]", other: "email" };

  // ---------- State ----------
  let config = null;        // { token, repo, branch }
  let fileData = null;      // the whole products.json (keeps the "_help" note)
  let products = [];        // the product list
  let fileSha = null;       // GitHub's version id of products.json (needed to save it)
  let settings = {};        // data/settings.json
  let editingIndex = -1;    // which product the pop-up is editing (-1 = new)
  let pendingImage = null;  // a product photo picked in the pop-up, waiting to upload
  let saveChain = Promise.resolve(); // saves run one at a time, in order
  let savesInProgress = 0;
  let expectedLive = null;  // { path: text } the live site should show after the last save
  let liveTimer = null;
  const localPreviews = {}; // freshly uploaded photos, shown before the site republishes
  const dirty = {};         // sections with unsaved changes
  let videoDrafts = [];     // videos being edited (with any new thumbnail waiting)
  let photoDrafts = {};     // site photos waiting to be saved: { path: Blob }
  let seoLoaded = false;

  const $ = function (id) { return document.getElementById(id); };
  const statusEl = $("status");
  const listEl = $("product-list");
  const editor = $("editor");


  /* ===================================================================
     SMALL HELPERS
     =================================================================== */
  function escapeHTML(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // Turns "&amp;" etc. back into normal characters
  function decodeHTML(text) {
    const el = document.createElement("textarea");
    el.innerHTML = text;
    return el.value;
  }

  function escapeRegExp(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  let statusTimer = null;
  function setStatus(message, type) {
    clearTimeout(statusTimer);
    statusEl.textContent = message || "";
    statusEl.className = "status" + (type ? " is-" + type : "");
    if (type === "ok") statusTimer = setTimeout(function () { setStatus(""); }, 6000);
  }

  // A problem the person can fix (shown as-is, without "Something went wrong")
  function UserError(message) {
    const error = new Error(message);
    error.isUserError = true;
    return error;
  }

  function textToBase64(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }
  function base64ToText(b64) {
    const binary = atob(String(b64).replace(/\s/g, ""));
    return new TextDecoder().decode(Uint8Array.from(binary, function (c) { return c.charCodeAt(0); }));
  }

  function slugify(text) {
    return String(text).toLowerCase()
      .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
      .slice(0, 40);
  }

  function isWebLink(link) {
    try {
      const url = new URL(link);
      return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.indexOf(".") !== -1;
    } catch (e) {
      return false;
    }
  }

  function isEmail(text) {
    return /^[^\s@"<>]+@[^\s@"<>]+\.[a-z]{2,}$/i.test(text);
  }

  function todayISO() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function blobToDataURL(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("not an image")); };
      img.src = url;
    });
  }

  function canvasToJpeg(canvas, type) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) { blob ? resolve(blob) : reject(new Error("resize failed")); }, type || "image/jpeg", 0.82);
    });
  }

  // Makes a WebP photo where the browser can. Browsers that can't (some older
  // iPhones) make a JPEG instead; it still shows correctly under a .webp name.
  async function canvasToWebp(canvas) {
    const blob = await canvasToJpeg(canvas, "image/webp");
    return blob.type === "image/webp" ? blob : canvasToJpeg(canvas);
  }

  // Shrinks a photo so its longest side is at most maxSize (keeps the shape)
  async function resizeImage(file, maxSize) {
    const img = await loadImage(file);
    const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#FFFFFF"; // transparent PNGs get a white background
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvasToJpeg(canvas);
  }

  // Crops a photo to exactly width x height (from the middle), like "cover".
  // asWebp: save as WebP (for files whose name ends in .webp)
  async function cropImage(file, width, height, asWebp) {
    const img = await loadImage(file);
    const scale = Math.max(width / img.width, height / img.height);
    const sw = width / scale, sh = height / scale;
    const sx = (img.width - sw) / 2, sy = (img.height - sh) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
    return asWebp ? canvasToWebp(canvas) : canvasToJpeg(canvas);
  }

  function imageSrc(path) {
    if (!path) return "";
    return localPreviews[path] || path;
  }


  /* ===================================================================
     TALKING TO GITHUB
     =================================================================== */
  async function github(path, options) {
    options = options || {};
    const response = await fetch(API + "/repos/" + config.repo + path, {
      method: options.method || "GET",
      cache: "no-store",
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + config.token,
        "X-GitHub-Api-Version": "2022-11-28"
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    let data = null;
    try { data = await response.json(); } catch (e) { /* empty reply */ }
    if (!response.ok) {
      const error = new Error((data && data.message) || ("GitHub error " + response.status));
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function explain(error) {
    if (error.isUserError) return error.message;
    if (error.status === 401) return "GitHub didn't accept the access key. It may be mistyped or expired. Disconnect and paste a new one.";
    if (error.status === 403) return "The access key doesn't have permission. It needs \"Contents: Read and write\" for this repository.";
    if (error.status === 404) return "Couldn't find the repository, branch or a website file. Check the repository name and branch under Advanced.";
    if (error.status === 409 || error.status === 422) return "Something else was saved at the same moment. I've loaded the latest version; please try your change again.";
    if (error instanceof TypeError) return "Couldn't reach GitHub. Check your internet connection and try again.";
    return "Something went wrong: " + error.message;
  }

  // Reads a text file from the repository: { text, sha }
  async function getFile(path) {
    const file = await github("/contents/" + path + "?ref=" + encodeURIComponent(config.branch));
    return { text: base64ToText(file.content), sha: file.sha };
  }

  // Saves several files as ONE update (commit).
  // changes: [{ path, text }] for text files, [{ path, blob }] for photos
  async function commitFiles(changes, message) {
    const branch = encodeURIComponent(config.branch);
    const ref = await github("/git/ref/heads/" + branch);
    const parentSha = ref.object.sha;
    const parent = await github("/git/commits/" + parentSha);

    const tree = [];
    for (const change of changes) {
      if (change.blob) {
        const dataUrl = await blobToDataURL(change.blob);
        const blob = await github("/git/blobs", { method: "POST", body: { content: dataUrl.split(",")[1], encoding: "base64" } });
        tree.push({ path: change.path, mode: "100644", type: "blob", sha: blob.sha });
      } else {
        tree.push({ path: change.path, mode: "100644", type: "blob", content: change.text });
      }
    }
    const newTree = await github("/git/trees", { method: "POST", body: { base_tree: parent.tree.sha, tree: tree } });
    const commit = await github("/git/commits", { method: "POST", body: { message: message, tree: newTree.sha, parents: [parentSha] } });
    await github("/git/refs/heads/" + branch, { method: "PATCH", body: { sha: commit.sha } });
  }

  // Runs a save after any earlier saves have finished
  function queueSave(job) {
    savesInProgress++;
    const run = saveChain.then(job).catch(function (error) {
      console.error(error);
      setStatus(explain(error), "error");
      return error;
    }).finally(function () {
      savesInProgress--;
    });
    saveChain = run;
    return run;
  }

  // Saves website files (everything except products):
  // build() reads the latest files and returns the changes to make.
  function saveSite(section, message, build) {
    return queueSave(async function () {
      setStatus("Saving…");
      const changes = await build();
      if (!changes.length) {
        markClean(section);
        setStatus("Nothing has changed, so there was nothing to save.", "ok");
        return;
      }
      await commitFiles(changes, message);
      changes.forEach(function (c) { if (c.settings) settings = c.settings; });
      markClean(section);
      const live = {};
      changes.forEach(function (c) { if (!c.blob) live[c.path] = c.text; });
      if (Object.keys(live).length) {
        expectedLive = live;
        watchLiveSite(true);
      } else {
        setLive("Photos saved. They show on the live site in about a minute.", "ok");
      }
      setStatus("Saved ✓ " + message + ". The live site updates in about a minute.", "ok");
    });
  }

  // Reads settings.json fresh, lets change() edit it, returns the file change
  async function settingsChange(change) {
    const file = await getFile(SETTINGS_PATH);
    let data;
    try { data = JSON.parse(file.text); } catch (e) {
      throw UserError("data/settings.json on GitHub has a typo and can't be read. Fix it on GitHub (or ask for help) before saving here.");
    }
    change(data);
    // "settings" (what the studio shows) is only updated once the save has worked
    return { path: SETTINGS_PATH, text: JSON.stringify(data, null, 2) + "\n", settings: data };
  }

  // Replaces what's between <!-- studio:NAME:start --> and <!-- studio:NAME:end -->
  function replaceRegion(text, name, inner, path) {
    const pattern = new RegExp("(<!-- studio:" + name + ":start -->\\n)[\\s\\S]*?([ \\t]*<!-- studio:" + name + ":end -->)");
    if (!pattern.test(text)) {
      throw UserError("Couldn't find the marked " + name + " area in " + path + ". It may have been edited by hand: the lines \"studio:" + name + ":start\" and \"studio:" + name + ":end\" need to be there.");
    }
    return text.replace(pattern, function (all, start, end) { return start + inner + end; });
  }

  // Replaces several old texts with new ones at once (safe even if two values swap)
  function replaceMany(text, pairs) {
    const tokens = [];
    pairs.forEach(function (pair, i) {
      if (!pair[0] || pair[0] === pair[1]) return;
      const token = "\u0000STUDIO" + i + "\u0000";
      text = text.split(pair[0]).join(token);
      tokens.push([token, pair[1]]);
    });
    tokens.forEach(function (t) { text = text.split(t[0]).join(t[1]); });
    return text;
  }


  /* ===================================================================
     LIVE SITE CHECK
     Nobody can clear the cache on visitors' devices, and it isn't needed:
     the Shop page always asks for the newest products, and pages refresh
     within about 10 minutes. This checks the live site (the same website
     this page is on) until it shows your latest save.
     =================================================================== */
  function setLive(message, state) {
    const el = $("live-status");
    el.textContent = message;
    el.dataset.state = state;
  }

  async function liveMatches() {
    for (const path of Object.keys(expectedLive)) {
      // The ?check= part makes sure we get a fresh copy, not a saved one
      const response = await fetch(path + "?check=" + Date.now(), { cache: "no-store" });
      if (!response.ok) return false;
      if ((await response.text()) !== expectedLive[path]) return false;
    }
    return true;
  }

  function watchLiveSite(afterSave) {
    clearTimeout(liveTimer);
    if (!expectedLive) return;
    const started = Date.now();
    setLive(afterSave ? "Publishing your change… usually about a minute." : "Checking the live site…", "wait");

    async function check() {
      let matches = false;
      try { matches = await liveMatches(); } catch (e) { /* offline or not published yet */ }
      if (matches) {
        setLive("Live ✓ Everyone visiting your site now sees your latest save.", "ok");
        return;
      }
      if (Date.now() - started > 6 * 60 * 1000) {
        setLive("Not live yet. GitHub can be slow sometimes: tap Check live site again in a few minutes, or look at the Actions tab on GitHub.", "slow");
        return;
      }
      setLive("Publishing your change… usually about a minute.", "wait");
      liveTimer = setTimeout(check, 10000);
    }
    liveTimer = setTimeout(check, afterSave ? 15000 : 0);
  }

  $("check-live").addEventListener("click", function () { watchLiveSite(false); });


  /* ===================================================================
     TABS AND UNSAVED CHANGES
     =================================================================== */
  const tabs = document.querySelectorAll(".tab");

  function showTab(name) {
    tabs.forEach(function (t) { t.setAttribute("aria-pressed", String(t.dataset.tab === name)); });
    document.querySelectorAll(".tab-panel").forEach(function (p) { p.hidden = p.dataset.panel !== name; });
    if (name === "seo" && !seoLoaded) loadSEO();
    try { sessionStorage.setItem(STORAGE_KEY + "Tab", name); } catch (e) { /* private mode */ }
  }
  tabs.forEach(function (t) { t.addEventListener("click", function () { showTab(t.dataset.tab); }); });

  function markDirty(section) {
    dirty[section] = true;
    const tab = document.querySelector('.tab[data-tab="' + section + '"]');
    if (tab) tab.classList.add("is-dirty");
  }
  function markClean(section) {
    delete dirty[section];
    const tab = document.querySelector('.tab[data-tab="' + section + '"]');
    if (tab) tab.classList.remove("is-dirty");
  }
  // Typing in a section (other than Products, which saves instantly) marks it unsaved
  document.querySelectorAll(".tab-panel").forEach(function (panel) {
    if (panel.dataset.panel === "products") return;
    panel.addEventListener("input", function () { markDirty(panel.dataset.panel); });
  });

  window.addEventListener("beforeunload", function (event) {
    if (savesInProgress > 0 || Object.keys(dirty).length) { event.preventDefault(); event.returnValue = ""; }
  });

  // One handler for all the "Save …" buttons
  document.querySelectorAll("[data-save]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const section = btn.dataset.save;
      try {
        SAVERS[section]();
      } catch (error) {
        setStatus(explain(error), "error");
      }
    });
  });


  /* ===================================================================
     CATEGORIES (used by Products and Shop setup)
     =================================================================== */
  function categories() {
    return Array.isArray(settings.categories) && settings.categories.length ? settings.categories : DEFAULT_CATEGORIES;
  }

  function categoryLabel(key) {
    const found = categories().filter(function (c) { return c.key === key; })[0];
    return found ? found.label : key;
  }

  // Fills the category drop-downs in the Products section
  function fillCategorySelects() {
    const filter = $("category-filter");
    const current = filter.value || "all";
    filter.innerHTML = '<option value="all">All categories</option>' + categories().map(function (c) {
      return '<option value="' + escapeHTML(c.key) + '">' + escapeHTML(c.label) + "</option>";
    }).join("");
    filter.value = categories().some(function (c) { return c.key === current; }) ? current : "all";

    $("f-category").innerHTML = categories().map(function (c) {
      return '<option value="' + escapeHTML(c.key) + '">' + escapeHTML(c.label) + "</option>";
    }).join("");
  }


  /* ===================================================================
     PRODUCTS (saves data/products.json as soon as something changes)
     =================================================================== */
  async function loadProducts() {
    const file = await github("/contents/" + PRODUCTS_PATH + "?ref=" + encodeURIComponent(config.branch));
    fileSha = file.sha;
    const text = base64ToText(file.content);

    let parsed;
    try {
      parsed = JSON.parse(text);
      expectedLive = {};
      expectedLive[PRODUCTS_PATH] = text;
    } catch (e) {
      // The file on GitHub is broken (e.g. a hand edit with a missing comma).
      if (!confirm("products.json on GitHub has a typo and can't be read. Start a fresh, empty product list? (Your next change replaces the broken file.)")) {
        throw new Error("products.json could not be read");
      }
      parsed = { products: [] };
    }

    fileData = Array.isArray(parsed) ? { products: parsed } : parsed;
    const list = Array.isArray(fileData.products) ? fileData.products : [];
    products = list.map(fixProduct).filter(Boolean);
    renderProducts();
  }

  function saveProducts(message) {
    return queueSave(async function () {
      setStatus("Saving…");
      fileData.products = products.map(function (p) {
        const clean = { name: p.name, brand: p.brand, category: p.category, image: p.image, link: p.link, note: p.note, featured: p.featured };
        if (p.sample) clean.sample = true;
        return clean;
      });
      const text = JSON.stringify(fileData, null, 2) + "\n";
      try {
        const result = await github("/contents/" + PRODUCTS_PATH, {
          method: "PUT",
          body: { message: message, content: textToBase64(text), sha: fileSha, branch: config.branch }
        });
        fileSha = result.content.sha;
      } catch (error) {
        if (error.status === 409 || error.status === 422) {
          try { await loadProducts(); } catch (e) { /* the error below is shown anyway */ }
        }
        throw error;
      }
      expectedLive = {};
      expectedLive[PRODUCTS_PATH] = text;
      watchLiveSite(true);
      setStatus("Saved ✓ " + message + ". The live site updates in about a minute.", "ok");
    });
  }

  async function uploadProductImage(blob, productName) {
    const path = PRODUCT_IMAGE_FOLDER + "/" + (slugify(productName) || "product") + "-" + Date.now().toString(36) + ".jpg";
    const dataUrl = await blobToDataURL(blob);
    await github("/contents/" + path, {
      method: "PUT",
      body: { message: "Add photo for " + productName, content: dataUrl.split(",")[1], branch: config.branch }
    });
    localPreviews[path] = dataUrl;
    return path;
  }

  // Auto-fix: tidy up a product so the Shop page can always show it
  function fixProduct(p) {
    if (!p || typeof p !== "object") return null;
    const fixed = {
      name: String(p.name || "").trim(),
      brand: String(p.brand || "").trim(),
      category: String(p.category || "").toLowerCase().trim(),
      image: String(p.image || "").trim(),
      link: String(p.link || "").trim(),
      note: String(p.note || "").replace(/\s+/g, " ").trim(),
      featured: p.featured === true || p.featured === "true",
      sample: p.sample === true
    };
    const aliases = { lip: "lips", lipstick: "lips", "make-up": "makeup", "make up": "makeup", skin: "skincare", "skin care": "skincare", haircare: "hair", "hair care": "hair" };
    const keys = categories().map(function (c) { return c.key; });
    if (keys.indexOf(fixed.category) === -1 && aliases[fixed.category] && keys.indexOf(aliases[fixed.category]) !== -1) {
      fixed.category = aliases[fixed.category];
    }
    if (fixed.link && !/^https?:\/\//i.test(fixed.link)) fixed.link = "https://" + fixed.link.replace(/^\/+/, "");
    fixed.image = fixed.image.replace(/^\/(?!\/)/, "");
    return fixed;
  }

  function renderProducts() {
    const search = $("search").value.trim().toLowerCase();
    const category = $("category-filter").value || "all";
    const keys = categories().map(function (c) { return c.key; });
    let shown = 0;

    listEl.innerHTML = products.map(function (p, i) {
      const matches = (category === "all" || p.category === category) &&
        (!search || (p.name + " " + p.brand + " " + p.note).toLowerCase().indexOf(search) !== -1);
      if (!matches) return "";
      shown++;
      const name = escapeHTML(p.name);
      const unknown = keys.indexOf(p.category) === -1;
      return (
        '<li class="studio-item">' +
          '<img src="' + escapeHTML(imageSrc(p.image)) + '" alt="" width="72" height="72" loading="lazy">' +
          "<div>" +
            '<div class="studio-meta">' +
              '<span class="chip' + (unknown ? " chip--warn" : "") + '">' + escapeHTML(unknown ? (p.category || "no category") + " (not a shop category)" : categoryLabel(p.category)) + "</span>" +
              (p.featured ? '<span class="chip chip--gold">Favourite</span>' : "") +
              (p.sample ? '<span class="chip chip--warn">Sample</span>' : "") +
            "</div>" +
            "<h3>" + name + "</h3>" +
            (p.brand ? '<p class="field-help">' + escapeHTML(p.brand) + "</p>" : "") +
          "</div>" +
          '<div class="studio-actions">' +
            '<button class="btn btn--outline btn--small icon-btn" type="button" data-action="up" data-index="' + i + '" aria-label="Move ' + name + ' up"' + (i === 0 ? " disabled" : "") + ">↑</button>" +
            '<button class="btn btn--outline btn--small icon-btn" type="button" data-action="down" data-index="' + i + '" aria-label="Move ' + name + ' down"' + (i === products.length - 1 ? " disabled" : "") + ">↓</button>" +
            '<button class="btn btn--primary btn--small" type="button" data-action="edit" data-index="' + i + '">Edit<span class="visually-hidden"> ' + name + "</span></button>" +
            '<button class="btn btn--danger btn--small" type="button" data-action="delete" data-index="' + i + '">Delete<span class="visually-hidden"> ' + name + "</span></button>" +
          "</div>" +
        "</li>"
      );
    }).join("");

    if (products.length === 0) {
      listEl.innerHTML = '<li class="empty">No products yet. Tap <strong>+ Add product</strong> to add your first one.</li>';
    } else if (shown === 0) {
      listEl.innerHTML = '<li class="empty">No products match your search.</li>';
    }

    $("count").textContent = products.length + (products.length === 1 ? " product" : " products") +
      (shown !== products.length ? " (" + shown + " shown)" : "");
    $("sample-box").hidden = !products.some(function (p) { return p.sample; });
  }

  listEl.addEventListener("click", function (event) {
    const btn = event.target.closest("button[data-action]");
    if (!btn) return;
    const i = Number(btn.dataset.index);
    const p = products[i];
    const action = btn.dataset.action;

    if (action === "edit") {
      openEditor(i);
    } else if (action === "delete") {
      if (!confirm('Delete "' + p.name + '" from your shop?')) return;
      products.splice(i, 1);
      renderProducts();
      saveProducts("Remove product: " + p.name);
    } else if (action === "up" || action === "down") {
      const j = action === "up" ? i - 1 : i + 1;
      if (j < 0 || j >= products.length) return;
      products.splice(j, 0, products.splice(i, 1)[0]);
      renderProducts();
      const again = listEl.querySelector('button[data-action="' + action + '"][data-index="' + j + '"]');
      if (again && !again.disabled) again.focus();
      saveProducts("Move " + p.name + " " + action);
    }
  });

  $("search").addEventListener("input", renderProducts);
  $("category-filter").addEventListener("change", renderProducts);

  $("remove-samples").addEventListener("click", function () {
    const count = products.filter(function (p) { return p.sample; }).length;
    if (!confirm("Remove all " + count + " sample products?")) return;
    products = products.filter(function (p) { return !p.sample; });
    renderProducts();
    saveProducts("Remove sample products");
  });

  // ---------- Add / edit pop-up ----------
  function openEditor(index) {
    editingIndex = index;
    pendingImage = null;
    const p = index >= 0 ? products[index] : { name: "", brand: "", category: categories()[0].key, image: "", link: "", note: "", featured: false };
    $("editor-title").textContent = index >= 0 ? "Edit product" : "Add product";
    $("f-name").value = p.name;
    $("f-brand").value = p.brand;
    // A product whose category isn't in the list keeps it as an extra choice
    fillCategorySelects();
    if (!categories().some(function (c) { return c.key === p.category; }) && p.category) {
      $("f-category").insertAdjacentHTML("beforeend", '<option value="' + escapeHTML(p.category) + '">' + escapeHTML(p.category) + " (not a shop category)</option>");
    }
    $("f-category").value = p.category;
    $("f-link").value = p.link;
    $("f-note").value = p.note;
    $("f-image").value = p.image;
    $("f-featured").checked = p.featured;
    $("f-file").value = "";
    $("f-image").placeholder = "assets/images/products/my-photo.jpg";
    $("f-preview").src = imageSrc(p.image);
    $("form-error").textContent = "";
    $("save-btn").disabled = false;
    editor.showModal();
    $("f-name").focus();
  }

  function closeEditor() { editor.close(); }

  $("add-btn").addEventListener("click", function () { openEditor(-1); });
  editor.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", closeEditor); });
  editor.addEventListener("click", function (event) { if (event.target === editor) closeEditor(); });

  $("f-image").addEventListener("input", function () {
    pendingImage = null; // typing an address replaces a picked photo
    $("f-image").placeholder = "assets/images/products/my-photo.jpg";
    $("f-preview").src = imageSrc($("f-image").value.trim());
  });

  $("f-file").addEventListener("change", async function () {
    const file = this.files && this.files[0];
    if (!file) return;
    try {
      pendingImage = await resizeImage(file, 800);
      $("f-preview").src = await blobToDataURL(pendingImage);
      $("f-image").value = "";
      $("f-image").placeholder = "New photo picked: it uploads when you save";
    } catch (e) {
      $("form-error").textContent = "That file couldn't be opened as a photo. Try a JPG or PNG.";
    }
  });

  $("product-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    const errorEl = $("form-error");
    errorEl.textContent = "";

    const draft = fixProduct({
      name: $("f-name").value,
      brand: $("f-brand").value,
      category: $("f-category").value,
      image: pendingImage ? "" : $("f-image").value,
      link: $("f-link").value,
      note: $("f-note").value,
      featured: $("f-featured").checked,
      sample: editingIndex >= 0 ? products[editingIndex].sample : false
    });

    if (!draft.name) { errorEl.textContent = "Please add the product name."; $("f-name").focus(); return; }
    if (!isWebLink(draft.link)) { errorEl.textContent = "Please paste a full affiliate link, e.g. https://amzn.to/abc123"; $("f-link").focus(); return; }

    $("save-btn").disabled = true;

    if (pendingImage) {
      try {
        setStatus("Uploading photo…");
        draft.image = await uploadProductImage(pendingImage, draft.name);
      } catch (error) {
        console.error(error);
        $("save-btn").disabled = false;
        errorEl.textContent = explain(error);
        setStatus("");
        return;
      }
    }

    if (editingIndex >= 0) {
      if (products[editingIndex].sample && !/^sample/i.test(draft.name)) draft.sample = false;
      products[editingIndex] = draft;
    } else {
      products.unshift(draft); // new products go to the top
    }

    closeEditor();
    renderProducts();
    saveProducts((editingIndex >= 0 ? "Update product: " : "Add product: ") + draft.name);
  });


  /* ===================================================================
     IMPORT PRODUCTS FROM A CSV FILE
     A CSV is a spreadsheet saved as plain text (Excel, Numbers and Google
     Sheets can all save one). Rows are checked and shown first; nothing is
     saved until "Import" is pressed. Duplicates are skipped.
     =================================================================== */
  const CSV_COLUMNS = {
    name: ["name", "product", "productname", "title"],
    brand: ["brand", "brandname"],
    category: ["category", "categories", "type"],
    link: ["link", "affiliatelink", "url", "productlink", "amazonlink", "affiliateurl"],
    image: ["image", "imageurl", "imagelink", "photo", "photourl", "picture", "img"],
    note: ["note", "shortnote", "notes", "description", "why"],
    featured: ["featured", "favourite", "favorite", "fav"]
  };
  const NOTE_MAX = 300;
  let importRows = [];

  // Reads CSV text into rows of cells. Handles quotes, commas and line breaks
  // inside quotes, and Excel's semicolon or tab versions.
  function parseCSV(text) {
    text = String(text).replace(/^\uFEFF/, "");
    const firstLine = text.split(/\r?\n/)[0] || "";
    const count = function (ch) { return firstLine.split(ch).length - 1; };
    const sep = count("\t") > count(",") && count("\t") > count(";") ? "\t" : (count(";") > count(",") ? ";" : ",");
    const rows = []; let row = []; let cell = ""; let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"' && cell === "") quoted = true;
      else if (ch === sep) { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += ch;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  // Keys used to spot duplicates
  function linkKey(link) {
    try {
      const url = new URL(link);
      const host = url.hostname.toLowerCase().replace(/^www\./, "");
      // Amazon: the same product (ASIN) is a duplicate whatever the rest of the link says
      const asin = url.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/asin|o\/asin)\/([A-Z0-9]{10})(?:[/?]|$)/i);
      if (/(^|\.)amazon\./.test(host) && asin) return "asin:" + asin[1].toUpperCase();
      const params = [];
      url.searchParams.forEach(function (v, k) { if (!/^utm_|^ref$|^ref_$/i.test(k)) params.push(k + "=" + v); });
      return host + url.pathname.replace(/\/+$/, "") + (params.length ? "?" + params.sort().join("&") : "");
    } catch (e) {
      return String(link).toLowerCase().trim();
    }
  }
  function nameKey(p) {
    return (p.brand + " " + p.name).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "");
  }

  // Matches a category typed in the CSV to a shop category (by key or label)
  function matchCategory(value) {
    const v = String(value || "").trim();
    if (!v) return "";
    const fixed = fixProduct({ category: v }).category;
    const cats = categories();
    const hit = cats.filter(function (c) {
      return c.key === fixed || c.label.toLowerCase() === v.toLowerCase() || c.key === slugify(v);
    })[0];
    return hit ? hit.key : null;
  }

  function isTrue(value) {
    return /^(y|yes|true|1|x|✓|✔|featured|favou?rite)$/i.test(String(value || "").trim());
  }

  function checkImport(text) {
    const rows = parseCSV(text).filter(function (r) { return r.some(function (c) { return c.trim() !== ""; }); });
    if (rows.length < 2) throw UserError("That file has no products in it. The first row should be the column names (name, brand, category, link…), then one product per row.");

    const header = rows[0].map(function (h) { return h.toLowerCase().replace(/[^a-z]/g, ""); });
    const col = {};
    Object.keys(CSV_COLUMNS).forEach(function (field) {
      const i = header.findIndex(function (h) { return CSV_COLUMNS[field].indexOf(h) !== -1; });
      if (i !== -1) col[field] = i;
    });
    if (col.name === undefined || col.link === undefined) {
      throw UserError('The CSV needs at least a "name" column and a "link" column in its first row. Tap "Download a CSV template" to see the layout.');
    }

    // Everything already in the shop counts for duplicates
    const seenLinks = {}; const seenNames = {};
    products.forEach(function (p) {
      if (p.link) seenLinks[linkKey(p.link)] = "shop";
      if (p.name) seenNames[nameKey(p)] = "shop";
    });
    const labels = categories().map(function (c) { return c.label; }).join(", ");

    return rows.slice(1).map(function (cells, i) {
      const get = function (field) { return col[field] === undefined ? "" : String(cells[col[field]] || "").trim(); };
      const rowNo = i + 2; // row number as the spreadsheet shows it
      const raw = { name: get("name"), brand: get("brand"), category: get("category"), link: get("link"), image: get("image"), note: get("note"), featured: isTrue(get("featured")) };
      const p = fixProduct(raw);
      const result = { row: rowNo, product: p, status: "new", reason: "" };
      const notes = [];

      if (!p.name) { result.status = "problem"; result.reason = "No product name."; return result; }
      if (!isWebLink(p.link)) { result.status = "problem"; result.reason = raw.link ? "The link isn't a full web address." : "No link."; return result; }
      const cat = raw.category ? matchCategory(raw.category) : null;
      if (cat === null) {
        result.status = "problem";
        result.reason = raw.category
          ? '"' + raw.category + '" isn\'t one of your shop categories (' + labels + "). Fix it in the file, or add it in Shop setup first."
          : "No category. Use one of: " + labels + ".";
        return result;
      }
      p.category = cat;
      if (p.image && !isWebLink(p.image) && !/^assets\/images\/[\w./-]+\.(jpe?g|png|webp|gif|avif)$/i.test(p.image)) {
        notes.push("image address not recognised, so it was left out");
        p.image = "";
      }
      if (p.note.length > NOTE_MAX) { p.note = p.note.slice(0, NOTE_MAX - 1).replace(/\s+\S*$/, "") + "…"; notes.push("note shortened to " + NOTE_MAX + " characters"); }

      const lk = linkKey(p.link); const nk = nameKey(p);
      const dupe = seenLinks[lk] || seenNames[nk];
      if (dupe) {
        result.status = "duplicate";
        result.reason = dupe === "shop" ? "Already in your shop." : "Repeats row " + dupe + " of this file.";
        return result;
      }
      seenLinks[lk] = rowNo; seenNames[nk] = rowNo;
      result.reason = notes.length ? "Imported, but " + notes.join(" and ") + "." : "";
      return result;
    });
  }

  function renderImport() {
    const count = function (s) { return importRows.filter(function (r) { return r.status === s; }).length; };
    const fresh = count("new"), dupes = count("duplicate"), bad = count("problem");
    const plural = function (n, one, many) { return n + " " + (n === 1 ? one : many); };
    $("import-summary").innerHTML =
      "<strong>" + plural(fresh, "new product", "new products") + "</strong> to import" +
      (dupes ? " · " + plural(dupes, "duplicate", "duplicates") + " skipped" : "") +
      (bad ? " · " + plural(bad, "row has", "rows have") + " a problem and will be skipped" : "") + ".";
    const chip = { new: '<span class="chip chip--ok">New</span>', duplicate: '<span class="chip chip--skip">Duplicate</span>', problem: '<span class="chip chip--warn">Problem</span>' };
    $("import-list").innerHTML = importRows.map(function (r) {
      const p = r.product;
      return "<li>" + chip[r.status] +
        "<strong>" + escapeHTML(p.name || "(no name)") + (p.brand ? " · " + escapeHTML(p.brand) : "") + "</strong>" +
        '<p class="field-help">Row ' + r.row + (r.status === "new" ? " · " + escapeHTML(categoryLabel(p.category)) + (p.featured ? " · Favourite" : "") : "") +
        (r.reason ? " · " + escapeHTML(r.reason) : "") + "</p></li>";
    }).join("");
    $("import-confirm").textContent = fresh ? "Import " + plural(fresh, "product", "products") : "Nothing new to import";
    $("import-confirm").disabled = !fresh;
    $("import-box").hidden = false;
  }

  function closeImport() {
    importRows = [];
    $("import-box").hidden = true;
    $("import-file").value = "";
  }

  $("import-btn").addEventListener("click", function () { $("import-file").click(); });

  $("import-file").addEventListener("change", async function () {
    const file = this.files && this.files[0];
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw UserError("That file is too big for a product list. Save it as CSV (not Excel .xlsx) and try again.");
      if (/\.(xlsx?|numbers|ods)$/i.test(file.name)) throw UserError("That's a spreadsheet file, not a CSV. In your spreadsheet app choose File → Save as / Download → CSV, then import that file.");
      importRows = checkImport(await file.text());
      renderImport();
      $("import-box").scrollIntoView({ behavior: "smooth", block: "nearest" });
      setStatus("");
    } catch (error) {
      closeImport();
      setStatus(error.isUserError ? error.message : "That file couldn't be read as a CSV.", "error");
    }
  });

  $("import-confirm").addEventListener("click", function () {
    const fresh = importRows.filter(function (r) { return r.status === "new"; }).map(function (r) { return r.product; });
    if (!fresh.length) return;
    // Check again against the current list, in case something changed meanwhile
    const links = {}; const names = {};
    products.forEach(function (p) { links[linkKey(p.link)] = 1; names[nameKey(p)] = 1; });
    const toAdd = fresh.filter(function (p) { return !links[linkKey(p.link)] && !names[nameKey(p)]; });
    products = toAdd.concat(products); // imported products go to the top, in the file's order
    closeImport();
    renderProducts();
    saveProducts("Import " + toAdd.length + (toAdd.length === 1 ? " product" : " products") + " from CSV");
  });
  $("import-cancel").addEventListener("click", closeImport);

  // A ready-made CSV with the right columns and one example row
  $("import-template").addEventListener("click", function () {
    const cat = categories()[0];
    const quote = function (v) { return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const lines = [
      ["name", "brand", "category", "link", "image", "note", "featured"],
      ["Velvet Matte Lip Liner", "Example Brand", cat ? cat.label : "Lips", "https://www.amazon.ca/dp/B000000000?tag=ishleenkaur0f-20", "https://example.com/photo.jpg", "My everyday liner, creamy and long-lasting.", "yes"]
    ];
    const csv = "\uFEFF" + lines.map(function (l) { return l.map(quote).join(","); }).join("\r\n") + "\r\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "products-template.csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });


  /* ===================================================================
     REUSABLE ROW LISTS (brands, storefronts, categories, videos)
     =================================================================== */
  // Adds ↑ ↓ Remove buttons that work for any list of .edit-row items
  function rowTools(label) {
    return '<div class="row-tools">' +
      '<button class="btn btn--outline btn--small icon-btn" type="button" data-row="up" aria-label="Move ' + escapeHTML(label) + ' up">↑</button>' +
      '<button class="btn btn--outline btn--small icon-btn" type="button" data-row="down" aria-label="Move ' + escapeHTML(label) + ' down">↓</button>' +
      '<button class="btn btn--danger btn--small" type="button" data-row="remove">Remove<span class="visually-hidden"> ' + escapeHTML(label) + "</span></button>" +
      "</div>";
  }

  function handleRowTools(list, section, beforeRemove) {
    list.addEventListener("click", function (event) {
      const btn = event.target.closest("button[data-row]");
      if (!btn) return;
      const row = btn.closest(".edit-row");
      const action = btn.dataset.row;
      if (action === "remove") {
        if (beforeRemove && beforeRemove(row) === false) return;
        row.remove();
      } else if (action === "up" && row.previousElementSibling) {
        row.parentNode.insertBefore(row, row.previousElementSibling);
        btn.focus();
      } else if (action === "down" && row.nextElementSibling) {
        row.parentNode.insertBefore(row.nextElementSibling, row);
        btn.focus();
      }
      markDirty(section);
    });
  }

  function rowValue(row, name) {
    const el = row.querySelector('[data-field="' + name + '"]');
    return el ? el.value.trim() : "";
  }

  let rowCounter = 0;
  function newId() { return "r" + (++rowCounter); }


  /* ===================================================================
     STATS & BRANDS
     =================================================================== */
  function renderStats() {
    const stats = settings.stats || { platforms: [] };
    $("stats-fields").innerHTML = (stats.platforms || []).map(function (p, i) {
      const id = "stat-" + i;
      return '<div class="stat-block" data-index="' + i + '">' +
        "<h3>" + escapeHTML(p.platform) + "</h3>" +
        '<div class="stat-inputs">' +
          '<div class="field-row"><label for="' + id + '-f">Followers</label><input class="input input--box" id="' + id + '-f" data-field="followers" type="text" value="' + escapeHTML(p.followers) + '"></div>' +
          '<div class="field-row"><label for="' + id + '-v">Views</label><input class="input input--box" id="' + id + '-v" data-field="views" type="text" value="' + escapeHTML(p.views) + '"></div>' +
        "</div>" +
        '<div class="field-row"><label for="' + id + '-l">Label under views</label><input class="input input--box" id="' + id + '-l" data-field="viewsLabel" type="text" value="' + escapeHTML(p.viewsLabel || "Views") + '"></div>' +
      "</div>";
    }).join("");
    $("stats-date").value = stats.lastUpdated || todayISO();

    $("brand-rows").innerHTML = "";
    (settings.brandsFeatured || []).forEach(addBrandRow);
  }

  // Editing a number sets "Last updated" to today
  $("stats-fields").addEventListener("input", function () { $("stats-date").value = todayISO(); });

  function addBrandRow(name) {
    const id = newId();
    $("brand-rows").insertAdjacentHTML("beforeend",
      '<li class="edit-row"><div class="row-inline">' +
        '<div><label class="visually-hidden" for="' + id + '">Brand name</label>' +
        '<input class="input input--box" id="' + id + '" data-field="name" type="text" maxlength="60" placeholder="Brand name" value="' + escapeHTML(name || "") + '"></div>' +
        rowTools(name || "brand") +
      "</div></li>");
  }
  $("add-brand").addEventListener("click", function () {
    addBrandRow("");
    markDirty("stats");
    $("brand-rows").lastElementChild.querySelector("input").focus();
  });
  handleRowTools($("brand-rows"), "stats");


  /* ===================================================================
     VIDEOS (Home page "Latest videos")
     =================================================================== */
  function renderVideos() {
    videoDrafts = (settings.videos || []).map(function (v) {
      return { id: newId(), title: v.title || "", label: v.label || "", url: v.url || "", image: v.image || "", newImage: null };
    });
    drawVideoRows();
  }

  function readVideoRows() {
    const byId = {};
    videoDrafts.forEach(function (v) { byId[v.id] = v; });
    videoDrafts = Array.prototype.map.call($("video-rows").children, function (row) {
      const v = byId[row.dataset.id];
      v.title = rowValue(row, "title");
      v.label = rowValue(row, "label");
      v.url = rowValue(row, "url");
      return v;
    });
  }

  function drawVideoRows() {
    $("video-rows").innerHTML = videoDrafts.map(function (v, i) {
      const id = v.id;
      return '<li class="edit-row" data-id="' + id + '"><div class="video-row">' +
        '<div><img src="' + escapeHTML(v.newImagePreview || imageSrc(v.image)) + '" alt="" width="74" height="132">' +
          '<span class="btn btn--outline btn--small upload-btn" style="margin-top:0.4rem;padding:0.4rem 0.6rem;font-size:0.75rem;">Photo' +
          '<input type="file" accept="image/*" data-video-photo="' + id + '" aria-label="Choose a thumbnail for video ' + (i + 1) + '"></span></div>' +
        "<div>" +
          '<div class="field-row"><label for="' + id + '-t">Title</label><input class="input input--box" id="' + id + '-t" data-field="title" type="text" maxlength="90" value="' + escapeHTML(v.title) + '"></div>' +
          '<div class="field-row"><label for="' + id + '-l">Small label</label><input class="input input--box" id="' + id + '-l" data-field="label" type="text" maxlength="30" placeholder="Lip combo" value="' + escapeHTML(v.label) + '"></div>' +
          '<div class="field-row"><label for="' + id + '-u">Video link</label><input class="input input--box" id="' + id + '-u" data-field="url" type="url" spellcheck="false" placeholder="https://www.youtube.com/shorts/…" value="' + escapeHTML(v.url) + '"></div>' +
          rowTools("video " + (i + 1)) +
        "</div>" +
      "</div></li>";
    }).join("");
    $("add-video").disabled = videoDrafts.length >= MAX_VIDEOS;
  }

  $("add-video").addEventListener("click", function () {
    readVideoRows();
    if (videoDrafts.length >= MAX_VIDEOS) return;
    videoDrafts.push({ id: newId(), title: "", label: "", url: (settings.social && settings.social.youtube) || "", image: "", newImage: null });
    drawVideoRows();
    markDirty("videos");
    $("video-rows").lastElementChild.querySelector('[data-field="title"]').focus();
  });

  handleRowTools($("video-rows"), "videos", function () {
    if ($("video-rows").children.length <= 1) {
      alert("Keep at least one video. You can change its title and link instead.");
      return false;
    }
  });
  // After moving or removing a row, keep videoDrafts in the same order
  $("video-rows").addEventListener("click", function (e) {
    if (e.target.closest("button[data-row]")) { readVideoRows(); $("add-video").disabled = videoDrafts.length >= MAX_VIDEOS; }
  });

  $("video-rows").addEventListener("change", async function (event) {
    const input = event.target.closest("input[data-video-photo]");
    if (!input || !input.files[0]) return;
    readVideoRows();
    const v = videoDrafts.filter(function (d) { return d.id === input.dataset.videoPhoto; })[0];
    try {
      v.newImage = await cropImage(input.files[0], 540, 960);
      v.newImagePreview = await blobToDataURL(v.newImage);
      drawVideoRows();
      markDirty("videos");
    } catch (e) {
      setStatus("That file couldn't be opened as a photo. Try a JPG or PNG.", "error");
    }
  });

  function videoCardHTML(v) {
    return (
      '          <a class="card video-card" href="' + escapeHTML(v.url) + '" target="_blank" rel="noopener">\n' +
      '            <div class="video-thumb">\n' +
      '              <img src="' + escapeHTML(v.image) + '" width="540" height="960" loading="lazy" alt="">\n' +
      '              <svg class="play" aria-hidden="true"><use href="assets/images/icons.svg#play"></use></svg>\n' +
      "            </div>\n" +
      '            <div class="card-body">\n' +
      (v.label ? '              <p class="video-meta">' + escapeHTML(v.label) + "</p>\n" : "") +
      "              <h3>" + escapeHTML(v.title) + "</h3>\n" +
      '              <span class="visually-hidden">(opens in a new tab)</span>\n' +
      "            </div>\n" +
      "          </a>\n\n"
    );
  }


  /* ===================================================================
     SHOP SETUP: categories and storefronts
     =================================================================== */
  function renderShopSetup() {
    $("category-rows").innerHTML = "";
    categories().forEach(function (c) { addCategoryRow(c); });
    $("storefront-rows").innerHTML = "";
    (settings.storefronts || []).forEach(addStorefrontRow);
  }

  function addCategoryRow(c) {
    const id = newId();
    const key = c ? c.key : "";
    $("category-rows").insertAdjacentHTML("beforeend",
      '<li class="edit-row" data-key="' + escapeHTML(key) + '"><div class="row-inline">' +
        '<div><label class="visually-hidden" for="' + id + '">Category name</label>' +
        '<input class="input input--box" id="' + id + '" data-field="label" type="text" maxlength="30" placeholder="New category" value="' + escapeHTML(c ? c.label : "") + '">' +
        '<p class="field-help" style="margin-top:0.3rem;">' + (key ? "Link: /shop#" + escapeHTML(key) : "New: the link is made when you save") + "</p></div>" +
        rowTools(c ? c.label : "new category") +
      "</div></li>");
  }

  function addStorefrontRow(store) {
    const id = newId();
    $("storefront-rows").insertAdjacentHTML("beforeend",
      '<li class="edit-row">' +
        '<div class="field-row"><label for="' + id + '-l">Button name</label><input class="input input--box" id="' + id + '-l" data-field="label" type="text" maxlength="40" placeholder="Amazon storefront" value="' + escapeHTML(store ? store.label : "") + '"></div>' +
        '<div class="field-row"><label for="' + id + '-u">Link (leave empty for "coming soon")</label><input class="input input--box" id="' + id + '-u" data-field="url" type="url" spellcheck="false" placeholder="https://www.amazon.ca/shop/…" value="' + escapeHTML(store ? store.url : "") + '"></div>' +
        rowTools(store ? store.label : "storefront") +
      "</li>");
  }

  $("add-category").addEventListener("click", function () {
    addCategoryRow(null);
    markDirty("shop");
    $("category-rows").lastElementChild.querySelector("input").focus();
  });
  $("add-storefront").addEventListener("click", function () {
    addStorefrontRow(null);
    markDirty("shop");
    $("storefront-rows").lastElementChild.querySelector("input").focus();
  });

  handleRowTools($("category-rows"), "shop", function (row) {
    const key = row.dataset.key;
    const used = products.filter(function (p) { return p.category === key; }).length;
    if (key && used) {
      alert(used + (used === 1 ? " product uses" : " products use") + " this category. Move " + (used === 1 ? "it" : "them") + " to another category first (Products → Edit).");
      return false;
    }
    if ($("category-rows").children.length <= 1) {
      alert("Keep at least one category.");
      return false;
    }
  });
  handleRowTools($("storefront-rows"), "shop");


  /* ===================================================================
     PHOTOS
     =================================================================== */
  function renderPhotos() {
    photoDrafts = {};
    const stamp = Date.now();
    $("photo-cards").innerHTML = SITE_PHOTOS.map(function (ph, i) {
      return '<div class="photo-card" data-path="' + ph.path + '">' +
        '<img src="' + (localPreviews[ph.path] || ph.path + "?v=" + stamp) + '" alt="" width="96" height="96">' +
        "<div><h3>" + escapeHTML(ph.name) + "</h3>" +
          '<p class="field-help">' + escapeHTML(ph.where) + " · " + ph.w + " × " + ph.h + " px</p>" +
          '<span class="btn btn--outline btn--small upload-btn" style="margin-top:0.5rem;">Choose photo' +
          '<input type="file" accept="image/*" data-photo="' + i + '" aria-label="Choose a new ' + escapeHTML(ph.name) + '"></span>' +
        "</div></div>";
    }).join("");
  }

  $("photo-cards").addEventListener("change", async function (event) {
    const input = event.target.closest("input[data-photo]");
    if (!input || !input.files[0]) return;
    const ph = SITE_PHOTOS[Number(input.dataset.photo)];
    try {
      const blob = await cropImage(input.files[0], ph.w, ph.h, /\.webp$/.test(ph.path));
      photoDrafts[ph.path] = blob;
      const card = input.closest(".photo-card");
      card.querySelector("img").src = await blobToDataURL(blob);
      card.classList.add("is-changed");
      markDirty("photos");
    } catch (e) {
      setStatus("That file couldn't be opened as a photo. Try a JPG or PNG.", "error");
    }
  });


  /* ===================================================================
     ABOUT STORY
     =================================================================== */
  function renderStory() {
    const st = settings.story || {};
    $("story-heading").value = st.heading || "How it all started";
    $("story-text").value = (st.paragraphs || []).join("\n\n");
  }

  // Splits the text box into paragraphs at empty lines
  function readStory() {
    return {
      heading: $("story-heading").value.trim(),
      paragraphs: $("story-text").value.split(/\n\s*\n/)
        .map(function (p) { return p.replace(/\s+/g, " ").trim(); })
        .filter(Boolean)
    };
  }

  function storyHTML(st) {
    return '          <h2 id="story-heading">' + escapeHTML(st.heading) + "</h2>\n" +
      st.paragraphs.map(function (p) { return "          <p>" + escapeHTML(p) + "</p>\n"; }).join("");
  }


  /* ===================================================================
     ANNOUNCEMENT BAR
     =================================================================== */
  function renderAnnouncement() {
    const a = settings.announcement || {};
    $("ann-enabled").checked = a.enabled === true;
    $("ann-text").value = a.text || "";
    $("ann-link-text").value = a.linkText || "";
    $("ann-link-url").value = a.linkUrl || "";
    previewAnnouncement();
  }

  function readAnnouncement() {
    return {
      enabled: $("ann-enabled").checked,
      text: $("ann-text").value.trim(),
      linkText: $("ann-link-text").value.trim(),
      linkUrl: $("ann-link-url").value.trim()
    };
  }

  function announcementLink(url, is404) {
    if (/^(https?:|mailto:|#)/i.test(url)) return url;
    url = url.replace(/\.html$/, "");
    return is404 ? "/" + url.replace(/^\/+/, "") : url.replace(/^\/+/, "");
  }

  function announcementHTML(a, is404) {
    if (!a.enabled || !a.text) return "";
    let link = "";
    if (a.linkText && a.linkUrl) {
      const external = /^https?:/i.test(a.linkUrl);
      link = ' <a href="' + escapeHTML(announcementLink(a.linkUrl, is404)) + '"' + (external ? ' target="_blank" rel="noopener"' : "") + ">" + escapeHTML(a.linkText) + "</a>";
    }
    return '  <div class="announcement" role="region" aria-label="Announcement">\n' +
           '    <div class="container"><p>' + escapeHTML(a.text) + link + "</p></div>\n" +
           "  </div>\n";
  }

  function previewAnnouncement() {
    const a = readAnnouncement();
    const box = $("ann-preview");
    box.style.opacity = a.enabled ? "1" : "0.45";
    box.querySelector("p").innerHTML = escapeHTML(a.text || "Your message") +
      (a.linkText ? ' <a href="#" onclick="return false;">' + escapeHTML(a.linkText) + "</a>" : "") +
      (a.enabled ? "" : " (switched off)");
  }
  ["ann-enabled", "ann-text", "ann-link-text", "ann-link-url"].forEach(function (id) {
    $(id).addEventListener("input", previewAnnouncement);
    $(id).addEventListener("change", previewAnnouncement);
  });


  /* ===================================================================
     CONTACT, SOCIAL & SIGN-UP
     =================================================================== */
  function defaultContact() {
    return {
      contact: Object.assign({ collabs: "collabs@ishleenkaur.com", pr: "pr@ishleenkaur.com" }, settings.contact || {}),
      social: Object.assign({
        handle: "@obsessedwithishleen",
        instagram: "https://www.instagram.com/obsessedwithishleen",
        tiktok: "https://www.tiktok.com/@obsessedwithishleen",
        youtube: "https://www.youtube.com/@obsessedwithishleen"
      }, settings.social || {}),
      signup: Object.assign({ action: "", emailField: "email", service: "none" }, settings.signup || {})
    };
  }

  function renderContact() {
    const d = defaultContact();
    $("c-collabs").value = d.contact.collabs;
    $("c-pr").value = d.contact.pr;
    $("c-handle").value = d.social.handle;
    $("c-instagram").value = d.social.instagram;
    $("c-tiktok").value = d.social.tiktok;
    $("c-youtube").value = d.social.youtube;
    $("c-service").value = d.signup.action ? (d.signup.service && d.signup.service !== "none" ? d.signup.service : "other") : "none";
    $("c-action").value = d.signup.action;
    $("c-field").value = d.signup.emailField || "email";
    $("signup-fields").hidden = $("c-service").value === "none";
  }

  $("c-service").addEventListener("change", function () {
    const service = this.value;
    $("signup-fields").hidden = service === "none";
    if (SIGNUP_FIELD_NAMES[service]) $("c-field").value = SIGNUP_FIELD_NAMES[service];
  });


  /* ===================================================================
     SEARCH & SHARING (page titles and descriptions)
     =================================================================== */
  function readHead(text) {
    const title = (text.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "";
    const desc = (text.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "";
    return { title: decodeHTML(title), description: decodeHTML(desc) };
  }

  async function loadSEO() {
    seoLoaded = true;
    try {
      const files = await Promise.all(SEO_PAGES.map(function (pg) { return getFile(pg.path); }));
      $("seo-rows").innerHTML = SEO_PAGES.map(function (pg, i) {
        const head = readHead(files[i].text);
        const id = "seo-" + i;
        return '<div class="panel seo-page" data-path="' + pg.path + '">' +
          '<h2 class="panel-title">' + escapeHTML(pg.name) + "</h2>" +
          '<div class="field-row"><label for="' + id + '-t">Title</label>' +
            '<input class="input input--box" id="' + id + '-t" data-field="title" data-limit="60" type="text" value="' + escapeHTML(head.title) + '">' +
            '<p class="counter"></p></div>' +
          '<div class="field-row"><label for="' + id + '-d">Description</label>' +
            '<textarea class="input input--box" id="' + id + '-d" data-field="description" data-limit="155">' + escapeHTML(head.description) + "</textarea>" +
            '<p class="counter"></p></div>' +
        "</div>";
      }).join("");
      $("seo-rows").querySelectorAll("[data-limit]").forEach(updateCounter);
    } catch (error) {
      seoLoaded = false;
      $("seo-rows").innerHTML = '<p class="field-help">' + escapeHTML(explain(error)) + "</p>";
    }
  }

  function updateCounter(input) {
    const counter = input.parentNode.querySelector(".counter");
    const limit = Number(input.dataset.limit);
    const length = input.value.length;
    counter.textContent = length + " / " + limit + (length > limit ? ": a bit long, it may be cut off in Google" : "");
    counter.classList.toggle("is-long", length > limit);
  }
  $("seo-rows").addEventListener("input", function (e) { if (e.target.dataset.limit) updateCounter(e.target); });

  function writeHead(text, title, description) {
    const t = escapeHTML(title), d = escapeHTML(description);
    function setMeta(src, attr, name, value) {
      const pattern = new RegExp("(<meta " + attr + '="' + escapeRegExp(name) + '" content=")[^"]*(")');
      return src.replace(pattern, function (all, a, b) { return a + value + b; });
    }
    text = text.replace(/<title>[\s\S]*?<\/title>/, function () { return "<title>" + t + "</title>"; });
    text = setMeta(text, "name", "description", d);
    text = setMeta(text, "property", "og:title", t);
    text = setMeta(text, "name", "twitter:title", t);
    text = setMeta(text, "property", "og:description", d);
    text = setMeta(text, "name", "twitter:description", d);
    return text;
  }


  /* ===================================================================
     SAVING EACH SECTION
     Each one checks what you typed first, then reads the latest files from
     GitHub, makes the change and saves everything as one update.
     =================================================================== */
  const SAVERS = {
    stats: function () {
      const platforms = Array.prototype.map.call($("stats-fields").children, function (block) {
        return {
          followers: rowValue(block, "followers"),
          views: rowValue(block, "views"),
          viewsLabel: rowValue(block, "viewsLabel") || "Views"
        };
      });
      const brands = Array.prototype.map.call($("brand-rows").children, function (row) { return rowValue(row, "name"); })
        .filter(Boolean);
      const date = $("stats-date").value || todayISO();

      saveSite("stats", "Update stats and brands", async function () {
        return [await settingsChange(function (data) {
          data.stats = data.stats || { platforms: [] };
          data.stats.lastUpdated = date;
          platforms.forEach(function (p, i) {
            if (data.stats.platforms[i]) Object.assign(data.stats.platforms[i], p);
          });
          data.brandsFeatured = brands;
        })];
      });
    },

    videos: function () {
      readVideoRows();
      videoDrafts.forEach(function (v, i) {
        if (!v.title) throw UserError("Video " + (i + 1) + " needs a title.");
        if (!isWebLink(v.url)) throw UserError("Video " + (i + 1) + " needs a full link starting with https://");
        if (!v.image && !v.newImage) throw UserError("Video " + (i + 1) + " needs a thumbnail photo.");
      });
      if (!videoDrafts.length) throw UserError("Add at least one video.");

      saveSite("videos", "Update latest videos", async function () {
        const changes = [];
        videoDrafts.forEach(function (v) {
          if (v.newImage) {
            v.image = VIDEO_IMAGE_FOLDER + "/" + (slugify(v.title) || "video") + "-" + Date.now().toString(36) + v.id + ".jpg";
            localPreviews[v.image] = v.newImagePreview;
            changes.push({ path: v.image, blob: v.newImage });
            v.newImage = null;
          }
        });
        const list = videoDrafts.map(function (v) { return { title: v.title, label: v.label, url: v.url, image: v.image }; });
        const index = await getFile("index.html");
        changes.push({ path: "index.html", text: replaceRegion(index.text, "videos", list.map(videoCardHTML).join(""), "index.html") });
        changes.push(await settingsChange(function (data) { data.videos = list; }));
        return changes;
      });
    },

    shop: function () {
      const used = {};
      const cats = Array.prototype.map.call($("category-rows").children, function (row) {
        const label = rowValue(row, "label");
        if (!label) throw UserError("Every category needs a name.");
        let key = row.dataset.key;
        if (!key) {
          // New category: make a short link word from the name, e.g. "Body care" -> "body-care"
          const base = slugify(label) || "category";
          key = base;
          let n = 2;
          while (used[key] || key === "all" || categories().some(function (c) { return c.key === key; })) key = base + "-" + (n++);
        }
        used[key] = true;
        return { key: key, label: label };
      });
      if (!cats.length) throw UserError("Keep at least one category.");
      const stores = Array.prototype.map.call($("storefront-rows").children, function (row) {
        const label = rowValue(row, "label");
        const url = rowValue(row, "url");
        if (!label) throw UserError("Every storefront button needs a name.");
        if (url && !isWebLink(url)) throw UserError('The link for "' + label + '" should start with https://');
        return { label: label, url: url };
      });

      saveSite("shop", "Update shop categories and storefronts", async function () {
        const shop = await getFile("shop.html");
        const buttons = cats.map(function (c) {
          return '          <button class="filter-btn" type="button" data-category="' + escapeHTML(c.key) + '" aria-pressed="false">' + escapeHTML(c.label) + "</button>\n";
        }).join("");
        return [
          { path: "shop.html", text: replaceRegion(shop.text, "categories", buttons, "shop.html") },
          await settingsChange(function (data) { data.categories = cats; data.storefronts = stores; })
        ];
      }).then(function (error) {
        if (error) return; // keep what was typed so it can be saved again
        renderShopSetup();
        fillCategorySelects();
        renderProducts();
      });
    },

    photos: function () {
      const paths = Object.keys(photoDrafts);
      if (!paths.length) throw UserError("Choose a new photo first.");
      saveSite("photos", "Update site photos", async function () {
        return paths.map(function (path) { return { path: path, blob: photoDrafts[path] }; });
      }).then(function (error) {
        if (error) return;
        // Keep showing the new photos (the live site may still have the old ones for a minute)
        paths.forEach(function (path) { blobToDataURL(photoDrafts[path]).then(function (url) { localPreviews[path] = url; }); });
        document.querySelectorAll(".photo-card.is-changed").forEach(function (c) { c.classList.remove("is-changed"); });
        photoDrafts = {};
      });
    },

    story: function () {
      const st = readStory();
      if (!st.heading) throw UserError("Add a heading for your story.");
      if (!st.paragraphs.length) throw UserError("Write at least one paragraph for your story.");

      saveSite("story", "Update About story", async function () {
        const changes = [];
        const file = await getFile("about.html");
        const updated = replaceRegion(file.text, "story", storyHTML(st), "about.html");
        if (updated !== file.text) changes.push({ path: "about.html", text: updated });
        if (changes.length) changes.push(await settingsChange(function (data) { data.story = st; }));
        return changes;
      });
    },

    announcement: function () {
      const a = readAnnouncement();
      if (a.enabled && !a.text) throw UserError("Type a message, or switch the announcement bar off.");
      if ((a.linkText && !a.linkUrl) || (!a.linkText && a.linkUrl)) throw UserError("Add both the link text and the link address, or leave both empty.");
      if (/^https?:/i.test(a.linkUrl) && !isWebLink(a.linkUrl)) throw UserError("The link address doesn't look right.");

      saveSite("announcement", a.enabled ? "Update announcement bar" : "Turn off announcement bar", async function () {
        const changes = [];
        for (const path of ALL_PAGES) {
          const file = await getFile(path);
          const updated = replaceRegion(file.text, "announcement", announcementHTML(a, path === "404.html"), path);
          if (updated !== file.text) changes.push({ path: path, text: updated });
        }
        changes.push(await settingsChange(function (data) { data.announcement = a; }));
        return changes;
      });
    },

    contact: function () {
      const old = defaultContact();
      let handle = $("c-handle").value.trim().replace(/\s+/g, "");
      if (handle && handle[0] !== "@") handle = "@" + handle;
      const next = {
        contact: { collabs: $("c-collabs").value.trim(), pr: $("c-pr").value.trim() },
        social: {
          handle: handle,
          instagram: $("c-instagram").value.trim(),
          tiktok: $("c-tiktok").value.trim(),
          youtube: $("c-youtube").value.trim()
        }
      };
      const service = $("c-service").value;
      const signup = {
        service: service,
        action: service === "none" ? "" : $("c-action").value.trim(),
        emailField: service === "none" ? "email" : ($("c-field").value.trim() || "email")
      };

      if (!isEmail(next.contact.collabs)) throw UserError("The brand collaborations email doesn't look right.");
      if (!isEmail(next.contact.pr)) throw UserError("The PR email doesn't look right.");
      if (handle.length < 2) throw UserError("Add your social handle, e.g. @obsessedwithishleen");
      ["instagram", "tiktok", "youtube"].forEach(function (k) {
        if (!isWebLink(next.social[k])) throw UserError("The " + k.charAt(0).toUpperCase() + k.slice(1) + " link should be a full address starting with https://");
      });
      if (service !== "none" && !/^https:\/\//i.test(signup.action)) throw UserError("Paste the form address (action) from your email service. It starts with https://");
      if (!/^[\w\[\]\-.]+$/.test(signup.emailField)) throw UserError("The email field name can only use letters, numbers and [ ] - _ .");

      saveSite("contact", "Update contact, social links and sign-up", async function () {
        const pairs = [
          [old.contact.collabs, next.contact.collabs],
          [old.contact.pr, next.contact.pr],
          [old.social.instagram, next.social.instagram],
          [old.social.tiktok, next.social.tiktok],
          [old.social.youtube, next.social.youtube]
        ];
        // The handle as plain text only (not inside links such as tiktok.com/@name)
        const handlePattern = new RegExp("(?<![\\w/@.])" + escapeRegExp(old.social.handle) + "(?![\\w.])", "g");

        const changes = [];
        for (const path of ALL_PAGES.concat(["js/main.js"])) {
          const file = await getFile(path);
          // Links first, then the handle text (the handle inside a link like tiktok.com/@name is left alone)
          let text = replaceMany(file.text, pairs);
          if (old.social.handle !== next.social.handle) {
            text = text.replace(handlePattern, function () { return next.social.handle; });
          }
          if (path === "index.html" || path === "planner.html") {
            const action = escapeHTML(signup.action || "#");
            text = text.replace(/(<form class="signup-form[^"]*" action=")[^"]*(")/g, function (all, a, b) { return a + action + b; });
            text = text.replace(/(<input class="input" id="signup-email-[\w-]+" type="email" name=")[^"]*(")/g, function (all, a, b) { return a + escapeHTML(signup.emailField) + b; });
          }
          if (text !== file.text) changes.push({ path: path, text: text });
        }
        changes.push(await settingsChange(function (data) {
          data.contact = next.contact;
          data.social = next.social;
          data.signup = signup;
          // Video cards that pointed at the old YouTube channel follow the new one
          (data.videos || []).forEach(function (v) { if (v.url === old.social.youtube) v.url = next.social.youtube; });
        }));
        return changes;
      }).then(function (error) { if (!error) renderVideos(); });
    },

    seo: function () {
      const rows = Array.prototype.map.call(document.querySelectorAll(".seo-page"), function (box) {
        const title = rowValue(box, "title");
        const description = rowValue(box, "description").replace(/\s+/g, " ");
        const name = box.querySelector(".panel-title").textContent;
        if (!title) throw UserError("The " + name + " page needs a title.");
        if (!description) throw UserError("The " + name + " page needs a description.");
        return { path: box.dataset.path, title: title, description: description };
      });
      if (!rows.length) throw UserError("The pages are still loading. Try again in a moment.");

      saveSite("seo", "Update page titles and descriptions", async function () {
        const changes = [];
        for (const row of rows) {
          const file = await getFile(row.path);
          const updated = writeHead(file.text, row.title, row.description);
          if (updated !== file.text) changes.push({ path: row.path, text: updated });
        }
        return changes;
      });
    }
  };


  /* ===================================================================
     CONNECT / DISCONNECT
     =================================================================== */
  function renderAll() {
    fillCategorySelects();
    renderProducts();
    renderStats();
    renderVideos();
    renderShopSetup();
    renderPhotos();
    renderStory();
    renderAnnouncement();
    renderContact();
    Object.keys(dirty).forEach(markClean);
  }

  async function loadSettings() {
    const file = await getFile(SETTINGS_PATH);
    try {
      settings = JSON.parse(file.text);
    } catch (e) {
      settings = {};
      setStatus("data/settings.json on GitHub has a typo, so some sections can't load. Products still work.", "error");
    }
  }

  function showManage(connected) {
    $("connect-panel").hidden = connected;
    $("manage-panel").hidden = !connected;
    if (connected) $("repo-label").textContent = config.repo + " (" + config.branch + ")";
  }

  async function connect(newConfig, remember) {
    config = newConfig;
    setStatus("Loading your site…");
    try {
      await loadSettings();
      await loadProducts();
      if (remember) localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
      seoLoaded = false;
      renderAll();
      showManage(true);
      if (statusEl.className.indexOf("is-error") === -1) setStatus("");
      let tab = "products";
      try { tab = sessionStorage.getItem(STORAGE_KEY + "Tab") || "products"; } catch (e) { /* private mode */ }
      showTab(document.querySelector('.tab[data-tab="' + tab + '"]') ? tab : "products");
      watchLiveSite(false);
    } catch (error) {
      console.error(error);
      config = null;
      showManage(false);
      setStatus(explain(error), "error");
    }
  }

  $("connect-form").addEventListener("submit", function (event) {
    event.preventDefault();
    const token = $("token").value.trim();
    const repo = $("repo").value.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\/+$/, "");
    const branch = $("branch").value.trim() || "main";
    if (!token) { setStatus("Paste your access key first.", "error"); $("token").focus(); return; }
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { setStatus("The repository should look like owner/name.", "error"); return; }
    connect({ token: token, repo: repo, branch: branch }, $("remember").checked);
  });

  $("disconnect").addEventListener("click", function () {
    if (Object.keys(dirty).length && !confirm("You have unsaved changes. Disconnect anyway?")) return;
    localStorage.removeItem(STORAGE_KEY);
    config = null;
    products = [];
    Object.keys(dirty).forEach(markClean);
    clearTimeout(liveTimer);
    $("token").value = "";
    showManage(false);
    setStatus("Disconnected. Your access key was removed from this device.", "ok");
  });

  // Reconnect automatically if a key was remembered on this device
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved && saved.token && saved.repo) {
      $("repo").value = saved.repo;
      $("branch").value = saved.branch || "main";
      connect(saved, true);
    }
  } catch (e) {
    localStorage.removeItem(STORAGE_KEY);
  }
})();
