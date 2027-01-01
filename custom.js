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

  /* 5. Prototype header parity enhancers (idempotent, checkout-safe) */
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var cartObserver = null;
  var observedCartLink = null;
  var cartSyncing = false;

  function createSvgIcon(className, size, strokeWidth, builder) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    if (className) svg.setAttribute('class', className);
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', String(strokeWidth));
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    builder(svg);
    return svg;
  }

  function enhanceTopbarInfo() {
    var contacts = document.querySelector('.top-navigation-bar .top-navigation-contacts');
    if (!contacts || contacts.querySelector('.lt-topbar-info')) return;

    var wrap = document.createElement('div');
    wrap.className = 'lt-topbar-info';

    var ship = document.createElement('span');
    ship.className = 'lt-topbar-item';
    ship.textContent = isCs ? 'Doprava zdarma nad 2\u00a0500\u00a0K\u010d' : 'Doprava zadarmo nad 99\u00a0\u20ac';
    wrap.appendChild(ship);

    var sep1 = document.createElement('span');
    sep1.className = 'lt-topbar-sep lt-topbar-extra';
    sep1.setAttribute('aria-hidden', 'true');
    wrap.appendChild(sep1);

    var dispatch = document.createElement('span');
    dispatch.className = 'lt-topbar-item lt-topbar-extra';
    dispatch.appendChild(createSvgIcon('lt-topbar-icon', 13, 2, function (svg) {
      var circle = document.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('cx', '12');
      circle.setAttribute('cy', '12');
      circle.setAttribute('r', '9');
      svg.appendChild(circle);
      var path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', 'M12 7v5l3 2');
      svg.appendChild(path);
    }));
    var dispatchText = document.createElement('span');
    dispatchText.textContent = isCs ? 'Expedice do 24\u00a0h' : 'Exped\u00edcia do 24\u00a0h';
    dispatch.appendChild(dispatchText);
    wrap.appendChild(dispatch);

    var sep2 = document.createElement('span');
    sep2.className = 'lt-topbar-sep';
    sep2.setAttribute('aria-hidden', 'true');
    wrap.appendChild(sep2);

    contacts.insertBefore(wrap, contacts.firstChild);
  }

  function enhanceSearchBar() {
    var input = document.querySelector('#formSearchForm input[type="search"]');
    if (input) {
      var placeholder = input.getAttribute('placeholder') || '';
      if (/nap[i\u00ed][s\u0161]te|co hled[a\u00e1]te|\u010do h\u013ead[a\u00e1]te/i.test(placeholder)) {
        input.setAttribute(
          'placeholder',
          isCs
            ? 'Hledej gril, oh\u0159\u00edva\u010d nebo SKU (nap\u0159. 97126)...'
            : 'H\u013eadaj gril, ohrieva\u010d alebo SKU (napr. 97126)...'
        );
      }
    }

    var submitBtn = document.querySelector('#formSearchForm button[type="submit"]');
    if (submitBtn && !submitBtn.querySelector('.lt-search-icon')) {
      var searchIcon = createSvgIcon('lt-search-icon', 16, 2.2, function (svg) {
        var circle = document.createElementNS(SVG_NS, 'circle');
        circle.setAttribute('cx', '11');
        circle.setAttribute('cy', '11');
        circle.setAttribute('r', '7');
        svg.appendChild(circle);
        var line = document.createElementNS(SVG_NS, 'line');
        line.setAttribute('x1', '20');
        line.setAttribute('y1', '20');
        line.setAttribute('x2', '16.2');
        line.setAttribute('y2', '16.2');
        svg.appendChild(line);
      });
      submitBtn.insertBefore(searchIcon, submitBtn.firstChild);
    }
  }

  function syncHeaderCart() {
    if (isCheckoutPage() || cartSyncing) return;
    var cartLink = document.querySelector('header#header .navigation-buttons a.cart-count');
    if (!cartLink) return;

    cartSyncing = true;
    if (cartObserver && observedCartLink === cartLink) {
      cartObserver.disconnect();
    }

    try {
      var cartIcon = cartLink.querySelector('.lt-cart-icon');
      if (!cartIcon) {
        cartIcon = createSvgIcon('lt-cart-icon', 19, 2, function (svg) {
          var w1 = document.createElementNS(SVG_NS, 'circle');
          w1.setAttribute('cx', '9');
          w1.setAttribute('cy', '20');
          w1.setAttribute('r', '1.5');
          svg.appendChild(w1);
          var w2 = document.createElementNS(SVG_NS, 'circle');
          w2.setAttribute('cx', '18');
          w2.setAttribute('cy', '20');
          w2.setAttribute('r', '1.5');
          svg.appendChild(w2);
          var path = document.createElementNS(SVG_NS, 'path');
          path.setAttribute('d', 'M3 4h2.5l2.2 11.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 7.5H6.2');
          svg.appendChild(path);
        });
        cartLink.insertBefore(cartIcon, cartLink.firstChild);
      }

      if (!cartLink.classList.contains('lt-cart-enhanced')) {
        cartLink.classList.add('lt-cart-enhanced');
      }

      var zeroBadge = cartLink.querySelector('.lt-cart-zero-badge');
      if (!zeroBadge) {
        zeroBadge = document.createElement('span');
        zeroBadge.className = 'lt-cart-zero-badge';
        zeroBadge.setAttribute('aria-hidden', 'true');
        zeroBadge.textContent = '0';
        cartLink.insertBefore(zeroBadge, cartIcon.nextSibling);
      }

      var nativeCount = cartLink.querySelector(':scope > i, .cart-count-badge');
      var hasNativeCount = nativeCount && (nativeCount.textContent || '').trim() !== '';
      zeroBadge.hidden = Boolean(hasNativeCount);

      var priceEl = cartLink.querySelector('.cart-price');
      if (priceEl) {
        var priceText = (priceEl.textContent || '').trim();
        if (/^pr[a\u00e1]zdn[y\u00fd]\s+ko[s\u0161][i\u00ed]k$/i.test(priceText)) {
          priceEl.textContent = isCs ? '0\u00a0K\u010d' : '0,00\u00a0\u20ac';
        }
      }
    } finally {
      if (typeof MutationObserver === 'function') {
        if (!cartObserver) {
          cartObserver = new MutationObserver(function () {
            syncHeaderCart();
          });
        }
        observedCartLink = cartLink;
        cartObserver.observe(cartLink, { childList: true, subtree: true, characterData: true });
      }
      cartSyncing = false;
    }
  }

  function enhanceNavSale() {
    var items = document.querySelectorAll('nav#navigation ul.menu-level-1 > li');
    for (var i = 0; i < items.length; i++) {
      var li = items[i];
      var link = li.querySelector(':scope > a[href]');
      if (!link) continue;
      var href = link.getAttribute('href') || '';
      if (/akci|akce|slevy|zlavy/i.test(href)) {
        li.classList.add('lt-nav-sale');
      }
    }
  }

  function initHeaderParity() {
    if (isCheckoutPage()) return;
    enhanceTopbarInfo();
    enhanceSearchBar();
    syncHeaderCart();
    enhanceNavSale();
  }

  /* 6. Re-run safe idempotent enhancers on initial load & Shoptet AJAX updates */
  function onShoptetUpdate() {
    syncCookieOffset();
    initMenuImages();
    initHeaderParity();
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
      'ShoptetDOMPageContentLoaded',
      'ShoptetDOMCartContentLoaded',
      'ShoptetDOMCartChanged'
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
