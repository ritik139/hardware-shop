const express = require("express");
const router = express.Router();
const {
  getAll,
  getImage,
  adminAll,
  adminSave,
  adminReset,
} = require("../controllers/overrideController");
const { requireAdmin } = require("../middleware/authMiddleware");

// ===== Admin routes (protected) — must be defined BEFORE the public /image route below =====
router.get("/admin/all", requireAdmin, adminAll);        // GET    /api/overrides/admin/all
router.put("/admin/:key", requireAdmin, adminSave);      // PUT    /api/overrides/admin/<key>   (photo / finish / price / hide)
router.delete("/admin/:key", requireAdmin, adminReset);  // DELETE /api/overrides/admin/<key>   (back to original catalogue)

// ===== Public routes (used by the website) =====
router.get("/image/:key/:slot", getImage);               // GET /api/overrides/image/<key>/<m|p0|f0> — a changed photo as a cacheable image
router.get("/", getAll);                                 // GET /api/overrides — every changed catalogue item

module.exports = router;