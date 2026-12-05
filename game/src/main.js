// Starlight Prospector — an original space exploration game.
// Pilot a survey ship through the Vela Reach system: burn limited fuel, scan
// planets, stations and anomalies, land to harvest resources, and come home rich
// before the mission clock runs out. Farther bodies pay more; every discovery
// changes what you do next. Canvas 2D, keyboard + mouse, fully offline.
'use strict';

(function () {
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var statusEl = document.getElementById('status');
  var W = 1280, H = 800;

  // ---------------------------------------------------------------- config
  var CFG = {
    missionSeconds: 480,        // 8:00 mission clock
    startFuel: 100,
    fuelBurnPerSec: 1.55,       // full thrust burn rate
    maxThrust: 170,             // px/s^2
    maxSpeed: 320,
    scanRange: 190,
    scanCooldown: 1.2,
    dockSpeed: 46,              // must be slower than this to land
    dockRadiusPad: 10,
    refuelCostPerUnit: 0.6,     // credits per fuel unit at a station
    repairCostPerUnit: 1.2,
    worldRadius: 2600,          // playable system radius in world units
    cameraZoom: 1,
  };

  // ------------------------------------------------------- deterministic RNG
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }

  // ------------------------------------------------------------- world gen
  // The Vela Reach system: one star, seven planets on fixed orbits, two
  // stations, three deep-space anomalies and an asteroid belt. Distances are
  // hand-tuned so the route is a real decision: near bodies are safe and poor,
  // far bodies are rich and thirsty.
  function buildWorld(seed) {
    var rng = mulberry32(seed);
    var bodies = [];
    var defs = [
      // name, orbit radius, size, colour, richness, blurb
      { name: 'Aldgate',   orbit: 260,  r: 26, color: '#b98a4e', rich: 1, kind: 'planet', desc: 'Dusty mining world, picked over but safe.' },
      { name: 'Thesan',    orbit: 430,  r: 34, color: '#4e9e6a', rich: 2, kind: 'planet', desc: 'Greenhouse jungles; old survey beacons blink here.' },
      { name: 'Kestrel',   orbit: 620,  r: 22, color: '#7a6fb0', rich: 2, kind: 'planet', desc: 'Storm-wracked gas dwarf, rich in helium-3 traces.' },
      { name: 'Voss',      orbit: 830,  r: 40, color: '#c65b4e', rich: 3, kind: 'planet', desc: 'Rust-red desert. Deep veins of rare earths.' },
      { name: 'Ilyra',     orbit: 1080, r: 30, color: '#4ea8c6', rich: 3, kind: 'planet', desc: 'Ice ocean under a thin shell. Something hums below.' },
      { name: 'Halcyon',   orbit: 1380, r: 46, color: '#d8b25a', rich: 4, kind: 'planet', desc: 'Golden giant. Its moons hide the richest lodes.' },
      { name: 'Nyx',       orbit: 1750, r: 24, color: '#8a93a8', rich: 5, kind: 'planet', desc: 'Frozen dark world at the edge. The big prize.' },
    ];
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      var angle = rng() * Math.PI * 2;
      bodies.push({
        id: 'p' + i, kind: 'planet', name: d.name, desc: d.desc,
        orbit: d.orbit, angle: angle, r: d.r, color: d.color, rich: d.rich,
        x: Math.cos(angle) * d.orbit, y: Math.sin(angle) * d.orbit,
        orbitSpeed: (0.02 + rng() * 0.02) * (rng() < 0.5 ? 1 : -1),
        scanned: false, harvested: 0, maxHarvest: 2 + d.rich,
        resource: pick(rng, ['Ferrite', 'Helium-3', 'Rare earths', 'Ice water', 'Platinum', 'Xenocrystals']),
      });
    }
    // Two stations: home base near the star, and a deep outpost.
    bodies.push({
      id: 's0', kind: 'station', name: 'Vela Gate', desc: 'Home station. Refuel and repair here.',
      orbit: 150, angle: rng() * Math.PI * 2, r: 20, color: '#e8e8e8', rich: 0,
      x: 0, y: 0, orbitSpeed: 0.05, scanned: true, harvested: 0, maxHarvest: 0, resource: 'Services',
    });
    bodies.push({
      id: 's1', kind: 'station', name: 'Outpost K-7', desc: 'Lonely deep-range outpost. Fuel costs double out here.',
      orbit: 1230, angle: rng() * Math.PI * 2, r: 18, color: '#e8c86a', rich: 0,
      x: 0, y: 0, orbitSpeed: -0.03, scanned: false, harvested: 0, maxHarvest: 0, resource: 'Services',
    });
    // Three anomalies: scan-only discoveries, no landing.
    var anoms = [
      { name: 'Signal Echo', desc: 'A repeating signal in an old Earth tongue.' },
      { name: 'Derelict Ark', desc: 'A generation ship, dark for two centuries.' },
      { name: 'Void Bloom', desc: 'Something alive, glowing, and patient.' },
    ];
    for (var j = 0; j < anoms.length; j++) {
      var a = anoms[j];
      var aa = rng() * Math.PI * 2, ar = 500 + rng() * 1400;
      bodies.push({
        id: 'a' + j, kind: 'anomaly', name: a.name, desc: a.desc,
        orbit: ar, angle: aa, r: 14, color: '#d06ad8', rich: 2 + j,
        x: Math.cos(aa) * ar, y: Math.sin(aa) * ar,
        orbitSpeed: 0, scanned: false, harvested: 0, maxHarvest: 0, resource: 'Unknown',
      });
    }
    // Position stations on their orbits.
    for (var k = 0; k < bodies.length; k++) {
      var b = bodies[k];
      b.x = Math.cos(b.angle) * b.orbit;
      b.y = Math.sin(b.angle) * b.orbit;
    }
    // Asteroid belt between Voss and Ilyra.
    var rocks = [];
    for (var m = 0; m < 90; m++) {
      var ra = rng() * Math.PI * 2, rr = 920 + rng() * 110;
      rocks.push({ x: Math.cos(ra) * rr, y: Math.sin(ra) * rr, r: 4 + rng() * 9, spin: rng() * 3, a: rng() * Math.PI * 2 });
    }
    return { bodies: bodies, rocks: rocks, seed: seed };
  }

  // ------------------------------------------------------------------ state
  function newGame(seed) {
    return {
      seed: seed,
      world: buildWorld(seed),
      phase: 'title',           // title | playing | docked | over
      timeLeft: CFG.missionSeconds,
      credits: 0,
      fuel: CFG.startFuel,
      hull: 100,
      score: 0,
      discoveries: 0,
      ship: { x: 0, y: -190, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false },
      cam: { x: 0, y: -190 },
      log: [],
      particles: [],
      stars: makeStars(seed),
      scanCooldown: 0,
      scanPulse: 0,
      impactCooldown: 0,
      scanTarget: null,
      navTarget: null,
      dockedBody: null,
      harvestTimer: 0,
      banner: null,             // { text, sub, t }
      bannerQueue: [],
      toast: null,
      keys: {},
      mouse: { x: 0, y: 0, down: false },
      endReason: '',
      elapsed: 0,
      flare: null,              // solar flare event { t, warn }
      stats: { scanned: 0, landed: 0, harvested: 0, distance: 0 },
      muted: false,
    };
  }

  function makeStars(seed) {
    var rng = mulberry32(seed ^ 0x9e3779b9);
    var stars = [];
    for (var i = 0; i < 420; i++) {
      stars.push({
        x: (rng() * 2 - 1) * CFG.worldRadius * 1.2,
        y: (rng() * 2 - 1) * CFG.worldRadius * 1.2,
        r: 0.6 + rng() * 1.6, tw: rng() * Math.PI * 2,
        c: pick(rng, ['#ffffff', '#cfe0ff', '#ffe9c4', '#ffd2d2']),
      });
    }
    return stars;
  }

  var G = newGame(20261204);

  // -------------------------------------------------------------------- log
  function addLog(text, kind) {
    G.log.unshift({ text: text, kind: kind || 'info', t: fmtClock(G.elapsed) });
    if (G.log.length > 7) G.log.length = 7;
    if (statusEl) statusEl.textContent = text;
  }

  function fmtClock(total) {
    var s = Math.max(0, Math.floor(total));
    var m = Math.floor(s / 60), ss = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
  }

  function fmtTimeLeft() {
    var s = Math.max(0, Math.ceil(G.timeLeft));
    var m = Math.floor(s / 60), ss = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
  }

  function showBanner(text, sub) {
    G.banner = { text: text, sub: sub || '', t: 0 };
  }

  function showToast(text) { G.toast = { text: text, t: 0 }; }

  // ------------------------------------------------------- helpers / audio
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  var audioCtx = null;
  function beep(freq, dur, type, vol) {
    if (G.muted) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.06, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + dur);
    } catch (e) { /* audio is decoration; never break the game */ }
  }

  // ------------------------------------------------------------------ input
  var KEYMAP = { up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'] };
  function keyIs(list) { for (var i = 0; i < list.length; i++) if (G.keys[list[i]]) return true; return false; }

  window.addEventListener('keydown', function (e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
    G.keys[e.code] = true;
    if (e.code === 'Space' || e.code === 'KeyE') tryScan();
    if (e.code === 'KeyM') G.showMap = !G.showMap;
    if (e.code === 'KeyP') G.paused = !G.paused;
    if (e.code === 'Enter') {
      if (G.phase === 'title') startGame();
      else if (G.phase === 'over') restart();
    }
    if (e.code === 'KeyR' && G.phase === 'over') restart();
    if (e.code === 'Escape') { G.showMap = false; G.paused = false; }
  });
  window.addEventListener('keyup', function (e) { G.keys[e.code] = false; });
  canvas.addEventListener('mousemove', function (e) {
    var r = canvas.getBoundingClientRect();
    G.mouse.x = (e.clientX - r.left) * (W / r.width);
    G.mouse.y = (e.clientY - r.top) * (H / r.height);
  });
  canvas.addEventListener('mousedown', function (e) {
    var r = canvas.getBoundingClientRect();
    G.mouse.x = (e.clientX - r.left) * (W / r.width);
    G.mouse.y = (e.clientY - r.top) * (H / r.height);
    G.mouse.down = true;
    handleClick(G.mouse.x, G.mouse.y);
  });
  window.addEventListener('mouseup', function () { G.mouse.down = false; });

  function screenToWorld(sx, sy) {
    return { x: G.cam.x + (sx - W / 2) / CFG.cameraZoom, y: G.cam.y + (sy - H / 2) / CFG.cameraZoom };
  }

  function handleClick(sx, sy) {
    if (G.phase === 'title') {
      if (sx > W / 2 - 130 && sx < W / 2 + 130 && sy > 560 && sy < 612) startGame();
      return;
    }
    if (G.phase === 'over') {
      if (sx > W / 2 - 130 && sx < W / 2 + 130 && sy > 640 && sy < 692) restart();
      return;
    }
    if (G.phase !== 'playing' && G.phase !== 'docked') return;
    // Star map open: a click on a body sets the course and closes the map.
    if (G.showMap) {
      var mx = W / 2 + 0, my = H / 2 + 20, mscale = 0.17;
      var picked = null, pd = 1e9;
      for (var mi = 0; mi < G.world.bodies.length; mi++) {
        var mb = G.world.bodies[mi];
        var md = dist(sx, sy, mx + mb.x * mscale, my + mb.y * mscale);
        if (md < 22 && md < pd) { picked = mb; pd = md; }
      }
      if (picked) {
        G.navTarget = picked;
        showToast('Course set: ' + picked.name + ' — ' + Math.round(dist(G.ship.x, G.ship.y, picked.x, picked.y)) + ' km');
        beep(660, 0.08, 'square', 0.04);
      }
      G.showMap = false;
      return;
    }
    // HUD buttons: scan (bottom centre) and map toggle (top right).
    if (sx > W / 2 - 70 && sx < W / 2 + 70 && sy > H - 64 && sy < H - 24) { tryScan(); return; }
    if (sx > W - 190 && sx < W - 30 && sy > 14 && sy < 46) { G.showMap = !G.showMap; return; }
    // Click a body to set it as the nav target.
    var w = screenToWorld(sx, sy);
    var best = null, bestD = 1e9;
    for (var i = 0; i < G.world.bodies.length; i++) {
      var b = G.world.bodies[i];
      var d = dist(w.x, w.y, b.x, b.y);
      if (d < b.r + 26 && d < bestD) { best = b; bestD = d; }
    }
    if (best) {
      G.navTarget = best;
      showToast('Course set: ' + best.name + ' — ' + Math.round(dist(G.ship.x, G.ship.y, best.x, best.y)) + ' km');
      beep(660, 0.08, 'square', 0.04);
    } else {
      G.navTarget = null;
    }
  }

  function startGame() {
    G.phase = 'playing';
    addLog('Vela Gate control: you are clear to depart, Prospector.', 'sys');
    addLog('Tip: thrust with W A S D / arrows. Scan (E) near a body to reveal it.', 'sys');
    addLog('Land slowly on a planet to harvest. Stations refuel — for a price.', 'sys');
    beep(523, 0.15, 'sine', 0.07); setTimeout(function () { beep(784, 0.2, 'sine', 0.07); }, 140);
  }

  function restart() {
    var seed = (Math.random() * 1e9) | 0;
    var keepMuted = G.muted;
    G = newGame(seed);
    G.muted = keepMuted;
    startGame();
  }

  // ------------------------------------------------------------ scan / land
  function nearestBody(maxD) {
    var best = null, bestD = maxD;
    for (var i = 0; i < G.world.bodies.length; i++) {
      var b = G.world.bodies[i];
      var d = dist(G.ship.x, G.ship.y, b.x, b.y) - b.r;
      if (d < bestD) { best = b; bestD = d; }
    }
    return best;
  }

  function tryScan() {
    if (G.phase !== 'playing' || G.scanCooldown > 0) return;
    G.scanCooldown = CFG.scanCooldown;
    G.scanPulse = 1;
    var b = nearestBody(CFG.scanRange + 60);
    if (!b) {
      showToast('Scan: nothing in range — fly closer to a body');
      beep(220, 0.12, 'square', 0.04);
      return;
    }
    if (b.scanned) {
      showToast('Scan: ' + b.name + ' already charted — ' + b.resource);
      beep(440, 0.08, 'sine', 0.04);
      return;
    }
    b.scanned = true;
    G.discoveries++;
    G.stats.scanned++;
    var bonus = 15 * b.rich;
    G.credits += bonus;
    G.score += bonus;
    var kind = b.kind === 'anomaly' ? 'event' : 'discovery';
    addLog('DISCOVERED ' + b.name + ' — ' + b.desc, kind);
    addLog('  + ' + bonus + ' cr survey bonus · ' + b.resource + (b.kind === 'planet' ? ' (richness ' + b.rich + '/5)' : ''), kind);
    showBanner('DISCOVERED: ' + b.name, b.desc + '  ·  +' + bonus + ' cr');
    beep(880, 0.12, 'sine', 0.07); setTimeout(function () { beep(1174, 0.18, 'sine', 0.07); }, 110);
    if (b.kind === 'anomaly') {
      // Anomalies pay a one-off windfall and hint at the next move.
      var wind = 20 * b.rich;
      G.credits += wind; G.score += wind;
      addLog('  Anomaly data sold to the Guild: +' + wind + ' cr', 'event');
    }
  }

  function tryDock() {
    var b = nearestBody(0);
    if (!b || b.kind === 'anomaly') return false;
    var speed = Math.hypot(G.ship.vx, G.ship.vy);
    if (speed > CFG.dockSpeed) {
      if (Math.random() < 0.02) showToast('Too fast to land — slow below ' + CFG.dockSpeed + ' m/s');
      return false;
    }
    G.phase = 'docked';
    G.dockedBody = b;
    G.harvestTimer = 0;
    G.ship.vx = 0; G.ship.vy = 0;
    if (b.kind === 'station') {
      showBanner('DOCKED: ' + b.name, 'Refuel and repair available — see the dock panel');
      addLog('Docked at ' + b.name + '. Fuel ' + G.fuel.toFixed(0) + '/100 · Hull ' + Math.round(G.hull) + '%', 'sys');
      beep(392, 0.15, 'sine', 0.06);
    } else {
      G.stats.landed++;
      showBanner('LANDED: ' + b.name, b.desc);
      addLog('Touchdown on ' + b.name + '. Harvest rigs deploying…', 'discovery');
      beep(330, 0.15, 'triangle', 0.07);
    }
    return true;
  }

  function harvestTick(dt) {
    var b = G.dockedBody;
    if (!b || b.kind !== 'planet') return;
    G.harvestTimer += dt;
    if (G.harvestTimer >= 1.6 && b.harvested < b.maxHarvest) {
      G.harvestTimer = 0;
      b.harvested++;
      G.stats.harvested++;
      var yieldCr = 25 * b.rich + ((Math.random() * 10) | 0);
      G.credits += yieldCr;
      G.score += yieldCr;
      addLog('Harvested ' + b.resource + ' on ' + b.name + ' (+' + yieldCr + ' cr) · ' + b.harvested + '/' + b.maxHarvest + ' loads', 'harvest');
      beep(587, 0.1, 'triangle', 0.06);
      if (b.harvested >= b.maxHarvest) {
        showBanner(b.name + ' DEPLETED', 'This claim is tapped out. The next world pays better.');
        addLog(b.name + ' is depleted. Time to move on — farther worlds pay more.', 'sys');
      }
    }
  }

  function refuelTick(dt) {
    var b = G.dockedBody;
    if (!b || b.kind !== 'station') return;
    var rate = (b.id === 's1') ? CFG.refuelCostPerUnit * 2 : CFG.refuelCostPerUnit;
    if (G.keys['KeyF'] && G.fuel < 100 && G.credits >= rate * dt * 20) {
      var add = Math.min(20 * dt, 100 - G.fuel);
      G.fuel += add;
      G.credits -= rate * add;
    }
    if (G.keys['KeyR'] && G.hull < 100 && G.credits >= CFG.repairCostPerUnit * dt * 10) {
      var rep = Math.min(10 * dt, 100 - G.hull);
      G.hull += rep;
      G.credits -= CFG.repairCostPerUnit * rep;
    }
  }

  // ------------------------------------------------------------------ events
  function maybeFlare(dt) {
    if (G.elapsed > 90 && !G.flare && Math.random() < dt * 0.004) {
      G.flare = { t: 0, warn: 6 };
      addLog('WARNING: solar flare building — seek shelter or ride it out', 'event');
      showBanner('SOLAR FLARE INCOMING', 'Hull will take damage in the open — dock or endure');
      beep(180, 0.4, 'sawtooth', 0.05);
    }
    if (G.flare) {
      G.flare.t += dt;
      if (G.flare.t > G.flare.warn && G.flare.t < G.flare.warn + 8) {
        if (G.phase === 'playing') {
          G.hull -= 2.2 * dt;
          if (Math.random() < dt * 2) spawnParticle(G.ship.x, G.ship.y, '#ffb347', 1);
        }
      }
      if (G.flare.t > G.flare.warn + 8) {
        addLog('Flare passed. Hull at ' + Math.round(G.hull) + '%.', 'sys');
        G.flare = null;
      }
    }
  }

  function endGame(reason) {
    if (G.phase === 'over') return;
    G.phase = 'over';
    G.endReason = reason;
    var bonus = G.discoveries * 10;
    G.score += bonus;
    addLog('Mission over — ' + reason, 'sys');
    beep(262, 0.3, 'sine', 0.07); setTimeout(function () { beep(196, 0.45, 'sine', 0.07); }, 220);
  }

  // -------------------------------------------------------------- particles
  function spawnParticle(x, y, color, life) {
    if (G.particles.length > 420) return;
    G.particles.push({
      x: x, y: y,
      vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40,
      life: life || 0.6, max: life || 0.6, r: 1.5 + Math.random() * 2.5, color: color,
    });
  }

  function spawnThrust() {
    var s = G.ship;
    var bx = s.x - Math.cos(s.angle) * 12, by = s.y - Math.sin(s.angle) * 12;
    for (var i = 0; i < 3; i++) {
      G.particles.push({
        x: bx + (Math.random() - 0.5) * 5, y: by + (Math.random() - 0.5) * 5,
        vx: -Math.cos(s.angle) * (60 + Math.random() * 60) + (Math.random() - 0.5) * 30,
        vy: -Math.sin(s.angle) * (60 + Math.random() * 60) + (Math.random() - 0.5) * 30,
        life: 0.45, max: 0.45, r: 2 + Math.random() * 2.5,
        color: Math.random() < 0.5 ? '#ffb347' : '#ff7b2f',
      });
    }
  }

  // ------------------------------------------------------------------ update
  function update(dt) {
    G.elapsed += dt;
    // The mission clock runs while flying AND while docked: sitting on a
    // rich planet forever is not a strategy, it is a parking ticket.
    if (G.phase === 'playing' || G.phase === 'docked') {
      G.timeLeft -= dt;
      if (G.timeLeft <= 0) { G.timeLeft = 0; endGame('Mission clock expired.'); return; }
    }
    if (G.phase === 'playing') {
      if (G.fuel <= 0 && Math.hypot(G.ship.vx, G.ship.vy) < 8) {
        endGame('Out of fuel, adrift in the dark.');
        return;
      }
      if (G.hull <= 0) { endGame('Hull breached — the ship is lost.'); return; }
    }
    maybeFlare(dt);

    // Orbit the bodies slowly so the map is alive.
    for (var i = 0; i < G.world.bodies.length; i++) {
      var b = G.world.bodies[i];
      if (b.orbitSpeed) {
        b.angle += b.orbitSpeed * dt * 0.05;
        b.x = Math.cos(b.angle) * b.orbit;
        b.y = Math.sin(b.angle) * b.orbit;
      }
    }

    if (G.phase === 'playing') {
      var s = G.ship;
      // Steering: thrust rotates the ship toward the held direction.
      var tx = 0, ty = 0;
      if (keyIs(KEYMAP.up)) ty -= 1;
      if (keyIs(KEYMAP.down)) ty += 1;
      if (keyIs(KEYMAP.left)) tx -= 1;
      if (keyIs(KEYMAP.right)) tx += 1;
      if (tx || ty) {
        var want = Math.atan2(ty, tx);
        var diff = want - s.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        s.angle += clamp(diff, -4.5 * dt, 4.5 * dt);
        if (G.fuel > 0) {
          s.vx += Math.cos(s.angle) * CFG.maxThrust * dt;
          s.vy += Math.sin(s.angle) * CFG.maxThrust * dt;
          G.fuel = Math.max(0, G.fuel - CFG.fuelBurnPerSec * dt);
          s.thrusting = true;
          spawnThrust();
          if (Math.random() < dt * 8) beep(90 + Math.random() * 40, 0.05, 'sawtooth', 0.015);
        } else { s.thrusting = false; }
      } else { s.thrusting = false; }

      // Gentle solar gravity + drag keeps drift honest but controllable.
      var dSun = Math.max(80, dist(s.x, s.y, 0, 0));
      var gPull = 2600 / (dSun * dSun);
      s.vx += (-s.x / dSun) * gPull * dt * 60;
      s.vy += (-s.y / dSun) * gPull * dt * 60;
      s.vx *= (1 - 0.02 * dt); s.vy *= (1 - 0.02 * dt);
      var sp = Math.hypot(s.vx, s.vy);
      if (sp > CFG.maxSpeed) { s.vx *= CFG.maxSpeed / sp; s.vy *= CFG.maxSpeed / sp; }
      var ox = s.x, oy = s.y;
      s.x += s.vx * dt; s.y += s.vy * dt;
      G.stats.distance += dist(ox, oy, s.x, s.y);

      // World edge: the system fades out; push the ship back in.
      var dr = dist(s.x, s.y, 0, 0);
      if (dr > CFG.worldRadius) {
        s.x *= CFG.worldRadius / dr; s.y *= CFG.worldRadius / dr;
        s.vx *= -0.4; s.vy *= -0.4;
        showToast('Edge of charted space — turning back');
      }

      // Asteroid impacts: one solid hit, then a brief grace period and a
      // shove clear of the rock — no frame-by-frame shredding.
      if (G.impactCooldown > 0) G.impactCooldown -= dt;
      for (var r = 0; r < G.world.rocks.length; r++) {
        var rock = G.world.rocks[r];
        var rd = dist(s.x, s.y, rock.x, rock.y);
        if (rd < rock.r + 9 && G.impactCooldown <= 0) {
          G.impactCooldown = 1.2;
          G.hull -= 7;
          var nx = (s.x - rock.x) / Math.max(1, rd), ny = (s.y - rock.y) / Math.max(1, rd);
          s.x = rock.x + nx * (rock.r + 16);
          s.y = rock.y + ny * (rock.r + 16);
          s.vx = nx * 130; s.vy = ny * 130;
          for (var p = 0; p < 10; p++) spawnParticle(s.x, s.y, '#c9c9c9', 0.7);
          addLog('IMPACT — asteroid strike! Hull ' + Math.round(Math.max(0, G.hull)) + '%', 'event');
          beep(120, 0.25, 'sawtooth', 0.08);
          break;
        }
      }

      // Sun burn.
      if (dSun < 95) {
        G.hull -= 6 * dt;
        if (Math.random() < dt * 3) showToast('WARNING: too close to the star!');
      }

      if (G.scanCooldown > 0) G.scanCooldown -= dt;
      if (G.scanPulse > 0) G.scanPulse -= dt * 0.9;

      // Low-fuel warning: once per threshold crossing, point at the nearest station.
      if (G.fuel < 25 && !G.lowFuelWarned) {
        G.lowFuelWarned = true;
        var near = null, nd = 1e9;
        for (var si = 0; si < G.world.bodies.length; si++) {
          var sb = G.world.bodies[si];
          if (sb.kind !== 'station') continue;
          var sd = dist(s.x, s.y, sb.x, sb.y);
          if (sd < nd) { near = sb; nd = sd; }
        }
        if (near) {
          G.navTarget = near;
          showToast('LOW FUEL — course set to ' + near.name + ' (' + Math.round(nd) + ' km)');
          addLog('LOW FUEL: ' + Math.round(G.fuel) + '% left. Diverting to ' + near.name + ' to refuel.', 'event');
          beep(330, 0.2, 'square', 0.06);
        }
      }
      if (G.fuel > 30) G.lowFuelWarned = false;

      // Auto-dock when slow and touching a body.
      if (nearestBody(0)) tryDock();
    }

    if (G.phase === 'docked') {
      harvestTick(dt);
      refuelTick(dt);
      if (G.keys['KeyX'] || G.keys['Space']) {
        // Undock with a gentle push away from the body.
        var b2 = G.dockedBody;
        var dx = G.ship.x - b2.x, dy = G.ship.y - b2.y;
        var dl = Math.max(1, Math.hypot(dx, dy));
        G.ship.vx = (dx / dl) * 60; G.ship.vy = (dy / dl) * 60;
        G.ship.x = b2.x + (dx / dl) * (b2.r + 16);
        G.ship.y = b2.y + (dy / dl) * (b2.r + 16);
        addLog('Undocked from ' + b2.name + '.', 'sys');
        G.dockedBody = null;
        G.phase = 'playing';
        beep(440, 0.1, 'sine', 0.05);
      }
    }

    // Particles.
    for (var pi = G.particles.length - 1; pi >= 0; pi--) {
      var pt = G.particles[pi];
      pt.life -= dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      if (pt.life <= 0) G.particles.splice(pi, 1);
    }

    // Banner / toast timers.
    if (G.banner) { G.banner.t += dt; if (G.banner.t > 3.4) G.banner = null; }
    if (G.toast) { G.toast.t += dt; if (G.toast.t > 2.6) G.toast = null; }

    // Camera follows the ship smoothly.
    var tx2 = G.phase === 'title' ? 0 : G.ship.x;
    var ty2 = G.phase === 'title' ? 0 : G.ship.y;
    G.cam.x = lerp(G.cam.x, tx2, 1 - Math.pow(0.001, dt));
    G.cam.y = lerp(G.cam.y, ty2, 1 - Math.pow(0.001, dt));
  }

  // ------------------------------------------------------------------ render
  function worldToScreen(wx, wy) {
    return { x: (wx - G.cam.x) * CFG.cameraZoom + W / 2, y: (wy - G.cam.y) * CFG.cameraZoom + H / 2 };
  }

  function drawStarfield() {
    ctx.fillStyle = '#04060d';
    ctx.fillRect(0, 0, W, H);
    // Nebula blobs, fixed in world space.
    var neb = [
      { x: -900, y: -700, r: 700, c: 'rgba(64, 48, 120, 0.20)' },
      { x: 1100, y: 600, r: 800, c: 'rgba(16, 80, 110, 0.18)' },
      { x: 500, y: -1100, r: 600, c: 'rgba(120, 40, 70, 0.14)' },
      { x: -1400, y: 900, r: 650, c: 'rgba(30, 90, 60, 0.13)' },
    ];
    for (var n = 0; n < neb.length; n++) {
      var nb = neb[n];
      var p = worldToScreen(nb.x, nb.y);
      var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, nb.r * CFG.cameraZoom);
      g.addColorStop(0, nb.c); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(p.x - nb.r, p.y - nb.r, nb.r * 2, nb.r * 2);
    }
    var t = G.elapsed;
    for (var i = 0; i < G.stars.length; i++) {
      var st = G.stars[i];
      var sp = worldToScreen(st.x, st.y);
      if (sp.x < -5 || sp.x > W + 5 || sp.y < -5 || sp.y > H + 5) continue;
      var tw = 0.55 + 0.45 * Math.sin(t * 1.5 + st.tw);
      ctx.globalAlpha = tw;
      ctx.fillStyle = st.c;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, st.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawSystem() {
    // Orbit rings.
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    var seen = {};
    for (var i = 0; i < G.world.bodies.length; i++) {
      var b = G.world.bodies[i];
      if (b.kind === 'planet' || b.kind === 'station') {
        if (seen[b.orbit]) continue;
        seen[b.orbit] = true;
        var c = worldToScreen(0, 0);
        ctx.beginPath(); ctx.arc(c.x, c.y, b.orbit * CFG.cameraZoom, 0, Math.PI * 2); ctx.stroke();
      }
    }
    // The star.
    var sun = worldToScreen(0, 0);
    var sg = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, 90);
    sg.addColorStop(0, '#fff6d8'); sg.addColorStop(0.35, '#ffcf5e'); sg.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 90, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 34, 0, Math.PI * 2); ctx.fill();
    if (G.phase !== 'title') {
      ctx.fillStyle = '#c9d6ff'; ctx.font = '12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('VELA', sun.x, sun.y + 52);
    }

    // Asteroid belt.
    ctx.fillStyle = '#8d8578';
    for (var r = 0; r < G.world.rocks.length; r++) {
      var rock = G.world.rocks[r];
      var rp = worldToScreen(rock.x, rock.y);
      if (rp.x < -20 || rp.x > W + 20 || rp.y < -20 || rp.y > H + 20) continue;
      ctx.save(); ctx.translate(rp.x, rp.y); ctx.rotate(rock.a);
      ctx.beginPath(); ctx.arc(0, 0, rock.r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Bodies.
    for (var j = 0; j < G.world.bodies.length; j++) {
      drawBody(G.world.bodies[j]);
    }

    // Scan pulse.
    if (G.scanPulse > 0) {
      var sp2 = worldToScreen(G.ship.x, G.ship.y);
      ctx.strokeStyle = 'rgba(120, 220, 255,' + (G.scanPulse * 0.8) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sp2.x, sp2.y, (1 - G.scanPulse) * 260 + 30, 0, Math.PI * 2); ctx.stroke();
    }

    // Nav target line.
    if (G.navTarget && G.phase === 'playing') {
      var tp = worldToScreen(G.navTarget.x, G.navTarget.y);
      var shp = worldToScreen(G.ship.x, G.ship.y);
      ctx.strokeStyle = 'rgba(255, 210, 90, 0.55)';
      ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(shp.x, shp.y); ctx.lineTo(tp.x, tp.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffd25a'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(G.navTarget.name + ' · ' + Math.round(dist(G.ship.x, G.ship.y, G.navTarget.x, G.navTarget.y)) + ' km', tp.x, tp.y - G.navTarget.r - 22);
    }
  }

  function drawBody(b) {
    var p = worldToScreen(b.x, b.y);
    var r = Math.max(3, b.r * CFG.cameraZoom);
    if (p.x < -120 || p.x > W + 120 || p.y < -120 || p.y > H + 120) return;
    if (b.kind === 'planet') {
      var g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
      g.addColorStop(0, shade(b.color, 70)); g.addColorStop(1, shade(b.color, -40));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      // Surface band for character.
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.62, 0.3, 2.4); ctx.stroke();
      if (b.scanned) {
        ctx.strokeStyle = 'rgba(110, 230, 160, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (b.kind === 'station') {
      ctx.fillStyle = b.color;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(G.elapsed * 0.4);
      ctx.fillRect(-r, -3, r * 2, 6);
      ctx.fillRect(-3, -r, 6, r * 2);
      ctx.restore();
      ctx.strokeStyle = '#ffd25a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2); ctx.stroke();
    } else { // anomaly
      var pulse = 0.6 + 0.4 * Math.sin(G.elapsed * 2.5);
      ctx.strokeStyle = 'rgba(208, 106, 216,' + pulse + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 4 + pulse * 4, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#d06ad8';
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.2, 0, Math.PI * 2); ctx.fill();
    }
    // Label: name always; unscanned bodies show "???" until scanned.
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
    var label = b.scanned ? b.name : (b.kind === 'planet' ? '??? planet' : b.name);
    ctx.fillStyle = b.scanned ? '#e8ecff' : '#8a93a8';
    ctx.fillText(label, p.x, p.y + r + 16);
    if (b.scanned && b.kind === 'planet') {
      ctx.font = '11px sans-serif';
      ctx.fillStyle = '#9fe8b8';
      ctx.fillText(b.resource + ' · ' + b.harvested + '/' + b.maxHarvest, p.x, p.y + r + 30);
    }
  }

  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), bl = clamp((n & 255) + amt, 0, 255);
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }

  function drawShip() {
    var s = G.ship;
    var p = worldToScreen(s.x, s.y);
    // Particles behind the ship.
    for (var i = 0; i < G.particles.length; i++) {
      var pt = G.particles[i];
      var pp = worldToScreen(pt.x, pt.y);
      ctx.globalAlpha = Math.max(0, pt.life / pt.max);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pp.x, pp.y, pt.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Velocity drift vector.
    var spd = Math.hypot(s.vx, s.vy);
    if (spd > 20) {
      ctx.strokeStyle = 'rgba(140, 200, 255, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + (s.vx / spd) * Math.min(60, spd * 0.25), p.y + (s.vy / spd) * Math.min(60, spd * 0.25));
      ctx.stroke();
    }
    // Thrust flame.
    if (s.thrusting && G.fuel > 0) {
      var fl = 12 + Math.random() * 8;
      ctx.fillStyle = '#ff9a2f';
      ctx.beginPath();
      ctx.moveTo(p.x - Math.cos(s.angle) * 10, p.y - Math.sin(s.angle) * 10);
      ctx.lineTo(p.x - Math.cos(s.angle) * (10 + fl) + Math.cos(s.angle + Math.PI / 2) * 4, p.y - Math.sin(s.angle) * (10 + fl) + Math.sin(s.angle + Math.PI / 2) * 4);
      ctx.lineTo(p.x - Math.cos(s.angle) * (10 + fl) - Math.cos(s.angle + Math.PI / 2) * 4, p.y - Math.sin(s.angle) * (10 + fl) - Math.sin(s.angle + Math.PI / 2) * 4);
      ctx.closePath(); ctx.fill();
    }
    // Hull: a small survey ship.
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(s.angle + Math.PI / 2);
    ctx.fillStyle = '#dfe6f2';
    ctx.beginPath();
    ctx.moveTo(0, -13); ctx.lineTo(9, 9); ctx.lineTo(4, 6); ctx.lineTo(-4, 6); ctx.lineTo(-9, 9);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4ea8c6';
    ctx.beginPath(); ctx.arc(0, -2, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // Scan range ring (faint).
    if (G.phase === 'playing') {
      ctx.strokeStyle = 'rgba(120, 220, 255, 0.10)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, CFG.scanRange, 0, Math.PI * 2); ctx.stroke();
    }
  }

  // -------------------------------------------------------------------- HUD
  function bar(x, y, w, h, frac, color, label, text) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = '#1a2233';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(0, w * clamp(frac, 0, 1)), h);
    ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left';
    ctx.fillStyle = '#c9d2e8';
    ctx.fillText(label, x, y - 5);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, x + w, y - 5);
  }

  function drawHUD() {
    // Top bar.
    ctx.fillStyle = 'rgba(4, 8, 18, 0.72)';
    ctx.fillRect(0, 0, W, 58);
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath(); ctx.moveTo(0, 58); ctx.lineTo(W, 58); ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd25a';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('⧫ ' + Math.round(G.credits) + ' cr', 18, 26);
    ctx.fillStyle = '#8a93a8';
    ctx.font = '11px sans-serif';
    ctx.fillText('CREDITS', 18, 44);

    ctx.fillStyle = '#e8ecff';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('SCORE ' + Math.round(G.score), 210, 25);
    ctx.fillStyle = '#8a93a8'; ctx.font = '11px sans-serif';
    ctx.fillText('DISCOVERIES ' + G.discoveries + ' / 10', 210, 44);

    ctx.textAlign = 'center';
    ctx.fillStyle = G.timeLeft < 60 ? '#ff6b5e' : '#e8ecff';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(fmtTimeLeft(), W / 2, 27);
    ctx.fillStyle = '#8a93a8'; ctx.font = '11px sans-serif';
    ctx.fillText('MISSION CLOCK', W / 2, 44);

    // Map button.
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(W - 190, 14, 160, 32);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.strokeRect(W - 190, 14, 160, 32);
    ctx.fillStyle = '#e8ecff'; ctx.font = 'bold 13px sans-serif';
    ctx.fillText('★ STAR MAP  [M]', W - 110, 35);

    // Left gauges.
    bar(18, 84, 190, 10, G.fuel / 100, G.fuel < 25 ? '#ff6b5e' : '#ffb347', 'FUEL', Math.round(G.fuel) + '%');
    bar(18, 118, 190, 10, G.hull / 100, G.hull < 30 ? '#ff6b5e' : '#4ea8c6', 'HULL', Math.round(G.hull) + '%');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#c9d2e8'; ctx.font = '12px sans-serif';
    var spd = Math.hypot(G.ship.vx, G.ship.vy);
    ctx.fillText('SPEED ' + Math.round(spd) + ' m/s', 18, 152);
    if (G.navTarget) {
      ctx.fillStyle = '#ffd25a';
      ctx.fillText('▶ ' + G.navTarget.name, 18, 172);
    }
    if (G.flare && G.flare.t <= G.flare.warn) {
      ctx.fillStyle = '#ff6b5e'; ctx.font = 'bold 12px sans-serif';
      ctx.fillText('⚠ SOLAR FLARE IN ' + Math.ceil(G.flare.warn - G.flare.t) + 's', 18, 194);
    } else if (G.flare) {
      ctx.fillStyle = '#ff6b5e'; ctx.font = 'bold 12px sans-serif';
      ctx.fillText('⚠ SOLAR FLARE — TAKE COVER', 18, 194);
    }

    // Discovery log (right side).
    var lx = W - 330, ly = 66, lw = 312;
    ctx.fillStyle = 'rgba(4, 8, 18, 0.72)';
    ctx.fillRect(lx, ly, lw, 196);
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.strokeRect(lx, ly, lw, 196);
    ctx.fillStyle = '#9fe8b8'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('DISCOVERY LOG', lx + 12, ly + 20);
    ctx.font = '12px sans-serif';
    var shown = G.log.slice(0, 6);
    for (var i = 0; i < shown.length; i++) {
      var entry = shown[i];
      ctx.fillStyle = entry.kind === 'event' ? '#e8a2f0' : (entry.kind === 'harvest' ? '#9fe8b8' : (entry.kind === 'discovery' ? '#ffd25a' : '#c9d2e8'));
      var line = entry.text;
      if (line.length > 52) line = line.slice(0, 51) + '…';
      ctx.fillText(line, lx + 12, ly + 44 + i * 24);
    }
    if (G.log.length === 0) {
      ctx.fillStyle = '#8a93a8';
      ctx.fillText('No discoveries yet. Scan a body (E).', lx + 12, ly + 44);
    }

    // Controls hint + scan button.
    ctx.fillStyle = 'rgba(4, 8, 18, 0.72)';
    ctx.fillRect(0, H - 78, W, 78);
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath(); ctx.moveTo(0, H - 78); ctx.lineTo(W, H - 78); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8a93a8'; ctx.font = '12px sans-serif';
    // Controls hint, split around the centred scan button so nothing hides.
    ctx.fillText('WASD / arrows — thrust · E — scan · Click planet — course', 18, H - 52);
    ctx.textAlign = 'right';
    ctx.fillText('M — star map · P — pause', W - 18, H - 52);
    ctx.textAlign = 'left';
    if (G.phase === 'docked' && G.dockedBody) {
      ctx.fillStyle = '#ffd25a';
      ctx.fillText('Docked at ' + G.dockedBody.name + ' — press X / Space to undock', 18, H - 30);
      if (G.dockedBody.kind === 'station') {
        ctx.fillStyle = '#c9d2e8';
        ctx.fillText('Hold F — refuel (' + (G.dockedBody.id === 's1' ? '1.2' : '0.6') + ' cr/unit)    Hold R — repair (1.2 cr/unit)', 18, H - 12);
      }
    } else {
      ctx.fillStyle = '#8a93a8';
      ctx.fillText('Slow below 46 m/s near a planet to land and harvest · stations refuel', 18, H - 30);
    }
    // Scan button.
    var scanning = G.scanCooldown > 0;
    ctx.fillStyle = scanning ? 'rgba(255,255,255,0.10)' : '#1d5f7a';
    ctx.fillRect(W / 2 - 70, H - 64, 140, 40);
    ctx.strokeStyle = '#4ea8c6';
    ctx.strokeRect(W / 2 - 70, H - 64, 140, 40);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(scanning ? 'SCANNING…' : '◉ SCAN  [E]', W / 2, H - 39);

    // Banner.
    if (G.banner) {
      var a = G.banner.t < 0.3 ? G.banner.t / 0.3 : (G.banner.t > 2.8 ? (3.4 - G.banner.t) / 0.6 : 1);
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.fillStyle = 'rgba(4, 8, 18, 0.8)';
      var bw = 560;
      ctx.fillRect(W / 2 - bw / 2, 96, bw, 64);
      ctx.strokeStyle = '#ffd25a'; ctx.strokeRect(W / 2 - bw / 2, 96, bw, 64);
      ctx.fillStyle = '#ffd25a'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(G.banner.text, W / 2, 122);
      ctx.fillStyle = '#e8ecff'; ctx.font = '13px sans-serif';
      ctx.fillText(G.banner.sub, W / 2, 146);
      ctx.globalAlpha = 1;
    }
    // Toast.
    if (G.toast) {
      ctx.globalAlpha = clamp(1 - G.toast.t / 2.6, 0, 1);
      ctx.fillStyle = 'rgba(4, 8, 18, 0.85)';
      ctx.font = '13px sans-serif';
      var tw2 = ctx.measureText(G.toast.text).width + 28;
      ctx.fillRect(W / 2 - tw2 / 2, H - 118, tw2, 28);
      ctx.fillStyle = '#e8ecff'; ctx.textAlign = 'center';
      ctx.fillText(G.toast.text, W / 2, H - 99);
      ctx.globalAlpha = 1;
    }
    if (G.paused) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('PAUSED', W / 2, H / 2);
      ctx.font = '15px sans-serif'; ctx.fillStyle = '#c9d2e8';
      ctx.fillText('Press P to resume', W / 2, H / 2 + 30);
    }
  }

  function drawStarMap() {
    ctx.fillStyle = 'rgba(2, 4, 10, 0.88)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffd25a'; ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('★  VELA REACH — STAR MAP', W / 2, 60);
    ctx.fillStyle = '#8a93a8'; ctx.font = '14px sans-serif';
    ctx.fillText('Green ring = charted · gold = rich · click a body to set course · M / Esc to close', W / 2, 86);
    var cx = W / 2, cy = H / 2 + 20, scale = 0.17;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.arc(cx, cy, 1750 * scale, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill();
    ctx.font = 'bold 12px sans-serif'; ctx.fillStyle = '#e8ecff';
    ctx.fillText('VELA', cx, cy + 26);
    for (var i = 0; i < G.world.bodies.length; i++) {
      var b = G.world.bodies[i];
      var x = cx + b.x * scale, y = cy + b.y * scale;
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.arc(x, y, Math.max(4, b.r * 0.45), 0, Math.PI * 2); ctx.fill();
      if (b.scanned) {
        ctx.strokeStyle = '#4ee89a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, Math.max(7, b.r * 0.45) + 3, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = b.scanned ? '#e8ecff' : '#8a93a8';
      ctx.font = '12px sans-serif';
      ctx.fillText(b.scanned ? b.name : '???', x, y + 20);
      if (b.scanned && b.kind === 'planet') {
        ctx.fillStyle = '#9fe8b8'; ctx.font = '11px sans-serif';
        ctx.fillText(b.resource + ' · ' + '★'.repeat(b.rich), x, y + 34);
      }
    }
    var sp = { x: cx + G.ship.x * scale, y: cy + G.ship.y * scale };
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(sp.x, sp.y, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(sp.x, sp.y, 8, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif';
    ctx.fillText('YOU', sp.x, sp.y - 12);
    ctx.fillStyle = '#c9d2e8'; ctx.font = '13px sans-serif';
    ctx.fillText('Credits ' + Math.round(G.credits) + ' cr · Discoveries ' + G.discoveries + '/10 · Fuel ' + Math.round(G.fuel) + '% · ' + fmtTimeLeft() + ' left', W / 2, H - 30);
  }

  function drawTitle() {
    drawStarfield();
    drawSystem();
    ctx.fillStyle = 'rgba(2, 4, 10, 0.45)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd25a';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('A  S P A C E   E X P L O R A T I O N   G A M E', W / 2, 150);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText('STARLIGHT', W / 2, 220);
    ctx.fillText('PROSPECTOR', W / 2, 288);
    ctx.fillStyle = '#c9d2e8';
    ctx.font = '17px sans-serif';
    ctx.fillText('Chart the Vela Reach system. Scan strange worlds, land to harvest,', W / 2, 340);
    ctx.fillText('and bring the riches home before your fuel and your time run out.', W / 2, 366);
    ctx.fillStyle = '#9fe8b8'; ctx.font = '15px sans-serif';
    ctx.fillText('7 planets · 2 stations · 3 anomalies · 1 asteroid belt · solar flares', W / 2, 404);
    ctx.fillStyle = '#8a93a8'; ctx.font = '14px sans-serif';
    ctx.fillText('WASD / arrows to thrust · E to scan · click a planet to set course · M for star map', W / 2, 446);
    ctx.fillText('Land slowly (under 46 m/s) to harvest · dock at stations to refuel', W / 2, 470);
    // Start button.
    ctx.fillStyle = '#c98a1b';
    ctx.fillRect(W / 2 - 130, 560, 260, 52);
    ctx.strokeStyle = '#ffd25a'; ctx.lineWidth = 2;
    ctx.strokeRect(W / 2 - 130, 560, 260, 52);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif';
    ctx.fillText('▶  LAUNCH MISSION', W / 2, 592);
    ctx.fillStyle = '#8a93a8'; ctx.font = '13px sans-serif';
    ctx.fillText('8-minute mission · farthest worlds pay the most · press Enter to launch', W / 2, 640);
  }

  function drawEnd() {
    drawStarfield();
    drawSystem();
    ctx.fillStyle = 'rgba(2, 4, 10, 0.86)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd25a'; ctx.font = 'bold 15px sans-serif';
    ctx.fillText('M I S S I O N   C O M P L E T E', W / 2, 130);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 44px sans-serif';
    ctx.fillText(G.endReason, W / 2, 186);
    ctx.font = 'bold 30px sans-serif'; ctx.fillStyle = '#ffd25a';
    ctx.fillText('FINAL SCORE  ' + Math.round(G.score), W / 2, 250);
    var rows = [
      ['Credits earned', Math.round(G.credits) + ' cr'],
      ['Worlds discovered', G.discoveries + ' / 10'],
      ['Planets landed on', G.stats.landed + ''],
      ['Loads harvested', G.stats.harvested + ''],
      ['Distance flown', Math.round(G.stats.distance / 100) / 10 + 'k km'],
      ['Hull remaining', Math.round(Math.max(0, G.hull)) + '%'],
      ['Fuel remaining', Math.round(Math.max(0, G.fuel)) + '%'],
    ];
    ctx.font = '16px sans-serif';
    for (var i = 0; i < rows.length; i++) {
      var y = 300 + i * 32;
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.0)';
      ctx.fillRect(W / 2 - 260, y - 20, 520, 28);
      ctx.fillStyle = '#c9d2e8'; ctx.textAlign = 'left';
      ctx.fillText(rows[i][0], W / 2 - 240, y);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'right';
      ctx.fillText(rows[i][1], W / 2 + 240, y);
    }
    var rank = G.score >= 900 ? 'LEGENDARY PROSPECTOR' : (G.score >= 600 ? 'MASTER SURVEYOR' : (G.score >= 350 ? 'SEASONED PILOT' : (G.score >= 150 ? 'ROOKIE PROSPECTOR' : 'SPACE CADET')));
    ctx.fillStyle = '#9fe8b8'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('RANK: ' + rank, W / 2, 300 + rows.length * 32 + 26);
    ctx.fillStyle = '#c98a1b';
    ctx.fillRect(W / 2 - 130, 640, 260, 52);
    ctx.strokeStyle = '#ffd25a'; ctx.lineWidth = 2;
    ctx.strokeRect(W / 2 - 130, 640, 260, 52);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 20px sans-serif';
    ctx.fillText('↻  FLY AGAIN  [R]', W / 2, 672);
  }

  function drawDockedPanel() {
    var b = G.dockedBody;
    if (!b) return;
    var px = 18, py = H - 250, pw = 330, ph = 160;
    ctx.fillStyle = 'rgba(4, 8, 18, 0.85)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#ffd25a';
    ctx.strokeRect(px, py, pw, ph);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd25a'; ctx.font = 'bold 15px sans-serif';
    ctx.fillText((b.kind === 'station' ? '◈ DOCKED — ' : '⬢ LANDED — ') + b.name, px + 14, py + 26);
    ctx.fillStyle = '#c9d2e8'; ctx.font = '13px sans-serif';
    ctx.fillText(b.desc, px + 14, py + 50);
    if (b.kind === 'planet') {
      ctx.fillStyle = '#9fe8b8';
      ctx.fillText(b.resource + ' · harvested ' + b.harvested + ' / ' + b.maxHarvest + ' loads', px + 14, py + 76);
      ctx.fillStyle = '#8a93a8';
      ctx.fillText(b.harvested >= b.maxHarvest ? 'Claim depleted — find the next world.' : 'Harvest rigs working… stay docked.', px + 14, py + 100);
    } else {
      ctx.fillStyle = '#c9d2e8';
      ctx.fillText('Fuel ' + Math.round(G.fuel) + '/100 · Hull ' + Math.round(G.hull) + '%', px + 14, py + 76);
      ctx.fillText('Hold F to refuel · Hold R to repair', px + 14, py + 100);
    }
    ctx.fillStyle = '#ffd25a'; ctx.font = 'bold 13px sans-serif';
    ctx.fillText('Press X / Space to undock', px + 14, py + 132);
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    if (G.phase === 'title') { drawTitle(); return; }
    if (G.phase === 'over') { drawEnd(); return; }
    drawStarfield();
    drawSystem();
    drawShip();
    // Solar flare: the whole sky burns at the edges while it rages.
    if (G.flare && G.flare.t > G.flare.warn) {
      var fg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.75);
      fg.addColorStop(0, 'rgba(255,80,40,0)');
      fg.addColorStop(1, 'rgba(255,80,40,0.28)');
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, W, H);
    }
    if (G.showMap) { drawStarMap(); return; }
    drawHUD();
    if (G.phase === 'docked') drawDockedPanel();
  }

  // ------------------------------------------------------------------- loop
  var last = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!last) last = ts;
    var dt = Math.min(0.05, (ts - last) / 1000);
    last = ts;
    if (!G.paused && !SHOT_MODE) update(dt);
    render();
  }

  // ------------------------------------------------- deterministic shot mode
  // ?shot=start|play|discover|end&seed=N — used only to take the entry
  // screenshots: builds a fixed, believable mid-game state and renders one
  // frame. Never used during real play.
  var params = new URLSearchParams(location.search);
  var SHOT_MODE = params.get('shot');
  var SHOT_SEED = parseInt(params.get('seed') || '7', 10);

  function byName(name) {
    for (var i = 0; i < G.world.bodies.length; i++) if (G.world.bodies[i].name === name) return G.world.bodies[i];
    return null;
  }

  function markScanned(body, logText) {
    body.scanned = true;
    G.discoveries++;
    G.stats.scanned++;
  }

  function setupShot(kind) {
    G = newGame(SHOT_SEED);
    G.phase = 'playing';
    G.elapsed = 60;
    if (kind === 'start') {
      G.phase = 'title';
      G.cam.x = 0; G.cam.y = 0;
      return;
    }
    if (kind === 'play') {
      // Mid-flight: burning toward Thesan, two worlds already charted.
      var thesan = byName('Thesan');
      markScanned(byName('Aldgate'));
      G.credits += 15; G.score += 15;
      markScanned(byName('Kestrel'));
      G.credits += 30; G.score += 30;
      G.credits += 25; G.score += 25;
      G.credits = 142; G.score = 187;
      G.fuel = 61; G.hull = 92; G.timeLeft = 312;
      G.ship.x = 300; G.ship.y = -260; G.ship.vx = 150; G.ship.vy = 90;
      G.ship.angle = Math.atan2(90, 150);
      G.ship.thrusting = true;
      G.navTarget = thesan;
      G.cam.x = 300; G.cam.y = -260;
      for (var i = 0; i < 26; i++) spawnThrust();
      addLog('DISCOVERED Kestrel — Storm-wracked gas dwarf, rich in helium-3 traces.', 'discovery');
      addLog('  + 30 cr survey bonus · Helium-3 (richness 2/5)', 'discovery');
      addLog('DISCOVERED Aldgate — Dusty mining world, picked over but safe.', 'discovery');
      addLog('  + 15 cr survey bonus · Ferrite (richness 1/5)', 'discovery');
      addLog('Vela Gate control: you are clear to depart, Prospector.', 'sys');
      return;
    }
    if (kind === 'discover') {
      // Just landed on rich Voss, harvest paying out.
      var voss = byName('Voss');
      markScanned(voss);
      markScanned(byName('Aldgate')); markScanned(byName('Thesan')); markScanned(byName('Kestrel'));
      G.discoveries = 4;
      G.credits = 486; G.score = 531;
      G.fuel = 44; G.hull = 88; G.timeLeft = 244;
      voss.harvested = 2;
      G.stats.harvested = 5; G.stats.landed = 2; G.stats.scanned = 4;
      G.ship.x = voss.x + voss.r + 14; G.ship.y = voss.y;
      G.ship.vx = 0; G.ship.vy = 0; G.ship.angle = Math.PI;
      G.cam.x = voss.x; G.cam.y = voss.y;
      G.phase = 'docked'; G.dockedBody = voss;
      showBanner('LANDED: Voss', 'Rust-red desert. Deep veins of rare earths.');
      G.banner.t = 1.2; // hold the banner fully visible for the screenshot frame
      // Low-fuel warning: point the player at the nearest station.
      if (G.fuel < 50) {
        var st = byName('Vela Gate');
        G.navTarget = st;
      }
      addLog('Harvested Rare earths on Voss (+78 cr) · 2/5 loads', 'harvest');
      addLog('Harvested Rare earths on Voss (+81 cr) · 1/5 loads', 'harvest');
      addLog('DISCOVERED Voss — Rust-red desert. Deep veins of rare earths.', 'discovery');
      addLog('  + 45 cr survey bonus · Rare earths (richness 3/5)', 'discovery');
      addLog('DISCOVERED Thesan — Greenhouse jungles; old survey beacons blink here.', 'discovery');
      return;
    }
    if (kind === 'end') {
      // Mission complete: strong run, star map behind the results.
      markScanned(byName('Aldgate')); markScanned(byName('Thesan')); markScanned(byName('Kestrel'));
      markScanned(byName('Voss')); markScanned(byName('Ilyra')); markScanned(byName('Halcyon'));
      G.discoveries = 6;
      G.credits = 912; G.score = 968;
      G.fuel = 18; G.hull = 74; G.timeLeft = 0;
      G.stats.scanned = 6; G.stats.landed = 4; G.stats.harvested = 11;
      G.stats.distance = 48200;
      G.elapsed = 480;
      G.phase = 'over';
      G.endReason = 'Mission clock expired.';
      G.cam.x = 0; G.cam.y = 0;
      return;
    }
  }

  // -------------------------------------------------------------------- boot
  // Read-only debug hook for automated playtests (harmless in real play).
  window.__prospector = {
    get state() { return G; },
    start: startGame,
  };

  if (SHOT_MODE) {
    setupShot(SHOT_MODE);
    render();
  } else {
    requestAnimationFrame(frame);
  }
})();
