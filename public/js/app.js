
// ---- Pasting from Google Docs, Word or web pages: keep the structure, drop their fonts and colours ----
const escHtml = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function plainToHtml(text) {
  return String(text || '').replace(/\r/g, '').split(/\n{2,}/).map(b => b.trim()).filter(Boolean)
    .map(b => '<p>' + escHtml(b).replace(/\n/g, '<br>') + '</p>').join('');
}
function cleanPaste(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const BLOCK = { P: 'p', DIV: 'p', H1: 'h2', H2: 'h2', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', BLOCKQUOTE: 'blockquote', UL: 'ul', OL: 'ol', LI: 'li', TR: 'p' };
  const SKIP = new Set(['STYLE', 'SCRIPT', 'META', 'LINK', 'TITLE', 'IMG', 'SVG', 'OBJECT', 'IFRAME', 'XML']);
  const walk = node => {
    let out = '';
    node.childNodes.forEach(n => {
      if (n.nodeType === 3) { out += escHtml(n.nodeValue.replace(/\u00a0/g, ' ')); return; }
      if (n.nodeType !== 1 || SKIP.has(n.tagName) || n.tagName.includes(':')) return;
      const tag = n.tagName, st = (n.getAttribute('style') || '').toLowerCase().replace(/\s+/g, '');
      let inner = walk(n);
      if (tag === 'BR') { out += '<br>'; return; }
      if (tag === 'HR') { out += '<hr>'; return; }
      if (tag === 'TD' || tag === 'TH') { out += inner + ' '; return; }
      if (tag === 'A') { const h = n.getAttribute('href') || ''; out += /^(https?:|mailto:)/i.test(h) ? `<a href="${escHtml(h).replace(/"/g, '&quot;')}">${inner}</a>` : inner; return; }
      // bold / italic / underline, whether written as tags or as styles
      const w = (st.match(/font-weight:(\w+)/) || [])[1];
      const bold = w ? (w === 'bold' || w === 'bolder' || Number(w) >= 600) : (tag === 'B' || tag === 'STRONG');
      const ital = /font-style:italic/.test(st) || tag === 'I' || tag === 'EM';
      const under = (/text-decoration[^;]*underline/.test(st) || tag === 'U') && !n.closest('a');
      if (BLOCK[tag]) {
        const b = BLOCK[tag];
        if (b === 'p' || b === 'h2' || b === 'h3') {
          if (!inner.replace(/<br>|\s/g, '')) return;            // empty paragraph
          if (/<(p|h2|h3|ul|ol|blockquote)>/.test(inner)) { out += inner; return; }   // a wrapper around blocks
          if (b === 'p' && bold && !/<strong>/.test(inner)) inner = `<strong>${inner}</strong>`;
        }
        out += `<${b}>${inner}</${b}>`; return;
      }
      if (under) inner = `<u>${inner}</u>`;
      if (ital) inner = `<em>${inner}</em>`;
      if (bold) inner = `<strong>${inner}</strong>`;
      out += inner;
    });
    return out;
  };
  let res = walk(doc.body).trim()
    .replace(/(^|<\/(?:p|h2|h3|ul|ol|li|blockquote)>)(?:\s*<br>)+/g, '$1')      // stray line breaks between paragraphs
    .replace(/<li><p>((?:(?!<\/?p>)[\s\S])*)<\/p><\/li>/g, '<li>$1</li>');      // list items wrapped in a paragraph
  // loose text with no paragraph around it
  if (res && !/^<(p|h2|h3|ul|ol|blockquote|hr)/.test(res)) res = res.split(/(?:<br>\s*){2,}/).map(x => x.trim()).filter(Boolean).map(x => `<p>${x}</p>`).join('');
  return res;
}
// Small progressive enhancements used across the site.
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // Close dropdown menus when clicking elsewhere
  document.addEventListener('click', e => {
    $$('details[open]').forEach(d => { if (!d.contains(e.target)) d.removeAttribute('open'); });
  });

  // Like / bookmark toggles
  document.addEventListener('click', async e => {
    const btn = e.target.closest('.js-toggle');
    if (!btn) return;
    e.preventDefault();
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      const res = await fetch(btn.dataset.url, { method: 'POST', headers: { Accept: 'application/json' } });
      if (res.status === 401) { location.href = '/login?next=' + encodeURIComponent(location.pathname); return; }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      // keep every button for the same action on the page in sync
      $$(`.js-toggle[data-url="${btn.dataset.url}"]`).forEach(b => {
        b.classList.toggle('is-on', data.on);
        const c = $('.js-count', b); if (c) c.textContent = data.count;
        const l = $('.js-label', b); if (l && b.dataset.on) l.textContent = data.on ? b.dataset.on : b.dataset.off;
      });
    } catch (err) {
      console.error(err);
    } finally { btn.disabled = false; }
  });

  // Confirm destructive forms
  document.addEventListener('submit', e => {
    const f = e.target.closest('.js-confirm');
    if (f && !confirm(f.dataset.confirm || 'Are you sure?')) e.preventDefault();
  });

  // Share: native share sheet, else copy link
  document.addEventListener('click', async e => {
    const b = e.target.closest('.js-share');
    if (!b) return;
    const url = location.origin + b.dataset.url;
    try {
      if (navigator.share) await navigator.share({ title: document.title, url });
      else { await navigator.clipboard.writeText(url); const s = $('span', b); const t = s.textContent; s.textContent = 'Link copied'; setTimeout(() => (s.textContent = t), 1800); }
    } catch (_) { /* cancelled */ }
  });

  // Comment replies
  const form = $('#comment-form');
  if (form) {
    const parent = form.elements.parent_id;
    const banner = $('.replying', form);
    document.addEventListener('click', e => {
      const r = e.target.closest('.js-reply');
      if (r) {
        parent.value = r.dataset.id;
        $('strong', banner).textContent = r.dataset.name;
        banner.hidden = false;
        form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        form.elements.body.focus();
      }
      if (e.target.closest('.js-cancel-reply')) { parent.value = ''; banner.hidden = true; }
    });
  }

  // Avatar preview in settings
  const av = $('input[name="avatar"]');
  if (av) av.addEventListener('change', () => {
    const f = av.files[0]; if (!f) return;
    const holder = $('.avatar-edit .avatar');
    holder.innerHTML = ''; const img = new Image(); img.src = URL.createObjectURL(f); holder.appendChild(img);
  });

  // ---------------- Editor ----------------
  const ed = $('#ed-body');
  if (!ed) return;
  const editorForm = $('#editor-form');
  const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
  $$('.ed-title, .ed-sub').forEach(t => { grow(t); t.addEventListener('input', () => grow(t)); t.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); (t.classList.contains('ed-title') ? $('.ed-sub') : ed).focus(); } }); });
  if (new URLSearchParams(location.search).has('saved')) $('.js-saved-note').textContent = 'Saved just now';
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (_) {}
  if (!ed.innerHTML.trim()) ed.innerHTML = '';

  const exec = (cmd, val = null) => { ed.focus(); document.execCommand(cmd, false, val); };
  $('.toolbar').addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  $('.toolbar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cmd) exec(b.dataset.cmd);
    if (b.dataset.block) exec('formatBlock', b.dataset.block);
    if (b.dataset.action === 'link') {
      const url = prompt('Link address (https://…)');
      if (url && /^(https?:\/\/|mailto:|\/)/i.test(url.trim())) exec('createLink', url.trim());
    }
    if (b.dataset.action === 'image') $('#inline-image').click();
  });

  async function uploadImage(file) {
    const fd = new FormData(); fd.append('image', file);
    const res = await fetch('/upload/image', { method: 'POST', body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { alert(data.error || 'Upload failed.'); return; }
    exec('insertHTML', `<img src="${data.url}" alt=""><p><br></p>`);
  }
  $('#inline-image').addEventListener('change', e => { const f = e.target.files[0]; if (f) uploadImage(f); e.target.value = ''; });
  ed.addEventListener('drop', e => { const f = [...(e.dataTransfer?.files || [])].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); uploadImage(f); } });
  ed.addEventListener('paste', e => {
    const cd = e.clipboardData; if (!cd) return;
    const html = cd.getData('text/html'), text = cd.getData('text/plain');
    const img = [...(cd.files || [])].find(f => f.type.startsWith('image/'));
    if (img && !html && !text) { e.preventDefault(); uploadImage(img); return; }
    e.preventDefault();
    const clean = html ? cleanPaste(html) : plainToHtml(text);
    if (clean) exec('insertHTML', clean);
  });

  // Cover image preview
  const coverInput = $('#cover-input'), preview = $('#cover-preview'), drop = $('#cover-drop'), rm = $('.js-remove-cover');
  coverInput.addEventListener('change', () => {
    const f = coverInput.files[0]; if (!f) return;
    preview.src = URL.createObjectURL(f); preview.hidden = false; drop.classList.add('has-image'); rm.hidden = false;
    $('.js-cover-label').textContent = 'Change cover image'; $('#remove-cover').value = '0';
  });
  rm.addEventListener('click', () => {
    coverInput.value = ''; preview.hidden = true; preview.removeAttribute('src'); drop.classList.remove('has-image'); rm.hidden = true;
    $('.js-cover-label').textContent = '+ Add a cover image'; $('#remove-cover').value = '1';
  });

  // Warn about unsaved changes
  let dirty = false;
  editorForm.addEventListener('input', () => { dirty = true; });
  editorForm.addEventListener('submit', () => { $('#body-html').value = ed.innerHTML; dirty = false; });
  addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
})();
