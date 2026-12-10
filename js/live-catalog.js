/* =========================================================
   KORRAZ LIVE CATALOGUE  (shared by every page)
   Products added / edited / hidden in the admin panel are fetched ONCE here and
     1) put into the site search (name, category, finishes) on every page, and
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

  window.KORRAZ_LIVE_PROMISE = fetch('/api/products', { cache: 'no-cache' })
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (list) { list = Array.isArray(list) ? list : []; addToSearch(list); return list; })
    .catch(function () { return []; });
})();

/* Back / forward button can restore an old copy of the page from memory; reload it so products the admin
   removed (or added) in the meantime are right on screen. */
window.addEventListener('pageshow', function (e) { if (e.persisted) location.reload(); });