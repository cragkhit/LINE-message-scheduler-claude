const express = require('express');
const router = express.Router();
const db = require('../db');
const { sendTextMessage } = require('../lineClient');

// GET /api/messages
router.get('/', (req, res) => {
  try {
    const messages = db.getAllMessages();
    res.json({ success: true, data: messages });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/messages/:id
router.get('/:id', (req, res) => {
  try {
    const message = db.getMessageById(req.params.id);
    if (!message) return res.status(404).json({ success: false, error: 'Message not found' });
    res.json({ success: true, data: message });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/messages — create a scheduled message or send immediately
router.post('/', async (req, res) => {
  const { recipient_id, recipient_name, recipient_type, message, scheduled_at, send_now } = req.body;

  if (!recipient_id || !recipient_id.trim()) {
    return res.status(400).json({ success: false, error: 'Recipient ID is required' });
  }
  if (!recipient_name || !recipient_name.trim()) {
    return res.status(400).json({ success: false, error: 'Recipient name is required' });
  }
  if (!['user', 'group', 'room'].includes(recipient_type)) {
    return res.status(400).json({ success: false, error: 'Recipient type must be user, group, or room' });
  }
  if (!message || !message.trim()) {
    return res.status(400).json({ success: false, error: 'Message is required' });
  }

  if (send_now) {
    // 1. Attempt the LINE API call first.
    try {
      await sendTextMessage(recipient_id.trim(), recipient_type, message.trim());
    } catch (err) {
      const errorMsg = err.originalError?.response?.data?.message || err.message;
      return res.status(502).json({ success: false, error: `Failed to send: ${errorMsg}` });
    }

    // 2. Message delivered — persist the record independently.
    //    A DB failure here must not be reported as a send failure because the
    //    user already received the message; retrying would cause a duplicate.
    const now = new Date().toISOString();
    try {
      const record = db.createMessage(
        recipient_id.trim(), recipient_name.trim(), recipient_type,
        message.trim(), now
      );
      db.updateMessageStatus(record.id, 'sent', now, null);
      return res.status(201).json({ success: true, data: db.getMessageById(record.id) });
    } catch (dbErr) {
      console.error('DB write failed after successful LINE send:', dbErr.message);
      return res.status(201).json({
        success: true,
        data: null,
        warning: 'Message was delivered but could not be saved to the database.',
      });
    }
  }

  if (!scheduled_at) {
    return res.status(400).json({ success: false, error: 'scheduled_at is required when not sending immediately' });
  }

  const scheduledDate = new Date(scheduled_at);
  if (isNaN(scheduledDate.getTime())) {
    return res.status(400).json({ success: false, error: 'Invalid scheduled_at date' });
  }
  if (scheduledDate <= new Date()) {
    return res.status(400).json({ success: false, error: 'scheduled_at must be in the future' });
  }

  try {
    const record = db.createMessage(
      recipient_id.trim(), recipient_name.trim(), recipient_type,
      message.trim(), scheduledDate.toISOString()
    );
    res.status(201).json({ success: true, data: record });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PATCH /api/messages/:id/cancel
router.patch('/:id/cancel', (req, res) => {
  try {
    const existing = db.getMessageById(req.params.id);
    if (!existing) return res.status(404).json({ success: false, error: 'Message not found' });
    if (existing.status !== 'pending') {
      return res.status(400).json({ success: false, error: `Cannot cancel a message with status: ${existing.status}` });
    }

    const updated = db.cancelMessage(req.params.id);
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/messages/:id
router.delete('/:id', (req, res) => {
  try {
    const existing = db.getMessageById(req.params.id);
    if (!existing) return res.status(404).json({ success: false, error: 'Message not found' });

    db.deleteMessage(req.params.id);
    res.json({ success: true, message: 'Message deleted' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
