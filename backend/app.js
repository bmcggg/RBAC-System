const express = require("express");
const cors = require("cors");

const { fail, detail } = require("./utils/http");

const app = express();

// CORS
const allowed = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, cb) => {
    cb(null, !origin || allowed.includes(origin));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  allowedHeaders: ["Authorization", "Content-Type"],
  exposedHeaders: ["Location"]
}));

app.use(express.json({ limit: "100kb" }));

// Authentication API
app.use("/api/v1", require("./routes/auth"));

// User API
app.use("/api/v1/users", require("./routes/users"));

// Role API
app.use("/api/v1/roles", require("./routes/roles"));

// Permission API
app.use("/api/v1/permissions", require("./routes/permissions"));

// 404
app.use((req, res) => {
  return fail(
    res,
    404,
    "ENDPOINT_NOT_FOUND",
    `Không có endpoint ${req.method} ${req.path}.`
  );
});

// Error handler chung
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return fail(
      res,
      400,
      "MALFORMED_JSON",
      "Body không phải JSON hợp lệ."
    );
  }

  if (err.name === "ValidationError") {
    const details = Object.values(err.errors).map((e) =>
      detail(
        e.path,
        e.kind === "required" ? "REQUIRED" : "INVALID_VALUE",
        e.message
      )
    );

    return fail(
      res,
      400,
      "VALIDATION_ERROR",
      "Dữ liệu đầu vào không hợp lệ.",
      details
    );
  }

  if (err.name === "CastError") {
    return fail(
      res,
      400,
      "INVALID_VALUE",
      "Giá trị dữ liệu không hợp lệ."
    );
  }

  if (err.code === 11000) {
    const duplicatedFields = Object.keys(err.keyPattern || {});

    let errorCode = "DUPLICATE_VALUE";
    let message = "Dữ liệu đã tồn tại.";

    if (duplicatedFields.includes("email")) {
      errorCode = "EMAIL_ALREADY_EXISTS";
      message = "Email đã được sử dụng.";
    } else if (duplicatedFields.includes("code")) {
      const collectionName = err.message || err.collection || "";

      if (String(collectionName).includes("permissions")) {
        errorCode = "PERMISSION_CODE_EXISTS";
        message = "Mã quyền đã tồn tại.";
      } else {
        errorCode = "ROLE_CODE_EXISTS";
        message = "Mã vai trò đã tồn tại.";
      }
    }

    return fail(res, 409, errorCode, message);
  }

  console.error(err);

  return fail(
    res,
    500,
    "INTERNAL_ERROR",
    "Đã có lỗi phía server. Vui lòng thử lại sau."
  );
});

module.exports = app;
