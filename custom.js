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

  /* 5. Prototype header parity, wishlist/compare & cart drawer (idempotent, checkout-safe) */
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var WISHLIST_KEY = 'lt_wishlist_v1';
  var COMPARE_KEY = 'lt_compare_v1';
  var COMPARE_MAX = 4;
  var FREE_SHIPPING_THRESHOLD = isCs ? 2500 : 99;
  var cartObserver = null;
  var observedCartLink = null;
  var cartSyncing = false;
  var bodyClassObserver = null;
  var drawerBound = false;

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

  function createHeartIcon(className, size) {
    return createSvgIcon(className, size, 1.9, function (svg) {
      var p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', 'M12 20.5s-7.5-4.7-9.2-9.2C1.6 8 3.6 4.8 7 4.8c2 0 3.5 1.1 5 2.8 1.5-1.7 3-2.8 5-2.8 3.4 0 5.4 3.2 4.2 6.5-1.7 4.5-9.2 9.2-9.2 9.2Z');
      svg.appendChild(p);
    });
  }

  function createCompareIcon(className, size) {
    return createSvgIcon(className, size, 1.9, function (svg) {
      var p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', 'M7 4v16M7 4l-3 3M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3');
      svg.appendChild(p);
    });
  }

  function createCloseIcon(size) {
    return createSvgIcon('', size, 2, function (svg) {
      var l1 = document.createElementNS(SVG_NS, 'line');
      l1.setAttribute('x1', '6');
      l1.setAttribute('y1', '6');
      l1.setAttribute('x2', '18');
      l1.setAttribute('y2', '18');
      svg.appendChild(l1);
      var l2 = document.createElementNS(SVG_NS, 'line');
      l2.setAttribute('x1', '18');
      l2.setAttribute('y1', '6');
      l2.setAttribute('x2', '6');
      l2.setAttribute('y2', '18');
      svg.appendChild(l2);
    });
  }

  function readList(key) {
    try {
      var raw = window.localStorage.getItem(key);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      return [];
    }
  }

  function writeList(key, list) {
    try {
      window.localStorage.setItem(key, JSON.stringify(list));
    } catch (err) {
      /* ignore storage errors in private mode */
    }
  }

  function getListKey(type) {
    return type === 'compare' ? COMPARE_KEY : WISHLIST_KEY;
  }

  function formatMoney(amount) {
    var safe = isNaN(amount) || amount < 0 ? 0 : amount;
    if (isCs) {
      return Math.round(safe).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0K\u010d';
    }
    return safe.toFixed(2).replace('.', ',') + '\u00a0\u20ac';
  }

  function parsePriceNumber(text) {
    if (!text) return 0;
    var cleaned = String(text)
      .replace(/[\u00a0\s]/g, '')
      .replace(/[^0-9,.\-]/g, '');
    if (!cleaned) return 0;
    var lastComma = cleaned.lastIndexOf(',');
    var lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else if (lastDot > lastComma && lastComma !== -1) {
      cleaned = cleaned.replace(/,/g, '');
    } else if (lastComma !== -1) {
      cleaned = cleaned.replace(',', '.');
    }
    var n = parseFloat(cleaned);
    return isNaN(n) ? 0 : n;
  }

  function isCartEmpty() {
    var cartLink = document.querySelector('header#header .navigation-buttons a.cart-count');
    if (!cartLink) return true;
    var nativeCount = cartLink.querySelector(':scope > i, .cart-count-badge');
    if (nativeCount) {
      var cnt = parseInt((nativeCount.textContent || '').trim(), 10);
      if (!isNaN(cnt) && cnt > 0) return false;
    }
    var priceEl = cartLink.querySelector('.cart-price');
    var priceText = priceEl ? (priceEl.textContent || '').trim() : '';
    if (!priceText || /pr[a\u00e1]zdn[y\u00fd]/i.test(priceText)) return true;
    return parsePriceNumber(priceText) <= 0;
  }

  function getLiveCartTotal() {
    var priceEl = document.querySelector('header#header .navigation-buttons a.cart-count .cart-price');
    if (!priceEl) return 0;
    var txt = (priceEl.textContent || '').trim();
    if (/pr[a\u00e1]zdn[y\u00fd]/i.test(txt)) return 0;
    return parsePriceNumber(txt);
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

  function enhanceHeaderUtils() {
    var navButtons = document.querySelector('header#header .navigation-buttons');
    var cartLink = navButtons && navButtons.querySelector('a.cart-count');
    if (!navButtons || !cartLink) return;

    if (!navButtons.querySelector('.lt-header-util--wishlist')) {
      var wishBtn = document.createElement('button');
      wishBtn.type = 'button';
      wishBtn.className = 'lt-header-util lt-header-util--wishlist';
      wishBtn.setAttribute('aria-label', isCs ? 'Obl\u00edben\u00e9' : 'Ob\u013e\u00faben\u00e9');
      wishBtn.setAttribute('data-lt-open-drawer', 'wishlist');

      var wishIconWrap = document.createElement('span');
      wishIconWrap.className = 'lt-header-util-icon';
      wishIconWrap.appendChild(createHeartIcon('', 19));
      var wishCount = document.createElement('span');
      wishCount.className = 'lt-util-count';
      wishCount.setAttribute('data-lt-wishlist-count', '');
      wishCount.hidden = true;
      wishCount.textContent = '0';
      wishIconWrap.appendChild(wishCount);
      wishBtn.appendChild(wishIconWrap);

      var wishLabel = document.createElement('span');
      wishLabel.className = 'lt-header-util-label';
      wishLabel.textContent = isCs ? 'Obl\u00edben\u00e9' : 'Ob\u013e\u00faben\u00e9';
      wishBtn.appendChild(wishLabel);

      navButtons.insertBefore(wishBtn, cartLink);
    }

    if (!navButtons.querySelector('.lt-header-util--compare')) {
      var cmpBtn = document.createElement('button');
      cmpBtn.type = 'button';
      cmpBtn.className = 'lt-header-util lt-header-util--compare';
      cmpBtn.setAttribute('aria-label', isCs ? 'Porovn\u00e1n\u00ed' : 'Porovnanie');
      cmpBtn.setAttribute('data-lt-open-drawer', 'compare');

      var cmpIconWrap = document.createElement('span');
      cmpIconWrap.className = 'lt-header-util-icon';
      cmpIconWrap.appendChild(createCompareIcon('', 19));
      var cmpCount = document.createElement('span');
      cmpCount.className = 'lt-util-count';
      cmpCount.setAttribute('data-lt-compare-count', '');
      cmpCount.hidden = true;
      cmpCount.textContent = '0';
      cmpIconWrap.appendChild(cmpCount);
      cmpBtn.appendChild(cmpIconWrap);

      var cmpLabel = document.createElement('span');
      cmpLabel.className = 'lt-header-util-label';
      cmpLabel.textContent = isCs ? 'Porovn\u00e1n\u00ed' : 'Porovnanie';
      cmpBtn.appendChild(cmpLabel);

      navButtons.insertBefore(cmpBtn, cartLink);
    }

    syncUtilCounts();
  }

  function extractProductFromCard(card) {
    var linkEl = card.querySelector('a.name') || card.querySelector('a.image');
    var url = linkEl ? (linkEl.getAttribute('href') || '#') : '#';
    var microEl = card.closest('[data-micro-product-id]');
    var id = (microEl && microEl.getAttribute('data-micro-product-id')) ||
      card.getAttribute('data-micro-identifier') ||
      url.replace(/^\/+|\/+$/g, '') ||
      'item';
    var title = ((card.querySelector('a.name') && card.querySelector('a.name').textContent) || '').trim();
    var imgEl = card.querySelector('a.image img') || card.querySelector('img');
    var img = imgEl ? (imgEl.getAttribute('data-src') || imgEl.getAttribute('src') || '') : '';
    var priceEl = card.querySelector('.price-final strong') || card.querySelector('.price-final');
    var price = priceEl ? (priceEl.textContent || '').trim() : '';
    var skuEl = card.querySelector('.p-code');
    var sku = skuEl ? (skuEl.textContent || '').replace(/\s+/g, ' ').trim() : '';
    return { id: String(id), title: title, url: url, img: img, price: price, sku: sku };
  }

  function enhanceProductCardActions() {
    var cards = document.querySelectorAll('.products.products-block .product .p');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      if (card.querySelector('.lt-pcard-actions')) continue;
      var item = extractProductFromCard(card);
      if (!item.title) continue;

      var wrap = document.createElement('div');
      wrap.className = 'lt-pcard-actions';

      var wishBtn = document.createElement('button');
      wishBtn.type = 'button';
      wishBtn.className = 'lt-pcard-icon-btn';
      wishBtn.setAttribute('data-lt-action', 'wishlist');
      wishBtn.setAttribute('data-lt-id', item.id);
      wishBtn.setAttribute('aria-pressed', 'false');
      wishBtn.setAttribute('aria-label', isCs ? 'P\u0159idat do obl\u00edben\u00fdch' : 'Prida\u0165 do ob\u013e\u00faben\u00fdch');
      wishBtn.appendChild(createHeartIcon('', 15));
      wrap.appendChild(wishBtn);

      var cmpBtn = document.createElement('button');
      cmpBtn.type = 'button';
      cmpBtn.className = 'lt-pcard-icon-btn';
      cmpBtn.setAttribute('data-lt-action', 'compare');
      cmpBtn.setAttribute('data-lt-id', item.id);
      cmpBtn.setAttribute('aria-pressed', 'false');
      cmpBtn.setAttribute('aria-label', isCs ? 'P\u0159idat k porovn\u00e1n\u00ed' : 'Prida\u0165 do porovnania');
      cmpBtn.appendChild(createCompareIcon('', 15));
      wrap.appendChild(cmpBtn);

      card.appendChild(wrap);
    }

    syncUtilCounts();
  }

  function syncUtilCounts() {
    var wishlist = readList(WISHLIST_KEY);
    var compare = readList(COMPARE_KEY);
    var wIds = {};
    var cIds = {};
    var i;

    for (i = 0; i < wishlist.length; i++) wIds[wishlist[i].id] = true;
    for (i = 0; i < compare.length; i++) cIds[compare[i].id] = true;

    var wBadges = document.querySelectorAll('[data-lt-wishlist-count]');
    for (i = 0; i < wBadges.length; i++) {
      wBadges[i].textContent = String(wishlist.length);
      wBadges[i].hidden = wishlist.length === 0;
    }

    var cBadges = document.querySelectorAll('[data-lt-compare-count]');
    for (i = 0; i < cBadges.length; i++) {
      cBadges[i].textContent = String(compare.length);
      cBadges[i].hidden = compare.length === 0;
    }

    var actionBtns = document.querySelectorAll('.lt-pcard-icon-btn[data-lt-action]');
    for (i = 0; i < actionBtns.length; i++) {
      var btn = actionBtns[i];
      var action = btn.getAttribute('data-lt-action');
      var id = btn.getAttribute('data-lt-id') || '';
      var active = action === 'compare' ? Boolean(cIds[id]) : Boolean(wIds[id]);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function ensureDrawerDialog() {
    var dialog = document.getElementById('ltDrawer');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'ltDrawer';
      dialog.className = 'lt-drawer';
      document.body.appendChild(dialog);
      dialog.addEventListener('click', function (e) {
        if (e.target === dialog && typeof dialog.close === 'function') {
          dialog.close();
        }
      });
    }
    return dialog;
  }

  function buildShippingMeter(total) {
    var ratio = Math.max(0, Math.min(1, total / FREE_SHIPPING_THRESHOLD));
    var remaining = Math.max(0, FREE_SHIPPING_THRESHOLD - total);
    var isFree = remaining <= 0.001;

    var meter = document.createElement('div');
    meter.className = 'lt-shipping-progress' + (isFree ? ' is-free' : '');

    var text = document.createElement('div');
    text.className = 'lt-shipping-progress-text';
    if (isFree) {
      text.textContent = isCs
        ? 'M\u00e1te dopravu zdarma!'
        : 'M\u00e1te dopravu zadarmo!';
    } else {
      text.textContent = isCs
        ? 'Do dopravy zdarma zb\u00fdv\u00e1 ' + formatMoney(remaining)
        : 'Do dopravy zadarmo ch\u00fdba ' + formatMoney(remaining);
    }
    meter.appendChild(text);

    var bar = document.createElement('div');
    bar.className = 'lt-shipping-progress-bar';
    var fill = document.createElement('span');
    fill.className = 'lt-shipping-progress-fill';
    fill.style.setProperty('--lt-ship-scale', String(ratio));
    bar.appendChild(fill);
    meter.appendChild(bar);

    return meter;
  }

  function renderDrawerHead(titleText) {
    var head = document.createElement('div');
    head.className = 'lt-drawer-head';
    var title = document.createElement('h2');
    title.className = 'lt-drawer-title';
    title.textContent = titleText;
    head.appendChild(title);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'lt-icon-close';
    closeBtn.setAttribute('data-lt-drawer-close', '');
    closeBtn.setAttribute('aria-label', isCs ? 'Zav\u0159\u00edt' : 'Zavrie\u0165');
    closeBtn.appendChild(createCloseIcon(18));
    head.appendChild(closeBtn);
    return head;
  }

  function openListDrawer(type) {
    var dialog = ensureDrawerDialog();
    var isCompare = type === 'compare';
    var list = readList(getListKey(type));
    var titleText = isCompare
      ? (isCs ? 'Porovn\u00e1n\u00ed' : 'Porovnanie') + ' (' + list.length + '/' + COMPARE_MAX + ')'
      : (isCs ? 'Obl\u00edben\u00e9' : 'Ob\u013e\u00faben\u00e9') + ' (' + list.length + ')';

    dialog.setAttribute('data-lt-drawer-mode', type);
    dialog.setAttribute('aria-label', titleText);
    dialog.innerHTML = '';
    dialog.appendChild(renderDrawerHead(titleText));

    var body = document.createElement('div');
    body.className = 'lt-drawer-body';

    if (list.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'lt-drawer-empty';
      var p = document.createElement('p');
      p.textContent = isCompare
        ? (isCs
            ? 'Zat\u00edm nem\u00e1te nic k porovn\u00e1n\u00ed. Klikn\u011bte na ikonu \u21c5 u produktu.'
            : 'Zatia\u013e nem\u00e1te ni\u010d na porovnanie. Kliknite na ikonu \u21c5 pri produkte.')
        : (isCs
            ? 'Zat\u00edm nem\u00e1te \u017e\u00e1dn\u00e9 obl\u00edben\u00e9 produkty. Klikn\u011bte na srd\u00ed\u010dko u produktu.'
            : 'Zatia\u013e nem\u00e1te \u017eiadne ob\u013e\u00faben\u00e9 produkty. Kliknite na srdie\u010dko pri produkte.');
      empty.appendChild(p);
      body.appendChild(empty);
    } else {
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        var row = document.createElement('div');
        row.className = 'lt-drawer-item';

        var imgLink = document.createElement('a');
        imgLink.href = item.url || '#';
        imgLink.className = 'lt-drawer-item-img-wrap';
        if (item.img) {
          var img = document.createElement('img');
          img.src = item.img;
          img.alt = item.title || '';
          img.className = 'lt-drawer-item-img';
          imgLink.appendChild(img);
        }
        row.appendChild(imgLink);

        var main = document.createElement('div');
        main.className = 'lt-drawer-item-main';

        var top = document.createElement('div');
        top.className = 'lt-drawer-item-top';
        var nameLink = document.createElement('a');
        nameLink.href = item.url || '#';
        nameLink.className = 'lt-drawer-item-title';
        nameLink.textContent = item.title || '';
        top.appendChild(nameLink);

        var rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'lt-drawer-item-remove';
        rmBtn.setAttribute('data-lt-remove-type', type);
        rmBtn.setAttribute('data-lt-remove-id', item.id);
        rmBtn.setAttribute('aria-label', isCs ? 'Odebrat' : 'Odstr\u00e1ni\u0165');
        rmBtn.appendChild(createCloseIcon(15));
        top.appendChild(rmBtn);
        main.appendChild(top);

        if (item.sku) {
          var skuEl = document.createElement('div');
          skuEl.className = 'lt-drawer-item-sku';
          skuEl.textContent = item.sku;
          main.appendChild(skuEl);
        }

        if (item.price) {
          var priceEl = document.createElement('div');
          priceEl.className = 'lt-drawer-item-price';
          priceEl.textContent = item.price;
          main.appendChild(priceEl);
        }

        row.appendChild(main);
        body.appendChild(row);
      }
    }

    dialog.appendChild(body);

    var foot = document.createElement('div');
    foot.className = 'lt-drawer-foot';
    var cta = document.createElement('a');
    cta.href = '/elektricke-grily/';
    cta.className = 'lt-drawer-btn lt-drawer-btn--primary';
    cta.textContent = isCs ? 'P\u0159ej\u00edt na elektrick\u00e9 grily' : 'Prejs\u0165 na elektrick\u00e9 grily';
    foot.appendChild(cta);

    if (list.length > 0) {
      var clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'lt-drawer-btn lt-drawer-btn--secondary';
      clearBtn.setAttribute('data-lt-clear-list', type);
      clearBtn.textContent = isCs ? 'Vymazat seznam' : 'Vymaza\u0165 zoznam';
      foot.appendChild(clearBtn);
    }

    dialog.appendChild(foot);

    if (!dialog.open && typeof dialog.showModal === 'function') {
      dialog.showModal();
    }
  }

  var cartHoverTimer = null;
  var toastObserver = null;
  var toastBound = false;

  function positionCartPopover() {
    var cartLink = document.querySelector('header#header .navigation-buttons a.cart-count');
    if (!cartLink || window.innerWidth < 768) return;
    var rect = cartLink.getBoundingClientRect();
    var topPx = Math.max(8, Math.round(rect.bottom + 6));
    var rightPx = Math.max(12, Math.round(window.innerWidth - rect.right));
    root.style.setProperty('--lt-cart-pop-top', topPx + 'px');
    root.style.setProperty('--lt-cart-pop-right', rightPx + 'px');
  }

  function closeCartWidget() {
    if (cartHoverTimer) {
      window.clearTimeout(cartHoverTimer);
      cartHoverTimer = null;
    }
    document.body.classList.remove('cart-window-visible', 'user-action-visible');
    var cartLink = document.querySelector('header#header .navigation-buttons a.cart-count');
    if (cartLink) cartLink.setAttribute('aria-expanded', 'false');
  }

  function syncCartWidgetUI() {
    if (isCheckoutPage()) return;
    var oldBackdrop = document.querySelector('.lt-cart-backdrop');
    if (oldBackdrop && oldBackdrop.parentNode) oldBackdrop.parentNode.removeChild(oldBackdrop);

    positionCartPopover();

    var widget = document.getElementById('cart-widget');
    if (!widget) return;
    var inner = widget.querySelector('.popup-widget-inner');
    if (!inner) return;

    var oldHead = inner.querySelector('.lt-cw-head');
    if (oldHead && oldHead.parentNode) oldHead.parentNode.removeChild(oldHead);

    var total = getLiveCartTotal();
    var oldMeter = inner.querySelector('.lt-cw-shipping');
    var newMeter = buildShippingMeter(total);
    newMeter.classList.add('lt-cw-shipping');
    if (oldMeter) {
      inner.replaceChild(newMeter, oldMeter);
    } else {
      inner.insertBefore(newMeter, inner.firstChild);
    }
  }

  function enhanceToastMessages() {
    var msgs = document.querySelectorAll('.messages .msg');
    for (var i = 0; i < msgs.length; i++) {
      var msg = msgs[i];
      if (msg.querySelector('.lt-toast-close')) continue;
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'lt-toast-close';
      closeBtn.setAttribute('data-lt-toast-close', '');
      closeBtn.setAttribute('aria-label', isCs ? 'Zav\u0159\u00edt' : 'Zavrie\u0165');
      closeBtn.appendChild(createCloseIcon(16));
      msg.appendChild(closeBtn);
    }
  }

  function bindToastInteractions() {
    if (toastBound) return;
    toastBound = true;

    document.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest && e.target.closest('[data-lt-toast-close]');
      if (!btn) return;
      var msg = btn.closest('.msg');
      if (msg && msg.parentNode) msg.parentNode.removeChild(msg);
    });

    if (typeof MutationObserver === 'function' && !toastObserver && document.body) {
      toastObserver = new MutationObserver(function (mutations) {
        var needsCheck = false;
        for (var i = 0; i < mutations.length; i++) {
          var added = mutations[i].addedNodes;
          for (var j = 0; j < added.length; j++) {
            var node = added[j];
            if (node.nodeType !== 1) continue;
            if (
              (node.matches && node.matches('.messages, .msg')) ||
              (node.querySelector && node.querySelector('.msg'))
            ) {
              needsCheck = true;
              break;
            }
          }
          if (needsCheck) break;
        }
        if (needsCheck) enhanceToastMessages();
      });
      toastObserver.observe(document.body, { childList: true, subtree: true });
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
            syncCartWidgetUI();
          });
        }
        observedCartLink = cartLink;
        cartObserver.observe(cartLink, { childList: true, subtree: true, characterData: true });
      }
      cartSyncing = false;
    }

    syncCartWidgetUI();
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

  function bindDrawerInteractions() {
    if (drawerBound) return;
    drawerBound = true;

    /* Direct navigation to /kosik/ on desktop left-click (hover shows compact popover) */
    document.addEventListener('click', function (e) {
      var target = e.target;
      if (!target || !target.closest) return;

      var cartLink = target.closest('header#header .navigation-buttons a.cart-count');
      if (cartLink && window.innerWidth >= 768 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
        e.preventDefault();
        e.stopPropagation();
        closeCartWidget();
        window.location.href = cartLink.getAttribute('href') || '/kosik/';
      }
    }, true);

    /* Position compact cart popover on hover-in, auto-close cleanly on hover-out */
    document.addEventListener('pointerover', function (e) {
      var target = e.target;
      if (!target || !target.closest || window.innerWidth < 768) return;
      if (target.closest('header#header .navigation-buttons a.cart-count, #cart-widget')) {
        if (cartHoverTimer) {
          window.clearTimeout(cartHoverTimer);
          cartHoverTimer = null;
        }
        positionCartPopover();
      }
    });

    document.addEventListener('pointerout', function (e) {
      var target = e.target;
      if (!target || !target.closest || window.innerWidth < 768) return;
      if (!target.closest('header#header .navigation-buttons a.cart-count, #cart-widget')) return;
      var related = e.relatedTarget;
      if (related && related.closest && related.closest('header#header .navigation-buttons a.cart-count, #cart-widget')) {
        return;
      }
      if (cartHoverTimer) window.clearTimeout(cartHoverTimer);
      cartHoverTimer = window.setTimeout(function () {
        closeCartWidget();
      }, 180);
    });

    window.addEventListener('scroll', function () {
      if (document.body.classList.contains('cart-window-visible')) {
        positionCartPopover();
      }
    }, { passive: true });

    window.addEventListener('resize', function () {
      if (document.body.classList.contains('cart-window-visible')) {
        positionCartPopover();
      }
    }, { passive: true });

    document.addEventListener('click', function (e) {
      var target = e.target;
      if (!target || !target.closest) return;

      var openBtn = target.closest('[data-lt-open-drawer]');
      if (openBtn) {
        e.preventDefault();
        openListDrawer(openBtn.getAttribute('data-lt-open-drawer'));
        return;
      }

      var closeDrawerBtn = target.closest('[data-lt-drawer-close]');
      if (closeDrawerBtn) {
        var dlg = document.getElementById('ltDrawer');
        if (dlg && dlg.open && typeof dlg.close === 'function') dlg.close();
        return;
      }

      if (target.closest('[data-lt-cart-close]')) {
        closeCartWidget();
        return;
      }

      /* Clicking anywhere outside the cart button & popover dismisses popover immediately */
      if (
        document.body.classList.contains('cart-window-visible') &&
        !target.closest('#cart-widget') &&
        !target.closest('header#header .navigation-buttons a.cart-count')
      ) {
        closeCartWidget();
      }

      var rmBtn = target.closest('[data-lt-remove-id]');
      if (rmBtn) {
        var rmType = rmBtn.getAttribute('data-lt-remove-type') || 'wishlist';
        var rmId = rmBtn.getAttribute('data-lt-remove-id');
        var rmKey = getListKey(rmType);
        var updated = readList(rmKey).filter(function (entry) { return entry.id !== rmId; });
        writeList(rmKey, updated);
        syncUtilCounts();
        openListDrawer(rmType);
        return;
      }

      var clearBtn = target.closest('[data-lt-clear-list]');
      if (clearBtn) {
        var clrType = clearBtn.getAttribute('data-lt-clear-list') || 'wishlist';
        writeList(getListKey(clrType), []);
        syncUtilCounts();
        openListDrawer(clrType);
        return;
      }

      var actionBtn = target.closest('.lt-pcard-icon-btn[data-lt-action]');
      if (actionBtn) {
        e.preventDefault();
        e.stopPropagation();
        var card = actionBtn.closest('.p');
        if (!card) return;
        var type = actionBtn.getAttribute('data-lt-action');
        var key = getListKey(type);
        var item = extractProductFromCard(card);
        var list = readList(key);
        var existsIdx = -1;
        for (var i = 0; i < list.length; i++) {
          if (list[i].id === item.id) { existsIdx = i; break; }
        }
        if (existsIdx >= 0) {
          list.splice(existsIdx, 1);
        } else {
          if (type === 'compare' && list.length >= COMPARE_MAX) {
            list.shift();
          }
          list.push(item);
        }
        writeList(key, list);
        syncUtilCounts();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && document.body.classList.contains('cart-window-visible')) {
        closeCartWidget();
      }
    });

    if (typeof MutationObserver === 'function' && !bodyClassObserver && document.body) {
      bodyClassObserver = new MutationObserver(function () {
        if (document.body.classList.contains('cart-window-visible')) {
          syncCartWidgetUI();
        }
      });
      bodyClassObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
  }

  function initHeaderParity() {
    if (isCheckoutPage()) return;
    enhanceTopbarInfo();
    enhanceSearchBar();
    enhanceHeaderUtils();
    enhanceProductCardActions();
    syncHeaderCart();
    enhanceNavSale();
    bindDrawerInteractions();
  }

  /* 6. Re-run safe idempotent enhancers on initial load & Shoptet AJAX updates */
  function onShoptetUpdate() {
    syncCookieOffset();
    initMenuImages();
    initHeaderParity();
    enhanceToastMessages();
    bindToastInteractions();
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
