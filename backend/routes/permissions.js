const express = require("express");

const Permission = require("../models/Permission");

const {
  authenticate,
  requirePermission
} = require("../middleware/auth");

const {
  fail,
  detail
} = require("../utils/http");

const router = express.Router();

router.use(authenticate);

// 3.11. GET /permissions
router.get(
  "/",
  requirePermission("permissions:read"),
  async (req, res, next) => {
    try {
      const { resource } = req.query;

      const filter = {};

      // Lọc theo resource nếu có
      if (resource !== undefined) {
        if (
          typeof resource !== "string" ||
          !resource.trim()
        ) {
          return fail(
            res,
            400,
            "INVALID_QUERY_PARAMETER",
            "Tham số truy vấn không hợp lệ.",
            [
              detail(
                "resource",
                "INVALID_VALUE",
                "resource phải là chuỗi và không được để trống."
              )
            ]
          );
        }

        filter.resource = resource.trim().toLowerCase();
      }

      // Sắp xếp theo resource rồi code
      const permissions = await Permission.find(filter)
        .sort({ resource: 1, code: 1 })
        .select("code resource action description")
        .lean();

      return res.json({
        data: permissions,
        meta: {
          totalItems: permissions.length
        }
      });

    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
