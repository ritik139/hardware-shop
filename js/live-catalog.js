/* =========================================================
   KORRAZ LIVE CATALOGUE  (shared by every page)
   Products added / edited / hidden in the admin panel are fetched ONCE here and
     1) put into the site search (name, category, finishes) on every page, together with what was changed in
      Admin > Catalogue (new name, new photo, extra finishes, hidden items), and
     2) handed to pages that show categories (collection.html, products.html)
        through  window.KORRAZ_LIVE_PROMISE  (resolves to the list, or [] if the backend is down).
   The fixed catalogue in js/search-data.js keeps working even when the backend is unreachable.
   ========================================================= */
(function () {
  if (window.KORRAZ_LIVE_PROMISE) return;
  var norm = function (v) { return String(v || '').trim().toLowerCase(); };

  function addToSearch(list) {
    var index = window.KORRAZ_SEARCH;
    if (!Array.isArray(index) || !Array.isArray(list)) return;
    if (index.__liveAdded) return;
    index.__liveAdded = true;

    /* existing category names, so "key hole" typed in the admin joins the real "Key Hole" category */
    var canon = {};
    index.forEach(function (it) {
      var m = /^products\.html\?cat=([^&]+)$/.exec(it && it.url || '');
      if (m) { try { var n = decodeURIComponent(m[1]); canon[norm(n)] = n; } catch (e) {} }
    });

    list.slice().reverse().forEach(function (doc) { /* oldest first, so the newest ends up first among the new ones */
      var cat = String(doc.category || '').trim(), title = String(doc.title || '').trim();
      if (!cat || !title || !doc.slug) return;
      var catName = canon[norm(cat)];
      var finishes = (doc.finishes || []).map(function (f) { return f && f.name; }).filter(Boolean);
      if (!catName) { /* a brand-new category: it becomes searchable as a category too */
        catName = cat; canon[norm(cat)] = cat;
        index.push({ name: cat, sub: 'Latest additions', parent: '', img: doc.image || '', url: 'products.html?cat=' + encodeURIComponent(cat) });
      }
      var item = {
        name: title, sub: doc.subText || catName, parent: catName, cat: catName,
        img: doc.image || '', url: 'product-detail.html?id=' + encodeURIComponent(doc.slug)
      };
      if (finishes.length) item.colors = finishes;
      index.push(item);
    });
  }

  /* Admin > Catalogue changes to the ~80 fixed items, applied to their search entries:
       hidden       -> the item leaves the search
       new name     -> the search finds (and shows) the NEW name; the link keeps the original id so cart / photos / price still match
       new photo    -> the search thumbnail changes
       new finish   -> the item can be found by that finish name */
  function catalogKey(cat, name) { /* same key the admin panel and the product pages use */
    return (cat + '-' + name).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  }
  function applyOverridesToSearch(map) {
    var index = window.KORRAZ_SEARCH;
    if (!Array.isArray(index) || !map || typeof map !== 'object' || Array.isArray(map)) return;
    if (index.__ovApplied) return;
    index.__ovApplied = true;
    for (var i = index.length - 1; i >= 0; i--) {
      var it = index[i], u = it && it.url;
      if (typeof u !== 'string' || u.indexOf('product-detail.html?') !== 0) continue;
      var q;
      try { q = new URLSearchParams(u.slice(u.indexOf('?') + 1)); } catch (e) { continue; }
      if (q.get('src') !== 'catalog') continue;
      var key = catalogKey(q.get('cat') || 'Hardware', q.get('name') || '');
      var ov = map[key];
      if (!ov) continue;
      if (ov.hidden) { index.splice(i, 1); continue; }
      var dn = String(ov.displayName || '').trim();
      if (dn && dn !== it.name) {
        it.name = dn;
        q.set('name', dn); q.set('id', key);
        it.url = 'product-detail.html?' + q.toString();
      }
      var pic = null;
      (ov.photos || []).forEach(function (p) {
        if (p && p.url && (p.index === -1 || (p.index === 0 && !(pic && pic.index === -1)))) pic = p;
      });
      if (pic) it.img = pic.url;
      if (ov.finishes && ov.finishes.length) {
        var cs = (it.colors || []).slice();
        ov.finishes.forEach(function (f) { if (f && f.name && cs.indexOf(f.name) < 0) cs.push(f.name); });
        it.colors = cs;
      }
    }
  }

  var productsP = fetch('/api/products', { cache: 'no-cache' })
    .then(function (r) { return r.ok ? r.json() : []; })
    .catch(function () { return []; });
  var overridesP = new Promise(function (resolve) { /* never keep the page waiting for a slow backend */
    var t = setTimeout(function () { resolve({}); }, 1500);
    fetch('/api/overrides', { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (m) { clearTimeout(t); resolve(m); }, function () { clearTimeout(t); resolve({}); });
  });

  window.KORRAZ_LIVE_PROMISE = Promise.all([productsP, overridesP])
    .then(function (r) {
      var list = Array.isArray(r[0]) ? r[0] : [];
      addToSearch(list);
      applyOverridesToSearch(r[1]);
      return list;
    })
    .catch(function () { return []; });
})();

/* Back / forward button can restore an old copy of the page from memory; reload it so products the admin
   removed (or added) in the meantime are right on screen. */
window.addEventListener('pageshow', function (e) { if (e.persisted) location.reload(); });