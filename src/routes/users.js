const express = require('express');
const db = require('../db');
const { hashPassword, requireAdmin } = require('../auth');
const { logAction } = require('../audit');

const router = express.Router();

router.get('/', requireAdmin, (req, res) => {
  const users = db.prepare('SELECT id, full_name, email, role, active, created_at FROM users ORDER BY full_name').all();
  res.json(users);
});

router.post('/', requireAdmin, (req, res) => {
  const { full_name, email, password, role } = req.body || {};
  if (!full_name || !email || !password || password.length < 6) {
    return res.status(400).json({ error: 'Full name, email, and a password of at least 6 characters are required' });
  }
  const normalizedEmail = String(email).toLowerCase().trim();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) return res.status(409).json({ error: 'A user with that email already exists' });

  const { salt, hash } = hashPassword(password);
  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT INTO users (full_name, email, password_hash, salt, role, active, created_at)
    VALUES (?, ?, ?, ?, ?, 1, ?)
  `).run(full_name, normalizedEmail, hash, salt, role === 'admin' ? 'admin' : 'user', now);

  logAction(req, 'create', 'user', result.lastInsertRowid, `Created user ${full_name} (${normalizedEmail})`);
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.put('/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { full_name, role, active, password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  db.prepare('UPDATE users SET full_name = ?, role = ?, active = ? WHERE id = ?').run(
    full_name || user.full_name,
    role === 'admin' ? 'admin' : 'user',
    active === false || active === 0 ? 0 : 1,
    id
  );

  if (password) {
    if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
    const { salt, hash } = hashPassword(password);
    db.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').run(hash, salt, id);
  }

  logAction(req, 'update', 'user', id, `Updated user ${full_name || user.full_name}`);
  res.json({ ok: true });
});

router.delete('/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (id === req.session.userId) return res.status(400).json({ error: "You can't delete your own account" });
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  logAction(req, 'delete', 'user', id, `Deleted user ${user.full_name}`);
  res.json({ ok: true });
});

module.exports = router;
