
const express = require('express');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const roleRoutes = require('./routes/roleRoutes');
const app = express();
const permissionRoutes = require('./routes/permissionRoutes');
app.use(express.json());
app.use('/api/v1', roleRoutes);
// Authentication API
app.use('/api/v1/auth', authRoutes);

// User API
app.use('/api/v1', userRoutes);
app.use('/api/v1/permissions', permissionRoutes);
// 404 - Must be placed AFTER all routes
app.use((req, res) => {
  return res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Không tìm thấy endpoint.'
    }
  });
});

module.exports = app;
