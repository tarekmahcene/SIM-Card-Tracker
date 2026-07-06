const db = require('./db');

function logAction(req, action, entityType, entityId, details) {
  db.prepare(`
    INSERT INTO audit_log (user_id, user_name, action, entity_type, entity_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(req.session.userId, req.session.fullName, action, entityType, entityId, details || null, new Date().toISOString());
}

module.exports = { logAction };
