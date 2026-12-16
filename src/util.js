const sanitizeHtml = require('sanitize-html');

// Article bodies come from the rich-text editor; only allow a safe subset.
function cleanArticleHtml(dirty) {
  return sanitizeHtml(String(dirty || ''), {
    allowedTags: ['p', 'br', 'h2', 'h3', 'blockquote', 'ul', 'ol', 'li', 'b', 'strong', 'i', 'em', 'u', 's',
      'a', 'img', 'hr', 'figure', 'figcaption', 'pre', 'code'],
    allowedAttributes: { a: ['href', 'title'], img: ['src', 'alt'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['https'] },
    allowProtocolRelative: false,
    transformTags: {
      a: (tag, attribs) => ({ tagName: 'a', attribs: { ...attribs, rel: 'noopener nofollow ugc', target: '_blank' } }),
      div: 'p',
      h1: 'h2',
      h4: 'h3',
    },
    // Uploaded images live under /uploads/ (relative), which sanitize-html treats as safe.
    exclusiveFilter: frame => frame.tag === 'img' && !/^(\/uploads\/|https:\/\/)/.test(frame.attribs.src || ''),
  }).trim();
}

function htmlToText(html) {
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
}

function slugify(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'article';
}

function excerpt(text, n = 180) {
  text = String(text || '');
  if (text.length <= n) return text;
  return text.slice(0, n).replace(/\s+\S*$/, '') + '…';
}

function readTime(text) {
  const words = String(text || '').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 230));
}

function timeAgo(unix) {
  const s = Math.floor(Date.now() / 1000) - unix;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return formatDate(unix);
}

function formatDate(unix) {
  return new Date(unix * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function articleUrl(a) {
  return `/a/${a.id}-${a.slug || slugify(a.title)}`;
}

const USERNAME_RE = /^[a-zA-Z0-9._]{3,24}$/;

module.exports = { cleanArticleHtml, htmlToText, slugify, excerpt, readTime, timeAgo, formatDate, articleUrl, USERNAME_RE };
