require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const { initDb } = require('./src/db');
const { startScheduler } = require('./src/scheduler');
const { verifyToken } = require('./src/lineClient');
const authMiddleware = require('./src/middleware/auth');
const messagesRouter = require('./src/routes/messages');
const contactsRouter = require('./src/routes/contacts');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Health check is public so the frontend can detect auth requirements on load.
app.get('/api/health', async (req, res) => {
  const lineStatus = await verifyToken().catch(() => ({ valid: false, error: 'Client error' }));
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    authRequired: !!process.env.ADMIN_API_KEY,
    line: lineStatus,
  });
});

// All other API routes are protected when ADMIN_API_KEY is set.
app.use('/api', authMiddleware);
app.use('/api/messages', messagesRouter);
app.use('/api/contacts', contactsRouter);

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

async function start() {
  initDb();
  startScheduler();
  app.listen(PORT, () => {
    console.log(`LINE Message Scheduler running at http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
