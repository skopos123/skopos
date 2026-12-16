// The Editor's desk: a private page for site editors (ADMIN_USERNAMES) to see and manage everything.
const path = require('path');
const fs = require('fs');
const os = require('os');
const express = require('express');
const archiver = require('archiver');
const db = require('../db');
const { withShell } = require('../context');
const { UPLOAD_DIR } = require('../upload');
const { ROOMS, BY_KEY } = require('../topics');
const { formatDate, timeAgo, articleUrl, excerpt } = require('../util');

const router = express.Router();

// Only editors get in; everyone else sees a normal "not found".
function requireEditor(req, res, next) {
  if (req.user && req.user.isAdmin) return next();
  if (!req.user) return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
  next('route');
}

const TABS = ['members', 'articles', 'comments', 'chat', 'images', 'backup'];
const idOf = v => parseInt(String(v), 10) || 0;
const back = (req, tab, extra = '') => `/desk?tab=${tab}${extra}&done=${encodeURIComponent(req._done || '')}`;

function stats() {
  const one = sql => db.prepare(sql).get().n;
  const images = fs.existsSync(UPLOAD_DIR) ? fs.readdirSync(UPLOAD_DIR).filter(f => !f.startsWith('.')).length : 0;
  return {
    members: one('SELECT COUNT(*) n FROM users'),
    published: one("SELECT COUNT(*) n FROM articles WHERE status='published'"),
    drafts: one("SELECT COUNT(*) n FROM articles WHERE status='draft'"),
    comments: one('SELECT COUNT(*) n FROM comments'),
    messages: one('SELECT COUNT(*) n FROM messages'),
    images,
  };
}

function imagesInUse() {
  const files = fs.existsSync(UPLOAD_DIR) ? fs.readdirSync(UPLOAD_DIR).filter(f => !f.startsWith('.')) : [];
  const covers = db.prepare('SELECT id, title, slug, cover FROM articles WHERE cover IS NOT NULL').all();
  const avatars = db.prepare('SELECT username, avatar FROM users WHERE avatar IS NOT NULL').all();
  const bodies = db.prepare("SELECT id, title, slug, body_html FROM articles WHERE body_html LIKE '%/uploads/%'").all();
  return files.map(name => {
    const url = '/uploads/' + name;
    const st = fs.statSync(path.join(UPLOAD_DIR, name));
    const uses = [
      ...covers.filter(a => a.cover === url).map(a => ({ label: `Cover of “${a.title}”`, href: articleUrl(a) })),
      ...avatars.filter(u => u.avatar === url).map(u => ({ label: `Profile photo of @${u.username}`, href: '/u/' + u.username })),
      ...bodies.filter(a => a.body_html.includes(url)).map(a => ({ label: `Inside “${a.title}”`, href: articleUrl(a) })),
    ];
    return { name, url, size: st.size, when: st.mtimeMs, uses };
  }).sort((a, b) => b.when - a.when);
}

