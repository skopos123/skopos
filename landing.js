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
    try { sessionStorage.setItem('skopos-intro', '1'); } catch (_) {}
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

  let seen = false;
  try { seen = sessionStorage.getItem('skopos-intro') === '1'; } catch (_) {}
  if (stage.dataset.skip || location.hash === '#board' || seen) {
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
    later(() => hint.classList.add('is-shown'), 2400);
    later(() => showBoard(false), 7200);
  }

  hint.addEventListener('click', e => { e.stopPropagation(); showBoard(false); });
  room.addEventListener('click', () => showBoard(false));
  addEventListener('keydown', e => { if (!onBoard && (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape')) { e.preventDefault(); showBoard(false); } });
  addEventListener('wheel', () => showBoard(false), { passive: true, once: true });

  // Sound: on by default, but browsers only allow it after the first tap or key press.
  const snd = { fire: document.getElementById('snd-fire'), clock: document.getElementById('snd-clock'), phone: document.getElementById('snd-phone') };
  const soundBtn = document.getElementById('sound');
  let soundOn = true; try { soundOn = localStorage.getItem('skopos-sound') !== 'off'; } catch (_) {}
  let unlocked = false, ringT = null, clockT = null;
  const play = (a, vol) => { if (!soundOn || !unlocked || !a) return; try { a.volume = vol; a.currentTime = 0; const p = a.play(); if (p) p.catch(() => {}); } catch (_) {} };
  const stopFire = () => { try { snd.fire.pause(); } catch (_) {} };
  const startFire = () => { if (soundOn && unlocked && !onBoard) { snd.fire.volume = .35; const p = snd.fire.play(); if (p) p.catch(() => {}); } };
  const stopRing = () => { clearInterval(ringT); ringT = null; };
  const startRing = () => { stopRing(); if (!soundOn || !onBoard) return; play(snd.phone, .11); ringT = setInterval(() => play(snd.phone, .11), 25000); };
  // the grandfather clock chimes when you arrive in the study, then every 45 seconds while you stay
  const startClock = () => { clearInterval(clockT); if (onBoard) return; play(snd.clock, .55); clockT = setInterval(() => { if (!onBoard) play(snd.clock, .55); else clearInterval(clockT); }, 45000); };
  const paint = () => { soundBtn.setAttribute('aria-pressed', soundOn); soundBtn.classList.toggle('is-waiting', soundOn && !unlocked); soundBtn.querySelector('.sound-label').textContent = !soundOn ? 'Sound off' : unlocked ? 'Sound on' : 'Tap for sound'; };
  const unlock = () => { if (unlocked) return; unlocked = true; paint(); if (!soundOn) return; if (!onBoard) { startClock(); startFire(); } else { play(snd.clock, .45); startRing(); } };
  paint();
  addEventListener('pointerdown', e => { if (!e.target.closest('#sound')) unlock(); }, true);
  addEventListener('keydown', unlock, true);
  soundBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (!unlocked) { unlocked = true; soundOn = true; } else soundOn = !soundOn;
    try { localStorage.setItem('skopos-sound', soundOn ? 'on' : 'off'); } catch (_) {}
    paint();
    if (soundOn) { startFire(); startRing(); startClock(); } else { stopFire(); stopRing(); clearInterval(clockT); try { snd.clock.pause(); } catch (_) {} }
  });
  document.getElementById('clock').addEventListener('click', e => { e.stopPropagation(); play(snd.clock, .8); });
  document.getElementById('phone').addEventListener('click', () => { if (soundOn && unlocked) { play(snd.phone, .19); setTimeout(() => { location.href = '/chat/lounge'; }, 1400); } else location.href = '/chat/lounge'; });
  new MutationObserver(() => { if (board.classList.contains('is-on')) { stopFire(); startRing(); } }).observe(board, { attributes: true, attributeFilter: ['class'] });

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
