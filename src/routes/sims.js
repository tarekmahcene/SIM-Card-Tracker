const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const multer = require('multer');
const db = require('../db');
const { logAction } = require('../audit');
const { fillDechargePdf } = require('../decharge');
const { requireAdmin } = require('../auth');

const router = express.Router();

const SIGNED_DECHARGE_DIR = path.join(__dirname, '..', '..', 'data', 'signed-decharges');
fs.mkdirSync(SIGNED_DECHARGE_DIR, { recursive: true });

const ALLOWED_UPLOAD_EXT = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, SIGNED_DECHARGE_DIR),
    filename: (req, file, cb) => cb(null, `sim-${req.params.id}-${Date.now()}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_UPLOAD_EXT.has(path.extname(file.originalname).toLowerCase())) {
      return cb(new Error('Only PDF, JPG, or PNG files are allowed'));
    }
    cb(null, true);
  },
});

const FIELDS = [
  'full_name', 'phone_number', 'serial_number', 'offer', 'handover_signed',
  'activation_date', 'signature_date', 'company', 'handover_location',
  'side_note', 'comments', 'status', 'resiliation_date',
  'fingerprint_given', 'id_number_given', 'id_number', 'nationality', 'position', 'it_ticket_ref'
];

const FIELD_LABELS = {
  full_name: 'Full name', phone_number: 'Phone number', serial_number: 'Serial number', offer: 'Offer',
  handover_signed: 'Handover signed', activation_date: 'Activation date', signature_date: 'Signature date',
  company: 'Company', handover_location: 'Handover location', side_note: 'Side note', comments: 'Comments',
  status: 'Status', resiliation_date: 'Résiliation date', fingerprint_given: 'Fingerprint given', id_number_given: 'ID number given',
  id_number: 'ID number', nationality: 'Nationality', position: 'Position', it_ticket_ref: 'IT ticket reference',
};

function formatValue(field, value) {
  if (field === 'fingerprint_given' || field === 'id_number_given') return value ? 'Yes' : 'No';
  if (value === null || value === undefined || value === '') return '(empty)';
  return String(value);
}

router.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM sim_cards ORDER BY full_name').all();
  res.json(rows);
});

// Distinct directory of people currently holding at least one SIM card — backs the
// "Employees" tab and the autocomplete suggestions on Add/Edit/Transfer forms.
router.get('/people', (req, res) => {
  const rows = db.prepare(`
    SELECT full_name,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_count,
      SUM(CASE WHEN status = 'resilie' THEN 1 ELSE 0 END) AS resilie_count,
      COUNT(*) AS total_count
    FROM sim_cards GROUP BY full_name ORDER BY full_name COLLATE NOCASE
  `).all();
  res.json(rows);
});

// Every card a person has ever been linked to (currently holds, or held before being
// transferred away), each with its own full history — so you can see who had a card
// before/after them and whether it was résiliated, not just this person's slice of it.
// Registered before /:id/history so "person" isn't swallowed as an :id.
router.get('/person/history', (req, res) => {
  const rawName = String(req.query.name || '').trim();
  if (!rawName) return res.status(400).json({ error: 'name is required' });
  const name = rawName.toLowerCase();

  const entityIds = new Set();
  const logs = db.prepare(`
    SELECT entity_id, action, details FROM audit_log WHERE entity_type = 'sim_card' ORDER BY id ASC
  `).all();
  for (const log of logs) {
    if (!log.details) continue;
    if (log.action === 'create') {
      const m = log.details.match(/^Created SIM for (.+?) \(/);
      if (m && m[1].trim().toLowerCase() === name) entityIds.add(log.entity_id);
    } else if (log.action === 'update') {
      for (const line of log.details.split('\n')) {
        const m = line.match(/^Full name: (.+?) → (.+)$/);
        if (m && (m[1].trim().toLowerCase() === name || m[2].trim().toLowerCase() === name)) {
          entityIds.add(log.entity_id);
        }
      }
    }
  }
  // Also catch cards currently held by this person that predate the audit trail (e.g. original seed data).
  for (const row of db.prepare('SELECT id FROM sim_cards WHERE LOWER(TRIM(full_name)) = ?').all(name)) {
    entityIds.add(row.id);
  }

  const cards = [...entityIds].map(id => {
    const card = db.prepare('SELECT id, full_name, phone_number, serial_number, offer, status, resiliation_date FROM sim_cards WHERE id = ?').get(id);
    if (!card) return null;
    const history = db.prepare(`
      SELECT id, user_name, action, details, created_at FROM audit_log
      WHERE entity_type = 'sim_card' AND entity_id = ? ORDER BY id DESC
    `).all(id);
    return { card, history };
  }).filter(Boolean);

  res.json({ name: rawName, cards });
});

router.get('/:id/history', (req, res) => {
  const id = Number(req.params.id);
  const rows = db.prepare(`
    SELECT id, user_name, action, details, created_at
    FROM audit_log WHERE entity_type = 'sim_card' AND entity_id = ?
    ORDER BY id DESC
  `).all(id);
  res.json(rows);
});

router.get('/:id/decharge.pdf', async (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM sim_cards WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'SIM card not found' });
  try {
    const pdfBytes = await fillDechargePdf(row);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="decharge-${row.full_name.replace(/[^a-z0-9]+/gi, '-')}.pdf"`);
    res.send(Buffer.from(pdfBytes));
  } catch (err) {
    res.status(500).json({ error: `Could not generate décharge PDF: ${err.message}` });
  }
});