router.get('/desk', requireEditor, (req, res) => {
  withShell(req, res);
  const tab = TABS.includes(req.query.tab) ? req.query.tab : 'members';
  const q = String(req.query.q || '').trim().slice(0, 80);
  const like = '%' + q.replace(/[\\%_]/g, m => '\\' + m) + '%';
  const data = { tab, q, stats: stats(), done: String(req.query.done || ''), rooms: ROOMS, room: '' };

  if (tab === 'members') {
    data.members = db.prepare(`SELECT u.id, u.username, u.display_name, u.email, u.avatar, u.created_at,
        (SELECT COUNT(*) FROM articles a WHERE a.author_id = u.id) AS articles,
        (SELECT COUNT(*) FROM comments c WHERE c.user_id = u.id) AS comments,
        (SELECT COUNT(*) FROM messages m WHERE m.user_id = u.id) AS messages
      FROM users u ${q ? "WHERE u.username LIKE @like ESCAPE '\\' OR u.email LIKE @like ESCAPE '\\' OR u.display_name LIKE @like ESCAPE '\\'" : ''}
      ORDER BY u.created_at DESC`).all(q ? { like } : {})
      .map(m => ({ ...m, joined: formatDate(m.created_at), editor: require('../auth').isAdmin(m) }));
  }
  if (tab === 'articles') {
    data.articles = db.prepare(`SELECT a.id, a.title, a.slug, a.topic, a.status, a.cover, a.updated_at, a.published_at, u.username,
        (SELECT COUNT(*) FROM likes l WHERE l.article_id = a.id) AS likes,
        (SELECT COUNT(*) FROM comments c WHERE c.article_id = a.id) AS comments
      FROM articles a JOIN users u ON u.id = a.author_id
      ${q ? "WHERE a.title LIKE @like ESCAPE '\\' OR u.username LIKE @like ESCAPE '\\' OR a.body_text LIKE @like ESCAPE '\\'" : ''}
      ORDER BY COALESCE(a.published_at, a.updated_at) DESC`).all(q ? { like } : {})
      .map(a => ({ ...a, url: articleUrl(a), date: formatDate(a.published_at || a.updated_at), topicName: (BY_KEY[a.topic] || {}).name || a.topic }));
  }
  if (tab === 'comments') {
    data.comments = db.prepare(`SELECT c.id, c.body, c.created_at, u.username, a.id AS aid, a.title, a.slug
      FROM comments c JOIN users u ON u.id = c.user_id JOIN articles a ON a.id = c.article_id
      ${q ? "WHERE c.body LIKE @like ESCAPE '\\' OR u.username LIKE @like ESCAPE '\\'" : ''}
      ORDER BY c.created_at DESC LIMIT 500`).all(q ? { like } : {})
      .map(c => ({ ...c, when: timeAgo(c.created_at), url: articleUrl({ id: c.aid, slug: c.slug, title: c.title }) + '#c' + c.id, short: excerpt(c.body, 220) }));
  }
  if (tab === 'chat') {
    data.room = ROOMS.some(r => r.key === req.query.room) ? req.query.room : '';
    const where = [];
    if (data.room) where.push('m.room = @room');
    if (q) where.push("(m.body LIKE @like ESCAPE '\\' OR u.username LIKE @like ESCAPE '\\')");
    data.messages = db.prepare(`SELECT m.id, m.room, m.body, m.created_at, u.username FROM messages m JOIN users u ON u.id = m.user_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY m.id DESC LIMIT 500`).all({ ...(data.room ? { room: data.room } : {}), ...(q ? { like } : {}) })
      .map(m => ({ ...m, when: timeAgo(m.created_at), roomName: (ROOMS.find(r => r.key === m.room) || {}).name || m.room }));
  }
  if (tab === 'images') data.images = imagesInUse();
  if (tab === 'backup') {
    const dbFile = db.name;
    data.dbSize = fs.existsSync(dbFile) ? fs.statSync(dbFile).size : 0;
    data.uploadsSize = (fs.existsSync(UPLOAD_DIR) ? fs.readdirSync(UPLOAD_DIR) : []).reduce((n, f) => n + fs.statSync(path.join(UPLOAD_DIR, f)).size, 0);
  }
  res.render('desk', { title: "Editor's desk · Skopos", ...data });
});

// ---------- actions ----------
router.post('/desk/members/:id/remove', requireEditor, (req, res) => {
  const u = db.prepare('SELECT id, username FROM users WHERE id = ?').get(idOf(req.params.id));
  if (!u) return res.redirect('/desk?tab=members');
  if (u.id === req.user.id) return res.redirect('/desk?tab=members&done=' + encodeURIComponent('You can’t remove your own account.'));
  if (require('../auth').isAdmin(u)) return res.redirect('/desk?tab=members&done=' + encodeURIComponent('Editors can’t be removed here. Take them out of ADMIN_USERNAMES first.'));
  // Their articles, comments, likes, bookmarks, chat messages and sessions go with them (database cascades).
  db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
  res.redirect('/desk?tab=members&done=' + encodeURIComponent(`Removed @${u.username} and everything they posted.`));
});

