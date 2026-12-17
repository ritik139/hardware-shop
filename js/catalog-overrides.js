/* =========================================================
   KORRAZ CATALOGUE OVERRIDES  (shared by products.html and product-detail.html)
   The ~80 fixed items live in products.html. What the admin changes in
   Admin Panel > Catalogue (a new photo, extra finishes, a price, hide) is stored in the
   database and applied ON TOP of those items here, every time a page loads.
   If the backend is down the pages simply show the original catalogue.
   ========================================================= */
(function () {
  if (window.KORRAZ_OVERRIDES_PROMISE) return;

  /* same id the site already uses for a catalogue item: category + name */
  window.korrazCatalogKey = function (cat, name) {
    return (cat + '-' + name).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  };

  var lateResolve;
  /* KORRAZ_OVERRIDES_LATE = the real answer of the backend, however long it takes (no time limit). Pages show themselves first and apply it when it arrives. */
  window.KORRAZ_OVERRIDES_LATE = new Promise(function (r) { lateResolve = r; }).then(function (map) {
    return (map && typeof map === 'object' && !Array.isArray(map)) ? map : {};
  });

  window.KORRAZ_OVERRIDES_PROMISE = new Promise(function (resolve) {
    var done = false;
    function fin(v) { if (!done) { done = true; resolve(v); } }
    setTimeout(function () { fin({}); }, 2500); /* never keep a page waiting for a slow backend */
    if (/[?&]noov=1/.test(location.search)) { lateResolve({}); return fin({}); } /* admin catalogue page loads the ORIGINAL list this way */
    fetch('/api/overrides', { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (v) { lateResolve(v); fin(v); }, function () { lateResolve({}); fin({}); });
  }).then(function (map) {
    window.KORRAZ_OVERRIDES = (map && typeof map === 'object' && !Array.isArray(map)) ? map : {};
    return window.KORRAZ_OVERRIDES;
  });

  /* Applies one override to an item-like object { img, images, colors, specs }. Returns true if it changed anything. */
  window.korrazApplyOverride = function (item, ov) {
    if (!item || !ov) return false;
    var changed = false;
    var imgs = (item.images && item.images.length) ? item.images.slice() : (item.img ? [item.img] : []);
    var oldImgs = imgs.slice();

    (ov.photos || []).forEach(function (p) {
      if (!p || !p.url) return;
      if (p.index === -1) { /* MAIN photo (card / first picture): also swap the same picture inside the gallery */
        var cur = item.img, at0 = imgs.indexOf(cur);
        if (at0 > -1) imgs[at0] = p.url;
        item.img = p.url; changed = true; return;
      }
      if (p.index < 0) return;
      if (p.index < imgs.length) { imgs[p.index] = p.url; changed = true; }
      else if (p.index === imgs.length) { imgs.push(p.url); changed = true; }
    });
    var hasMain = (ov.photos || []).some(function (p) { return p && p.index === -1 && p.url; });
    if (!hasMain) { /* no explicit main photo: the main photo follows the gallery photo it was equal to */
      if (item.img) { var at = oldImgs.indexOf(item.img); if (at > -1 && imgs[at] !== oldImgs[at]) item.img = imgs[at]; }
      else if (imgs.length) item.img = imgs[0];
    }

    var colors = (item.colors || []).slice();
    (ov.finishes || []).forEach(function (f) {
      if (!f || !f.name || colors.indexOf(f.name) > -1) return; /* already there (e.g. link built from an overridden list) */
      colors.push(f.name);
      imgs.push(f.url || imgs[0] || item.img || ''); /* keeps "photo number = finish number" */
      if (f.swatchColor) (window.KORRAZ_EXTRA_HEX = window.KORRAZ_EXTRA_HEX || {})[f.name] = f.swatchColor;
      changed = true;
    });
    (ov.finishes || []).forEach(function (f) { if (f && f.name && f.swatchColor) (window.KORRAZ_EXTRA_HEX = window.KORRAZ_EXTRA_HEX || {})[f.name] = f.swatchColor; });

    if (changed) { item.images = imgs; if (colors.length) item.colors = colors; }

    if (typeof ov.price === 'number') {
      var specs = (item.specs || []).filter(function (r) { return !/^(MRP|Finish-wise Pricing)$/i.test(r && r[0]); });
      specs.push(['MRP', '\u20B9' + Number(ov.price).toLocaleString('en-IN') + ' / Pcs']);
      item.specs = specs; changed = true;
    }
    /* New name (admin > Catalogue). The original id stays in item.ovKey, so cart / wishlist / admin changes keep matching. */
    var dn = typeof ov.displayName === 'string' ? ov.displayName.trim() : '';
    if (dn) {
      if (typeof item.name === 'string' && item.name !== dn) { item.name = dn; changed = true; }
      if (typeof item.title === 'string' && item.title !== dn) { item.title = dn; changed = true; }
      if (ov.key && (typeof item.name === 'string' || typeof item.title === 'string')) item.ovKey = ov.key;
    }
    /* New description (shown on the product page) */
    if (typeof ov.description === 'string' && ov.description.trim()) { item.desc = ov.description.trim(); changed = true; }

    return changed;
  };
})();