const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { startSession, endSession, requireAuth, hashPassword, checkPassword } = require('../auth');
const { USERNAME_RE } = require('../util');
const { upload, publicPath } = require('../upload');
const { withShell } = require('../context');

const router = express.Router();

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: 'Too many attempts. Please wait a few minutes and try again.' });

// Only allow local redirects after login
const safeNext = n => (typeof n === 'string' && /^\/(?!\/)/.test(n) ? n : '/?board');

router.get('/signup', (req, res) => {
  if (req.user) return res.redirect('/?board');
  res.render('auth', { title: 'Join Skopos', mode: 'signup', next: safeNext(req.query.next), values: {}, error: null });
});

router.post('/signup', authLimiter, async (req, res) => {
  const values = {
    username: String(req.body.username || '').trim(),
    email: String(req.body.email || '').trim().toLowerCase(),
  };
  const password = String(req.body.password || '');
  const next = safeNext(req.body.next);
  const fail = error => res.status(400).render('auth', { title: 'Join Skopos', mode: 'signup', next, values, error });

  if (!USERNAME_RE.test(values.username)) return fail('Usernames are 3–24 characters: letters, numbers, dots or underscores.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email) || values.email.length > 200) return fail('Please enter a valid email address.');
  if (password.length < 8) return fail('Passwords need at least 8 characters.');
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(values.username)) return fail('That username is taken.');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(values.email)) return fail('An account with that email already exists.');

  const hash = await hashPassword(password);
  const info = db.prepare('INSERT INTO users (username, email, password_hash, display_name) VALUES (?, ?, ?, ?)')
    .run(values.username, values.email, hash, values.username);
  startSession(res, info.lastInsertRowid);
  res.redirect(next);
});

router.get('/login', (req, res) => {
  if (req.user) return res.redirect('/?board');
  res.render('auth', { title: 'Log in · Skopos', mode: 'login', next: safeNext(req.query.next), values: {}, error: null });
});

router.post('/login', authLimiter, async (req, res) => {
  const id = String(req.body.identifier || '').trim();
  const password = String(req.body.password || '');
  const next = safeNext(req.body.next);
  const user = db.prepare('SELECT id, password_hash FROM users WHERE username = ? OR email = ?').get(id, id);
  if (!user || !(await checkPassword(password, user.password_hash))) {
    return res.status(401).render('auth', { title: 'Log in · Skopos', mode: 'login', next, values: { identifier: id },
      error: 'That username/email and password don’t match.' });
  }
  startSession(res, user.id);
  res.redirect(next);
});

router.post('/logout', (req, res) => {
  endSession(req, res);
  res.redirect('/');
});

router.get('/settings', requireAuth, (req, res) => {
  withShell(req, res);
  res.render('settings', { title: 'Settings · Skopos', saved: req.query.saved !== undefined, error: null });
});

router.post('/settings', requireAuth, upload.single('avatar'), async (req, res) => {
  withShell(req, res);
  const display = String(req.body.display_name || '').trim().slice(0, 50) || req.user.username;
  const bio = String(req.body.bio || '').trim().slice(0, 400);
  const avatar = req.file ? publicPath(req.file) : req.user.avatar;
  db.prepare('UPDATE users SET display_name = ?, bio = ?, avatar = ? WHERE id = ?').run(display, bio, avatar, req.user.id);

  // Optional password change
  const current = String(req.body.current_password || '');
  const fresh = String(req.body.new_password || '');
  if (fresh) {
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
    if (!(await checkPassword(current, row.password_hash))) {
      res.locals.user = { ...req.user, display_name: display, bio, avatar };
      return res.status(400).render('settings', { title: 'Settings · Skopos', saved: false, error: 'Your current password is incorrect.' });
    }
    if (fresh.length < 8) {
      res.locals.user = { ...req.user, display_name: display, bio, avatar };
      return res.status(400).render('settings', { title: 'Settings · Skopos', saved: false, error: 'New passwords need at least 8 characters.' });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(fresh), req.user.id);
  }
  res.redirect('/settings?saved');
});

module.exports = router;
