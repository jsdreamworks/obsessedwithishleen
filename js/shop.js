/* =====================================================================
   shop.js: builds the Shop page from data/products.json
   ---------------------------------------------------------------------
   You should never need to edit this file to add products.
   Edit data/products.json instead (see README.md).

   What this file does:
     1. Loads the storefront buttons from data/settings.json
     2. Loads the products from data/products.json
     3. Shows them as cards, featured products first
     4. Makes the category filter buttons (All / Lips / Makeup ...) work
     5. Shows a friendly message if something can't be loaded

   Tip: you can link straight to one category, for example in your
   Instagram bio: https://ishleenkaur.com/shop#lips
   ===================================================================== */

(function () {
  "use strict";

  const grid = document.getElementById("product-grid");
  const filterButtons = document.querySelectorAll(".filter-btn");

  // The categories come from the filter buttons in shop.html
  // (which the Site Studio keeps up to date), e.g. ["lips", "makeup", ...]
  const CATEGORIES = Array.prototype.map.call(filterButtons, function (btn) {
    return btn.dataset.category;
  }).filter(function (c) { return c !== "all"; });
  const resultCount = document.getElementById("result-count");
  const escapeHTML = window.Site.escapeHTML;

  let allProducts = [];


  /* -------------------------------------------------------------------
     1. STOREFRONT BUTTONS (from data/settings.json)
     ------------------------------------------------------------------- */
  function renderStorefronts(settings) {
    const box = document.getElementById("storefronts");
    if (!box || !settings || !Array.isArray(settings.storefronts)) return;

    box.innerHTML = settings.storefronts.map(function (store) {
      const label = escapeHTML(store.label || "Storefront");
      const url = String(store.url || "").trim();

      // No link yet: show a soft "coming soon" button that can't be clicked
      if (!url) {
        return '<span class="btn btn--outline btn--disabled" aria-disabled="true">' +
               label + ': coming soon</span>';
      }
      return '<a class="btn btn--outline" href="' + escapeHTML(url) + '" target="_blank" rel="sponsored noopener">' +
             label + '<span class="visually-hidden"> (opens in a new tab)</span></a>';
    }).join("");
  }

  if (window.Site.settingsReady) {
    window.Site.settingsReady.then(renderStorefronts);
  }


  /* -------------------------------------------------------------------
     2. LOAD PRODUCTS
     ------------------------------------------------------------------- */
  function showMessage(html) {
    grid.innerHTML = '<div class="status-message">' + html + "</div>";
    if (resultCount) resultCount.textContent = "";
  }

  // Checks a product has what it needs, and tidies it up.
  // Products missing a name or link are skipped (and noted in the browser console).
  function cleanProduct(p, index) {
    if (!p || !p.name || !p.link) {
      console.warn("Product number " + (index + 1) + " in products.json was skipped: it needs at least a name and a link.");
      return null;
    }
    return {
      name: String(p.name),
      brand: String(p.brand || ""),
      category: String(p.category || "").toLowerCase().trim(),
      image: String(p.image || ""),
      link: String(p.link),
      note: String(p.note || ""),
      featured: p.featured === true,
      sample: p.sample === true
    };
  }

  window.Site.loadJSON("data/products.json")
    .then(function (data) {
      // Accept either { "products": [...] } or a plain list [...]
      const list = Array.isArray(data) ? data : data.products;
      if (!Array.isArray(list)) throw new Error("products.json has no product list");

      allProducts = list.map(cleanProduct).filter(Boolean);

      // Featured products first; otherwise keep the order from the file
      allProducts.sort(function (a, b) {
        return Number(b.featured) - Number(a.featured);
      });

      // Start on the category in the web address (e.g. /shop#lips), or "all"
      const fromAddress = window.location.hash.replace("#", "").toLowerCase();
      applyFilter(CATEGORIES.indexOf(fromAddress) !== -1 ? fromAddress : "all", false);
    })
    .catch(function (error) {
      console.error(error);
      showMessage(
        "<p><strong>Oops, my favourites are taking a little break.</strong></p>" +
        "<p>The products couldn't load right now. Please refresh the page, or shop my storefronts using the buttons above.</p>"
      );
    });


  /* -------------------------------------------------------------------
     3. SHOW PRODUCT CARDS
     ------------------------------------------------------------------- */
  function productCard(p) {
    const badges = [];
    if (p.featured) badges.push('<span class="badge badge--gold">Favourite</span>');
    if (p.sample) badges.push('<span class="badge">Sample</span>');

    const altText = p.brand ? p.brand + " " + p.name : p.name;

    return (
      '<article class="card product-card">' +
        '<img src="' + escapeHTML(p.image) + '" alt="' + escapeHTML(altText) + '" ' +
             'width="600" height="600" loading="lazy" decoding="async">' +
        (badges.length ? '<div class="badges">' + badges.join("") + "</div>" : "") +
        '<div class="card-body">' +
          (p.brand ? '<p class="product-brand">' + escapeHTML(p.brand) + "</p>" : "") +
          "<h3>" + escapeHTML(p.name) + "</h3>" +
          (p.note ? '<p class="product-note">' + escapeHTML(p.note) + "</p>" : '<p class="product-note"></p>') +
          // Affiliate link: new tab, and rel="sponsored" tells search engines it's a paid link
          '<a class="btn btn--primary" href="' + escapeHTML(p.link) + '" target="_blank" rel="sponsored noopener">' +
            'Shop now<span class="visually-hidden">: ' + escapeHTML(p.name) + ' (opens in a new tab)</span>' +
          "</a>" +
        "</div>" +
      "</article>"
    );
  }

  function render(products, category) {
    if (products.length === 0) {
      showMessage(
        allProducts.length === 0
          ? "<p>New favourites are coming soon. Check back shortly!</p>"
          : "<p>No " + escapeHTML(category) + " favourites yet. Check back soon, or see all products.</p>"
      );
      return;
    }
    grid.innerHTML = products.map(productCard).join("");
    if (resultCount) {
      resultCount.textContent = "Showing " + products.length + (products.length === 1 ? " product" : " products");
    }
  }


  /* -------------------------------------------------------------------
     4. CATEGORY FILTER BUTTONS
     ------------------------------------------------------------------- */
  function applyFilter(category, updateAddress) {
    // Highlight the chosen button (aria-pressed also tells screen readers)
    filterButtons.forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.dataset.category === category));
    });

    const shown = category === "all"
      ? allProducts
      : allProducts.filter(function (p) { return p.category === category; });

    render(shown, category);

    // Update the web address so a filtered view can be shared
    if (updateAddress) {
      const address = category === "all" ? window.location.pathname : "#" + category;
      history.replaceState(null, "", address);
    }
  }

  filterButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      applyFilter(btn.dataset.category, true);
    });
  });

  // If someone follows a link like /shop#lips while already on this page
  window.addEventListener("hashchange", function () {
    const category = window.location.hash.replace("#", "").toLowerCase();
    if (allProducts.length) {
      applyFilter(CATEGORIES.indexOf(category) !== -1 ? category : "all", false);
    }
  });
})();
