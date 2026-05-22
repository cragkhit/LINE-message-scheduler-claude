const express = require('express');
const router = express.Router();
const db = require('../db');

// GET /api/contacts
router.get('/', (req, res) => {
  try {
    const contacts = db.getAllContacts();
    res.json({ success: true, data: contacts });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/contacts/:id
router.get('/:id', (req, res) => {
  try {
    const contact = db.getContactById(req.params.id);
    if (!contact) return res.status(404).json({ success: false, error: 'Contact not found' });
    res.json({ success: true, data: contact });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/contacts
router.post('/', (req, res) => {
  const { name, line_id, type } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({ success: false, error: 'Name is required' });
  }
  if (!line_id || !line_id.trim()) {
    return res.status(400).json({ success: false, error: 'LINE ID is required' });
  }
  if (!['user', 'group', 'room'].includes(type)) {
    return res.status(400).json({ success: false, error: 'Type must be user, group, or room' });
  }

  try {
    const contact = db.createContact(name.trim(), line_id.trim(), type);
    res.status(201).json({ success: true, data: contact });
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(409).json({ success: false, error: 'A contact with this LINE ID already exists' });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/contacts/:id
router.put('/:id', (req, res) => {
  const { name, line_id, type } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({ success: false, error: 'Name is required' });
  }
  if (!line_id || !line_id.trim()) {
    return res.status(400).json({ success: false, error: 'LINE ID is required' });
  }
  if (!['user', 'group', 'room'].includes(type)) {
    return res.status(400).json({ success: false, error: 'Type must be user, group, or room' });
  }

  try {
    const existing = db.getContactById(req.params.id);
    if (!existing) return res.status(404).json({ success: false, error: 'Contact not found' });

    const contact = db.updateContact(req.params.id, name.trim(), line_id.trim(), type);
    res.json({ success: true, data: contact });
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(409).json({ success: false, error: 'A contact with this LINE ID already exists' });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/contacts/:id
router.delete('/:id', (req, res) => {
  try {
    const existing = db.getContactById(req.params.id);
    if (!existing) return res.status(404).json({ success: false, error: 'Contact not found' });

    db.deleteContact(req.params.id);
    res.json({ success: true, message: 'Contact deleted' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
