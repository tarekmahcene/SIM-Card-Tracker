const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../auth');

const router = express.Router();

router.get('/', (req, res) => {
  const active = db.prepare("SELECT COUNT(*) c FROM sim_cards WHERE status = 'active'").get().c;
  const resilie = db.prepare("SELECT COUNT(*) c FROM sim_cards WHERE status = 'resilie'").get().c;
  const noHandover = db.prepare("SELECT COUNT(*) c FROM sim_cards WHERE handover_signed = 'NON'").get().c;
  const noFingerprint = db.prepare('SELECT COUNT(*) c FROM sim_cards WHERE fingerprint_given = 0').get().c;
  const noIdNumber = db.prepare('SELECT COUNT(*) c FROM sim_cards WHERE id_number_given = 0').get().c;
  const m2m = db.prepare('SELECT COUNT(*) c FROM m2m_cards').get().c;
  const ihd = db.prepare('SELECT COUNT(*) c FROM ihd_cards').get().c;
  const byLocation = db.prepare(`
    SELECT COALESCE(NULLIF(handover_location, ''), 'Not indicated') AS location, COUNT(*) c
    FROM sim_cards GROUP BY location ORDER BY c DESC
  `).all();
  res.json({ active, resilie, noHandover, noFingerprint, noIdNumber, m2m, ihd, byLocation });
});

router.get('/audit-log', requireAdmin, (req, res) => {
  const rows = db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 300').all();
  res.json(rows);
});

// How many SIM cards (décharges included — both go through the same create path)
// each platform user created, per month. Backs the admin-only dashboard breakdown.
router.get('/creation-activity', requireAdmin, (req, res) => {
  const rows = db.prepare(`
    SELECT user_name, strftime('%Y-%m', created_at) AS month, COUNT(*) AS count
    FROM audit_log
    WHERE entity_type = 'sim_card' AND action = 'create'
    GROUP BY user_name, month
    ORDER BY month DESC, user_name COLLATE NOCASE
  `).all();
  res.json(rows);
});

module.exports = router;
