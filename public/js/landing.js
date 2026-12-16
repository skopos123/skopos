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
  hint.addEventListener('click', e => { e.stopPropagation(); showBoard(false); if (typeof stopClock === 'function') stopClock(); });

  // Sound: on by default, but browsers only allow it after the first tap or key press.
  const snd = { fire: document.getElementById('snd-fire'), clock: document.getElementById('snd-clock'), phone: document.getElementById('snd-phone') };
  const soundBtn = document.getElementById('sound');
  let soundOn = true; try { soundOn = localStorage.getItem('skopos-sound') !== 'off'; } catch (_) {}
  let unlocked = false, ringT = null, clockT = null;
  const play = (a, vol) => { if (!soundOn || !unlocked || !a) return; try { a.volume = vol; a.currentTime = 0; const p = a.play(); if (p) p.catch(() => {}); } catch (_) {} };
  const stopFire = () => { try { snd.fire.pause(); } catch (_) {} };
  const startFire = () => { if (soundOn && unlocked && !onBoard) { snd.fire.volume = .35; const p = snd.fire.play(); if (p) p.catch(() => {}); } };
  // The phone keeps ringing on the case files page until someone clicks the phone or any other link or button there.
  let ringSilenced = false;
  const stopRing = () => { clearInterval(ringT); ringT = null; try { snd.phone.pause(); snd.phone.currentTime = 0; } catch (_) {} };
  const startRing = () => {
    if (!soundOn || !unlocked || !onBoard || ringSilenced || !snd.phone) return;
    try { snd.phone.loop = true; snd.phone.volume = .1; if (snd.phone.paused) { const p = snd.phone.play(); if (p) p.catch(() => {}); } } catch (_) {}
  };
  // the grandfather clock chimes when you arrive in the study, then every 45 seconds while you stay
  const startClock = () => { clearInterval(clockT); if (onBoard) return; play(snd.clock, .55); clockT = setInterval(() => { if (!onBoard) play(snd.clock, .55); else clearInterval(clockT); }, 45000); };
  const stopClock = () => {
    clearInterval(clockT); clockT = null;
    const a = snd.clock; if (!a || a.paused) return;
    const v0 = a.volume, t0 = performance.now();
    const step = t => { const k = Math.min(1, (t - t0) / 500); a.volume = v0 * (1 - k); if (k < 1) requestAnimationFrame(step); else { a.pause(); a.volume = v0; } };
    requestAnimationFrame(step);
  };
  const paint = () => { soundBtn.setAttribute('aria-pressed', soundOn); soundBtn.classList.toggle('is-waiting', soundOn && !unlocked); soundBtn.querySelector('.sound-label').textContent = !soundOn ? 'Sound off' : unlocked ? 'Sound on' : 'Tap for sound'; };
  // ambient = false when the first tap is the "Choose your case file" button: no clock as you leave the study
  const unlock = (ambient = true) => { if (unlocked) return; unlocked = true; paint(); if (!soundOn) return; if (!onBoard && ambient) { startClock(); startFire(); } else if (onBoard) startRing(); };
  paint();
  addEventListener('pointerdown', e => { if (!e.target.closest('#sound')) unlock(!e.target.closest('#enter')); }, true);
  addEventListener('keydown', e => unlock(!(e.target.closest && e.target.closest('#enter'))), true);
  addEventListener('pointerdown', e => { if (onBoard && e.target.closest('a, button') && !e.target.closest('#sound')) { ringSilenced = true; stopRing(); } }, true);
  soundBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (!unlocked) { unlocked = true; soundOn = true; } else soundOn = !soundOn;
    try { localStorage.setItem('skopos-sound', soundOn ? 'on' : 'off'); } catch (_) {}
    paint();
    if (soundOn) { startFire(); startRing(); startClock(); } else { stopFire(); stopRing(); stopClock(); }
  });
  document.getElementById('clock').addEventListener('click', e => { e.stopPropagation(); if (!onBoard) play(snd.clock, .8); });
  document.getElementById('phone').addEventListener('click', () => { ringSilenced = true; stopRing(); location.href = '/chat/lounge'; });
  new MutationObserver(() => { if (board.classList.contains('is-on')) { stopFire(); stopClock(); startRing(); } }).observe(board, { attributes: true, attributeFilter: ['class'] });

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
