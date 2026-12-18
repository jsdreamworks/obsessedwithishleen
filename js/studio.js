/* =====================================================================
   studio.js: the private Product Studio (product-studio.html)
   ---------------------------------------------------------------------
   How it works:
     - GitHub Pages can't save files, so this page talks to GitHub directly
       (the GitHub "contents" API), using your access key.
     - It reads data/products.json from your repository, shows the products,
       and every time you add, edit, move or remove one, it saves a new
       version of the file to GitHub (a "commit").
     - GitHub Pages then republishes the site, usually within a minute.
     - Every save writes clean, valid JSON, so the file can't be broken by a
       missing comma or quote, and products are checked ("auto-fixed") first.

   Your access key is kept only in this browser (localStorage) if you tick
   "Remember on this device". It is never written into the repository.
   ===================================================================== */

(function () {
  "use strict";

  const PRODUCTS_PATH = "data/products.json";
  const IMAGE_FOLDER = "assets/images/products";
  const CATEGORIES = ["lips", "makeup", "skincare", "hair"];
  const STORAGE_KEY = "productStudio";
  const API = "https://api.github.com";

  // ---------- State ----------
  let config = null;      // { token, repo, branch }
  let fileData = null;    // the whole products.json (keeps the "_help" note)
  let products = [];      // the product list
  let fileSha = null;     // GitHub's version id of products.json (needed to save)
  let editingIndex = -1;  // which product the pop-up is editing (-1 = new)
  let pendingImage = null; // a photo picked in the pop-up, waiting to upload
  let saveChain = Promise.resolve(); // saves run one at a time, in order
  let savesInProgress = 0;           // how many saves are waiting or running
  let expectedLive = null;           // the product list the live site should show (as text)
  let liveTimer = null;              // timer for checking the live site
  const localPreviews = {}; // freshly uploaded photos, shown before the site republishes

  // ---------- Page elements ----------
  const $ = function (id) { return document.getElementById(id); };
  const statusEl = $("status");
  const listEl = $("product-list");
  const editor = $("editor");


  /* -------------------------------------------------------------------
     Small helpers
     ------------------------------------------------------------------- */
  function escapeHTML(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  let statusTimer = null;
  function setStatus(message, type) {
    clearTimeout(statusTimer);
    statusEl.textContent = message || "";
    statusEl.className = "status" + (type ? " is-" + type : "");
    if (type === "ok") {
      statusTimer = setTimeout(function () { setStatus(""); }, 6000);
    }
  }

  // Text <-> base64 that works with emoji and accents (GitHub sends files as base64)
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
    const bytes = Uint8Array.from(binary, function (c) { return c.charCodeAt(0); });
    return new TextDecoder().decode(bytes);
  }

  function slugify(text) {
    return String(text).toLowerCase()
      .normalize("NFKD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
      .slice(0, 40) || "product";
  }


  /* -------------------------------------------------------------------
     Talking to GitHub
     ------------------------------------------------------------------- */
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

  // Turns GitHub's error into a friendly sentence
  function explain(error) {
    if (error.status === 401) return "GitHub didn't accept the access key. It may be mistyped or expired. Disconnect and paste a new one.";
    if (error.status === 403) return "The access key doesn't have permission. It needs \"Contents: Read and write\" for this repository.";
    if (error.status === 404) return "Couldn't find the repository, branch or products file. Check the repository name and branch under Advanced.";
    if (error.status === 409 || error.status === 422) return "The products file was changed somewhere else at the same time. I've reloaded the latest version; please redo your last change.";
    if (error instanceof TypeError) return "Couldn't reach GitHub. Check your internet connection and try again.";
    return "Something went wrong: " + error.message;
  }

  async function loadProducts() {
    setStatus("Loading products…");
    const file = await github("/contents/" + PRODUCTS_PATH + "?ref=" + encodeURIComponent(config.branch));
    fileSha = file.sha;

    let parsed;
    try {
      parsed = JSON.parse(base64ToText(file.content));
    } catch (e) {
      // The file on GitHub is broken (e.g. a hand edit with a missing comma).
      // Start from an empty list; the next save writes a clean file.
      if (!confirm("products.json on GitHub has a typo and can't be read. Start a fresh, empty product list? (Your next change replaces the broken file.)")) {
        throw new Error("products.json could not be read");
      }
      parsed = { products: [] };
    }

    fileData = Array.isArray(parsed) ? { products: parsed } : parsed;
    expectedLive = JSON.stringify(fileData.products || []);
    const list = Array.isArray(fileData.products) ? fileData.products : [];
    products = list.map(fixProduct).filter(Boolean);
    render();
    setStatus("");
  }

  // Saves products.json to GitHub. Calls are queued so they never overlap.
  function saveProducts(message) {
    savesInProgress++;
    const job = saveChain.then(async function () {
      setStatus("Saving…");
      fileData.products = products.map(function (p) {
        const clean = {
          name: p.name, brand: p.brand, category: p.category,
          image: p.image, link: p.link, note: p.note, featured: p.featured
        };
        if (p.sample) clean.sample = true;
        return clean;
      });
      const text = JSON.stringify(fileData, null, 2) + "\n";
      const result = await github("/contents/" + PRODUCTS_PATH, {
        method: "PUT",
        body: {
          message: message,
          content: textToBase64(text),
          sha: fileSha,
          branch: config.branch
        }
      });
      fileSha = result.content.sha;
      expectedLive = JSON.stringify(fileData.products);
      watchLiveSite(true);
      setStatus("Saved ✓ " + message + ". The live site updates in about a minute.", "ok");
    }).catch(async function (error) {
      console.error(error);
      setStatus(explain(error), "error");
      if (error.status === 409 || error.status === 422) {
        try { await loadProducts(); setStatus(explain(error), "error"); } catch (e) { /* already showing an error */ }
      }
    }).finally(function () {
      savesInProgress--;
    });
    saveChain = job;
    return job;
  }

  // Uploads a photo to assets/images/products/ and returns its path
  async function uploadImage(blob, productName) {
    const path = IMAGE_FOLDER + "/" + slugify(productName) + "-" + Date.now().toString(36) + ".jpg";
    const dataUrl = await blobToDataURL(blob);
    await github("/contents/" + path, {
      method: "PUT",
      body: {
        message: "Add photo for " + productName,
        content: dataUrl.split(",")[1],
        branch: config.branch
      }
    });
    localPreviews[path] = dataUrl;
    return path;
  }


  /* -------------------------------------------------------------------
     Live site check
     Nobody can clear the cache on visitors' devices, and it isn't needed:
     the Shop page always asks for the newest products.json. What takes a
     moment is GitHub publishing the change. This checks the live site
     (the same website this page is on) until it shows your latest save.
     ------------------------------------------------------------------- */
  function setLive(message, state) {
    const el = $("live-status");
    el.textContent = message;
    el.dataset.state = state;
  }

  async function liveMatches() {
    // The ?check= part makes sure we get a fresh copy, not a saved one
    const response = await fetch("data/products.json?check=" + Date.now(), { cache: "no-store" });
    if (!response.ok) return false;
    const data = await response.json();
    const list = Array.isArray(data) ? data : data.products;
    return JSON.stringify(list) === expectedLive;
  }

  // afterSave: true right after saving (waits a little before the first check)
  function watchLiveSite(afterSave) {
    clearTimeout(liveTimer);
    if (expectedLive === null) return;
    const started = Date.now();
    setLive(afterSave ? "Publishing your change… usually about a minute." : "Checking the live site…", "wait");

    async function check() {
      let matches = false;
      try { matches = await liveMatches(); } catch (e) { /* offline or not published yet */ }
      if (matches) {
        setLive("Live ✓ Everyone visiting your Shop page now sees this version.", "ok");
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

  /* -------------------------------------------------------------------
     Auto-fix: tidy up a product so the Shop page can always show it
     ------------------------------------------------------------------- */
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
    // Common category spellings
    const aliases = { lip: "lips", lipstick: "lips", "make-up": "makeup", "make up": "makeup", skin: "skincare", "skin care": "skincare", haircare: "hair", "hair care": "hair" };
    if (aliases[fixed.category]) fixed.category = aliases[fixed.category];
    if (CATEGORIES.indexOf(fixed.category) === -1) fixed.category = "makeup";
    // Add https:// if the link is missing it
    if (fixed.link && !/^https?:\/\//i.test(fixed.link)) fixed.link = "https://" + fixed.link.replace(/^\/+/, "");
    // Image: remove a leading slash so it works on every page
    fixed.image = fixed.image.replace(/^\/(?!\/)/, "");
    return fixed;
  }

  function isValidLink(link) {
    try {
      const url = new URL(link);
      return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.indexOf(".") !== -1;
    } catch (e) {
      return false;
    }
  }


  /* -------------------------------------------------------------------
     Showing the product list
     ------------------------------------------------------------------- */
  function imageSrc(path) {
    if (!path) return "";
    return localPreviews[path] || path;
  }

  function render() {
    const search = $("search").value.trim().toLowerCase();
    const category = $("category-filter").value;
    let shown = 0;

    listEl.innerHTML = products.map(function (p, i) {
      const matches = (category === "all" || p.category === category) &&
        (!search || (p.name + " " + p.brand + " " + p.note).toLowerCase().indexOf(search) !== -1);
      if (!matches) return "";
      shown++;
      const name = escapeHTML(p.name);
      return (
        '<li class="studio-item">' +
          '<img src="' + escapeHTML(imageSrc(p.image)) + '" alt="" width="72" height="72" loading="lazy">' +
          "<div>" +
            '<div class="studio-meta">' +
              '<span class="chip">' + escapeHTML(p.category) + "</span>" +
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

  // Buttons on each product (one listener for the whole list)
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
      render();
      saveProducts("Remove product: " + p.name);
    } else if (action === "up" || action === "down") {
      const j = action === "up" ? i - 1 : i + 1;
      if (j < 0 || j >= products.length) return;
      products.splice(j, 0, products.splice(i, 1)[0]);
      render();
      // Keep keyboard focus on the same button after the list redraws
      const again = listEl.querySelector('button[data-action="' + action + '"][data-index="' + j + '"]');
      if (again && !again.disabled) again.focus();
      saveProducts("Move " + p.name + " " + action);
    }
  });

  $("search").addEventListener("input", render);
  $("check-live").addEventListener("click", function () { watchLiveSite(false); });
  $("category-filter").addEventListener("change", render);

  $("remove-samples").addEventListener("click", function () {
    const count = products.filter(function (p) { return p.sample; }).length;
    if (!confirm("Remove all " + count + " sample products?")) return;
    products = products.filter(function (p) { return !p.sample; });
    render();
    saveProducts("Remove sample products");
  });


  /* -------------------------------------------------------------------
     Add / edit pop-up
     ------------------------------------------------------------------- */
  function openEditor(index) {
    editingIndex = index;
    pendingImage = null;
    const p = index >= 0 ? products[index] : { name: "", brand: "", category: "lips", image: "", link: "", note: "", featured: false };
    $("editor-title").textContent = index >= 0 ? "Edit product" : "Add product";
    $("f-name").value = p.name;
    $("f-brand").value = p.brand;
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

  function closeEditor() {
    editor.close();
  }

  $("add-btn").addEventListener("click", function () { openEditor(-1); });
  editor.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", closeEditor); });
  // Tap outside the pop-up to close it
  editor.addEventListener("click", function (event) { if (event.target === editor) closeEditor(); });

  $("f-image").addEventListener("input", function () {
    pendingImage = null; // typing an address replaces a picked photo
    $("f-image").placeholder = "assets/images/products/my-photo.jpg";
    $("f-preview").src = imageSrc($("f-image").value.trim());
  });

  // A photo was picked: shrink it to at most 800px and preview it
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
    if (!isValidLink(draft.link)) { errorEl.textContent = "Please paste a full affiliate link, e.g. https://amzn.to/abc123"; $("f-link").focus(); return; }

    $("save-btn").disabled = true;

    if (pendingImage) {
      try {
        setStatus("Uploading photo…");
        draft.image = await uploadImage(pendingImage, draft.name);
      } catch (error) {
        console.error(error);
        $("save-btn").disabled = false;
        errorEl.textContent = explain(error);
        setStatus("");
        return;
      }
    }

    // A product someone edits by hand is no longer just a sample
    if (editingIndex >= 0) {
      const wasSample = products[editingIndex].sample;
      if (wasSample && !/^sample/i.test(draft.name)) draft.sample = false;
      products[editingIndex] = draft;
    } else {
      products.unshift(draft); // new products go to the top
    }

    closeEditor();
    render();
    saveProducts((editingIndex >= 0 ? "Update product: " : "Add product: ") + draft.name);
  });

  function blobToDataURL(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  // Shrinks a photo so the longest side is at most maxSize pixels, as a JPEG
  function resizeImage(file, maxSize) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = function () {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#FFFFFF"; // transparent PNGs get a white background
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(function (blob) { blob ? resolve(blob) : reject(new Error("resize failed")); }, "image/jpeg", 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("not an image")); };
      img.src = url;
    });
  }


  /* -------------------------------------------------------------------
     Connect / disconnect
     ------------------------------------------------------------------- */
  function showManage(connected) {
    $("connect-panel").hidden = connected;
    $("manage-panel").hidden = !connected;
    if (connected) $("repo-label").textContent = config.repo + " (" + config.branch + ")";
  }

  async function connect(newConfig, remember) {
    config = newConfig;
    try {
      await loadProducts();
      if (remember) localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
      showManage(true);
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
    localStorage.removeItem(STORAGE_KEY);
    config = null;
    products = [];
    $("token").value = "";
    showManage(false);
    setStatus("Disconnected. Your access key was removed from this device.", "ok");
  });

  // Warn before leaving while a save is still running
  window.addEventListener("beforeunload", function (event) {
    if (savesInProgress > 0) { event.preventDefault(); event.returnValue = ""; }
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
