const mongoose = require("mongoose");

/**
 * Admin changes on top of the FIXED catalogue (the ~80 items written in products.html).
 * One document per catalogue item. The item itself is never edited in the HTML file:
 * the website applies this on top of it when a page loads.
 */
const overrideSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true }, // same id the site uses: "brass-tower-bolt-step-xylo"
    title: { type: String },                               // ORIGINAL catalogue name, only for the admin list
    displayName: { type: String, default: "" },            // new name shown on the site ("" = keep the catalogue name). `key` never changes, so cart / wishlist keep working
    description: { type: String, default: "" },            // new description for the product page ("" = keep the standard one)
    price: { type: Number, min: 0, default: null },        // null = keep what the catalogue already says
    hidden: { type: Boolean, default: false },             // true = do not show this item on the site
    photos: [{ _id: false, index: Number, image: String }], // replaced photos: position in the item's photo list -> new image (data URL)
    finishes: [{ _id: false, name: String, swatchColor: String, image: String }], // extra finishes added by the admin
  },
  { timestamps: true }
);

module.exports = mongoose.model("CatalogOverride", overrideSchema);