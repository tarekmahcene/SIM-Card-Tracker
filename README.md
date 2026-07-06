# SIM Card Tracker — Baladna

Internal web app to track personal SIM cards, M2M (pivots/boxes) SIM cards, and
IHD broadband cards. Multi-user with per-person logins and an activity log.

## Running it

```
npm install
npm start
```

Then open http://localhost:3000 in a browser.

The database is a single file at `data/sim-tracker.db` (created automatically
on first run, along with a session secret at `data/session-secret.txt`). Back
up that one file to back up all your data.

### First login

On first run, an admin account is created automatically and printed once to
the terminal:

```
Email:    t.mahcene@baladna-algeria.com
Password: <randomly generated — shown only once in the terminal output>
```

**Log in and change that password immediately** (top-right "Change password").
If you lose it before changing it, stop the server, delete
`data/sim-tracker.db`, and restart — this regenerates the admin account and
re-seeds the original PDF data, but any records you'd added or edited by then
will be lost. (For a production setup you'd instead reset the password
directly in the database — ask if you need that.)

### Adding your colleagues

As an admin, go to the **Users** tab → **+ Add user** to create an account
for each colleague (full name, email, password, and role — "admin" can
manage other users, "user" cannot). Everyone gets their own login, and every
change anyone makes is recorded in the **Activity Log** tab with their name.

## What's in it

- **SIM Cards** — the main personal-line tracker: full name, phone number,
  serial number, offer, handover signed (Décharge), activation/signature
  dates, company, handover location, side note, comments, active/résilié
  status (with résiliation date), and whether fingerprint + ID number were
  collected. Seeded with the ~154 lines from the active and résilié lists you
  shared.
- **M2M Cards** — a separate tracker for machine-to-machine SIMs (irrigation
  pivots, the 4G box, weather station), seeded with the 19 lines from your
  PDF.
- **IHD Cards** — a separate tracker for Internet Haut Débit broadband SIMs,
  seeded with the 2 lines from your PDF.
- **Users / Activity Log** — admin-only. Manage logins and see who created,
  edited, or deleted which record and when.

Every table is searchable (the filter box matches across all columns) and
sortable (click a column header).

## Known data issues carried over from the source PDFs

These were flagged during transcription and preserved as-is so you can review
and correct them from inside the app rather than have me silently rewrite your
source data:

- **Abdelkrim Raouf HASSANE** and **David William Jones** share the exact same
  serial number (`22558117021`) — one of these is almost certainly wrong.
- The **ALI el ali** line with phone number `555377777` has that same number
  copied into the serial-number field instead of a real ICCID.
- **Pierre Barakat**'s active line has `DJ JONES` in the Company field instead
  of "Baladna".
- **Hand Mazouzi** (active list) vs **Hind Mazouzi** (compliance/pivot list) —
  likely the same person with an inconsistent spelling between source files.

## Notes on the current setup (you chose "run locally for now, decide hosting later")

- Sessions are kept in server memory, so everyone gets logged out if the
  server restarts. Fine for now; if you move to always-on hosting later, ask
  me to switch to a persistent session store.
- The database (`node:sqlite`) is a single local file — perfect for one
  machine. If you later host this on a shared server, the same file works
  as-is; you'd just need the server process reachable from your colleagues'
  network (or put it behind a reverse proxy with HTTPS).
- To let colleagues reach it over your office network right now without
  full hosting, you can run `npm start` and share `http://<your-PC's-IP>:3000`
  with people on the same network/VPN — ask me if you want help finding that
  IP or opening the firewall port.
