const CatalogOverride = require("../models/CatalogOverride");

const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const KEY_OK = /^[a-z0-9][a-z0-9-]{0,199}$/;
const IMG_URL = "/api/overrides/image/";
const slotOf = (i) => (i < 0 ? "m" : "p" + i); // index -1 = the item's MAIN photo (the one on the product card)
const MAX_IMG_CHARS = 2_500_000; // about 1.8 MB of picture per photo
const SERVABLE = /^data:(image\/(?:png|jpe?g|webp|gif|avif));base64,/i;
const BASE64 = /^[A-Za-z0-9+/=]+$/;

// A new photo must be a real image sent as base64 text. Anything else is refused.
function isNewImage(v) {
  if (typeof v !== "string" || v.length > MAX_IMG_CHARS) return false;
  const m = SERVABLE.exec(v.slice(0, 40));
  return !!m && BASE64.test(v.slice(m[0].length));
}

// What the website and the admin page receive. Photos are links (not megabytes of base64).
function toPublic(doc) {
  const v = doc.updatedAt ? new Date(doc.updatedAt).getTime() : 0;
  return {
    key: doc.key,
    title: doc.title || "",
    displayName: doc.displayName || "",
    description: doc.description || "",
    price: typeof doc.price === "number" ? doc.price : null,
    hidden: !!doc.hidden,
    photos: (doc.photos || []).map((p) => ({ index: p.index, url: `${IMG_URL}${doc.key}/${slotOf(p.index)}?v=${v}` })),
    finishes: (doc.finishes || []).map((f, i) => ({
      name: f.name,
      swatchColor: f.swatchColor || "#c9a24b",
      url: f.image ? `${IMG_URL}${doc.key}/f${i}?v=${v}` : "",
    })),
  };
}

