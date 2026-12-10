const express = require("express");
const router = express.Router();
const {
  getAllProducts,
  getProductImage,
  getProductImageAdmin,
  getProductBySlug,
  getAllProductsAdmin,
  getProductAdminById,
  createProduct,
  updateProduct,
  deleteProduct,
} = require("../controllers/productController");
const { requireAdmin } = require("../middleware/authMiddleware");

// ===== Admin routes (protected) — must be defined BEFORE the /:slug route below =====
router.get("/admin/all", requireAdmin, getAllProductsAdmin);   // GET /api/products/admin/all
router.get("/admin/image/:id", requireAdmin, getProductImageAdmin); // GET /api/products/admin/image/<id> — photo for the admin pages
router.get("/admin/:id", requireAdmin, getProductAdminById);   // GET /api/products/admin/<id> — one product (edit form)
router.post("/admin/create", requireAdmin, createProduct);     // POST /api/products/admin/create
router.put("/admin/:id", requireAdmin, updateProduct);         // PUT /api/products/admin/:id
router.delete("/admin/:id", requireAdmin, deleteProduct);      // DELETE /api/products/admin/:id

// ===== Public routes (used by the website) =====
router.get("/", getAllProducts);                // GET /api/products
router.get("/image/:id", getProductImage);      // GET /api/products/image/<id> — an uploaded product photo as a cacheable image
router.get("/:slug", getProductBySlug);         // GET /api/products/m5001 — kept LAST so it doesn't swallow /admin/* routes

module.exports = router;