const express = require('express');
const db = require('../db');
const Articles = require('../articles');
const { withShell } = require('../context');
const { TOPICS, getTopic } = require('../topics');
const { requireAuth } = require('../auth');
const { formatDate } = require('../util');

const router = express.Router();

// Landing: the lamp-lit study, then the case-file board.
router.get('/', (req, res) => {
  res.render('landing', { title: 'Skopos', topics: TOPICS, skipIntro: req.query.board !== undefined });
});

router.get('/about', (req, res) => {
  withShell(req, res);
  res.render('about', { title: 'About Skopos' });
});

// A case file's home feed
router.get('/t/:topic', (req, res, next) => {
  const t = getTopic(req.params.topic);
  if (!t) return next();
  withShell(req, res, t.key);
  const sort = req.query.sort === 'top' ? 'top' : 'latest';
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const perPage = 10;
  const articles = Articles.list({ topic: t.key, sort, limit: perPage + 1, offset: (page - 1) * perPage, user: req.user });
  res.render('feed', {
    title: `${t.name} · Skopos`, active: 'home', sort, page,
    articles: articles.slice(0, perPage), hasMore: articles.length > perPage,
  });
});

// Archive list of a case file
router.get('/t/:topic/articles', (req, res, next) => {
  const t = getTopic(req.params.topic);
  if (!t) return next();
  withShell(req, res, t.key);
  const sort = req.query.sort === 'top' ? 'top' : 'latest';
  res.render('archive', {
    title: `${t.name} articles · Skopos`, active: 'articles', sort,
    articles: Articles.list({ topic: t.key, sort, limit: 200, user: req.user }),
  });
});

router.get('/search', (req, res) => {
  withShell(req, res);
  const q = String(req.query.q || '').trim().slice(0, 100);
  const sort = req.query.sort === 'top' ? 'top' : 'latest';
  const topic = getTopic(req.query.topic) ? req.query.topic : undefined;
  res.render('search', {
    title: q ? `“${q}” · Skopos` : 'Search · Skopos', q, sort, filterTopic: topic,
    articles: Articles.list({ q: q || undefined, topic, sort, limit: 50, user: req.user }),
  });
});

router.get('/library', requireAuth, (req, res) => {
  withShell(req, res);
  res.render('library', { title: 'Library · Skopos', active: 'library', articles: Articles.bookmarkedBy(req.user) });
});

// Your own articles, including drafts
router.get('/me', requireAuth, (req, res) => {
  withShell(req, res);
  const all = req.user.isAdmin && req.query.all !== undefined;
  res.render('me', {
    title: (req.user.isAdmin ? 'Manage articles' : 'Your articles') + ' · Skopos', all,
    articles: Articles.list({ authorId: all ? undefined : req.user.id, includeDrafts: true, limit: 500, user: req.user }),
  });
});

router.get('/u/:username', (req, res, next) => {
  const profile = db.prepare('SELECT id, username, display_name, bio, avatar, created_at FROM users WHERE username = ?')
    .get(req.params.username);
  if (!profile) return next();
  withShell(req, res);
  profile.joined = formatDate(profile.created_at);
  const articles = Articles.list({ authorId: profile.id, limit: 100, user: req.user });
  const stats = db.prepare(`SELECT
      (SELECT COUNT(*) FROM articles WHERE author_id = @id AND status = 'published') AS posts,
      (SELECT COUNT(*) FROM likes l JOIN articles a ON a.id = l.article_id WHERE a.author_id = @id) AS likes,
      (SELECT COUNT(*) FROM comments WHERE user_id = @id) AS comments`).get({ id: profile.id });
  res.render('profile', { title: `${profile.display_name || profile.username} · Skopos`, profile, articles, stats });
});

module.exports = router;
