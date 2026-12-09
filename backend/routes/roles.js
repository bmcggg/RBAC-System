const express = require("express");

const Role = require("../models/Role");
const User = require("../models/User");
const Permission = require("../models/Permission");

const { authenticate, requirePermission } = require("../middleware/auth");

const {
  fail,
  detail,
  notAllowedFields,
  isObjectId,
  parsePaging,
  parseSort,
  escapeRegex,
  pageMeta,
  roleView
} = require("../utils/http");

const { missingPermissions } = require("../utils/rbac");

const router = express.Router();

router.use(authenticate);

// Đếm số người dùng chưa bị xóa đang mang role
const countUsers = (roleId) =>
  User.countDocuments({
    roles: roleId,
    status: { $ne: "deleted" }
  });

// Kiểm tra danh sách mã quyền có hợp lệ và tồn tại không
async function checkPermissionList(perms) {
  if (
    !Array.isArray(perms) ||
    !perms.every((p) => typeof p === "string")
  ) {
    return {
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Danh sách quyền không hợp lệ.",
      details: [
        detail(
          "permissions",
          "INVALID_TYPE",
          "permissions phải là mảng mã quyền dạng chuỗi."
        )
      ]
    };
  }

  const uniquePerms = [...new Set(perms)];

  const known = new Set(
    (
      await Permission.find({
        code: { $in: uniquePerms }
      }).select("code")
    ).map((p) => p.code)
  );

  const unknown = uniquePerms.filter((p) => !known.has(p));

  if (unknown.length) {
    return {
      status: 400,
      code: "PERMISSION_NOT_FOUND",
      message: "Một hoặc nhiều quyền không tồn tại.",
      details: unknown.map((p) =>
        detail(
          "permissions",
          "NOT_FOUND",
          `Quyền '${p}' không tồn tại.`
        )
      )
    };
  }

  return null;
}

// Middleware tải role theo roleId
async function loadRole(req, res, next) {
  try {
    if (!isObjectId(req.params.roleId)) {
      return fail(
        res,
        400,
        "INVALID_ID",
        "roleId không phải ObjectId hợp lệ."
      );
    }

    const role = await Role.findById(req.params.roleId);

    if (!role) {
      return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
    }

    req.targetRole = role;
    next();
  } catch (err) {
    next(err);
  }
}

