const Database = require('better-sqlite3');
const path = require('path');

let db;

function getDb() {
  if (!db) {
    const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'scheduler.db');
    db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
  }
  return db;
}

// Normalize any ISO-8601 string to SQLite's "YYYY-MM-DD HH:MM:SS" format (UTC).
// This ensures lexicographic string comparison with datetime('now') is correct.
function toSqliteDate(iso) {
  return iso.replace('T', ' ').replace(/\.\d+Z?$/, '').replace('Z', '');
}

function initDb() {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      line_id TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL CHECK(type IN ('user', 'group', 'room')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS scheduled_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_id TEXT NOT NULL,
      recipient_name TEXT NOT NULL,
      recipient_type TEXT NOT NULL CHECK(recipient_type IN ('user', 'group', 'room')),
      message TEXT NOT NULL,
      scheduled_at DATETIME NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'sent', 'failed', 'cancelled')),
      retry_count INTEGER NOT NULL DEFAULT 0,
      locked_until DATETIME,
      sent_at DATETIME,
      error_message TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_messages_status ON scheduled_messages(status);
    CREATE INDEX IF NOT EXISTS idx_messages_scheduled_at ON scheduled_messages(scheduled_at);
  `);

  // Migrations for existing databases that pre-date these columns.
  for (const sql of [
    'ALTER TABLE scheduled_messages ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE scheduled_messages ADD COLUMN locked_until DATETIME',
  ]) {
    try { db.exec(sql); } catch (_) { /* column already exists */ }
  }

  return db;
}

// Contacts
function getAllContacts() {
  return getDb().prepare('SELECT * FROM contacts ORDER BY name ASC').all();
}

function getContactById(id) {
  return getDb().prepare('SELECT * FROM contacts WHERE id = ?').get(id);
}

function createContact(name, lineId, type) {
  const stmt = getDb().prepare(
    'INSERT INTO contacts (name, line_id, type) VALUES (?, ?, ?)'
  );
  const result = stmt.run(name, lineId, type);
  return getContactById(result.lastInsertRowid);
}

function updateContact(id, name, lineId, type) {
  getDb().prepare(
    'UPDATE contacts SET name = ?, line_id = ?, type = ? WHERE id = ?'
  ).run(name, lineId, type, id);
  return getContactById(id);
}

function deleteContact(id) {
  return getDb().prepare('DELETE FROM contacts WHERE id = ?').run(id);
}

// Scheduled Messages
function getAllMessages() {
  return getDb().prepare(
    'SELECT * FROM scheduled_messages ORDER BY scheduled_at DESC'
  ).all();
}

function getMessageById(id) {
  return getDb().prepare('SELECT * FROM scheduled_messages WHERE id = ?').get(id);
}

// Only returns messages whose scheduled_at has passed AND are not currently locked
// by another scheduler tick. Both sides use "YYYY-MM-DD HH:MM:SS" format so
// lexicographic comparison is safe.
function getPendingMessages() {
  return getDb().prepare(
    `SELECT * FROM scheduled_messages
     WHERE status = 'pending'
       AND scheduled_at <= datetime('now')
       AND (locked_until IS NULL OR locked_until < datetime('now'))
     ORDER BY scheduled_at ASC`
  ).all();
}

// Atomically claim a message for dispatch. Returns true if this caller got the lock.
// The 2-minute TTL ensures a crashed worker doesn't block the message forever.
function lockMessage(id) {
  const result = getDb().prepare(
    `UPDATE scheduled_messages
     SET locked_until = datetime('now', '+2 minutes')
     WHERE id = ?
       AND status = 'pending'
       AND (locked_until IS NULL OR locked_until < datetime('now'))`
  ).run(id);
  return result.changes > 0;
}

function createMessage(recipientId, recipientName, recipientType, message, scheduledAt) {
  const stmt = getDb().prepare(
    `INSERT INTO scheduled_messages
     (recipient_id, recipient_name, recipient_type, message, scheduled_at)
     VALUES (?, ?, ?, ?, ?)`
  );
  // Normalize to SQLite date format so datetime comparisons work correctly.
  const result = stmt.run(recipientId, recipientName, recipientType, message, toSqliteDate(scheduledAt));
  return getMessageById(result.lastInsertRowid);
}

function updateMessageStatus(id, status, sentAt = null, errorMessage = null) {
  getDb().prepare(
    `UPDATE scheduled_messages
     SET status = ?, sent_at = ?, error_message = ?, locked_until = NULL
     WHERE id = ?`
  ).run(status, sentAt ? toSqliteDate(sentAt) : null, errorMessage, id);
}

// On transient failure, requeue with an incremented retry count and a future attempt time.
function requeueMessage(id, nextAttemptAt) {
  getDb().prepare(
    `UPDATE scheduled_messages
     SET status = 'pending', scheduled_at = ?, retry_count = retry_count + 1,
         locked_until = NULL, error_message = NULL
     WHERE id = ?`
  ).run(toSqliteDate(nextAttemptAt), id);
}

function cancelMessage(id) {
  getDb().prepare(
    `UPDATE scheduled_messages SET status = 'cancelled', locked_until = NULL
     WHERE id = ? AND status = 'pending'`
  ).run(id);
  return getMessageById(id);
}

function deleteMessage(id) {
  return getDb().prepare('DELETE FROM scheduled_messages WHERE id = ?').run(id);
}

module.exports = {
  initDb,
  getDb,
  getAllContacts,
  getContactById,
  createContact,
  updateContact,
  deleteContact,
  getAllMessages,
  getMessageById,
  getPendingMessages,
  lockMessage,
  createMessage,
  updateMessageStatus,
  requeueMessage,
  cancelMessage,
  deleteMessage,
};
