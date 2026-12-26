const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');

function seedDatabase(db, config) {
  const now = new Date().toISOString();

  // Seed admin user
  const existingAdmin = db.prepare('SELECT id FROM users WHERE email = ?').get(config.adminEmail);
  if (!existingAdmin) {
    const hash = bcrypt.hashSync(config.adminPassword, 10);
    db.prepare(
      'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), config.adminEmail, hash, 'Match Admin', 'admin', now);
  }

  // Seed demo fan user for quick testing in UI
  const demoFanEmail = 'fan@krikbuzz.live';
  const existingFan = db.prepare('SELECT id FROM users WHERE email = ?').get(demoFanEmail);
  if (!existingFan) {
    const hash = bcrypt.hashSync('fan1234', 10);
    db.prepare(
      'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), demoFanEmail, hash, 'Virat Fan', 'fan', now);
  }

  // Seed always-live `demo` match
  const existingDemo = db.prepare('SELECT id FROM matches WHERE id = ?').get('demo');
  if (!existingDemo) {
    db.prepare(`
      INSERT INTO matches (
        id, title, format, team_a, team_b, team_a_short, team_b_short,
        venue, status, current_innings, overs_limit, target,
        innings_1_team, innings_2_team, cycle, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'demo',
      'India vs Australia — T20I Clash',
      'T20I',
      'India',
      'Australia',
      'IND',
      'AUS',
      'Wankhede Stadium, Mumbai',
      'live',
      1,
      20,
      null,
      'IND',
      'AUS',
      1,
      now
    );
  }

  // Seed a secondary match for multi-match realism
  const existingIpl = db.prepare('SELECT id FROM matches WHERE id = ?').get('mi-vs-csk');
  if (!existingIpl) {
    db.prepare(`
      INSERT INTO matches (
        id, title, format, team_a, team_b, team_a_short, team_b_short,
        venue, status, current_innings, overs_limit, target,
        innings_1_team, innings_2_team, cycle, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'mi-vs-csk',
      'Mumbai Indians vs Chennai Super Kings',
      'T20',
      'Mumbai Indians',
      'Chennai Super Kings',
      'MI',
      'CSK',
      'M. A. Chidambaram Stadium, Chennai',
      'live',
      1,
      20,
      null,
      'MI',
      'CSK',
      1,
      now
    );
  }
}

module.exports = { seedDatabase };
