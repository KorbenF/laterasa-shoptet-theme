/* ==========================================================================
   LaTerasa — Shoptet Classic (template-11) Minimal Progressive JS
   Version: 3.0.0
   - Sticky header .is-stuck fallback (matches CSS @container scroll-state)
   - Accurate cookie-bar offset measurement (no offsetParent bug on fixed bars)
   - Official Shoptet AJAX lifecycle re-sync (ShoptetDOM* load events)
   - Language-aware (SK / CS) helper (zero hardcoded single-language copy)
   - Safe mega-menu thumbnail enhancer (skips checkout; idempotent)
   ========================================================================== */
(function () {
  'use strict';

  if (window.__ltShoptetInit) return;
  window.__ltShoptetInit = true;

  var root = document.documentElement;
  var lang = (root.lang || 'sk').toLowerCase().slice(0, 2);
  var isCs = lang === 'cs';

  /* Guard: never mutate checkout form flow or DOM structure */
  function isCheckoutPage() {
    var bodyClass = document.body ? document.body.className : '';
    return /\bin-(objednavka|kosik-krok|krok-1|krok-2|dekujeme|order|checkout)\b/i.test(bodyClass) ||
      /\/(objednavka|order|dakujeme|dekujeme|thank-you|checkout)\b/i.test(window.location.pathname);
  }

  /* 1. Expose SK/CZ locale helper for optional custom HTML blocks */
  var labels = {
    sk: {
      addToCart: 'Do košíka',
      detail: 'Detail',
      filters: 'Filtre',
      close: 'Zavrieť'
    },
    cs: {
      addToCart: 'Do košíku',
      detail: 'Detail',
      filters: 'Filtry',
      close: 'Zavřít'
    }
  };

  window.LaTerasa = window.LaTerasa || {};
  window.LaTerasa.lang = isCs ? 'cs' : 'sk';
  window.LaTerasa.currency = isCs ? 'CZK' : 'EUR';
  window.LaTerasa.t = function (key) {
    var dict = labels[window.LaTerasa.lang] || labels.sk;
    return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : '';
  };

  /* 2. Sticky header .is-stuck fallback for browsers without CSS scroll-state queries */
  var stickyHeaderBound = false;

  function initStickyHeaderFallback() {
    if (stickyHeaderBound) return;
    var header = document.getElementById('header');
    if (!header || !header.parentNode) return;

    var supportsScrollState =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('container-type: scroll-state');

    if (supportsScrollState) {
      stickyHeaderBound = true;
      return;
    }

    if (typeof IntersectionObserver !== 'function') return;

    if (
      header.previousElementSibling &&
      header.previousElementSibling.classList.contains('lt-sticky-sentinel')
    ) {
      stickyHeaderBound = true;
      return;
    }

    var sentinel = document.createElement('div');
    sentinel.className = 'lt-sticky-sentinel';
    sentinel.setAttribute('aria-hidden', 'true');
    sentinel.style.cssText = 'position:relative;block-size:1px;margin-block-end:-1px;pointer-events:none;';
    header.parentNode.insertBefore(sentinel, header);

    var observer = new IntersectionObserver(
      function (entries) {
        var entry = entries[0];
        header.classList.toggle('is-stuck', !entry.isIntersecting);
      },
      { threshold: [0] }
    );

    observer.observe(sentinel);
    stickyHeaderBound = true;
  }

  /* 3. Accurate fixed cookie-bar height measurement -> --lt-cookie-offset
        NOTE: Do NOT check cookieBar.offsetParent === null — position:fixed
        elements always return offsetParent === null in modern browsers. */
  var cookieResizeObserver = null;
  var observedCookieBar = null;

  function syncCookieOffset() {
    var cookieBar = document.querySelector('.siteCookies');
    if (!cookieBar) {
      if (cookieResizeObserver) {
        cookieResizeObserver.disconnect();
        observedCookieBar = null;
      }
      root.style.setProperty('--lt-cookie-offset', '0px');
      return;
    }

    var cs = window.getComputedStyle(cookieBar);
    var isHidden =
      cs.display === 'none' ||
      cs.visibility === 'hidden' ||
      cs.opacity === '0';

    var rect = cookieBar.getBoundingClientRect();
    var height = isHidden ? 0 : Math.ceil(rect.height);
    root.style.setProperty('--lt-cookie-offset', height > 0 ? height + 'px' : '0px');

    if (typeof ResizeObserver === 'function' && cookieBar !== observedCookieBar) {
      if (cookieResizeObserver) {
        cookieResizeObserver.disconnect();
      } else {
        cookieResizeObserver = new ResizeObserver(function () {
          syncCookieOffset();
        });
      }
      cookieResizeObserver.observe(cookieBar);
      observedCookieBar = cookieBar;
    }
  }

  /* 4. Progressive mega-menu subcategory thumbnails (idempotent)
        If Shoptet already renders <img> inside .menu-level-2 links, do nothing. */
  function initMenuImages() {
    if (isCheckoutPage()) return;
    var links = document.querySelectorAll('nav#navigation .menu-level-2 > li > a[data-image]');
    for (var i = 0; i < links.length; i++) {
      var link = links[i];
      var src = link.getAttribute('data-image');
      if (!src || link.querySelector('img')) continue;
      var img = document.createElement('img');
      img.src = src;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.className = 'lt-menu-thumb';
      link.insertBefore(img, link.firstChild);
    }
  }

  /* 5. Re-run safe idempotent enhancers on initial load & Shoptet AJAX updates */
  function onShoptetUpdate() {
    syncCookieOffset();
    initMenuImages();
  }

  function bindEvents() {
    window.addEventListener('resize', syncCookieOffset, { passive: true });

    document.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('.siteCookies button, .siteCookies a')) {
        window.setTimeout(syncCookieOffset, 150);
        window.setTimeout(syncCookieOffset, 400);
      }
    });

    /* Official Shoptet Classic AJAX DOM load events (skip filter/sort/pagination to avoid forced reflow) */
    var shoptetEvents = [
      'ShoptetDOMContentLoaded',
      'ShoptetDOMPageContentLoaded'
    ];

    for (var i = 0; i < shoptetEvents.length; i++) {
      document.addEventListener(shoptetEvents[i], onShoptetUpdate);
    }
  }

  function init() {
    initStickyHeaderFallback();
    onShoptetUpdate();
    bindEvents();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
