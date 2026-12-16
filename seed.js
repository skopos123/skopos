// Fills an empty Skopos database with sample writers, articles, comments and chat so the site isn't bare.
// Usage: npm run seed            (only runs on an empty database)
//        npm run seed -- --force (wipes existing content first)
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('../src/db');
const { UPLOAD_DIR } = require('../src/upload');
const { cleanArticleHtml, htmlToText, slugify } = require('../src/util');

const force = process.argv.includes('--force');
const count = db.prepare('SELECT COUNT(*) n FROM users').get().n;
if (count && !force) {
  console.log('Database already has users — skipping seed. Use `npm run seed -- --force` to wipe and reseed.');
  process.exit(0);
}
if (force) db.exec('DELETE FROM messages; DELETE FROM comments; DELETE FROM likes; DELETE FROM bookmarks; DELETE FROM articles; DELETE FROM sessions; DELETE FROM users;');

// Copy sample cover art into uploads/
const coverDir = path.join(__dirname, 'covers');
for (const f of fs.readdirSync(coverDir)) fs.copyFileSync(path.join(coverDir, f), path.join(UPLOAD_DIR, 'seed-' + f));
const cover = name => `/uploads/seed-cover-${name}.jpg`;

// On a live site nobody should be able to log in as a sample writer, so they get random passwords there.
const live = process.env.NODE_ENV === 'production';
const pw = bcrypt.hashSync(live ? require('crypto').randomBytes(24).toString('hex') : 'skopos-demo', 10);
const users = [
  ['demo', 'Demo Reader', 'Kicking the tyres. Reads everything, writes occasionally.'],
  ['lily.evers23', 'Lily Evers', 'Development economist. Interested in credit, households and why people borrow.'],
  ['arhaan_11', 'Arhaan', 'Macro nerd. Charts first, opinions second.'],
  ['m.okafor', 'Marian Okafor', 'Archivist by day. Writes about what the documents don’t say.'],
  ['theo.vance', 'Theo Vance', 'Political theory, institutions, and the occasional rant about committees.'],
  ['ines.qr', 'Inés Quiroga', 'Philosophy of mind and ethics. Slow thinker, fast typist.'],
];
const uid = {};
const insUser = db.prepare('INSERT INTO users (username, email, password_hash, display_name, bio, created_at) VALUES (?, ?, ?, ?, ?, ?)');
const now = Math.floor(Date.now() / 1000);
users.forEach(([u, name, bio], i) => {
  uid[u] = insUser.run(u, `${u.replace(/[^a-z0-9]/gi, '')}@example.com`, pw, name, bio, now - 86400 * (60 - i)).lastInsertRowid;
});

const P = (...ps) => ps.map(p => (p.startsWith('<') ? p : `<p>${p}</p>`)).join('');
const articles = [
  { by: 'lily.evers23', topic: 'economics', cover: cover('newspaper'), daysAgo: 0.2,
    title: 'Smart ways to borrow (and the dumb ones we keep repeating)',
    subtitle: 'Most household debt problems aren’t about interest rates. They’re about timing.',
    body: P('Ask people why a loan went wrong and they will usually blame the rate. Look at the repayment records and a different story appears: the trouble starts when income and repayments fall out of step.',
      '<h2>Match the loan to the thing it pays for</h2>', 'A loan that outlives what it bought is the classic trap. Borrowing over five years for a phone you will replace in two means you are still paying for the old one when you buy the next.',
      '<blockquote>The cheapest loan is the one whose last instalment arrives before the thing it bought stops being useful.</blockquote>',
      'Second, look at the total cost, not the monthly figure. Lenders compete on the instalment because that is the number people remember.',
      'Finally, keep a buffer. A household with one month of savings defaults far less often than one with none, at the same income and the same debt.') },
  { by: 'arhaan_11', topic: 'economics', cover: null, daysAgo: 1.3,
    title: 'Why “largest economy” rankings mislead more than they inform',
    subtitle: '',
    body: P('Every few months a headline announces that one country has overtaken another in the size of its economy. It is a real number, but it answers a narrower question than people think.',
      'Total output tells you about the size of a market and, roughly, about geopolitical weight. It says very little about how a typical person lives. For that you need output per person, and then something about how it is shared.',
      '<h2>Three numbers worth asking for</h2>', '<ol><li>GDP per person, adjusted for prices.</li><li>Median household income, not the average.</li><li>How much of growth reached the bottom half.</li></ol>',
      'None of these make a good headline. All of them make a better argument.') },
  { by: 'theo.vance', topic: 'politics', cover: cover('board'), daysAgo: 0.6,
    title: 'Committees are where policy actually happens',
    subtitle: 'The floor debate is theatre. The amendments are written somewhere much duller.',
    body: P('If you want to understand why a law looks the way it does, read the committee reports, not the speeches. The speeches are written for cameras; the reports are written for the people who will implement the law.',
      'Committees do three things that open debate cannot: they let members specialise, they give minority parties a place to extract concessions, and they slow things down enough for mistakes to be noticed.',
      '<h2>The trade-off</h2>', 'The cost is visibility. Decisions made in committee are harder for voters to follow, and easier for organised interests to shape. Reforms that publish committee votes and drafts tend to help, though they also push the real bargaining into even smaller rooms.') },
  { by: 'theo.vance', topic: 'politics', cover: null, daysAgo: 3,
    title: 'What a coalition agreement is really for',
    subtitle: 'Not a promise to voters — a contract between rivals.',
    body: P('Coalition agreements read like manifestos, but they function like contracts. Their main job is to reduce the risk that one partner walks away when a hard vote arrives.',
      'That is why the most important clauses are often procedural: who chairs which committee, how disputes get resolved, what happens if the budget fails. The policy list matters less than the machinery for disagreeing.') },
  { by: 'm.okafor', topic: 'history', cover: cover('clock'), daysAgo: 0.9,
    title: 'The archive is not neutral',
    subtitle: 'What survives, and who decided it should.',
    body: P('Historians like to say they follow the sources. But the sources were selected long before any historian arrived — by clerks deciding what to file, families deciding what to keep, and fires, floods and mice deciding the rest.',
      '<h2>Silence is evidence too</h2>', 'When a group appears in the record only as names on a tax list or defendants in a court case, the gap is itself a finding. It tells you who had the power to write things down.',
      'Good history reads the documents. Better history also asks what is missing from the box, and why.') },
  { by: 'm.okafor', topic: 'history', cover: cover('phone'), daysAgo: 4,
    title: 'How the telephone changed the office before it changed the home',
    subtitle: '',
    body: P('The telephone was a business tool for decades before it became a household one. Early exchanges served banks, newspapers and doctors — people for whom a minute saved was worth paying for.',
      'Its first social effect was on how offices were organised: it made it possible to separate the place where decisions were made from the place where work was done. Only later did it reshape how families and friends kept in touch.') },
  { by: 'ines.qr', topic: 'philosophy', cover: cover('chair'), daysAgo: 0.4,
    title: 'Do you know what you think before you write it?',
    subtitle: 'A short argument that writing is a way of finding out.',
    body: P('Many people assume thinking comes first and writing merely records it. Try to write down something you are sure you believe and you will often discover the belief was vaguer than it felt.',
      '<h2>The draft as an experiment</h2>', 'On this view, a draft is less like a report and more like an experiment. You commit to a sentence and then see whether you can defend the next one.',
      '<blockquote>The page is where a feeling of understanding gets tested against the real thing.</blockquote>',
      'That does not make thought impossible without writing. It suggests that some kinds of clarity are only available once the words are fixed in front of you.') },
  { by: 'ines.qr', topic: 'philosophy', cover: null, daysAgo: 2.5,
    title: 'The ship, the planks, and your favourite band',
    subtitle: 'An old puzzle about identity that keeps showing up in new places.',
    body: P('Replace a ship’s planks one by one until none of the originals remain. Is it the same ship? Now gather the old planks and rebuild them into a second ship. Which one is the original?',
      'The puzzle sounds abstract until you notice how often we face it. A band that has replaced every founding member. A company that has changed every product. A person whose cells, beliefs and friends have all turned over in twenty years.',
      'One way out is to say that identity is not a fact we discover but a decision we make for a purpose — and that different purposes justify different answers.') },
];

