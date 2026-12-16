const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('./db');

const COOKIE = 'skopos_sid';
const MAX_AGE_DAYS = 30;
const isProd = process.env.NODE_ENV === 'production';

const q = {
  insertSession: db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)'),
  getSessionUser: db.prepare(`SELECT u.id, u.username, u.email, u.display_name, u.bio, u.avatar, u.created_at
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > unixepoch()`),
  deleteSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
};

function hashToken(t) { return crypto.createHash('sha256').update(t).digest('hex'); }

function userFromToken(token) {
  if (!token) return null;
  return q.getSessionUser.get(hashToken(token)) || null;
}

function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = Math.floor(Date.now() / 1000) + MAX_AGE_DAYS * 86400;
  q.insertSession.run(hashToken(token), userId, expires);
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: MAX_AGE_DAYS * 86400 * 1000, path: '/',
  });
}

function endSession(req, res) {
  const token = req.cookies[COOKIE];
  if (token) q.deleteSession.run(hashToken(token));
  res.clearCookie(COOKIE, { path: '/' });
}

// Attach req.user / res.locals.user on every request.
// Site editors: usernames listed in ADMIN_USERNAMES (comma-separated) may edit, unpublish or delete any article and comment.
function isAdmin(user) {
  if (!user) return false;
  return (process.env.ADMIN_USERNAMES || process.env.ADMIN_USERNAME || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean).includes(user.username.toLowerCase());
}

function loadUser(req, res, next) {
  req.user = userFromToken(req.cookies[COOKIE]);
  if (req.user) req.user.isAdmin = isAdmin(req.user);
  res.locals.user = req.user;
  res.locals.isAdmin = !!(req.user && req.user.isAdmin);
  next();
}

function requireAuth(req, res, next) {
  if (req.user) return next();
  if (req.accepts(['html', 'json']) === 'json' || req.xhr) return res.status(401).json({ error: 'Please log in first.' });
  res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
}

// Basic CSRF defence: state-changing requests must come from our own origin.
function sameOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  // Modern browsers say directly where a request came from.
  const site = req.get('sec-fetch-site');
  if (site) return site === 'same-origin' || site === 'none' ? next() : res.status(403).send('Cross-site request blocked.');
  const origin = req.get('origin') || req.get('referer');
  if (!origin) return next(); // non-browser clients; cookies are SameSite=Lax anyway
  try {
    const host = new URL(origin).host;
    if (host === req.get('host')) return next();
  } catch (_) { /* fall through */ }
  res.status(403).send('Cross-site request blocked.');
}

const hashPassword = pw => bcrypt.hash(pw, 11);
const checkPassword = (pw, hash) => bcrypt.compare(pw, hash);

module.exports = { isAdmin, COOKIE, userFromToken, startSession, endSession, loadUser, requireAuth, sameOrigin, hashPassword, checkPassword };
