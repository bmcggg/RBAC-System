const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Role = require("../models/Role");

const {
  authenticate,
  requirePermission,
} = require("../middleware/auth");

const {
  missingPermissions,
  isLastSuperAdmin,
} = require("../utils/rbac");

const {
  fail,
  detail,
  notAllowedFields,
  isObjectId,
  parsePaging,
  parseSort,
  escapeRegex,
  pageMeta,
  userView,
  roleSummary,
} = require("../utils/http");

const router = express.Router();

router.use(authenticate);

// Middleware: nạp user theo :userId
// Bỏ qua user đã bị xóa mềm

async function loadUser(req, res, next) {
  try {
    const { userId } = req.params;

    const user = isObjectId(userId)
      ? await User.findOne({
          _id: userId,
          status: { $ne: "deleted" },
        }).populate("roles")
      : null;

    if (!user) {
      return fail(
        res,
        404,
        "USER_NOT_FOUND",
        "Không tìm thấy người dùng."
      );
    }

    req.target = user;
    next();
  } catch (error) {
    next(error);
  }
}

// Middleware: nạp role theo :roleId

async function loadRole(req, res, next) {
  try {
    const { roleId } = req.params;

    const role = isObjectId(roleId)
      ? await Role.findById(roleId)
      : null;

    if (!role) {
      return fail(
        res,
        404,
        "ROLE_NOT_FOUND",
        "Không tìm thấy vai trò."
      );
    }

    req.targetRole = role;
    next();
  } catch (error) {
    next(error);
  }
}

// Helper: chuyển Mongoose ValidationError thành details

function validationDetails(error) {
  return Object.values(error.errors || {}).map((e) =>
    detail(
      e.path,
      e.kind === "required" ? "REQUIRED" : "INVALID_VALUE",
      e.message
    )
  );
}

// 2.3 GET /users
// Danh sách user + tìm kiếm + lọc + phân trang

