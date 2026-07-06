const crypto = require('node:crypto');
const db = require('./db');
const { hashPassword } = require('./auth');
const { simCards, m2mCards, ihdCards } = require('./seed-data');

function seed() {
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  let adminInfo = null;

  if (userCount === 0) {
    const tempPassword = crypto.randomBytes(6).toString('base64url');
    const { salt, hash } = hashPassword(tempPassword);
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO users (full_name, email, password_hash, salt, role, active, created_at)
      VALUES (?, ?, ?, ?, 'admin', 1, ?)
    `).run('Tarek Mahcene', 't.mahcene@baladna-algeria.com', hash, salt, now);
    adminInfo = { email: 't.mahcene@baladna-algeria.com', password: tempPassword };
  }

  const simCount = db.prepare('SELECT COUNT(*) AS c FROM sim_cards').get().c;
  if (simCount === 0) {
    const now = new Date().toISOString();
    const insert = db.prepare(`
      INSERT INTO sim_cards (
        full_name, phone_number, serial_number, offer, handover_signed,
        activation_date, signature_date, company, handover_location,
        side_note, comments, status, resiliation_date,
        fingerprint_given, id_number_given, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of simCards) {
      insert.run(
        s.full_name, s.phone_number, s.serial_number, s.offer, s.handover_signed,
        s.activation_date, s.signature_date, s.company, s.handover_location,
        s.side_note, s.comments, s.status, s.resiliation_date,
        s.fingerprint_given, s.id_number_given, now, now
      );
    }
  }

  const m2mCount = db.prepare('SELECT COUNT(*) AS c FROM m2m_cards').get().c;
  if (m2mCount === 0) {
    const now = new Date().toISOString();
    const insert = db.prepare(`
      INSERT INTO m2m_cards (msisdn, offer, serial_number, client_account_number, account_name, usage_note, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const m of m2mCards) {
      insert.run(m.msisdn, m.offer, m.serial_number, m.client_account_number, m.account_name, m.usage_note, now, now);
    }
  }

  const ihdCount = db.prepare('SELECT COUNT(*) AS c FROM ihd_cards').get().c;
  if (ihdCount === 0) {
    const now = new Date().toISOString();
    const insert = db.prepare(`
      INSERT INTO ihd_cards (msisdn, offer, serial_number, client_account_number, account_name, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const i of ihdCards) {
      insert.run(i.msisdn, i.offer, i.serial_number, i.client_account_number, i.account_name, now, now);
    }
  }

  return adminInfo;
}

module.exports = seed;