// GET /api/overrides  (public) -> { "<key>": {...}, ... }  (only items that were changed)
async function getAll(req, res) {
  try {
    const docs = await CatalogOverride.find({}).lean();
    const out = {};
    docs.forEach((d) => (out[d.key] = toPublic(d)));
    res.set("Cache-Control", "no-cache"); // tiny reply; admin changes show at once
    res.json(out);
  } catch (err) {
    console.error("overrides getAll error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
}

// GET /api/overrides/image/:key/:slot   slot = m (main photo), p<index> (replaced gallery photo) or f<n> (added finish photo)
async function getImage(req, res) {
  try {
    const { key, slot } = req.params;
    const s = /^(?:(m)|([pf])(\d{1,3}))$/.exec(slot || "");
    if (!KEY_OK.test(key) || !s) return res.status(404).end();
    const doc = await CatalogOverride.findOne({ key }).lean();
    if (!doc) return res.status(404).end();
    const n = s[1] ? -1 : Number(s[3]);
    const data = s[2] === "f" ? (doc.finishes || [])[n]?.image : (doc.photos || []).find((p) => p.index === n)?.image;
    const m = typeof data === "string" && SERVABLE.exec(data.slice(0, 40));
    if (!m) return res.status(404).end();
    res.set({
      "Content-Type": m[1].toLowerCase(),
      "Cache-Control": "public, max-age=31536000, immutable", // the link changes (?v=) after every edit
      "X-Content-Type-Options": "nosniff",
    });
    res.send(Buffer.from(data.slice(m[0].length), "base64"));
  } catch (err) {
    console.error("overrides getImage error:", err.message);
    res.status(500).end();
  }
}

// GET /api/overrides/admin/all  (admin)
async function adminAll(req, res) {
  try {
    const docs = await CatalogOverride.find({}).lean();
    res.json(docs.map(toPublic));
  } catch (err) {
    console.error("overrides adminAll error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
}

// PUT /api/overrides/admin/:key  (admin) — saves the whole state of one item
// body: { title, price, hidden, photos:[{index, image}], finishes:[{name, swatchColor, image}] }
// image = a new picture (data URL) OR the link we sent earlier (= keep the stored one)
async function adminSave(req, res) {
  try {
    const key = req.params.key;
    if (!KEY_OK.test(key)) return res.status(400).json({ message: "Bad item key" });
    const b = req.body || {};
    const old = (await CatalogOverride.findOne({ key }).lean()) || { photos: [], finishes: [] };

    // new name / description (both optional). < > " ` \ are removed because names are also shown inside page markup and links
    const displayName = text(b.displayName, 150).replace(/[<>"`\\]/g, "").replace(/\s+/g, " ").trim();
    const description = text(typeof b.description === "string" ? b.description.replace(/\r\n?/g, "\n") : "", 2000).replace(/[<>]/g, "");

    let price = null;
    if (b.price !== null && b.price !== undefined && b.price !== "") {
      price = typeof b.price === "number" ? b.price : Number(b.price);
      if (!Number.isFinite(price) || price <= 0 || price > 10000000) return res.status(400).json({ message: "Price must be a number above 0 (leave it empty to keep the catalogue price)" });
    }

    const photos = [];
    for (const p of (Array.isArray(b.photos) ? b.photos : []).slice(0, 60)) {
      const index = Number(p && p.index);
      if (!Number.isInteger(index) || index < -1 || index > 99) return res.status(400).json({ message: "Bad photo position" });
      if (photos.some((x) => x.index === index)) continue;
      if (isNewImage(p.image)) photos.push({ index, image: p.image });
      else if (typeof p.image === "string" && p.image.split("?")[0].endsWith(`${IMG_URL}${key}/${slotOf(index)}`)) {
        const kept = (old.photos || []).find((x) => x.index === index);
        if (kept) photos.push(kept);
      } else return res.status(400).json({ message: "Photo must be a JPG, PNG or WebP picture under 1.8 MB" });
    }

    const finishes = [];
    for (const f of (Array.isArray(b.finishes) ? b.finishes : []).slice(0, 30)) {
      // the finish name travels inside links and cart keys, so characters that act as separators (| ::) or as HTML are removed
      const name = text(f && f.name, 60).replace(/[<>"'`|\\]/g, "").replace(/:{2,}/g, ":").trim();
      if (!name) continue;
      const color = text(f.swatchColor, 20);
      let image = "";
      if (isNewImage(f.image)) image = f.image;
      else if (typeof f.image === "string" && f.image.includes(IMG_URL)) {
        const m = /\/f(\d{1,3})\?/.exec(f.image + "?");
        const kept = m && (old.finishes || [])[Number(m[1])];
        if (kept && kept.image) image = kept.image;
      } else if (f.image) return res.status(400).json({ message: `Photo of finish "${name}" must be a JPG, PNG or WebP picture under 1.8 MB` });
      finishes.push({ name, swatchColor: /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i.test(color) ? color : "#c9a24b", image });
    }

    const hidden = b.hidden === true;
    if (price === null && !hidden && !photos.length && !finishes.length && !displayName && !description) {
      await CatalogOverride.deleteOne({ key }); // nothing changed any more = back to the original catalogue
      return res.json({ key, reset: true });
    }
    const doc = await CatalogOverride.findOneAndUpdate(
      { key },
      { key, title: text(b.title, 150), displayName, description, price, hidden, photos, finishes },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    res.json(toPublic(doc));
  } catch (err) {
    console.error("overrides adminSave error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
}

// DELETE /api/overrides/admin/:key  (admin) — back to the original catalogue item
async function adminReset(req, res) {
  try {
    if (!KEY_OK.test(req.params.key)) return res.status(400).json({ message: "Bad item key" });
    await CatalogOverride.deleteOne({ key: req.params.key });
    res.json({ key: req.params.key, reset: true });
  } catch (err) {
    console.error("overrides adminReset error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
}

module.exports = { getAll, getImage, adminAll, adminSave, adminReset };