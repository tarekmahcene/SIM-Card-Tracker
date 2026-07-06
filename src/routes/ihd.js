const express = require('express');
const db = require('../db');
const { logAction } = require('../audit');

const router = express.Router();
const FIELDS = ['msisdn', 'offer', 'serial_number', 'client_account_number', 'account_name'];

router.get('/', (req, res) => {
  res.json(db.prepare('SELECT * FROM ihd_cards ORDER BY id').all());
});

router.post('/', (req, res) => {
  const body = req.body || {};
  if (!body.serial_number || !String(body.serial_number).trim()) {
    return res.status(400).json({ error: 'Serial number is required' });
  }
  const now = new Date().toISOString();
  const values = FIELDS.map(f => (body[f] === undefined || body[f] === '' ? null : body[f]));
  const result = db.prepare(`
    INSERT INTO ihd_cards (${FIELDS.join(', ')}, created_at, updated_at, created_by, updated_by)
    VALUES (${FIELDS.map(() => '?').join(', ')}, ?, ?, ?, ?)
  `).run(...values, now, now, req.session.userId, req.session.userId);
  logAction(req, 'create', 'ihd_card', result.lastInsertRowid, `Created IHD card ${body.msisdn || body.serial_number}`);
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM ihd_cards WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'IHD card not found' });
  const body = req.body || {};
  const now = new Date().toISOString();
  const values = FIELDS.map(f => {
    const v = body[f] !== undefined ? body[f] : existing[f];
    return v === '' ? null : v;
  });
  db.prepare(`UPDATE ihd_cards SET ${FIELDS.map(f => `${f} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`)
    .run(...values, now, req.session.userId, id);
  logAction(req, 'update', 'ihd_card', id, `Updated IHD card ${body.msisdn || existing.msisdn || existing.serial_number}`);
  res.json({ ok: true });
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM ihd_cards WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'IHD card not found' });
  db.prepare('DELETE FROM ihd_cards WHERE id = ?').run(id);
  logAction(req, 'delete', 'ihd_card', id, `Deleted IHD card ${existing.msisdn || existing.serial_number}`);
  res.json({ ok: true });
});

module.exports = router;
