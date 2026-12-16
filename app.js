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
    const img = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
    if (img) { e.preventDefault(); uploadImage(img); }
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
