require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const { fail, detail } = require("./utils/http");

const app = express();

// CORS: chỉ cho phép các origin trong danh sách trắng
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

// Routes
app.use("/api/v1", require("./routes/auth"));
app.use("/api/v1/users", require("./routes/users"));
app.use("/api/v1/roles", require("./routes/roles"));
app.use("/api/v1/permissions", require("./routes/permissions"));

// 404 cho endpoint không tồn tại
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
  // JSON không hợp lệ
  if (err.type === "entity.parse.failed") {
    return fail(
      res,
      400,
      "MALFORMED_JSON",
      "Body không phải JSON hợp lệ."
    );
  }

  // Dữ liệu không vượt qua Mongoose Schema Validation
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

  // ObjectId không hợp lệ khi Mongoose cast
  if (err.name === "CastError") {
    return fail(
      res,
      400,
      "INVALID_VALUE",
      "Giá trị dữ liệu không hợp lệ."
    );
  }

  // Xử lý lỗi trùng unique index
  if (err.code === 11000) {
    const duplicatedFields = Object.keys(err.keyPattern || {});

    let errorCode = "DUPLICATE_VALUE";
    let message = "Dữ liệu đã tồn tại.";

    if (duplicatedFields.includes("email")) {
      errorCode = "EMAIL_ALREADY_EXISTS";
      message = "Email đã được sử dụng.";
    } else if (duplicatedFields.includes("code")) {
      // Phân biệt Role.code và Permission.code
      const collectionName =
        err.message || err.collection || "";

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

  // Các lỗi không xác định
  console.error(err);

  return fail(
    res,
    500,
    "INTERNAL_ERROR",
    "Đã có lỗi phía server. Vui lòng thử lại sau."
  );
});

// Kết nối MongoDB và khởi động server
const PORT = Number(process.env.PORT || 3001);

async function startServer() {
  try {
    console.log("Connecting to MongoDB...");
    console.log("Node.js:", process.version);
    console.log("OpenSSL:", process.versions.openssl);

    await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 15000,
      connectTimeoutMS: 10000
    });

    console.log("Connected to MongoDB");
    console.log("Database:", mongoose.connection.name);
    console.log("Host:", mongoose.connection.host);

    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });

  } catch (err) {
    console.error("\n========== MONGODB CONNECTION ERROR ==========");
    console.error("Name:", err.name);
    console.error("Code:", err.code);
    console.error("Message:", err.message);

    if (err.reason) {
      console.error("Topology:", err.reason.type);

      if (err.reason.servers) {
        for (const [address, server] of err.reason.servers) {
          console.error("\nServer:", address);
          console.error("Type:", server.type);
          console.error("Error:", server.error?.message || "None");
          console.error("Error Code:", server.error?.code || "None");
        }
      }
    }

    console.error("================================================");

    process.exit(1);
  }
}

startServer();