// Archive the physically signed + fingerprinted décharge (scanned/photographed) against
// this card. Deliberately separate from the generic PUT — a scan should only ever be
// attached through this endpoint, never silently cleared via the edit form.
router.post('/:id/decharge-signed', (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    next();
  });
}, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM sim_cards WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'SIM card not found' });
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  if (existing.signed_decharge_file) {
    fs.unlink(path.join(SIGNED_DECHARGE_DIR, existing.signed_decharge_file), () => {});
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE sim_cards SET signed_decharge_file = ?, updated_at = ?, updated_by = ? WHERE id = ?')
    .run(req.file.filename, now, req.session.userId, id);

  logAction(req, 'update', 'sim_card', id, `Updated ${existing.full_name}\nSigned décharge attached: ${req.file.originalname}`);
  res.json({ ok: true });
});

router.get('/:id/decharge-signed', (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT signed_decharge_file FROM sim_cards WHERE id = ?').get(id);
  if (!row || !row.signed_decharge_file) return res.status(404).json({ error: 'No signed décharge attached' });
  const filePath = path.join(SIGNED_DECHARGE_DIR, row.signed_decharge_file);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Signed décharge file missing on disk' });
  res.sendFile(filePath);
});

router.post('/', (req, res) => {
  const body = req.body || {};
  if (!body.full_name || !String(body.full_name).trim()) {
    return res.status(400).json({ error: 'Full name is required' });
  }
  const now = new Date().toISOString();
  const values = FIELDS.map(f => normalize(f, body[f]));

  const result = db.prepare(`
    INSERT INTO sim_cards (${FIELDS.join(', ')}, created_at, updated_at, created_by, updated_by)
    VALUES (${FIELDS.map(() => '?').join(', ')}, ?, ?, ?, ?)
  `).run(...values, now, now, req.session.userId, req.session.userId);

  logAction(req, 'create', 'sim_card', result.lastInsertRowid, `Created SIM for ${body.full_name} (${body.phone_number || 'no number'})`);
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM sim_cards WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'SIM card not found' });

  const body = req.body || {};
  const now = new Date().toISOString();
  const values = FIELDS.map(f => normalize(f, body[f] !== undefined ? body[f] : existing[f]));

  db.prepare(`
    UPDATE sim_cards SET ${FIELDS.map(f => `${f} = ?`).join(', ')}, updated_at = ?, updated_by = ?
    WHERE id = ?
  `).run(...values, now, req.session.userId, id);

  const changes = [];
  FIELDS.forEach((f, i) => {
    const newVal = values[i];
    const oldVal = existing[f];
    if (String(oldVal ?? '') !== String(newVal ?? '')) {
      changes.push(`${FIELD_LABELS[f] || f}: ${formatValue(f, oldVal)} → ${formatValue(f, newVal)}`);
    }
  });
  const name = body.full_name || existing.full_name;
  const details = changes.length ? `Updated ${name}\n${changes.join('\n')}` : `Updated ${name} (no field changes)`;

  logAction(req, 'update', 'sim_card', id, details);
  res.json({ ok: true });
});

// Admin-only: deleting a SIM card is destructive (loses its transfer/résiliation
// history from view) so it's reserved for genuine mistakes, not everyday workflow —
// use Transfer/Resiliate for anything that represents a real-world event.
router.delete('/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM sim_cards WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'SIM card not found' });

  if (existing.signed_decharge_file) {
    fs.unlink(path.join(SIGNED_DECHARGE_DIR, existing.signed_decharge_file), () => {});
  }

  db.prepare('DELETE FROM sim_cards WHERE id = ?').run(id);
  logAction(req, 'delete', 'sim_card', id, `Deleted SIM for ${existing.full_name} (${existing.phone_number || 'no number'})`);
  res.json({ ok: true });
});

function normalize(field, value) {
  if (field === 'fingerprint_given' || field === 'id_number_given') {
    return value ? 1 : 0;
  }
  if (field === 'status') {
    return value === 'resilie' ? 'resilie' : 'active';
  }
  if (field === 'handover_signed') {
    return value === 'OUI' ? 'OUI' : 'NON';
  }
  if (field === 'company' && !value) return 'Baladna';
  return value === undefined || value === '' ? null : value;
}

module.exports = router;
