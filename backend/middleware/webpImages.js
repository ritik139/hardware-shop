// Sends a WebP copy of a product photo to browsers that support it (about 30-70% smaller),
// and the normal JPG/PNG to everything else. The HTML keeps using the same image URLs.
//
//   /images/x.jpg          -> x.webp        (full size)   if it exists
//   /images/x.jpg?w=640    -> x-640.webp    (card size)   else x.webp
//   /images/x.jpg?w=360    -> x-360.webp    (thumbnail)   else x-640.webp, else x.webp
//
// If a WebP file does not exist (script not run yet / new photo) the original is served,
// so nothing can ever break. Create the WebP files with:  python make-webp.py
const fs = require("fs");
const path = require("path");

const IMG = /\.(jpe?g|png)$/i;
const MONTH = "public, max-age=2592000"; // 30 days

module.exports = function webpImages(imagesDir) {
  const root = path.resolve(imagesDir);
  // remember "does this file exist?" for a minute so we don't hit the disk on every request
  const seen = new Map();
  const exists = (file) => {
    const hit = seen.get(file);
    const now = Date.now();
    if (hit && now - hit.t < 60000) return hit.ok;
    let ok = false;
    try { ok = fs.statSync(file).isFile(); } catch (e) { ok = false; }
    seen.set(file, { ok, t: now });
    if (seen.size > 5000) seen.clear();
    return ok;
  };

  return function webpImagesMiddleware(req, res, next) {
    if ((req.method !== "GET" && req.method !== "HEAD") || !IMG.test(req.path)) return next();
    res.vary("Accept"); // same URL can answer with WebP or JPG, so caches must key on Accept
    if (!/image\/webp/i.test(req.headers.accept || "")) return next();

    let rel;
    try { rel = decodeURIComponent(req.path); } catch (e) { return next(); }
    const abs = path.resolve(root, "." + rel.replace(/\\/g, "/"));
    if (!abs.startsWith(root + path.sep)) return next(); // never leave the images folder
    const base = abs.replace(IMG, "");

    const w = parseInt(req.query.w, 10) || 0;
    const candidates =
      w && w <= 360 ? [base + "-360.webp", base + "-640.webp", base + ".webp"]
      : w && w <= 640 ? [base + "-640.webp", base + ".webp"]
      : [base + ".webp"];
    const file = candidates.find(exists);
    if (!file) return next();

    res.sendFile(file, { headers: { "Content-Type": "image/webp", "Cache-Control": MONTH, Vary: "Accept" } }, (err) => {
      if (err && !res.headersSent) next();
    });
  };
};