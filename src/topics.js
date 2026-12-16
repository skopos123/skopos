// The four case files. Order and numbering follow the design.
const TOPICS = [
  { key: 'economics',  name: 'Economics',  num: '01', blurb: 'Markets, money, trade and the choices societies make with scarce things.' },
  { key: 'politics',   name: 'Politics',   num: '02', blurb: 'Power, institutions, elections and how people govern themselves.' },
  { key: 'history',    name: 'History',    num: '03', blurb: 'What happened, why it happened, and what the record leaves out.' },
  { key: 'philosophy', name: 'Philosophy', num: '04', blurb: 'Questions of knowledge, ethics, mind and meaning.' },
];

const BY_KEY = Object.fromEntries(TOPICS.map(t => [t.key, t]));

// Chat rooms: one per case file plus a general lounge.
const ROOMS = [
  { key: 'lounge', name: 'The Lounge', blurb: 'General discussion across every case file.' },
  ...TOPICS.map(t => ({ key: t.key, name: t.name, blurb: `Discuss ${t.name.toLowerCase()} articles and ideas.` })),
];
const ROOM_KEYS = new Set(ROOMS.map(r => r.key));

module.exports = { TOPICS, BY_KEY, ROOMS, ROOM_KEYS, getTopic: k => BY_KEY[String(k || '').toLowerCase()] };
