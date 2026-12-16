const express = require('express');
const db = require('../db');
const Articles = require('../articles');
const { withShell } = require('../context');
const { getTopic, TOPICS } = require('../topics');
const { requireAuth } = require('../auth');
const { cleanArticleHtml, htmlToText, slugify, timeAgo } = require('../util');
const { upload, publicPath } = require('../upload');

const router = express.Router();
const idFrom = p => parseInt(String(p), 10);

// ---------- Reading ----------
router.get('/a/:id', (req, res, next) => {
  const id = idFrom(req.params.id);
  const a = id && Articles.get(id, req.user);
  if (!a) return next();
  const isOwner = !!req.user && (req.user.id === a.author_id || req.user.isAdmin);
  if (a.status !== 'published' && !isOwner) return next();
  withShell(req, res, a.topic);

  const rows = db.prepare(`SELECT c.id, c.parent_id, c.body, c.created_at, c.user_id, u.username, u.display_name, u.avatar
    FROM comments c JOIN users u ON u.id = c.user_id WHERE c.article_id = ? ORDER BY c.created_at ASC, c.id ASC`).all(a.id);
  const byId = new Map();
  const roots = [];
  for (const c of rows) {
    c.when = timeAgo(c.created_at);
    c.replies = [];
    byId.set(c.id, c);
  }
  for (const c of rows) {
    const parent = c.parent_id && byId.get(c.parent_id);
    (parent ? parent.replies : roots).push(c);
  }
  const more = Articles.list({ topic: a.topic, limit: 4, user: req.user }).filter(x => x.id !== a.id).slice(0, 3);
  res.render('article', { title: `${a.title} · Skopos`, a, isOwner, comments: roots, commentCount: rows.length, more });
});

// ---------- Writing ----------
function editorPage(res, { article, error }) {
  res.render('write', { title: article.id ? 'Edit article · Skopos' : 'New article · Skopos', article, error, topics: TOPICS });
}

router.get('/write', requireAuth, (req, res) => {
  const t = getTopic(req.query.topic);
  withShell(req, res, t && t.key);
  editorPage(res, { article: { topic: res.locals.topic.key, title: String(req.query.title || '').slice(0, 200), subtitle: '', body_html: '', status: 'draft' } });
});

router.get('/write/:id', requireAuth, (req, res, next) => {
  const row = db.prepare('SELECT * FROM articles WHERE id = ?').get(idFrom(req.params.id));
  if (!row) return next();
  if (row.author_id !== req.user.id && !req.user.isAdmin) return res.status(403).send('You can only edit your own articles.');
  withShell(req, res, row.topic);
  editorPage(res, { article: row });
});

router.post('/write', requireAuth, upload.single('cover'), (req, res) => {
  const id = idFrom(req.body.id) || null;
  const existing = id ? db.prepare('SELECT * FROM articles WHERE id = ?').get(id) : null;
  if (id && (!existing || (existing.author_id !== req.user.id && !req.user.isAdmin))) return res.status(403).send('You can only edit your own articles.');

  const topic = getTopic(req.body.topic);
  const title = String(req.body.title || '').trim().slice(0, 200);
  const subtitle = String(req.body.subtitle || '').trim().slice(0, 300);
  const body_html = cleanArticleHtml(req.body.body_html);
  const body_text = htmlToText(body_html);
  const publish = req.body.action === 'publish';
  const removeCover = req.body.remove_cover === '1';
  const cover = req.file ? publicPath(req.file) : (removeCover ? null : existing ? existing.cover : null);

  const draft = { id, topic: topic ? topic.key : 'economics', title, subtitle, body_html, cover, status: existing ? existing.status : 'draft' };
  withShell(req, res, draft.topic);
  if (!topic) return editorPage(res.status(400), { article: draft, error: 'Choose a case file for this article.' });
  if (!title) return editorPage(res.status(400), { article: draft, error: 'Give your article a title.' });
  if (publish && body_text.length < 20) return editorPage(res.status(400), { article: draft, error: 'Write a little more before publishing.' });

  const status = publish ? 'published' : (existing ? existing.status : 'draft');
  const slug = slugify(title);
  let articleId = id;
  if (existing) {
    db.prepare(`UPDATE articles SET topic=?, title=?, subtitle=?, slug=?, body_html=?, body_text=?, cover=?, status=?,
      updated_at=unixepoch(), published_at = CASE WHEN ?='published' THEN COALESCE(published_at, unixepoch()) ELSE published_at END
      WHERE id=?`).run(topic.key, title, subtitle, slug, body_html, body_text, cover, status, status, id);
  } else {
    articleId = db.prepare(`INSERT INTO articles (author_id, topic, title, subtitle, slug, body_html, body_text, cover, status, published_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ?='published' THEN unixepoch() END)`)
      .run(req.user.id, topic.key, title, subtitle, slug, body_html, body_text, cover, status, status).lastInsertRowid;
  }
  if (status === 'published') return res.redirect(`/a/${articleId}-${slug}`);
  res.redirect(`/write/${articleId}?saved`);
});

