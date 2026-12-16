// Read helpers for articles, shared by pages and the chat link previews.
const db = require('./db');
const { excerpt, readTime, timeAgo, formatDate, articleUrl } = require('./util');
const { BY_KEY } = require('./topics');

const BASE = `
  SELECT a.id, a.author_id, a.topic, a.title, a.subtitle, a.slug, a.cover, a.status, a.body_text,
         a.created_at, a.updated_at, a.published_at,
         u.username, u.display_name, u.avatar,
         (SELECT COUNT(*) FROM likes l WHERE l.article_id = a.id) AS like_count,
         (SELECT COUNT(*) FROM comments c WHERE c.article_id = a.id) AS comment_count,
         EXISTS(SELECT 1 FROM likes l WHERE l.article_id = a.id AND l.user_id = @viewer) AS liked,
         EXISTS(SELECT 1 FROM bookmarks b WHERE b.article_id = a.id AND b.user_id = @viewer) AS bookmarked
  FROM articles a JOIN users u ON u.id = a.author_id`;

function decorate(a) {
  if (!a) return a;
  a.url = articleUrl(a);
  a.excerpt = a.subtitle || excerpt(a.body_text, 200);
  a.read_time = readTime(a.body_text);
  a.when = timeAgo(a.published_at || a.created_at);
  a.date = formatDate(a.published_at || a.created_at);
  a.topicInfo = BY_KEY[a.topic];
  a.author_name = a.display_name || a.username;
  a.liked = !!a.liked; a.bookmarked = !!a.bookmarked;
  delete a.body_text_full;
  return a;
}

const viewerId = user => (user ? user.id : 0);

function list({ topic, sort = 'latest', limit = 20, offset = 0, user, authorId, includeDrafts = false, q } = {}) {
  const where = [];
  const params = { viewer: viewerId(user), limit, offset };
  if (!includeDrafts) where.push("a.status = 'published'");
  if (topic) { where.push('a.topic = @topic'); params.topic = topic; }
  if (authorId) { where.push('a.author_id = @author'); params.author = authorId; }
  if (q) {
    where.push("(a.title LIKE @q ESCAPE '\\' OR a.subtitle LIKE @q ESCAPE '\\' OR a.body_text LIKE @q ESCAPE '\\' OR u.username LIKE @q ESCAPE '\\')");
    params.q = '%' + q.replace(/[\\%_]/g, m => '\\' + m) + '%';
  }
  const order = sort === 'top'
    ? 'like_count DESC, comment_count DESC, a.published_at DESC'
    : 'COALESCE(a.published_at, a.updated_at) DESC';
  const sql = `${BASE} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT @limit OFFSET @offset`;
  return db.prepare(sql).all(params).map(decorate);
}

function get(id, user) {
  const a = db.prepare(`${BASE} WHERE a.id = @id`).get({ id, viewer: viewerId(user) });
  if (!a) return null;
  a.body_html = db.prepare('SELECT body_html FROM articles WHERE id = ?').get(id).body_html;
  return decorate(a);
}

function bookmarkedBy(user) {
  const sql = `${BASE} JOIN bookmarks bm ON bm.article_id = a.id AND bm.user_id = @viewer
    WHERE a.status = 'published' ORDER BY bm.created_at DESC`;
  return db.prepare(sql).all({ viewer: user.id }).map(decorate);
}

// Authors with the most likes on their published pieces in a topic.
function topAuthors(topic, limit = 3) {
  return db.prepare(`
    SELECT u.username, u.display_name, u.avatar, COUNT(DISTINCT a.id) AS posts, COUNT(l.user_id) AS likes
    FROM users u JOIN articles a ON a.author_id = u.id AND a.status = 'published' ${topic ? 'AND a.topic = @topic' : ''}
    LEFT JOIN likes l ON l.article_id = a.id
    GROUP BY u.id ORDER BY likes DESC, posts DESC LIMIT @limit`).all(topic ? { topic, limit } : { limit });
}

module.exports = { list, get, bookmarkedBy, topAuthors, decorate };
