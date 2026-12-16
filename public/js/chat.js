// Live chat room client
(() => {
  const root = document.querySelector('.chat');
  if (!root || typeof io === 'undefined') return;
  const room = root.dataset.room;
  const me = root.dataset.me;
  const log = document.getElementById('chat-log');
  const form = document.getElementById('chat-form');
  const input = document.getElementById('chat-input');
  const conn = document.querySelector('.js-conn');
  const typingEl = document.querySelector('.js-typing');
  const onlineEl = document.querySelector('.js-online');
  const onlineCount = document.querySelector('.js-online-count');
  const socket = io({ transports: ['websocket', 'polling'] });

  let lastAuthor = null, lastAt = 0, lastDay = '';

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const linkify = s => esc(s).replace(/(https?:\/\/[^\s<]+|(?:^|\s)\/a\/\d+[\w-]*)/g, m => {
    const lead = m.match(/^\s/) ? m[0] : ''; const url = m.trim();
    return `${lead}<a href="${url}" target="${url.startsWith('/') ? '_self' : '_blank'}" rel="noopener nofollow">${url}</a>`;
  });
  const avatar = u => `<span class="avatar" style="width:34px;height:34px">${u.avatar ? `<img src="${esc(u.avatar)}" alt="">` :
    '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="20" cy="15.5" r="6.2" fill="currentColor"/><path d="M8.5 31.5c2-6 6.4-8.8 11.5-8.8s9.5 2.8 11.5 8.8A16.4 16.4 0 0 1 20 36.5a16.4 16.4 0 0 1-11.5-5z" fill="currentColor"/></svg>'}</span>`;
  const dayLabel = d => {
    const today = new Date(); const y = new Date(Date.now() - 864e5);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  };

  function render(m) {
    const d = new Date(m.at);
    const day = dayLabel(d);
    if (day !== lastDay) { log.insertAdjacentHTML('beforeend', `<div class="day">${day}</div>`); lastDay = day; lastAuthor = null; }
    const cont = lastAuthor === m.user.username && m.at - lastAt < 5 * 60 * 1000;
    lastAuthor = m.user.username; lastAt = m.at;
    const p = m.preview;
    const card = p ? `<a class="msg-card" href="${esc(p.url)}">${p.cover ? `<img src="${esc(p.cover)}" alt="">` : '<span class="ph">§</span>'}<div><span>${esc(p.topic)} · ${esc(p.author)}</span><strong>${esc(p.title)}</strong></div></a>` : '';
    log.insertAdjacentHTML('beforeend', `
      <div class="msg ${cont ? 'msg--cont' : ''} ${m.user.username === me ? 'msg--me' : ''}" data-id="${m.id}">
        ${avatar(m.user)}
        <div class="msg-main">
          <div class="msg-head"><a href="/u/${esc(m.user.username)}">${esc(m.user.name)}</a><time datetime="${d.toISOString()}">${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></div>
          <p class="msg-body">${linkify(m.body)}</p>${card}
        </div>
      </div>`);
  }

  const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 140;
  const toBottom = () => { log.scrollTop = log.scrollHeight; };

  socket.on('connect', () => { conn.textContent = 'Live'; conn.classList.add('is-live'); socket.emit('join', room); });
  socket.on('disconnect', () => { conn.textContent = 'Reconnecting…'; conn.classList.remove('is-live'); });

  socket.on('history', msgs => {
    log.innerHTML = ''; lastAuthor = null; lastDay = '';
    if (!msgs.length) log.innerHTML = '<p class="chat-empty">No messages yet. Open the discussion.</p>';
    msgs.forEach(render);
    log.style.scrollBehavior = 'auto'; toBottom(); log.style.scrollBehavior = '';
  });
  socket.on('message', m => {
    const stick = nearBottom() || m.user.username === me;
    const empty = log.querySelector('.chat-empty'); if (empty) empty.remove();
    render(m);
    typingEl.textContent = '';
    if (stick) toBottom();
  });
  socket.on('deleted', id => { const el = log.querySelector(`.msg[data-id="${Number(id)}"]`); if (el) el.remove(); });
  socket.on('presence', list => {
    onlineCount.textContent = list.length ? `${list.length} online` : '';
    onlineEl.innerHTML = list.length ? list.map(u => `<li>${avatar(u)}<a href="/u/${esc(u.username)}">${esc(u.name)}</a></li>`).join('')
      : '<li class="muted small">Nobody signed in right now.</li>';
  });
  let typingTimer;
  socket.on('typing', name => {
    typingEl.textContent = `${name} is typing…`;
    clearTimeout(typingTimer); typingTimer = setTimeout(() => (typingEl.textContent = ''), 2500);
  });

  if (!form) return;
  // Arriving from an article's "Discuss in chat" button pre-fills its link.
  const share = new URLSearchParams(location.search).get('share');
  if (share && share.startsWith('/a/')) { input.value = `Thoughts on this? ${location.origin}${share}`; history.replaceState(null, '', location.pathname); }

  const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 160) + 'px'; };
  let lastTyping = 0;
  input.addEventListener('input', () => {
    grow();
    if (Date.now() - lastTyping > 1500) { socket.emit('typing'); lastTyping = Date.now(); }
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const body = input.value.trim();
    if (!body) return;
    socket.emit('message', body, res => {
      if (res && res.error) { typingEl.textContent = res.error; return; }
      input.value = ''; grow();
    });
  });
  input.focus();
})();
