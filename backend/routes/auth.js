const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const User = require("../models/User");
const { authenticate } = require("../middleware/auth");

const {
  fail,
  detail,
  userView,
} = require("../utils/http");

const router = express.Router();

const ACCESS_TTL = Number(
  process.env.ACCESS_TOKEN_TTL || 3600
);

// POST /auth/tokens
// Đăng nhập và cấp access token

router.post("/auth/tokens", async (req, res, next) => {
  try {
    const { grantType, email, password } = req.body || {};

    const details = [];

    // Kiểm tra grantType
    if (grantType !== "password") {
      details.push(
        detail(
          "grantType",
          "UNSUPPORTED",
          "grantType phải là 'password'."
        )
      );
    }

    // Kiểm tra email
    if (
      typeof email !== "string" ||
      !email.trim()
    ) {
      details.push(
        detail(
          "email",
          "REQUIRED",
          "Email là bắt buộc."
        )
      );
    }

    // Kiểm tra password
    if (
      typeof password !== "string" ||
      !password
    ) {
      details.push(
        detail(
          "password",
          "REQUIRED",
          "Mật khẩu là bắt buộc."
        )
      );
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

    // Kiểm tra cấu hình JWT
    if (!process.env.JWT_SECRET) {
      return fail(
        res,
        500,
        "INTERNAL_ERROR",
        "Máy chủ chưa được cấu hình JWT_SECRET."
      );
    }

    if (
      !Number.isInteger(ACCESS_TTL) ||
      ACCESS_TTL <= 0
    ) {
      return fail(
        res,
        500,
        "INTERNAL_ERROR",
        "ACCESS_TOKEN_TTL không hợp lệ."
      );
    }

    // Tìm user theo email
    // Bao gồm cả tài khoản locked để có thể trả lỗi 403 riêng
    const normalizedEmail = email.trim().toLowerCase();

    const user = await User.findOne({
      email: normalizedEmail,
      status: { $ne: "deleted" },
    }).select("+passwordHash");

    // Không tiết lộ email có tồn tại hay không
    if (!user) {
      return fail(
        res,
        401,
        "INVALID_CREDENTIALS",
        "Email hoặc mật khẩu không đúng."
      );
    }

    // Kiểm tra mật khẩu
    const passwordMatches = await bcrypt.compare(
      password,
      user.passwordHash
    );

    if (!passwordMatches) {
      return fail(
        res,
        401,
        "INVALID_CREDENTIALS",
        "Email hoặc mật khẩu không đúng."
      );
    }

    // Tài khoản bị khóa
    if (user.status === "locked") {
      return fail(
        res,
        403,
        "ACCOUNT_LOCKED",
        "Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên."
      );
    }

    // Chỉ tài khoản active được đăng nhập
    if (user.status !== "active") {
      return fail(
        res,
        401,
        "INVALID_CREDENTIALS",
        "Email hoặc mật khẩu không đúng."
      );
    }

    // Cập nhật thời điểm đăng nhập gần nhất
    user.lastLoginAt = new Date();
    await user.save();

    // Cấp access token
    const accessToken = jwt.sign(
      {
        sub: String(user._id),
      },
      process.env.JWT_SECRET,
      {
        expiresIn: ACCESS_TTL,
      }
    );

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      tokenType: "Bearer",
      accessToken,
      expiresIn: ACCESS_TTL,
    });

  } catch (error) {
    next(error);
  }
});

// GET /me
// Lấy thông tin tài khoản đang đăng nhập

router.get("/me", authenticate, (req, res) => {
  res.set("Cache-Control", "no-store");

  return res.status(200).json({
    ...userView(req.user),
    permissions: [...req.permissions].sort(),
  });
});

module.exports = router;