const insArt = db.prepare(`INSERT INTO articles (author_id, topic, title, subtitle, slug, body_html, body_text, cover, status, created_at, updated_at, published_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)`);
const aid = [];
for (const a of articles) {
  const t = Math.floor(now - a.daysAgo * 86400);
  const html = cleanArticleHtml(a.body);
  aid.push(insArt.run(uid[a.by], a.topic, a.title, a.subtitle, slugify(a.title), html, htmlToText(html), a.cover, t, t, t).lastInsertRowid);
}

const like = db.prepare('INSERT OR IGNORE INTO likes (user_id, article_id) VALUES (?, ?)');
[[0, ['demo', 'arhaan_11', 'ines.qr', 'theo.vance']], [1, ['lily.evers23', 'demo']], [2, ['m.okafor', 'ines.qr', 'demo']],
 [4, ['theo.vance', 'ines.qr', 'lily.evers23']], [6, ['m.okafor', 'theo.vance', 'arhaan_11', 'demo', 'lily.evers23']], [7, ['demo']]]
  .forEach(([i, us]) => us.forEach(u => like.run(uid[u], aid[i])));
db.prepare('INSERT INTO bookmarks (user_id, article_id) VALUES (?, ?)').run(uid.demo, aid[4]);

const com = db.prepare('INSERT INTO comments (article_id, user_id, parent_id, body, created_at) VALUES (?, ?, ?, ?, ?)');
const c1 = com.run(aid[0], uid.arhaan_11, null, 'The point about the buffer is underrated. Would love to see the default numbers broken down by income band.', now - 3000).lastInsertRowid;
com.run(aid[0], uid['lily.evers23'], c1, 'Working on it — the gap holds across bands, but it is widest in the middle.', now - 2400);
com.run(aid[6], uid['theo.vance'], null, 'This is exactly why committee drafts are so much better than the first speech on a bill.', now - 5000);
com.run(aid[4], uid['ines.qr'], null, '“Silence is evidence too” — going to borrow that.', now - 7000);

const msg = db.prepare('INSERT INTO messages (room, user_id, body, created_at) VALUES (?, ?, ?, ?)');
[['lounge', 'theo.vance', 'Evening, all. Anyone reading something good this week?', 5400],
 ['lounge', 'm.okafor', `Just posted a piece on archives — /a/${aid[4]}`, 5000],
 ['lounge', 'ines.qr', 'Reading it now. The bit about mice deciding the record made me laugh.', 4700],
 ['economics', 'arhaan_11', 'Hot take: per-capita numbers should be the default in every headline.', 4000],
 ['economics', 'lily.evers23', 'Agree, with the caveat that the median tells you even more.', 3600],
 ['philosophy', 'ines.qr', `If you replaced every member of a band, is it still the band? Thread for /a/${aid[7]}`, 3000]]
  .forEach(([room, u, body, ago]) => msg.run(room, uid[u], body, now - ago));

console.log(`Seeded ${users.length} users, ${articles.length} articles.` + (live ? ' Sample accounts have random passwords.' : ' Log in as "demo" with password "skopos-demo".'));
