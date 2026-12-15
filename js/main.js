/* =====================================================================
   main.js: code shared by every page
   ---------------------------------------------------------------------
   1. Mobile menu (the hamburger button)
   2. Copyright year in the footer
   3. Email sign-up forms (placeholder until an email service is connected)
   4. Loading data/settings.json and filling in the "Work with me" stats

   This file is loaded at the bottom of every page with "defer",
   which means it runs after the page's HTML has loaded.
   ===================================================================== */

(function () {
  "use strict";

  /* -------------------------------------------------------------------
     A small helper to load a JSON file (used here and in shop.js).
     It returns the file's data, or throws an error if it fails.
     ------------------------------------------------------------------- */
  async function loadJSON(path) {
    // "no-cache" asks the browser to check for a fresh copy,
    // so edits to the JSON files show up quickly.
    const response = await fetch(path, { cache: "no-cache" });
    if (!response.ok) {
      throw new Error("Could not load " + path + " (status " + response.status + ")");
    }
    return response.json();
  }

  // Share the helper and settings with shop.js
  window.Site = window.Site || {};
  window.Site.loadJSON = loadJSON;
  window.Site.settings = null; // filled in below, once loaded


  /* -------------------------------------------------------------------
     1. MOBILE MENU
     ------------------------------------------------------------------- */
  const toggle = document.querySelector(".menu-toggle");
  const nav = document.getElementById("site-nav");

  function setMenu(open) {
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    nav.classList.toggle("is-open", open);
    document.body.classList.toggle("menu-open", open);
  }

  if (toggle && nav) {
    // Tap the hamburger to open or close the menu
    toggle.addEventListener("click", function () {
      const isOpen = toggle.getAttribute("aria-expanded") === "true";
      setMenu(!isOpen);
      if (!isOpen) {
        // Move keyboard focus to the first link in the menu
        const firstLink = nav.querySelector("a");
        if (firstLink) firstLink.focus();
      }
    });

    // Close the menu when a link inside it is tapped
    nav.addEventListener("click", function (event) {
      if (event.target.closest("a")) setMenu(false);
    });

    // Close the menu with the Escape key
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
        setMenu(false);
        toggle.focus();
      }
    });

    // If the screen gets wide enough for the desktop menu, reset the mobile menu
    window.matchMedia("(min-width: 960px)").addEventListener("change", function (e) {
      if (e.matches) setMenu(false);
    });
  }


  /* -------------------------------------------------------------------
     2. COPYRIGHT YEAR (so you never have to update it by hand)
     ------------------------------------------------------------------- */
  document.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });


  /* -------------------------------------------------------------------
     3. EMAIL SIGN-UP FORMS
     GitHub Pages cannot receive form submissions. Until an email service
     (Mailchimp, Kit, etc.) is connected, each form's action is "#".
     While it is "#", this code stops the form and shows a friendly note.
     Once you paste a real action URL into the form in the HTML, this code
     steps aside and the form sends to your email service.
     ------------------------------------------------------------------- */
  document.querySelectorAll("form[data-signup]").forEach(function (form) {
    form.addEventListener("submit", function (event) {
      const action = form.getAttribute("action") || "#";
      if (action !== "#") return; // a real email service is connected

      event.preventDefault();
      const message = form.parentElement.querySelector(".form-message");
      if (message) {
        message.textContent =
          "Thank you! The list isn't open quite yet. Follow @obsessedwithishleen so you don't miss the launch.";
      }
    });
  });


  /* -------------------------------------------------------------------
     4. SETTINGS (data/settings.json)
     Only pages that need settings ask for them, by having
     data-needs-settings on the <body> tag.
     ------------------------------------------------------------------- */
  if (document.body.hasAttribute("data-needs-settings")) {
    window.Site.settingsReady = loadJSON("data/settings.json")
      .then(function (settings) {
        window.Site.settings = settings;
        renderStats(settings);
        renderBrands(settings);
        return settings;
      })
      .catch(function (error) {
        console.error(error);
        const statsBox = document.getElementById("stats");
        if (statsBox) {
          statsBox.innerHTML =
            '<p class="status-message">Stats are being updated. Email ' +
            '<a href="mailto:collabs@ishleenkaur.com">collabs@ishleenkaur.com</a> for the latest numbers.</p>';
        }
        return null;
      });
  }

  // Turns "2026-12-01" into "December 2026"
  function formatMonth(dateText) {
    const parts = String(dateText || "").split("-").map(Number);
    if (parts.length < 2 || !parts[0] || !parts[1]) return dateText || "";
    const date = new Date(parts[0], parts[1] - 1, parts[2] || 1);
    return date.toLocaleDateString("en-CA", { month: "long", year: "numeric" });
  }

  // Makes text safe to put inside HTML (stops stray < > & characters breaking the page)
  function escapeHTML(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  window.Site.escapeHTML = escapeHTML;

  // Builds the stat cards on the Work with me page
  function renderStats(settings) {
    const statsBox = document.getElementById("stats");
    if (!statsBox || !settings.stats) return;

    const platforms = settings.stats.platforms || [];
    statsBox.innerHTML = platforms.map(function (p) {
      const icon = escapeHTML(p.icon || "");
      return (
        '<div class="stat-card">' +
          '<svg class="icon" aria-hidden="true"><use href="assets/images/icons.svg#' + icon + '"></use></svg>' +
          '<h3 class="stat-platform">' + escapeHTML(p.platform) + '</h3>' +
          '<div class="stat-row">' +
            '<p><span class="stat-number">' + escapeHTML(p.followers) + '</span>' +
            '<span class="stat-label">Followers</span></p>' +
            '<p><span class="stat-number">' + escapeHTML(p.views) + '</span>' +
            '<span class="stat-label">' + escapeHTML(p.viewsLabel || "Views") + '</span></p>' +
          '</div>' +
        '</div>'
      );
    }).join("");

    const updated = document.getElementById("stats-updated");
    if (updated && settings.stats.lastUpdated) {
      updated.textContent = "Last updated " + formatMonth(settings.stats.lastUpdated) + ".";
    }
  }

  // Lists brands she has featured. The section stays hidden while the list is empty.
  function renderBrands(settings) {
    const section = document.getElementById("brands");
    const list = document.getElementById("brand-list");
    if (!section || !list) return;

    const brands = (settings.brandsFeatured || []).filter(function (b) {
      return String(b).trim() !== "";
    });
    if (brands.length === 0) return; // nothing to show yet

    list.innerHTML = brands.map(function (b) {
      return "<li>" + escapeHTML(b) + "</li>";
    }).join("");
    section.hidden = false;
  }
})();