router.post('/a/:id/unpublish', requireAuth, (req, res) => {
  const info = req.user.isAdmin
    ? db.prepare("UPDATE articles SET status='draft', updated_at=unixepoch() WHERE id=?").run(idFrom(req.params.id))
    : db.prepare("UPDATE articles SET status='draft', updated_at=unixepoch() WHERE id=? AND author_id=?").run(idFrom(req.params.id), req.user.id);
  if (!info.changes) return res.status(403).send('Not allowed.');
  res.redirect('/me');
});

router.post('/a/:id/delete', requireAuth, (req, res) => {
  const info = req.user.isAdmin
    ? db.prepare('DELETE FROM articles WHERE id=?').run(idFrom(req.params.id))
    : db.prepare('DELETE FROM articles WHERE id=? AND author_id=?').run(idFrom(req.params.id), req.user.id);
  if (!info.changes) return res.status(403).send('Not allowed.');
  res.redirect('/me');
});

// Inline images inside the editor
router.post('/upload/image', requireAuth, upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image received.' });
  res.json({ url: publicPath(req.file) });
});

// ---------- Reactions ----------
function toggle(table) {
  return (req, res) => {
    const id = idFrom(req.params.id);
    const art = db.prepare("SELECT id FROM articles WHERE id=? AND status='published'").get(id);
    if (!art) return res.status(404).json({ error: 'Article not found.' });
    const has = db.prepare(`SELECT 1 FROM ${table} WHERE user_id=? AND article_id=?`).get(req.user.id, id);
    if (has) db.prepare(`DELETE FROM ${table} WHERE user_id=? AND article_id=?`).run(req.user.id, id);
    else db.prepare(`INSERT INTO ${table} (user_id, article_id) VALUES (?, ?)`).run(req.user.id, id);
    const count = db.prepare(`SELECT COUNT(*) n FROM ${table} WHERE article_id=?`).get(id).n;
    res.json({ on: !has, count });
  };
}
router.post('/a/:id/like', requireAuth, toggle('likes'));
router.post('/a/:id/bookmark', requireAuth, toggle('bookmarks'));

// ---------- Comments ----------
router.post('/a/:id/comments', requireAuth, (req, res) => {
  const id = idFrom(req.params.id);
  const art = db.prepare("SELECT id, slug FROM articles WHERE id=? AND status='published'").get(id);
  if (!art) return res.status(404).send('Article not found.');
  const body = String(req.body.body || '').trim().slice(0, 4000);
  let parent = idFrom(req.body.parent_id) || null;
  if (parent) {
    const p = db.prepare('SELECT id, parent_id FROM comments WHERE id=? AND article_id=?').get(parent, id);
    if (!p) parent = null;
    else if (p.parent_id) parent = p.parent_id; // keep threads one level deep
  }
  let newId = '';
  if (body) newId = db.prepare('INSERT INTO comments (article_id, user_id, parent_id, body) VALUES (?, ?, ?, ?)')
    .run(id, req.user.id, parent, body).lastInsertRowid;
  res.redirect(`/a/${id}-${art.slug}#${newId ? 'c' + newId : 'comments'}`);
});

router.post('/comments/:id/delete', requireAuth, (req, res) => {
  const c = db.prepare(`SELECT c.id, c.user_id, a.id AS aid, a.slug, a.author_id FROM comments c
    JOIN articles a ON a.id = c.article_id WHERE c.id = ?`).get(idFrom(req.params.id));
  if (!c) return res.status(404).send('Comment not found.');
  // Commenters can delete their own; authors can moderate comments on their article.
  if (c.user_id !== req.user.id && c.author_id !== req.user.id && !req.user.isAdmin) return res.status(403).send('Not allowed.');
  db.prepare('DELETE FROM comments WHERE id = ?').run(c.id);
  res.redirect(`/a/${c.aid}-${c.slug}#comments`);
});

module.exports = router;
