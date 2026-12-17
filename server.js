const path = require('path');
const http = require('http');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { Server } = require('socket.io');

const { loadUser, sameOrigin } = require('./src/auth');
const { UPLOAD_DIR } = require('./src/upload');
const { withShell } = require('./src/context');
const chat = require('./src/chat');

// Optional: fill an empty database with the sample writers and articles on first start.
if (process.env.SEED_SAMPLE === 'true' && require('./src/db').prepare('SELECT COUNT(*) n FROM users').get().n === 0) {
  require('./scripts/seed.js');
}

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', 1);
// Full site address for link previews (WhatsApp, iMessage, Facebook, X).
app.use((req, res, next) => { res.locals.siteUrl = `${req.protocol}://${req.get('host')}`; res.locals.pagePath = req.originalUrl.split('#')[0]; next(); });
app.locals.instagramUrl = process.env.INSTAGRAM_URL || 'https://www.instagram.com/';

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      fontSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", 'ws:', 'wss:'],
      upgradeInsecureRequests: null,
    },
  },
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));

app.use(express.urlencoded({ extended: false, limit: '2mb' }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(loadUser);
app.use(sameOrigin);

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '7d' }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d' }));

app.use(require('./src/routes/pages'));
app.use(require('./src/routes/account'));
app.use(require('./src/routes/articles'));
app.use(chat.router);
app.use(require('./src/routes/desk'));

app.use((req, res) => {
  withShell(req, res);
  res.status(404).render('message', { title: 'Not found · Skopos', heading: 'Case file missing', text: 'We couldn’t find that page. It may have been moved, unpublished or never existed.' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  if (status === 500) console.error(err);
  const text = err.code === 'LIMIT_FILE_SIZE' ? 'Images must be 5 MB or smaller.' : (status === 500 ? 'Something went wrong on our side.' : err.message);
  if (req.path.startsWith('/upload/')) return res.status(status).json({ error: text });
  withShell(req, res);
  res.status(status).render('message', { title: 'Error · Skopos', heading: 'Something went wrong', text });
});

app.set('io', io);
chat.attach(io);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Skopos is running on http://localhost:${PORT}`));
