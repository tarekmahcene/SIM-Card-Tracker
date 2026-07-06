const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const session = require('express-session');

require('./src/db');
const seed = require('./src/seed');
const { requireAuth } = require('./src/auth');

const secretPath = path.join(__dirname, 'data', 'session-secret.txt');
if (!fs.existsSync(secretPath)) {
  fs.writeFileSync(secretPath, crypto.randomBytes(32).toString('hex'));
}
const sessionSecret = fs.readFileSync(secretPath, 'utf8').trim();

const adminInfo = seed();
if (adminInfo) {
  console.log('\nCreated initial admin account:');
  console.log('  Email:   ', adminInfo.email);
  console.log('  Password:', adminInfo.password);
  console.log('Change this password after your first login.\n');
}

const app = express();
app.use(express.json());
app.use(session({
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 24 * 7 }
}));

app.use('/api/auth', require('./src/routes/auth'));
app.use('/api/sims', requireAuth, require('./src/routes/sims'));
app.use('/api/m2m', requireAuth, require('./src/routes/m2m'));
app.use('/api/ihd', requireAuth, require('./src/routes/ihd'));
app.use('/api/users', requireAuth, require('./src/routes/users'));
app.use('/api/stats', requireAuth, require('./src/routes/stats'));

app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`SIM Card Tracker running at http://localhost:${PORT}`);
});
