require("dotenv").config();

const mongoose = require("mongoose");
const app = require("./app");

// Kết nối MongoDB và khởi động server
const PORT = Number(process.env.PORT || 3001);

async function startServer() {
  try {
    console.log("Connecting to MongoDB...");
    console.log("Node.js:", process.version);
    console.log("OpenSSL:", process.versions.openssl);

    if (!process.env.MONGODB_URI) {
      throw new Error("MONGODB_URI chưa được cấu hình trong file .env");
    }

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
    console.error("\n========== SERVER START ERROR ==========");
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

    console.error("========================================");

    process.exit(1);
  }
}

startServer();
