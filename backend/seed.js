require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const Permission = require("./models/Permission");
const Role = require("./models/Role");
const User = require("./models/User");

const DEFAULT_PASSWORD = process.env.SEED_DEFAULT_PASSWORD;

const PERMISSIONS = [
  ["users:read", "Xem danh sách và chi tiết người dùng"],
  ["users:create", "Tạo người dùng"],
  ["users:update", "Sửa thông tin, khóa/mở khóa người dùng"],
  ["users:delete", "Xóa người dùng"],
  ["roles:read", "Xem role và quyền của role"],
  ["roles:create", "Tạo role"],
  ["roles:update", "Sửa role, thay bộ quyền của role"],
  ["roles:delete", "Xóa role"],
  ["roles:assign", "Gán / gỡ role cho người dùng"],
  ["permissions:read", "Xem danh mục quyền"]
].map(([code, description]) => ({
  code,
  resource: code.split(":")[0],
  action: code.split(":")[1],
  description
}));

// ROLES

const ROLES = [
  {
    code: "super-admin",
    name: "Quản trị viên tối cao",
    description: "Có toàn quyền quản lý hệ thống.",
    isSystem: true,
    permissions: PERMISSIONS.map(p => p.code)
  },
  {
    code: "user-manager",
    name: "Quản lý người dùng",
    description: "Quản lý thông tin người dùng và gán vai trò.",
    isSystem: true,
    permissions: [
      "users:read",
      "users:create",
      "users:update",
      "roles:read",
      "roles:assign",
      "permissions:read"
    ]
  },
  {
    code: "auditor",
    name: "Kiểm toán viên",
    description: "Được phép xem thông tin người dùng, vai trò và quyền.",
    isSystem: true,
    permissions: [
      "users:read",
      "roles:read",
      "permissions:read"
    ]
  },
  {
    code: "member",
    name: "Thành viên",
    description: "Người dùng thông thường.",
    isSystem: true,
    permissions: []
  },
  {
    code: "content-reviewer",
    name: "Người kiểm duyệt nội dung",
    description: "Vai trò tự tạo dùng để kiểm thử chức năng RBAC.",
    isSystem: false,
    permissions: [
      "users:read",
      "roles:read"
    ]
  }
];

// USERS

const USERS = [
  {
    email: "Cuong.BM235282@sis.hust.edu.vn",
    fullName: "Bùi Mạnh Cường",
    roles: ["super-admin"]
  },
  {
    email: "anbuifff@gmail.com",
    fullName: "Lê Thanh Hương",
    roles: ["user-manager"]
  },
  {
    email: "buimanhcuong2k5@gmail.com",
    fullName: "Nguyễn Xuân Ba",
    roles: ["auditor"]
  },
  {
    email: "tothihanh20081980@gmail.com",
    fullName: "Nguyễn Đăng Khoa",
    roles: ["member", "content-reviewer"]
  },
  {
    email: "ducanh@gmail.com",
    fullName: "Nguyễn Đức Anh",
    roles: ["member"]
  }
];

// SEED DATABASE

(async () => {
  try {
    if (!process.env.MONGODB_URI) {
      throw new Error("MONGODB_URI chưa được cấu hình trong .env");
    }

    if (!DEFAULT_PASSWORD) {
      throw new Error(
        "SEED_DEFAULT_PASSWORD chưa được cấu hình trong .env"
      );
    }

    await mongoose.connect(process.env.MONGODB_URI);

    console.log("Connected to MongoDB");

    // Xóa dữ liệu cũ
    await Promise.all([
      User.deleteMany({}),
      Role.deleteMany({}),
      Permission.deleteMany({})
    ]);

    // Tạo unique indexes
    await Promise.all([
      Permission.init(),
      Role.init(),
      User.init()
    ]);

    // Tạo permissions
    await Permission.insertMany(PERMISSIONS);

    // Tạo roles
    const roles = await Role.insertMany(ROLES);

    const roleId = Object.fromEntries(
      roles.map(role => [role.code, role._id])
    );

    // Hash mật khẩu mặc định một lần
    const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 10);

    // Tạo users
    for (const userData of USERS) {
      const assignedRoles = userData.roles.map(code => {
        if (!roleId[code]) {
          throw new Error(`Role không tồn tại: ${code}`);
        }

        return roleId[code];
      });

      await User.create({
        email: userData.email,
        fullName: userData.fullName,
        passwordHash,
        status: "active",
        roles: assignedRoles
      });
    }

    console.log("----------------------------------");
    console.log("SEED DATABASE SUCCESS");
    console.log(`Permissions: ${PERMISSIONS.length}`);
    console.log(`Roles: ${roles.length}`);
    console.log(`Users: ${USERS.length}`);
    console.log("----------------------------------");

    console.log("Danh sách tài khoản:");

    USERS.forEach(user => {
      console.log(
        `${user.fullName} | ${user.email} | ${user.roles.join(", ")}`
      );
    });

  } catch (error) {
    console.error("SEED DATABASE FAILED:", error);

    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
      console.log("Disconnected from MongoDB");
    }
  }
})();
