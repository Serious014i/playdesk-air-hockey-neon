(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const pEl = document.getElementById("pVal");
  const aiEl = document.getElementById("aiVal");
  const winEl = document.getElementById("winVal");
  const muteBtn = document.getElementById("muteBtn");
  const overlay = document.getElementById("overlay");
  const ovTitle = document.getElementById("ovTitle");
  const ovSub = document.getElementById("ovSub");
  const playBtn = document.getElementById("playBtn");
  const adBtn = document.getElementById("adBtn");

  const THUMB_MODE = new URLSearchParams(location.search).get("thumb") === "1";
  let W = 1280, H = 720, dpr = 1, rx = 160, ry = 80, rw = 960, rh = 560, goalH = 180;
  let state = "menu", pScore = 0, aiScore = 0, wins = 0, muted = false, audioCtx = null;

  const pMal = { x: 300, y: 360, vx: 0, vy: 0, tx: 300, ty: 360, r: 30 };
  const aiMal = { x: 980, y: 360, vx: 0, vy: 0, r: 30 };
  const puck = { x: 640, y: 360, vx: 0, vy: 0, r: 19 };
  let sparks = [];

  try { wins = parseInt(localStorage.getItem("air_hockey_wins") || "0", 10) || 0; } catch (_) {}
  winEl.textContent = String(wins);

  function initAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function sfx(type) {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.connect(g); g.connect(audioCtx.destination);
    if (type === "hit") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.06);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.start(now); osc.stop(now + 0.08);
    } else if (type === "goal") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(523, now);
      osc.frequency.setValueAtTime(784, now + 0.09);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now); osc.stop(now + 0.26);
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth || window.innerWidth || 1280;
    H = canvas.clientHeight || window.innerHeight || 720;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rw = Math.min(W - 44, 960);
    rh = Math.min(H - 104, rw * 0.56);
    rx = (W - rw) * 0.5;
    ry = (H - rh) * 0.5 + 16;
    goalH = rh * 0.36;
  }

  function resetPuck(toRight) {
    puck.x = rx + rw * 0.5;
    puck.y = ry + rh * 0.5;
    puck.vx = toRight ? 260 : -260;
    puck.vy = (Math.random() - 0.5) * 180;
    pMal.x = pMal.tx = rx + rw * 0.16; pMal.y = pMal.ty = ry + rh * 0.5;
    aiMal.x = rx + rw * 0.84; aiMal.y = ry + rh * 0.5;
  }

  function resetMatch(lead) {
    pScore = lead || 0; aiScore = 0; sparks = [];
    resetPuck(true);
    syncHud();
  }

  function syncHud() {
    pEl.textContent = String(pScore);
    aiEl.textContent = String(aiScore);
    winEl.textContent = String(wins);
  }

  function burst(x, y, col) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      sparks.push({ x, y, vx: Math.cos(a) * 180, vy: Math.sin(a) * 180, life: 0.32, color: col });
    }
  }

  function collideMallet(m, col) {
    const dx = puck.x - m.x, dy = puck.y - m.y;
    const dist = Math.hypot(dx, dy);
    const minD = puck.r + m.r;
    if (dist < minD && dist > 0.001) {
      const nx = dx / dist, ny = dy / dist;
      puck.x = m.x + nx * minD;
      puck.y = m.y + ny * minD;
      const spd = Math.min(820, Math.max(420, Math.hypot(puck.vx, puck.vy) * 1.06 + Math.hypot(m.vx, m.vy) * 0.55));
      puck.vx = nx * spd;
      puck.vy = ny * spd;
      sfx("hit");
      burst(m.x + nx * m.r, m.y + ny * m.r, col);
    }
  }

  function update(dt) {
    if (state !== "playing") return;

    const px0 = pMal.x, py0 = pMal.y;
    const clampedX = Math.max(rx + pMal.r, Math.min(rx + rw * 0.5 - pMal.r, pMal.tx));
    const clampedY = Math.max(ry + pMal.r, Math.min(ry + rh - pMal.r, pMal.ty));
    pMal.x += (clampedX - pMal.x) * Math.min(1, dt * 22);
    pMal.y += (clampedY - pMal.y) * Math.min(1, dt * 22);
    pMal.vx = (pMal.x - px0) / Math.max(0.008, dt);
    pMal.vy = (pMal.y - py0) / Math.max(0.008, dt);

    const ax0 = aiMal.x, ay0 = aiMal.y;
    const aiTargetX = puck.x > rx + rw * 0.5 ? Math.min(rx + rw - aiMal.r, Math.max(rx + rw * 0.5 + aiMal.r, puck.x + 12)) : rx + rw * 0.84;
    const aiTargetY = puck.x > rx + rw * 0.45 ? puck.y : ry + rh * 0.5;
    const aiSpd = 380;
    const adx = aiTargetX - aiMal.x, ady = aiTargetY - aiMal.y;
    const ad = Math.hypot(adx, ady) || 1;
    aiMal.x += (adx / ad) * Math.min(ad, aiSpd * dt);
    aiMal.y += (ady / ad) * Math.min(ad, aiSpd * dt);
    aiMal.y = Math.max(ry + aiMal.r, Math.min(ry + rh - aiMal.r, aiMal.y));
    aiMal.vx = (aiMal.x - ax0) / Math.max(0.008, dt);
    aiMal.vy = (aiMal.y - ay0) / Math.max(0.008, dt);

    puck.x += puck.vx * dt;
    puck.y += puck.vy * dt;
    puck.vx *= Math.pow(0.86, dt);
    puck.vy *= Math.pow(0.86, dt);

    if (puck.y - puck.r < ry) { puck.y = ry + puck.r; puck.vy = Math.abs(puck.vy); sfx("hit"); }
    if (puck.y + puck.r > ry + rh) { puck.y = ry + rh - puck.r; puck.vy = -Math.abs(puck.vy); sfx("hit"); }

    const inGoalY = Math.abs(puck.y - (ry + rh * 0.5)) < goalH * 0.5;
    if (puck.x - puck.r < rx) {
      if (inGoalY) { aiScore++; sfx("goal"); checkWin(false); return; }
      else { puck.x = rx + puck.r; puck.vx = Math.abs(puck.vx); sfx("hit"); }
    }
    if (puck.x + puck.r > rx + rw) {
      if (inGoalY) { pScore++; sfx("goal"); checkWin(true); return; }
      else { puck.x = rx + rw - puck.r; puck.vx = -Math.abs(puck.vx); sfx("hit"); }
    }

    collideMallet(pMal, "#38bdf8");
    collideMallet(aiMal, "#f43f5e");

    for (let i = sparks.length - 1; i >= 0; i--) {
      sparks[i].x += sparks[i].vx * dt; sparks[i].y += sparks[i].vy * dt; sparks[i].life -= dt;
      if (sparks[i].life <= 0) sparks.splice(i, 1);
    }
  }

  function checkWin(pScored) {
    syncHud();
    if (pScore >= 7 || aiScore >= 7) {
      state = "gameover";
      const won = pScore > aiScore;
      if (won) { wins++; try { localStorage.setItem("air_hockey_wins", String(wins)); } catch (_) {} syncHud(); }
      ovTitle.textContent = won ? "RINK CHAMPION!" : "CPU WINS!";
      ovSub.textContent = "Final Score: " + pScore + " - " + aiScore + "  |  Wins: " + wins;
      playBtn.textContent = "REMATCH";
      adBtn.classList.toggle("hidden", won);
      overlay.classList.remove("hidden");
      if (window.PlayDeskAds) window.PlayDeskAds.onNaturalTransition();
    } else {
      resetPuck(!pScored);
    }
  }

  function render() {
    ctx.fillStyle = "#060a16";
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "#0f172a";
    ctx.beginPath(); ctx.roundRect(rx, ry, rw, rh, 22); ctx.fill();
    ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 5; ctx.stroke();

    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(rx + rw * 0.5, ry); ctx.lineTo(rx + rw * 0.5, ry + rh); ctx.stroke();
    ctx.beginPath(); ctx.arc(rx + rw * 0.5, ry + rh * 0.5, rh * 0.18, 0, Math.PI * 2); ctx.stroke();

    ctx.fillStyle = "#020617";
    ctx.fillRect(rx - 6, ry + (rh - goalH) * 0.5, 10, goalH);
    ctx.fillRect(rx + rw - 4, ry + (rh - goalH) * 0.5, 10, goalH);

    for (const [m, c1, c2] of [[pMal, "#0ea5e9", "#bae6fd"], [aiMal, "#f43f5e", "#fda4af"]]) {
      ctx.fillStyle = c1;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = c2; ctx.lineWidth = 4; ctx.stroke();
      ctx.fillStyle = "#0f172a";
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r * 0.42, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = "#fde047";
    ctx.beginPath(); ctx.arc(puck.x, puck.y, puck.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.stroke();

    for (const s of sparks) {
      ctx.globalAlpha = Math.max(0, s.life * 3);
      ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    pMal.tx = e.clientX - r.left;
    pMal.ty = e.clientY - r.top;
  });
  canvas.addEventListener("pointerdown", (e) => {
    initAudio();
    const r = canvas.getBoundingClientRect();
    pMal.tx = e.clientX - r.left;
    pMal.ty = e.clientY - r.top;
  });

  muteBtn.addEventListener("click", () => { muted = !muted; muteBtn.textContent = muted ? "MUTE" : "SFX"; });
  playBtn.addEventListener("click", () => { initAudio(); resetMatch(0); state = "playing"; overlay.classList.add("hidden"); });
  adBtn.addEventListener("click", () => {
    const go = () => { resetMatch(2); state = "playing"; overlay.classList.add("hidden"); };
    if (window.PlayDeskAds) window.PlayDeskAds.requestRewarded(go, go); else go();
  });

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!THUMB_MODE) update(dt);
    render();
    requestAnimationFrame(loop);
  }

  window.addEventListener("resize", resize);
  resize();

  if (THUMB_MODE) {
    state = "playing";
    overlay.classList.add("hidden");
    pScore = 5; aiScore = 4; wins = 3;
    pMal.x = rx + rw * 0.34; pMal.y = ry + rh * 0.54;
    aiMal.x = rx + rw * 0.80; aiMal.y = ry + rh * 0.44;
    puck.x = rx + rw * 0.44; puck.y = ry + rh * 0.48;
    burst(puck.x - 16, puck.y + 8, "#38bdf8");
    syncHud();
  }

  requestAnimationFrame(loop);
})();