router.post('/desk/articles/:id/:action', requireEditor, (req, res) => {
  const id = idOf(req.params.id);
  const a = db.prepare('SELECT id, title FROM articles WHERE id = ?').get(id);
  if (!a) return res.redirect('/desk?tab=articles');
  let msg = '';
  if (req.params.action === 'delete') { db.prepare('DELETE FROM articles WHERE id = ?').run(id); msg = `Deleted “${a.title}”.`; }
  else if (req.params.action === 'unpublish') { db.prepare("UPDATE articles SET status='draft', updated_at=unixepoch() WHERE id = ?").run(id); msg = `Moved “${a.title}” back to drafts.`; }
  else if (req.params.action === 'publish') { db.prepare("UPDATE articles SET status='published', updated_at=unixepoch(), published_at=COALESCE(published_at, unixepoch()) WHERE id = ?").run(id); msg = `Published “${a.title}”.`; }
  res.redirect('/desk?tab=articles&done=' + encodeURIComponent(msg));
});

router.post('/desk/comments/:id/delete', requireEditor, (req, res) => {
  db.prepare('DELETE FROM comments WHERE id = ?').run(idOf(req.params.id));
  res.redirect('/desk?tab=comments&done=' + encodeURIComponent('Comment deleted.'));
});

router.post('/desk/chat/:id/delete', requireEditor, (req, res) => {
  const m = db.prepare('SELECT room FROM messages WHERE id = ?').get(idOf(req.params.id));
  db.prepare('DELETE FROM messages WHERE id = ?').run(idOf(req.params.id));
  const room = req.body.room && ROOMS.some(r => r.key === req.body.room) ? '&room=' + req.body.room : '';
  if (m && req.app.get('io')) req.app.get('io').to(m.room).emit('deleted', idOf(req.params.id));
  res.redirect('/desk?tab=chat' + room + '&done=' + encodeURIComponent('Message deleted.'));
});

router.post('/desk/images/:name/delete', requireEditor, (req, res) => {
  const name = path.basename(String(req.params.name));
  const file = path.join(UPLOAD_DIR, name);
  const url = '/uploads/' + name;
  if (!/^[\w.-]+$/.test(name) || !fs.existsSync(file)) return res.redirect('/desk?tab=images');
  // Take it out of anything that shows it, then delete the file.
  db.prepare('UPDATE articles SET cover = NULL WHERE cover = ?').run(url);
  db.prepare('UPDATE users SET avatar = NULL WHERE avatar = ?').run(url);
  const esc = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const imgRe = new RegExp(`<img[^>]*src="${esc}"[^>]*>`, 'g');
  for (const a of db.prepare("SELECT id, body_html FROM articles WHERE body_html LIKE ?").all('%' + url + '%')) {
    db.prepare('UPDATE articles SET body_html = ? WHERE id = ?').run(a.body_html.replace(imgRe, ''), a.id);
  }
  fs.unlinkSync(file);
  res.redirect('/desk?tab=images&done=' + encodeURIComponent('Image deleted.'));
});

// One zip with a consistent copy of the database and every uploaded image.
router.get('/desk/backup.zip', requireEditor, async (req, res, next) => {
  const tmp = path.join(os.tmpdir(), `skopos-backup-${Date.now()}.db`);
  try {
    await db.backup(tmp);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    res.attachment(`skopos-backup-${stamp}.zip`);
    const zip = archiver('zip', { zlib: { level: 6 } });
    zip.on('error', next);
    res.on('close', () => fs.rm(tmp, { force: true }, () => {}));
    zip.pipe(res);
    zip.file(tmp, { name: 'skopos.db' });
    if (fs.existsSync(UPLOAD_DIR)) zip.directory(UPLOAD_DIR, 'uploads');
    zip.append(`Skopos backup made ${new Date().toString()}.\n\nskopos.db  - the database: members, articles, comments, likes, bookmarks, chat.\nuploads/   - every uploaded image.\n\nTo restore on Railway, put skopos.db in /data/db/ and the uploads folder's files in /data/uploads/.\n`, { name: 'README.txt' });
    await zip.finalize();
  } catch (e) { fs.rm(tmp, { force: true }, () => {}); next(e); }
});

module.exports = router;
