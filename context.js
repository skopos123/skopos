// Fills in what the three-column layout needs: current case file, "Up Next", "Recommended".
const Articles = require('./articles');
const { TOPICS, getTopic } = require('./topics');

const LAST_TOPIC = 'skopos_topic';

function withShell(req, res, topicKey) {
  let topic = getTopic(topicKey) || getTopic(req.cookies[LAST_TOPIC]) || TOPICS[0];
  if (topicKey && getTopic(topicKey)) {
    res.cookie(LAST_TOPIC, topic.key, { sameSite: 'lax', maxAge: 365 * 86400 * 1000 });
  }
  res.locals.topic = topic;
  res.locals.topics = TOPICS;
  // Up Next: freshest pieces from the other case files so readers wander across topics.
  const fresh = Articles.list({ limit: 8, user: req.user });
  const others = fresh.filter(a => a.topic !== topic.key);
  res.locals.upNext = (others.length >= 3 ? others : fresh).slice(0, 3);
  res.locals.recommended = Articles.topAuthors(topic.key, 3);
  return topic;
}

module.exports = { withShell };