// 3.9. GET /roles
router.get("/", requirePermission("roles:read"), async (req, res, next) => {
  try {
    const q = req.query;
    const details = [];

    const { page, limit } = parsePaging(q, details);

    const sort = parseSort(
      q.sort || "name",
      ["name", "code", "createdAt"],
      details
    );

    if (
      q.q !== undefined &&
      (typeof q.q !== "string" || q.q.trim().length < 2)
    ) {
      details.push(
        detail("q", "TOO_SHORT", "Từ khóa tìm kiếm phải có ít nhất 2 ký tự.")
      );
    }

    if (details.length) {
      return fail(
        res,
        400,
        "INVALID_QUERY_PARAMETER",
        "Tham số truy vấn không hợp lệ.",
        details
      );
    }

    const filter = {};

    if (q.q) {
      const keyword = escapeRegex(q.q.trim());

      filter.$or = [
        { name: { $regex: keyword, $options: "i" } },
        { code: { $regex: keyword, $options: "i" } }
      ];
    }

    const [roles, totalItems] = await Promise.all([
      Role.find(filter)
        .sort({ ...sort, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Role.countDocuments(filter)
    ]);

    const userCounts = await Promise.all(
      roles.map((r) => countUsers(r._id))
    );

    const data = roles.map((role, index) =>
      roleView(role, userCounts[index])
    );

    return res.json({
      data,
      meta: pageMeta(page, limit, totalItems)
    });
  } catch (err) {
    next(err);
  }
});

// 3.9. POST /roles
router.post("/", requirePermission("roles:create"), async (req, res, next) => {
  try {
    const body = req.body || {};

    // 1. Allow-list
    const details = notAllowedFields(body, [
      "code",
      "name",
      "description",
      "permissions"
    ]);

    if (details.length) {
      return fail(
        res,
        400,
        "FIELD_NOT_ALLOWED",
        "Có trường không được phép gửi lên.",
        details
      );
    }

    // 2. Kiểm tra danh sách quyền
    const permissionError = await checkPermissionList(body.permissions);

    if (permissionError) {
      return fail(
        res,
        permissionError.status,
        permissionError.code,
        permissionError.message,
        permissionError.details
      );
    }

    const permissions = [...new Set(body.permissions)];

    // 3. Chống leo thang đặc quyền
    const missing = missingPermissions(
      permissions,
      req.permissions
    );

    if (missing.length) {
      return fail(
        res,
        400,
        "PRIVILEGE_ESCALATION",
        `Bạn không thể cấp các quyền sau: ${missing.join(", ")}.`
      );
    }

    // 4. Kiểm tra code trùng
    const code = String(body.code || "").trim().toLowerCase();

    if (code && await Role.exists({ code })) {
      return fail(
        res,
        409,
        "ROLE_CODE_EXISTS",
        "Mã vai trò đã tồn tại."
      );
    }

    // 5. Tạo role
    const role = await Role.create({
      code,
      name: body.name,
      description: body.description ?? "",
      permissions,
      isSystem: false
    });

    return res
      .status(201)
      .location(`${req.baseUrl}/${role._id}`)
      .json(roleView(role, 0));

  } catch (err) {
    if (err.code === 11000) {
      return fail(
        res,
        409,
        "ROLE_CODE_EXISTS",
        "Mã vai trò đã tồn tại."
      );
    }

    next(err);
  }
});

// 3.9. GET /roles/:roleId
router.get(
  "/:roleId",
  requirePermission("roles:read"),
  loadRole,
  async (req, res, next) => {
    try {
      const userCount = await countUsers(req.targetRole._id);

      return res.json(roleView(req.targetRole, userCount));
    } catch (err) {
      next(err);
    }
  }
);

// 3.9. PATCH /roles/:roleId
router.patch(
  "/:roleId",
  requirePermission("roles:update"),
  loadRole,
  async (req, res, next) => {
    try {
      const body = req.body || {};

      // Chỉ cho phép name và description
      const details = notAllowedFields(body, ["name", "description"]);

      if (details.length) {
        return fail(
          res,
          400,
          "FIELD_NOT_ALLOWED",
          "Chỉ được phép cập nhật name và description.",
          details
        );
      }

      const role = req.targetRole;

      if (Object.prototype.hasOwnProperty.call(body, "name")) {
        role.name = body.name;
      }

      if (Object.prototype.hasOwnProperty.call(body, "description")) {
        role.description = body.description;
      }

      await role.save();

      const userCount = await countUsers(role._id);

      return res.json(roleView(role, userCount));
    } catch (err) {
      next(err);
    }
  }
);

// 3.9. DELETE /roles/:roleId
router.delete(
  "/:roleId",
  requirePermission("roles:delete"),
  loadRole,
  async (req, res, next) => {
    try {
      const role = req.targetRole;

      // Không cho xóa role hệ thống
      if (role.isSystem) {
        return fail(
          res,
          409,
          "SYSTEM_ROLE_PROTECTED",
          "Không thể xóa vai trò hệ thống."
        );
      }

      // Không cho xóa role đang được sử dụng
      const userCount = await countUsers(role._id);

      if (userCount > 0) {
        return fail(
          res,
          409,
          "ROLE_IN_USE",
          "Không thể xóa vai trò đang được gán cho người dùng."
        );
      }

      await role.deleteOne();

      return res.status(204).end();
    } catch (err) {
      next(err);
    }
  }
);

// 3.10. GET /roles/:roleId/permissions
router.get(
  "/:roleId/permissions",
  requirePermission("roles:read"),
  loadRole,
  async (req, res, next) => {
    try {
      const role = req.targetRole;

      const permissions = await Permission.find({
        code: { $in: role.permissions }
      })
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

// 3.10. PUT /roles/:roleId/permissions
router.put(
  "/:roleId/permissions",
  requirePermission("roles:update"),
  loadRole,
  async (req, res, next) => {
    try {
      const role = req.targetRole;
      const body = req.body || {};

      // 1. Không cho thay đổi quyền của role hệ thống
      if (role.isSystem) {
        return fail(
          res,
          409,
          "SYSTEM_ROLE_PROTECTED",
          "Không thể thay đổi quyền của vai trò hệ thống."
        );
      }

      // 2. Kiểm tra body
      const details = notAllowedFields(body, ["permissions"]);

      if (details.length) {
        return fail(
          res,
          400,
          "FIELD_NOT_ALLOWED",
          "Chỉ được phép gửi trường permissions.",
          details
        );
      }

      // 3. Kiểm tra danh sách quyền
      const permissionError = await checkPermissionList(body.permissions);

      if (permissionError) {
        return fail(
          res,
          permissionError.status,
          permissionError.code,
          permissionError.message,
          permissionError.details
        );
      }

      const newPermissions = [...new Set(body.permissions)];
      const oldPermissions = role.permissions || [];

      // 4. Xác định quyền được thêm và quyền bị gỡ
      const added = newPermissions.filter(
        (p) => !oldPermissions.includes(p)
      );

      const removed = oldPermissions.filter(
        (p) => !newPermissions.includes(p)
      );

      // Người gọi phải sở hữu cả quyền thêm lẫn quyền bị gỡ
      const changedPermissions = [...added, ...removed];

      const missing = missingPermissions(
        changedPermissions,
        req.permissions
      );

      if (missing.length) {
        return fail(
          res,
          403,
          "PRIVILEGE_ESCALATION",
          `Bạn không thể thay đổi các quyền sau: ${missing.join(", ")}.`
        );
      }

      // 5. Thay thế toàn bộ danh sách quyền
      role.permissions = newPermissions;

      await role.save();

      const userCount = await countUsers(role._id);

      return res.json(roleView(role, userCount));
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
