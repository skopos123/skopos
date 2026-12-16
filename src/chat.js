// Real-time chat rooms over Socket.IO, sharing the site's login session.
const express = require('express');
const cookie = require('cookie');
const db = require('./db');
const { userFromToken, COOKIE } = require('./auth');
const { ROOMS, ROOM_KEYS, getTopic } = require('./topics');
const { withShell } = require('./context');
const { articleUrl } = require('./util');

const HISTORY = 80;
const router = express.Router();

router.get('/chat', (req, res) => {
  const last = getTopic(req.cookies.skopos_topic);
  res.redirect('/chat/' + (last ? last.key : 'lounge'));
});

router.get('/chat/:room', (req, res, next) => {
  const room = String(req.params.room).toLowerCase();
  if (!ROOM_KEYS.has(room)) return next();
  withShell(req, res, getTopic(room) ? room : undefined);
  res.render('chat', { title: `Chat · ${ROOMS.find(r => r.key === room).name} · Skopos`, active: 'chat', room, rooms: ROOMS });
});

const stmts = {
  history: db.prepare(`SELECT m.id, m.body, m.created_at, u.username, u.display_name, u.avatar
    FROM messages m JOIN users u ON u.id = m.user_id WHERE m.room = ? ORDER BY m.id DESC LIMIT ?`),
  insert: db.prepare('INSERT INTO messages (room, user_id, body) VALUES (?, ?, ?)'),
  article: db.prepare(`SELECT a.id, a.title, a.slug, a.topic, a.cover, u.username FROM articles a
    JOIN users u ON u.id = a.author_id WHERE a.id = ? AND a.status = 'published'`),
};

// If a message links to a Skopos article, attach a small preview card.
function previewFor(body) {
  const m = body.match(/\/a\/(\d+)/);
  if (!m) return null;
  const a = stmts.article.get(parseInt(m[1], 10));
  return a ? { title: a.title, url: articleUrl(a), topic: a.topic, cover: a.cover, author: a.username } : null;
}

function shape(row) {
  return {
    id: row.id, body: row.body, at: row.created_at * 1000,
    user: { username: row.username, name: row.display_name || row.username, avatar: row.avatar },
    preview: previewFor(row.body),
  };
}

function attach(io) {
  // who is online, per room: room -> Map(username -> {count, user})
  const presence = new Map(ROOMS.map(r => [r.key, new Map()]));

  const roster = room => [...presence.get(room).values()].map(p => p.user);

  io.use((socket, next) => {
    const cookies = cookie.parse(socket.handshake.headers.cookie || '');
    socket.data.user = userFromToken(cookies[COOKIE]);
    next();
  });

  io.on('connection', socket => {
    const u = socket.data.user;
    let room = null;
    let lastSent = 0;

    function leave() {
      if (!room) return;
      socket.leave(room);
      if (u) {
        const p = presence.get(room);
        const entry = p.get(u.username);
        if (entry && --entry.count <= 0) p.delete(u.username);
        io.to(room).emit('presence', roster(room));
      }
      room = null;
    }

    socket.on('join', key => {
      key = String(key || '');
      if (!ROOM_KEYS.has(key)) return;
      leave();
      room = key;
      socket.join(room);
      if (u) {
        const p = presence.get(room);
        const entry = p.get(u.username) || { count: 0, user: { username: u.username, name: u.display_name || u.username, avatar: u.avatar } };
        entry.count++;
        p.set(u.username, entry);
      }
      socket.emit('history', stmts.history.all(room, HISTORY).reverse().map(shape));
      io.to(room).emit('presence', roster(room));
    });

    socket.on('message', (body, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      if (!u) return reply({ error: 'Log in to join the conversation.' });
      if (!room) return reply({ error: 'Not in a room.' });
      body = String(body || '').trim().slice(0, 1000);
      if (!body) return reply({ error: 'Message is empty.' });
      const now = Date.now();
      if (now - lastSent < 700) return reply({ error: 'Slow down a little.' });
      lastSent = now;
      const id = stmts.insert.run(room, u.id, body).lastInsertRowid;
      io.to(room).emit('message', shape({ id, body, created_at: Math.floor(now / 1000), username: u.username, display_name: u.display_name, avatar: u.avatar }));
      reply({ ok: true });
    });

    socket.on('typing', () => {
      if (u && room) socket.to(room).emit('typing', u.display_name || u.username);
    });

    socket.on('disconnect', leave);
  });
}

module.exports = { router, attach };