router.get(
  "/",
  requirePermission("users:read"),
  async (req, res, next) => {
    try {
      const details = [];

      const {
        q,
        status,
        roleId,
      } = req.query;

      // Kiểm tra từ khóa
      let keyword = "";

      if (q !== undefined) {
        if (typeof q !== "string") {
          details.push(
            detail("q", "INVALID_VALUE", "q phải là chuỗi.")
          );
        } else {
          keyword = q.trim();

          if (keyword.length === 1) {
            details.push(
              detail(
                "q",
                "INVALID_VALUE",
                "q phải có ít nhất 2 ký tự."
              )
            );
          }
        }
      }

      // Kiểm tra status
      if (
        status !== undefined &&
        !["active", "locked"].includes(status)
      ) {
        details.push(
          detail(
            "status",
            "INVALID_VALUE",
            "status chỉ nhận active hoặc locked."
          )
        );
      }

      // Kiểm tra roleId
      if (
        roleId !== undefined &&
        !isObjectId(roleId)
      ) {
        details.push(
          detail(
            "roleId",
            "INVALID_VALUE",
            "roleId phải là ObjectId hợp lệ."
          )
        );
      }

      // Phân trang
      const { page, limit } = parsePaging(
        req.query,
        details
      );

      // Sắp xếp
      const sort = parseSort(
        req.query.sort ?? "-createdAt",
        ["fullName", "email", "createdAt", "lastLoginAt"],
        details
      );

      if (Object.keys(sort).length === 0) {
        sort.createdAt = -1;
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

      // Điều kiện truy vấn
      const filter = {
        status: { $ne: "deleted" },
      };

      if (status) {
        filter.status = status;
      }

      if (roleId) {
        filter.roles = roleId;
      }

      if (keyword) {
        const regex = new RegExp(escapeRegex(keyword), "i");

        filter.$or = [
          { fullName: regex },
          { email: regex },
        ];
      }

      const skip = (page - 1) * limit;

      // Lấy dữ liệu và tổng số bản ghi song song
      const [users, totalItems] = await Promise.all([
        User.find(filter)
          .populate("roles")
          .sort(sort)
          .skip(skip)
          .limit(limit),

        User.countDocuments(filter),
      ]);

      return res.status(200).json({
        data: users.map(userView),
        meta: pageMeta(page, limit, totalItems),
      });
    } catch (error) {
      next(error);
    }
  }
);

// 2.4 POST /users
// Tạo tài khoản

const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

router.post("/", requirePermission("users:create"), async (req, res, next) => {
  try {
    const body = req.body || {};

    // 1. Allow-list: chỉ nhận các trường được phép
    const details = notAllowedFields(body, [
      "email",
      "fullName",
      "phone",
      "password",
      "roleIds"
    ]);

    // Kiểm tra mật khẩu
    if (typeof body.password !== "string" || !body.password) {
      details.push(
        detail("password", "REQUIRED", "Mật khẩu không được để trống.")
      );
    } else if (!PASSWORD_RE.test(body.password)) {
      details.push(
        detail(
          "password",
          "WEAK_PASSWORD",
          "Mật khẩu tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt."
        )
      );
    }

    // Kiểm tra roleIds nếu client có gửi lên
    if (
      Object.prototype.hasOwnProperty.call(body, "roleIds") &&
      !Array.isArray(body.roleIds)
    ) {
      details.push(
        detail("roleIds", "INVALID_TYPE", "roleIds phải là một mảng ObjectId.")
      );
    }

    if (Array.isArray(body.roleIds)) {
      body.roleIds.forEach((id, index) => {
        if (!isObjectId(id)) {
          details.push(
            detail(
              `roleIds[${index}]`,
              "INVALID_VALUE",
              "Mỗi phần tử roleIds phải là ObjectId hợp lệ."
            )
          );
        }
      });
    }

    if (details.length) {
      return fail(
        res,
        400,
        "VALIDATION_ERROR",
        "Dữ liệu đầu vào không hợp lệ.",
        details
      );
    }

    // 2. Xử lý vai trò
    let roles = [];

    // Loại bỏ roleId trùng nhau
    const roleIds = [...new Set((body.roleIds || []).map(String))];

    if (roleIds.length > 0) {
      // Gán role khi tạo user cần quyền roles:assign
      if (!req.permissions.has("roles:assign")) {
        return fail(
          res,
          403,
          "FORBIDDEN",
          "Gán role khi tạo người dùng cần quyền roles:assign."
        );
      }

      // Kiểm tra tất cả role có tồn tại
      roles = await Role.find({ _id: { $in: roleIds } });

      if (roles.length !== roleIds.length) {
        return fail(
          res,
          400,
          "ROLE_NOT_FOUND",
          "Có role không tồn tại trong roleIds."
        );
      }

      // Không cho phép gán role có quyền vượt quá quyền của người gọi
      const requestedPermissions = roles.flatMap(
        (role) => role.permissions || []
      );

      const missing = missingPermissions(
        requestedPermissions,
        req.permissions
      );

      if (missing.length > 0) {
        return fail(
          res,
          403,
          "PRIVILEGE_ESCALATION",
          `Bạn không thể gán role chứa quyền mà mình không có: ${missing.join(", ")}.`
        );
      }
    } else {
      // Không chỉ định role -> tự động gán role member
      const memberRole = await Role.findOne({ code: "member" });

      if (!memberRole) {
        return fail(
          res,
          500,
          "DEFAULT_ROLE_NOT_CONFIGURED",
          'Role mặc định "member" chưa được khởi tạo.'
        );
      }

      roles = [memberRole];
    }

    // 3. Chuẩn hóa và kiểm tra email trùng
    const email = String(body.email || "").trim().toLowerCase();

    if (email && (await User.exists({ email }))) {
      return fail(
        res,
        409,
        "EMAIL_ALREADY_EXISTS",
        "Email đã được sử dụng."
      );
    }

    // 4. Băm mật khẩu
    const passwordHash = await bcrypt.hash(body.password, 10);

    // 5. Tạo người dùng
    const user = await User.create({
      email,
      fullName: body.fullName,
      phone: body.phone ?? null,
      passwordHash,
      roles: roles.map((role) => role._id)
    });

    // Populate để userView có thể trả thông tin role
    await user.populate("roles");

    // 6. Trả kết quả HTTP 201 Created
    return res
      .status(201)
      .location(`${req.baseUrl}/${user._id}`)
      .json(userView(user));

  } catch (err) {
    // Chuyển lỗi cho global error handler trong server.js
    return next(err);
  }
});

// GET /users/:userId
// Chi tiết user

router.get(
  "/:userId",
  requirePermission("users:read"),
  loadUser,
  (req, res) => {
    return res.status(200).json(userView(req.target));
  }
);

// 2.5 PATCH /users/:userId
// Cập nhật một phần thông tin user

router.patch(
  "/:userId",
  requirePermission("users:update"),
  loadUser,
  async (req, res, next) => {
    try {
      const user = req.target;
      const body = req.body || [];

      // 1. Allow-list: chỉ cho phép cập nhật các trường này
      const details = notAllowedFields(body, [
        "fullName",
        "phone",
        "email",
        "status"
      ]);

      if (details.length) {
        return fail(
          res,
          400,
          "FIELD_NOT_ALLOWED",
          "Có trường không được phép cập nhật.",
          details
        );
      }

      // 2. Kiểm tra status
      if (
        Object.prototype.hasOwnProperty.call(body, "status") &&
        !["active", "locked"].includes(body.status)
      ) {
        return fail(
          res,
          400,
          "VALIDATION_ERROR",
          "Dữ liệu đầu vào không hợp lệ.",
          [
            detail(
              "status",
              "INVALID_VALUE",
              "status chỉ được nhận active hoặc locked."
            )
          ]
        );
      }

      // 3. Không cho phép tự khóa tài khoản
      if (
        body.status === "locked" &&
        String(user._id) === String(req.user._id)
      ) {
        return fail(
          res,
          403,
          "SELF_ACTION_FORBIDDEN",
          "Bạn không thể tự khóa tài khoản của chính mình."
        );
      }

      // 4. Không cho phép khóa super-admin cuối cùng
      if (
        body.status === "locked" &&
        await isLastSuperAdmin(user)
      ) {
        return fail(
          res,
          409,
          "LAST_SUPER_ADMIN",
          "Không thể khóa super-admin cuối cùng đang hoạt động."
        );
      }

      // 5. Chuẩn hóa email và kiểm tra trùng
      if (Object.prototype.hasOwnProperty.call(body, "email")) {
        const email = String(body.email || "").trim().toLowerCase();

        const existingUser = await User.findOne({
          email,
          _id: { $ne: user._id }
        });

        if (existingUser) {
          return fail(
            res,
            409,
            "EMAIL_ALREADY_EXISTS",
            "Email đã được sử dụng."
          );
        }

        user.email = email;
      }

      // 6. Chỉ cập nhật những trường thực sự có trong body
      for (const k of ["fullName", "phone", "status"]) {
        if (Object.prototype.hasOwnProperty.call(body, k)) {
          user[k] = body[k];
        }
      }

      // 7. Lưu bằng save() để chạy schema validators
      await user.save();

      // 8. Trả về người dùng sau khi cập nhật
      await user.populate("roles");

      return res.json(userView(user));

    } catch (err) {
      return next(err);
    }
  }
);

// 2.6 DELETE /users/:userId
// Xóa mềm user

router.delete(
  "/:userId",
  requirePermission("users:delete"),
  loadUser,
  async (req, res, next) => {
    try {
      const user = req.target;

      // 1. Không cho phép tự xóa tài khoản
      if (String(user._id) === String(req.user._id)) {
        return fail(
          res,
          403,
          "SELF_ACTION_FORBIDDEN",
          "Bạn không thể tự xóa tài khoản của chính mình."
        );
      }

      // 2. Không cho phép xóa super-admin cuối cùng
      if (await isLastSuperAdmin(user)) {
        return fail(
          res,
          409,
          "LAST_SUPER_ADMIN",
          "Không thể xóa super-admin cuối cùng đang hoạt động."
        );
      }

      // 3. Xóa mềm
      user.status = "deleted";
      await user.save();

      // 4. Trả về 204 No Content
      return res.status(204).end();

    } catch (err) {
      return next(err);
    }
  }
);


// 2.7 PUT /users/:userId/roles/:roleId
// Gán role cho user

router.put(
  "/:userId/roles/:roleId",
  requirePermission("roles:assign"),
  loadUser,
  loadRole,
  async (req, res, next) => {
    try {
      // 1. Kiểm tra role có quyền vượt quá quyền người gọi không
      const missing = missingPermissions(
        req.role.permissions,
        req.permissions
      );

      if (missing.length) {
        return fail(
          res,
          403,
          "PRIVILEGE_ESCALATION",
          `Không thể gán role '${req.role.code}' vì bạn không có quyền: ${missing.join(", ")}.`
        );
      }

      // 2. Thêm role, không tạo phần tử trùng lặp
      await User.updateOne(
        { _id: req.target._id, status: { $ne: "deleted" } },
        { $addToSet: { roles: req.role._id } }
      );

      return res.status(204).end();

    } catch (err) {
      return next(err);
    }
  }
);

// 2.7 DELETE /users/:userId/roles/:roleId
// Gỡ role khỏi user

router.delete(
  "/:userId/roles/:roleId",
  requirePermission("roles:assign"),
  loadUser,
  loadRole,
  async (req, res, next) => {
    try {
      const user = req.target;
      const role = req.targetRole;

      // Không cho tự gỡ role của chính mình
      if (String(user._id) === String(req.user._id)) {
        return fail(
          res,
          403,
          "SELF_ACTION_FORBIDDEN",
          "Bạn không thể tự gỡ vai trò của mình."
        );
      }

      const assigned = user.roles.some(
        (r) => String(r._id) === String(role._id)
      );

      // Idempotent: chưa có role thì không thay đổi
      if (!assigned) {
        return res.status(204).send();
      }

      // Không cho gỡ role super-admin active cuối cùng
      if (
        role.code === "super-admin" &&
        await isLastSuperAdmin(user)
      ) {
        return fail(
          res,
          409,
          "LAST_SUPER_ADMIN",
          "Không thể gỡ vai trò super-admin của super-admin active cuối cùng."
        );
      }

      user.roles = user.roles.filter(
        (r) => String(r._id) !== String(role._id)
      );

      await user.save();

      return res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;
