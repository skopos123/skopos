// Landing sequence: dark study → lamp flickers on → smoke dissolve → case-file board.
(() => {
  const stage = document.getElementById('stage');
  const room = document.getElementById('scene-room');
  const board = document.getElementById('scene-board');
  const smoke = document.getElementById('smoke');
  const hint = document.getElementById('enter');
  const fade = document.getElementById('page-fade');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let onBoard = false;
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));

  function showBoard(instant) {
    if (onBoard) return;
    onBoard = true;
    timers.forEach(clearTimeout);
    if (instant || reduced) {
      stage.classList.add('no-anim');
      room.style.display = 'none';
      board.classList.add('is-on');
      return;
    }
    hint.classList.remove('is-shown');
    room.classList.add('is-dim');
    setTimeout(() => {
      smoke.classList.add('is-puff');
      room.classList.add('is-leaving');
      board.classList.add('is-on');
    }, 650);
    setTimeout(() => { room.style.display = 'none'; }, 2600);
  }

  // The study always opens first and stays until the visitor clicks "Choose your case file".
  // (Links that ask for the board directly, like the Globe in the sidebar, use /?board.)
  if (stage.dataset.skip || location.hash === '#board') {
    showBoard(true);
  } else if (reduced) {
    room.classList.add('is-lit');
    hint.classList.add('is-shown');
  } else {
    // Flicker pattern taken from the design video: on, off, on and stay.
    later(() => room.classList.add('is-lit'), 450);
    later(() => room.classList.remove('is-lit'), 650);
    later(() => room.classList.add('is-lit'), 850);
    later(() => room.classList.remove('is-lit'), 920);
    later(() => room.classList.add('is-lit'), 1000);
    later(() => hint.classList.add('is-shown'), 1600);
  }

  // Only the button moves on to the case files.
  hint.addEventListener('click', e => { e.stopPropagation(); stopAmbient(); showBoard(false); });

  // ---- Sound ----
  // In the study the fire and the grandfather clock play as seamless loops (Web Audio, sample-accurate)
  // until the visitor clicks a button or link. On the case files the phone rings until a click.
  // Browsers only allow sound after the first tap or key press.
  const snd = { phone: document.getElementById('snd-phone') };
  const soundBtn = document.getElementById('sound');
  let soundOn = true; try { soundOn = localStorage.getItem('skopos-sound') !== 'off'; } catch (_) {}
  let unlocked = false, ambientStopped = false;
  const LOOPS = { fire: { url: '/audio/fire-loop.wav', vol: .35 }, clock: { url: '/audio/clock-loop.wav', vol: .5 } };
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null; const bufs = {}, playing = {};
  const ensureCtx = () => { if (!AC) return null; if (!ctx) { try { ctx = new AC(); } catch (_) { return null; } } if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; };
  const getBuf = name => bufs[name] || (bufs[name] = fetch(LOOPS[name].url).then(r => r.arrayBuffer())
    .then(ab => new Promise((ok, no) => ctx.decodeAudioData(ab, ok, no))).catch(e => { delete bufs[name]; throw e; }));
  const ambientWanted = () => soundOn && unlocked && !onBoard && !ambientStopped;
  // fallback for very old browsers: a plain looping <audio>
  const fallback = name => { const el = new Audio(LOOPS[name].url); el.loop = true; el.volume = LOOPS[name].vol; const p = el.play(); if (p) p.catch(() => {}); return { el }; };
  async function startLoop(name) {
    if (playing[name] || !ambientWanted()) return;
    if (!ensureCtx()) { playing[name] = fallback(name); return; }
    playing[name] = 'loading';
    try {
      const buf = await getBuf(name);
      if (playing[name] !== 'loading' || !ambientWanted()) { if (playing[name] === 'loading') delete playing[name]; return; }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const g = ctx.createGain(); const t = ctx.currentTime;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(LOOPS[name].vol, t + .8);
      src.connect(g); g.connect(ctx.destination); src.start(t);
      playing[name] = { src, g };
    } catch (_) { delete playing[name]; }
  }
  function stopLoop(name, fade = .5) {
    const p = playing[name]; delete playing[name];
    if (!p || p === 'loading') return;
    if (p.el) { try { p.el.pause(); } catch (_) {} return; }
    try { const t = ctx.currentTime; p.g.gain.cancelScheduledValues(t); p.g.gain.setValueAtTime(p.g.gain.value, t); p.g.gain.linearRampToValueAtTime(0, t + fade); p.src.stop(t + fade + .05); } catch (_) {}
  }
  const startAmbient = () => { startLoop('fire'); startLoop('clock'); };
  const stopAmbient = () => { ambientStopped = true; stopLoop('fire'); stopLoop('clock'); };

  let ringSilenced = false;
  const stopRing = () => { try { snd.phone.pause(); snd.phone.currentTime = 0; } catch (_) {} };
  const startRing = () => {
    if (!soundOn || !unlocked || !onBoard || ringSilenced || !snd.phone) return;
    try { snd.phone.loop = true; snd.phone.volume = .1; if (snd.phone.paused) { const p = snd.phone.play(); if (p) p.catch(() => {}); } } catch (_) {}
  };
  const paint = () => { soundBtn.setAttribute('aria-pressed', soundOn); soundBtn.classList.toggle('is-waiting', soundOn && !unlocked); soundBtn.querySelector('.sound-label').textContent = !soundOn ? 'Sound off' : unlocked ? 'Sound on' : 'Tap for sound'; };
  // The first tap starts the sound, unless that tap is on a button or link that leaves the study.
  const leaving = el => el && el.closest && el.closest('a, button') && !el.closest('#sound, #clock');
  const unlock = target => {
    if (unlocked) return; unlocked = true; ensureCtx(); paint();
    if (!soundOn) return;
    if (onBoard) startRing(); else if (!leaving(target)) startAmbient();
  };
  paint();
  addEventListener('pointerdown', e => {
    if (e.target.closest('#sound')) return;
    if (!onBoard && leaving(e.target)) stopAmbient();          // any other button or link ends the study sounds
    unlock(e.target);
    if (onBoard && e.target.closest('a, button')) { ringSilenced = true; stopRing(); }
  }, true);
  addEventListener('keydown', e => { if (e.key === 'Enter' && !onBoard && leaving(e.target)) stopAmbient(); unlock(e.target); }, true);
  soundBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (!unlocked) { unlocked = true; soundOn = true; ensureCtx(); } else soundOn = !soundOn;
    try { localStorage.setItem('skopos-sound', soundOn ? 'on' : 'off'); } catch (_) {}
    paint();
    if (soundOn) { ensureCtx(); startAmbient(); startRing(); } else { stopLoop('fire', .3); stopLoop('clock', .3); stopRing(); }
  });
  document.getElementById('clock').addEventListener('click', e => e.stopPropagation());
  document.getElementById('phone').addEventListener('click', () => { ringSilenced = true; stopRing(); location.href = '/chat/lounge'; });
  new MutationObserver(() => { if (board.classList.contains('is-on')) { stopAmbient(); startRing(); } }).observe(board, { attributes: true, attributeFilter: ['class'] });
  // Back from another page: pick the study sounds up again.
  addEventListener('pageshow', e => { if (e.persisted && !onBoard) { ambientStopped = false; if (unlocked) { ensureCtx(); startAmbient(); } } });

  // Fade the page out before following a case-file link.
  document.querySelectorAll('.js-go').forEach(a => a.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || reduced) return;
    e.preventDefault();
    fade.classList.add('is-on');
    setTimeout(() => { location.href = a.href; }, 520);
  }));
  // Coming back with the browser's back button: don't leave the page blacked out.
  addEventListener('pageshow', () => fade.classList.remove('is-on'));

})();
