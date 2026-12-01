(() => {
  const navTrack = document.getElementById("navTrack");
  const navItems = Array.from(navTrack.querySelectorAll(".nav-item"));
  const canvas = document.getElementById("liquidCanvas");
  const ctx = canvas.getContext("2d");
  const fallbackPill = document.getElementById("liquidPillFallback");

  const megaMenu = document.getElementById("megaMenu");
  const megaBackdrop = document.getElementById("megaBackdrop");
  const megaPointer = document.getElementById("megaPointer");
  const moreBtn = document.getElementById("moreBtn");

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");

  const PAD_X = 36;
  const PAD_Y = 36;
  const GRID_STEP = 3; // CSS px per marching-squares cell (smoothed with quadratic B-splines)

  // Offscreen scratch canvas for razor-sharp inner rim & sheen lighting
  const rimCanvas = document.createElement("canvas");
  const rimCtx = rimCanvas.getContext("2d");

  let selectedNav = "more";
  let isMegaOpen = true;
  let canvasCssW = 1;
  let canvasCssH = 1;
  let dpr = 1;

  // Reusable scalar field buffer for zero-GC 60fps Marching Squares
  let fieldBuf = new Float32Array(0);
  let fieldCols = 0;
  let fieldRows = 0;

  /* ------------------------------------------------------------------------
     Geometry & High-DPI Canvas Setup
     ------------------------------------------------------------------------ */
  function getItemBox(item) {
    const trackRect = navTrack.getBoundingClientRect();
    const itemRect = item.getBoundingClientRect();
    const x = itemRect.left - trackRect.left;
    const y = itemRect.top - trackRect.top;
    const w = itemRect.width;
    const h = itemRect.height;
    return { x, y, w, h, cx: x + w * 0.5, cy: y + h * 0.5 };
  }

  function resizeCanvas() {
    const rect = navTrack.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvasCssW = Math.max(1, Math.round(rect.width + PAD_X * 2));
    canvasCssH = Math.max(1, Math.round(rect.height + PAD_Y * 2));

    canvas.width = Math.round(canvasCssW * dpr);
    canvas.height = Math.round(canvasCssH * dpr);
    rimCanvas.width = canvas.width;
    rimCanvas.height = canvas.height;

    fieldCols = Math.ceil(canvasCssW / GRID_STEP);
    fieldRows = Math.ceil(canvasCssH / GRID_STEP);
    const needed = (fieldCols + 1) * (fieldRows + 1);
    if (fieldBuf.length < needed) {
      fieldBuf = new Float32Array(needed);
    }
  }

  function updateFallbackPill(box) {
    fallbackPill.style.width = `${box.w}px`;
    fallbackPill.style.transform = `translate3d(${box.x}px, 0, 0)`;
  }

  /* ------------------------------------------------------------------------
     Fluent Liquid Mercury Physics State
     - Reservoir pill + 3 thick coupled pour lobes (shoulder, body, head)
       for hover welling/pouring out of ANY side of the pill
     - Source remnant + 2 thick traveling wave lobes for click pouring
     - All shapes fused in ONE continuous Signed Distance Field (smin)
     ------------------------------------------------------------------------ */
  const sim = {
    rafId: null,
    lastTime: 0,
    elapsed: 0,

    target: { x: 0, y: 4, w: 96, h: 54, cx: 48, cy: 31 },

    // Arriving / resting reservoir pill
    pill: {
      cx: 48,
      cy: 31,
      w: 96,
      h: 54,
      scale: 1,
      vScale: 0,
      targetScale: 1,
    },

    // Draining old pill when pouring to a newly clicked item
    source: {
      cx: 48,
      cy: 31,
      w: 96,
      h: 54,
      scale: 0,
      vx: 0,
    },

    // Elastic jelly wobble oscillator (slow, heavy, bouncy)
    jelly: {
      x: 0,
      vx: 0,
      y: 0,
      vy: 0,
    },

    // Hover state
    hoverActive: false,
    mouseX: 0,
    mouseY: 0,

    // 3 thick connected mercury lobes pouring smoothly out of the pill toward cursor
    pour: [
      { x: 48, y: 31, vx: 0, vy: 0, r: 0 }, // shoulder (swells out of pill wall)
      { x: 48, y: 31, vx: 0, vy: 0, r: 0 }, // body (thick mercury bridge)
      { x: 48, y: 31, vx: 0, vy: 0, r: 0 }, // head (rounded bulbous leading dome)
    ],

    // 2 thick wave lobes carrying liquid across on click
    wave: [
      { x: 48, y: 31, vx: 0, vy: 0, r: 0, active: false },
      { x: 48, y: 31, vx: 0, vy: 0, r: 0, active: false },
    ],
  };

  function startLoop() {
    if (reducedMotionQuery.matches) return;
    if (!sim.rafId) {
      sim.lastTime = performance.now();
      sim.rafId = requestAnimationFrame(tick);
    }
  }

  function snapToItem(item) {
    if (!item) return;
    resizeCanvas();
    const box = getItemBox(item);
    sim.target = { ...box };

    sim.pill.cx = box.cx;
    sim.pill.cy = box.cy;
    sim.pill.w = box.w;
    sim.pill.h = box.h;
    sim.pill.scale = 1;
    sim.pill.vScale = 0;
    sim.pill.targetScale = 1;

    sim.source.scale = 0;
    sim.jelly.x = 0;
    sim.jelly.vx = 0;
    sim.jelly.y = 0;
    sim.jelly.vy = 0;

    sim.pour.forEach((p) => {
      p.x = box.cx;
      p.y = box.cy;
      p.vx = 0;
      p.vy = 0;
      p.r = 0;
    });

    sim.wave.forEach((w) => {
      w.x = box.cx;
      w.y = box.cy;
      w.vx = 0;
      w.vy = 0;
      w.r = 0;
      w.active = false;
    });

    updateFallbackPill(box);
    renderFrame();
  }

  /* ------------------------------------------------------------------------
     Click Pour: Liquid drains from old pill, pours as a thick continuous wave
     into the clicked item, merges with hover liquid, and wobbles to rest.
     ------------------------------------------------------------------------ */
  function startClickPour(fromItem, toItem) {
    const fromBox = getItemBox(fromItem);
    const toBox = getItemBox(toItem);

    sim.target = { ...toBox };
    updateFallbackPill(toBox);

    if (reducedMotionQuery.matches) {
      snapToItem(toItem);
      return;
    }

    // Same-item click (e.g. toggling More): fluent in-place liquid pulse
    if (fromItem === toItem) {
      sim.jelly.vx += 1.6;
      sim.jelly.vy -= 0.9;
      startLoop();
      return;
    }

    // 1. Old pill becomes the draining source reservoir
    sim.source.cx = fromBox.cx;
    sim.source.cy = fromBox.cy;
    sim.source.w = fromBox.w;
    sim.source.h = fromBox.h;
    sim.source.scale = 1;
    sim.source.vx = Math.sign(toBox.cx - fromBox.cx) * 90;

    // 2. New pill starts small and swells smoothly as the wave pours in
    sim.pill.cx = toBox.cx;
    sim.pill.cy = toBox.cy;
    sim.pill.w = toBox.w;
    sim.pill.h = toBox.h;
    sim.pill.scale = 0.22;
    sim.pill.vScale = 0;
    sim.pill.targetScale = 1;

    // 3. Launch 2 thick mercury wave lobes from old pill toward new item
    const dir = Math.sign(toBox.cx - fromBox.cx) || 1;
    const baseR = Math.min(fromBox.h * 0.48, 25);

    sim.wave[0] = {
      x: fromBox.cx + dir * (fromBox.w * 0.22),
      y: fromBox.cy,
      vx: dir * 185,
      vy: -14,
      r: baseR * 0.98,
      active: true,
    };
    sim.wave[1] = {
      x: fromBox.cx - dir * (fromBox.w * 0.12),
      y: fromBox.cy,
      vx: dir * 105,
      vy: 10,
      r: baseR * 1.04,
      active: true,
    };

    // 4. Kick soft elastic jelly wobble for the settling finish
    sim.jelly.vx += 2.3;
    sim.jelly.vy -= 1.2;

    startLoop();
  }

  /* ------------------------------------------------------------------------
     60fps Viscous Liquid Mercury Simulation Tick
     ------------------------------------------------------------------------ */
  function tick(now) {
    const dt = Math.min((now - sim.lastTime) / 1000, 0.032);
    sim.lastTime = now;
    sim.elapsed += dt;

    const target = sim.target;

    // 1. Drain old source pill smoothly into the wave
    if (sim.source.scale > 0.005) {
      sim.source.scale += (0 - sim.source.scale) * Math.min(1, dt * 7.2);
      sim.source.cx += sim.source.vx * dt;
      sim.source.vx *= Math.exp(-5.5 * dt);
      if (sim.source.scale < 0.015) sim.source.scale = 0;
    }

    // 2. Traveling click wave lobes (slow, heavy, connected mercury flow)
    let waveActive = false;
    const waveConfigs = [
      { stiff: 105, damp: 9.2, offsetX: 0.14, phase: 0 },
      { stiff: 78, damp: 8.6, offsetX: -0.1, phase: 2.1 },
    ];
    const travelDir = Math.sign(target.cx - sim.source.cx) || 1;

    sim.wave.forEach((w, idx) => {
      if (!w.active) return;
      const cfg = waveConfigs[idx];
      const destX = target.cx + travelDir * target.w * cfg.offsetX;
      const destY = target.cy;

      const ax = (destX - w.x) * cfg.stiff;
      const ay = (destY - w.y) * cfg.stiff;
      w.vx = (w.vx + ax * dt) * Math.exp(-cfg.damp * dt);
      w.vy = (w.vy + ay * dt) * Math.exp(-cfg.damp * dt);
      w.x += w.vx * dt;
      w.y += w.vy * dt;

      const dist = Math.hypot(target.cx - w.x, target.cy - w.y);
      if (dist < target.w * 0.45) {
        w.r += (0 - w.r) * Math.min(1, dt * 7.5);
      }

      if (dist < 10 && w.r < 1.2) {
        w.r = 0;
        w.active = false;
      } else {
        waveActive = true;
      }
    });

    // 3. Arriving / resting pill spring
    const pillStiff = 96;
    const pillDamp = 9.5;
    sim.pill.vScale =
      (sim.pill.vScale + (sim.pill.targetScale - sim.pill.scale) * pillStiff * dt) *
      Math.exp(-pillDamp * dt);
    sim.pill.scale += sim.pill.vScale * dt;

    // 4. Slow, heavy, bouncy jelly wobble
    const jellyStiff = 110;
    const jellyDamp = 5.2;
    sim.jelly.vx = (sim.jelly.vx - sim.jelly.x * jellyStiff * dt) * Math.exp(-jellyDamp * dt);
    sim.jelly.vy = (sim.jelly.vy - sim.jelly.y * jellyStiff * dt) * Math.exp(-jellyDamp * dt);
    sim.jelly.x += sim.jelly.vx * dt;
    sim.jelly.y += sim.jelly.vy * dt;

    // 5. Hover pour lobes: well up from inside the pill & flow toward cursor from ANY side
    let maxPourDist = 0;
    let maxPourR = 0;

    // Compute clamped magnetic pull vector from reservoir pill center toward cursor
    let pullDx = 0;
    let pullDy = 0;
    let pullStrength = 0;

    if (sim.hoverActive) {
      const rawDx = sim.mouseX - sim.pill.cx;
      const rawDy = sim.mouseY - sim.pill.cy;
      const maxReachX = Math.max(target.w * 0.92, 86);
      const maxReachY = 22;

      pullDx = (rawDx / (1 + Math.abs(rawDx) / (maxReachX * 1.45))) * 0.94;
      pullDy = (rawDy / (1 + Math.abs(rawDy) / (maxReachY * 1.35))) * 0.88;
      pullDx = Math.max(-maxReachX, Math.min(maxReachX, pullDx));
      pullDy = Math.max(-maxReachY, Math.min(maxReachY, pullDy));

      const dist = Math.hypot(pullDx, pullDy);
      pullStrength = Math.max(0, Math.min(1, (dist - 4) / 36));
    }

    const baseLobeR = Math.min(target.h * 0.44, 23);
    const pourConfigs = [
      // Shoulder: stays close to pill wall so liquid visibly swells out of the pill
      { frac: 0.34, rScale: 0.96, stiff: 54, damp: 8.6, wobbleAmp: 1.4, phase: 0.0 },
      // Body: thick fat rounded bridge maintaining strong surface tension
      { frac: 0.68, rScale: 0.86, stiff: 44, damp: 8.1, wobbleAmp: 2.0, phase: 1.7 },
      // Head: smooth bulbous leading dome gliding toward cursor
      { frac: 1.0, rScale: 0.78, stiff: 36, damp: 7.5, wobbleAmp: 2.5, phase: 3.3 },
    ];

    sim.pour.forEach((p, idx) => {
      const cfg = pourConfigs[idx];
      const breatheX = sim.hoverActive
        ? Math.cos(sim.elapsed * 2.5 + cfg.phase) * cfg.wobbleAmp * pullStrength
        : 0;
      const breatheY = sim.hoverActive
        ? Math.sin(sim.elapsed * 2.1 + cfg.phase) * cfg.wobbleAmp * pullStrength
        : 0;

      const destX = sim.hoverActive ? sim.pill.cx + pullDx * cfg.frac + breatheX : sim.pill.cx;
      const destY = sim.hoverActive ? sim.pill.cy + pullDy * cfg.frac + breatheY : sim.pill.cy;
      const targetR = sim.hoverActive ? baseLobeR * cfg.rScale * (0.45 + 0.55 * pullStrength) : 0;

      const stiff = sim.hoverActive ? cfg.stiff : 56;
      const damp = sim.hoverActive ? cfg.damp : 7.8;

      p.vx = (p.vx + (destX - p.x) * stiff * dt) * Math.exp(-damp * dt);
      p.vy = (p.vy + (destY - p.y) * stiff * dt) * Math.exp(-damp * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Keep radius smoothly coupled to distance so nothing ever pops or vanishes suddenly
      const rate = targetR > p.r ? 6.5 : 5.8;
      p.r += (targetR - p.r) * Math.min(1, dt * rate);
      if (!sim.hoverActive && p.r < 0.35) p.r = 0;

      const dFromCenter = Math.hypot(p.x - sim.pill.cx, p.y - sim.pill.cy);
      if (dFromCenter > maxPourDist) maxPourDist = dFromCenter;
      if (p.r > maxPourR) maxPourR = p.r;
    });

    renderFrame();

    // Sleep cleanly once every part has smoothly settled back to rest
    const settled =
      !sim.hoverActive &&
      !waveActive &&
      sim.source.scale === 0 &&
      maxPourR === 0 &&
      maxPourDist < 0.6 &&
      Math.abs(sim.pill.scale - 1) < 0.003 &&
      Math.abs(sim.pill.vScale) < 0.02 &&
      Math.abs(sim.jelly.x) < 0.002 &&
      Math.abs(sim.jelly.vx) < 0.01 &&
      Math.abs(sim.jelly.y) < 0.002 &&
      Math.abs(sim.jelly.vy) < 0.01;

    if (settled) {
      sim.pill.scale = 1;
      sim.pill.vScale = 0;
      sim.jelly.x = 0;
      sim.jelly.y = 0;
      renderFrame();
      sim.rafId = null;
    } else {
      sim.rafId = requestAnimationFrame(tick);
    }
  }

  /* ------------------------------------------------------------------------
     Smooth-Minimum SDF & Fast Marching Squares Vector Contour Builder
     ------------------------------------------------------------------------ */
  function smin(a, b, k) {
    const h = Math.max(k - Math.abs(a - b), 0.0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  }

  function sdCapsule(px, py, cx, cy, w, h) {
    const r = Math.min(w, h) * 0.5;
    const halfSeg = Math.max(0, w * 0.5 - r);
    const dx = Math.abs(px - cx) - halfSeg;
    const qx = dx > 0 ? dx : 0;
    const dy = py - cy;
    return Math.hypot(qx, dy) - r;
  }

  function addRoundedRectPath(path, x, y, w, h) {
    const r = Math.min(w, h) * 0.5;
    if (typeof path.roundRect === "function") {
      path.roundRect(x, y, w, h, r);
      return;
    }
    path.moveTo(x + r, y);
    path.lineTo(x + w - r, y);
    path.arcTo(x + w, y, x + w, y + r, r);
    path.lineTo(x + w, y + h - r);
    path.arcTo(x + w, y + h, x + w - r, y + h, r);
    path.lineTo(x + r, y + h);
    path.arcTo(x, y + h, x, y + h - r, r);
    path.lineTo(x, y + r);
    path.arcTo(x, y, x + r, y, r);
    path.closePath();
  }

  function buildLiquidContour() {
    // Collect active primitives in Canvas CSS coordinates
    const scaleX = Math.max(0.15, sim.pill.scale * (1 + sim.jelly.x * 0.1));
    const scaleY = Math.max(0.15, sim.pill.scale * (1 - sim.jelly.x * 0.075 + sim.jelly.y * 0.075));

    const mainCap = {
      cx: sim.pill.cx + PAD_X,
      cy: sim.pill.cy + PAD_Y,
      w: sim.pill.w * scaleX,
      h: sim.pill.h * scaleY,
    };

    const srcCap =
      sim.source.scale > 0.015
        ? {
            cx: sim.source.cx + PAD_X,
            cy: sim.source.cy + PAD_Y,
            w: sim.source.w * sim.source.scale,
            h: sim.source.h * Math.pow(sim.source.scale, 0.72),
          }
        : null;

    const blobs = [];
    for (let i = 0; i < sim.pour.length; i++) {
      const p = sim.pour[i];
      if (p.r > 0.6) {
        blobs.push({ x: p.x + PAD_X, y: p.y + PAD_Y, r: p.r });
      }
    }
    for (let i = 0; i < sim.wave.length; i++) {
      const w = sim.wave[i];
      if (w.active && w.r > 0.6) {
        blobs.push({ x: w.x + PAD_X, y: w.y + PAD_Y, r: w.r });
      }
    }

    // Fast path at complete rest: exact mathematically perfect rounded pill
    if (!srcCap && blobs.length === 0) {
      const path = new Path2D();
      const left = mainCap.cx - mainCap.w * 0.5;
      const top = mainCap.cy - mainCap.h * 0.5;
      addRoundedRectPath(path, left, top, mainCap.w, mainCap.h);
      return {
        path,
        bounds: {
          minX: left,
          minY: top,
          maxX: left + mainCap.w,
          maxY: top + mainCap.h,
        },
        highlightX: left + mainCap.w * 0.16,
        highlightY: top + mainCap.h * 0.24,
      };
    }

    // Tight bounding box around all active shapes so Marching Squares stays ultra-fast
    const kSmooth = 21; // Strong mercury surface tension (keeps bridges fat & rounded)
    const margin = kSmooth + 8;

    let minX = mainCap.cx - mainCap.w * 0.5 - margin;
    let maxX = mainCap.cx + mainCap.w * 0.5 + margin;
    let minY = mainCap.cy - mainCap.h * 0.5 - margin;
    let maxY = mainCap.cy + mainCap.h * 0.5 + margin;

    if (srcCap) {
      minX = Math.min(minX, srcCap.cx - srcCap.w * 0.5 - margin);
      maxX = Math.max(maxX, srcCap.cx + srcCap.w * 0.5 + margin);
      minY = Math.min(minY, srcCap.cy - srcCap.h * 0.5 - margin);
      maxY = Math.max(maxY, srcCap.cy + srcCap.h * 0.5 + margin);
    }

    for (let i = 0; i < blobs.length; i++) {
      const b = blobs[i];
      minX = Math.min(minX, b.x - b.r - margin);
      maxX = Math.max(maxX, b.x + b.r + margin);
      minY = Math.min(minY, b.y - b.r - margin);
      maxY = Math.max(maxY, b.y + b.r + margin);
    }

    const iMin = Math.max(0, Math.floor(minX / GRID_STEP));
    const iMax = Math.min(fieldCols, Math.ceil(maxX / GRID_STEP));
    const jMin = Math.max(0, Math.floor(minY / GRID_STEP));
    const jMax = Math.min(fieldRows, Math.ceil(maxY / GRID_STEP));
    const stride = fieldCols + 1;

    // Evaluate unified smooth-minimum SDF over the tight bounding grid
    for (let j = jMin; j <= jMax; j++) {
      const py = j * GRID_STEP;
      const rowOffset = j * stride;
      const onBorderY = j === jMin || j === jMax;

      for (let i = iMin; i <= iMax; i++) {
        if (onBorderY || i === iMin || i === iMax) {
          fieldBuf[rowOffset + i] = 4; // Guarantee closed contour loops
          continue;
        }
        const px = i * GRID_STEP;
        let d = sdCapsule(px, py, mainCap.cx, mainCap.cy, mainCap.w, mainCap.h);

        if (srcCap) {
          const ds = sdCapsule(px, py, srcCap.cx, srcCap.cy, srcCap.w, srcCap.h);
          d = smin(d, ds, kSmooth);
        }

        for (let bIdx = 0; bIdx < blobs.length; bIdx++) {
          const b = blobs[bIdx];
          const db = Math.hypot(px - b.x, py - b.y) - b.r;
          d = smin(d, db, kSmooth);
        }

        fieldBuf[rowOffset + i] = d;
      }
    }

    // Marching Squares directed edge extraction (O(N) head-to-tail chaining)
    const nextEdge = new Map();

    function addSegment(i, j, eStart, eEnd, v0, v1, v2, v3) {
      const x = i * GRID_STEP;
      const y = j * GRID_STEP;

      let startKey;
      let sx;
      let sy;
      if (eStart === 0) {
        startKey = (j * stride + i) * 2;
        const t = Math.max(0.001, Math.min(0.999, v0 / (v0 - v1)));
        sx = x + t * GRID_STEP;
        sy = y;
      } else if (eStart === 1) {
        startKey = (j * stride + i + 1) * 2 + 1;
        const t = Math.max(0.001, Math.min(0.999, v1 / (v1 - v2)));
        sx = x + GRID_STEP;
        sy = y + t * GRID_STEP;
      } else if (eStart === 2) {
        startKey = ((j + 1) * stride + i) * 2;
        const t = Math.max(0.001, Math.min(0.999, v3 / (v3 - v2)));
        sx = x + t * GRID_STEP;
        sy = y + GRID_STEP;
      } else {
        startKey = (j * stride + i) * 2 + 1;
        const t = Math.max(0.001, Math.min(0.999, v0 / (v0 - v3)));
        sx = x;
        sy = y + t * GRID_STEP;
      }

      let endKey;
      if (eEnd === 0) {
        endKey = (j * stride + i) * 2;
      } else if (eEnd === 1) {
        endKey = (j * stride + i + 1) * 2 + 1;
      } else if (eEnd === 2) {
        endKey = ((j + 1) * stride + i) * 2;
      } else {
        endKey = (j * stride + i) * 2 + 1;
      }

      nextEdge.set(startKey, { endKey, x: sx, y: sy });
    }

    for (let j = jMin; j < jMax; j++) {
      const r0 = j * stride;
      const r1 = (j + 1) * stride;
      for (let i = iMin; i < iMax; i++) {
        const v0 = fieldBuf[r0 + i];
        const v1 = fieldBuf[r0 + i + 1];
        const v2 = fieldBuf[r1 + i + 1];
        const v3 = fieldBuf[r1 + i];

        const mask =
          (v0 < 0 ? 1 : 0) |
          (v1 < 0 ? 2 : 0) |
          (v2 < 0 ? 4 : 0) |
          (v3 < 0 ? 8 : 0);

        if (mask === 0 || mask === 15) continue;

        switch (mask) {
          case 1:
            addSegment(i, j, 3, 0, v0, v1, v2, v3);
            break;
          case 2:
            addSegment(i, j, 0, 1, v0, v1, v2, v3);
            break;
          case 3:
            addSegment(i, j, 3, 1, v0, v1, v2, v3);
            break;
          case 4:
            addSegment(i, j, 1, 2, v0, v1, v2, v3);
            break;
          case 5:
            addSegment(i, j, 3, 0, v0, v1, v2, v3);
            addSegment(i, j, 1, 2, v0, v1, v2, v3);
            break;
          case 6:
            addSegment(i, j, 0, 2, v0, v1, v2, v3);
            break;
          case 7:
            addSegment(i, j, 3, 2, v0, v1, v2, v3);
            break;
          case 8:
            addSegment(i, j, 2, 3, v0, v1, v2, v3);
            break;
          case 9:
            addSegment(i, j, 2, 0, v0, v1, v2, v3);
            break;
          case 10:
            addSegment(i, j, 0, 1, v0, v1, v2, v3);
            addSegment(i, j, 2, 3, v0, v1, v2, v3);
            break;
          case 11:
            addSegment(i, j, 2, 1, v0, v1, v2, v3);
            break;
          case 12:
            addSegment(i, j, 1, 3, v0, v1, v2, v3);
            break;
          case 13:
            addSegment(i, j, 1, 0, v0, v1, v2, v3);
            break;
          case 14:
            addSegment(i, j, 0, 3, v0, v1, v2, v3);
            break;
        }
      }
    }

    // Chain segments into closed smooth quadratic B-spline curves
    const path = new Path2D();
    const visited = new Set();

    let bMinX = Infinity;
    let bMaxX = -Infinity;
    let bMinY = Infinity;
    let bMaxY = -Infinity;

    for (const startKey of nextEdge.keys()) {
      if (visited.has(startKey)) continue;

      const pts = [];
      let curr = startKey;
      while (curr !== undefined && !visited.has(curr)) {
        visited.add(curr);
        const seg = nextEdge.get(curr);
        if (!seg) break;
        pts.push(seg);
        if (seg.x < bMinX) bMinX = seg.x;
        if (seg.x > bMaxX) bMaxX = seg.x;
        if (seg.y < bMinY) bMinY = seg.y;
        if (seg.y > bMaxY) bMaxY = seg.y;
        curr = seg.endKey;
      }

      const n = pts.length;
      if (n < 3) continue;

      const firstMidX = (pts[n - 1].x + pts[0].x) * 0.5;
      const firstMidY = (pts[n - 1].y + pts[0].y) * 0.5;
      path.moveTo(firstMidX, firstMidY);

      for (let k = 0; k < n; k++) {
        const pCurr = pts[k];
        const pNext = pts[(k + 1) % n];
        const midX = (pCurr.x + pNext.x) * 0.5;
        const midY = (pCurr.y + pNext.y) * 0.5;
        path.quadraticCurveTo(pCurr.x, pCurr.y, midX, midY);
      }
      path.closePath();
    }

    if (!Number.isFinite(bMinX)) {
      bMinX = mainCap.cx - mainCap.w * 0.5;
      bMaxX = mainCap.cx + mainCap.w * 0.5;
      bMinY = mainCap.cy - mainCap.h * 0.5;
      bMaxY = mainCap.cy + mainCap.h * 0.5;
    }

    return {
      path,
      bounds: { minX: bMinX, minY: bMinY, maxX: bMaxX, maxY: bMaxY },
      highlightX: bMinX + (bMaxX - bMinX) * 0.16,
      highlightY: bMinY + (bMaxY - bMinY) * 0.24,
    };
  }

  /* ------------------------------------------------------------------------
     Render Deep Jet-Black Glossy Liquid Mercury onto Native-DPR 2D Canvas
     - ZERO strokes, ZERO outlines, ZERO drop shadows, ZERO pixelation
     - Highlights deform & move seamlessly with the entire liquid contour
     ------------------------------------------------------------------------ */
  function renderFrame() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvasCssW, canvasCssH);

    const { path, bounds, highlightX, highlightY } = buildLiquidContour();
    const bw = Math.max(1, bounds.maxX - bounds.minX);
    const bh = Math.max(1, bounds.maxY - bounds.minY);

    // 1. Deep jet-black base body (exact Reference Image 2 darkness)
    const baseGrad = ctx.createLinearGradient(0, bounds.minY, 0, bounds.maxY);
    baseGrad.addColorStop(0.0, "#121317");
    baseGrad.addColorStop(0.22, "#040406");
    baseGrad.addColorStop(0.75, "#010102");
    baseGrad.addColorStop(1.0, "#0a0a0d");

    ctx.fillStyle = baseGrad;
    ctx.fill(path);

    // 2. Clip strictly inside the liquid silhouette so NO outer shadow/halo/stroke can exist
    ctx.save();
    ctx.clip(path);

    // 2a. Subtle charcoal-grey upper-middle dome volume (moves with liquid)
    const domeCx = bounds.minX + bw * 0.5;
    const domeCy = bounds.minY + bh * 0.22;
    const domeRad = Math.max(bw * 0.52, bh * 0.78);
    const domeGrad = ctx.createRadialGradient(domeCx, domeCy, 2, domeCx, domeCy, domeRad);
    domeGrad.addColorStop(0.0, "rgba(86, 90, 102, 0.34)");
    domeGrad.addColorStop(0.45, "rgba(22, 23, 28, 0.18)");
    domeGrad.addColorStop(1.0, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = domeGrad;
    ctx.fillRect(bounds.minX - 2, bounds.minY - 2, bw + 4, bh + 4);

    // 2b. Razor-sharp bright white top rim (curving around entire liquid top & ends)
    rimCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rimCtx.clearRect(0, 0, canvasCssW, canvasCssH);
    rimCtx.globalCompositeOperation = "source-over";

    const topRimGrad = rimCtx.createLinearGradient(bounds.minX, bounds.minY, bounds.maxX, bounds.minY + bh * 0.55);
    topRimGrad.addColorStop(0.0, "rgba(255, 255, 255, 0.98)");
    topRimGrad.addColorStop(0.24, "rgba(255, 255, 255, 0.92)");
    topRimGrad.addColorStop(0.62, "rgba(255, 255, 255, 0.76)");
    topRimGrad.addColorStop(1.0, "rgba(255, 255, 255, 0.45)");
    rimCtx.fillStyle = topRimGrad;
    rimCtx.fill(path);

    rimCtx.globalCompositeOperation = "destination-out";
    rimCtx.save();
    rimCtx.translate(0.25, 1.45);
    rimCtx.fillStyle = "#000";
    rimCtx.fill(path);
    rimCtx.restore();

    ctx.drawImage(rimCanvas, 0, 0, canvasCssW, canvasCssH);

    // 2c. Softer glossy top sheen band just below the white rim (follows liquid shape)
    rimCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rimCtx.clearRect(0, 0, canvasCssW, canvasCssH);
    rimCtx.globalCompositeOperation = "source-over";

    const sheenGrad = rimCtx.createLinearGradient(0, bounds.minY, 0, bounds.minY + bh * 0.48);
    sheenGrad.addColorStop(0.0, "rgba(255, 255, 255, 0.28)");
    sheenGrad.addColorStop(0.55, "rgba(255, 255, 255, 0.08)");
    sheenGrad.addColorStop(1.0, "rgba(255, 255, 255, 0)");
    rimCtx.fillStyle = sheenGrad;
    rimCtx.fill(path);

    rimCtx.globalCompositeOperation = "destination-out";
    rimCtx.save();
    rimCtx.translate(0.4, 5.2);
    rimCtx.fillStyle = "#000";
    rimCtx.fill(path);
    rimCtx.restore();

    ctx.drawImage(rimCanvas, 0, 0, canvasCssW, canvasCssH);

    // 2d. Fine pale inner bottom reflection arc
    rimCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rimCtx.clearRect(0, 0, canvasCssW, canvasCssH);
    rimCtx.globalCompositeOperation = "source-over";

    const botRimGrad = rimCtx.createLinearGradient(bounds.minX, 0, bounds.maxX, 0);
    botRimGrad.addColorStop(0.0, "rgba(255, 255, 255, 0.04)");
    botRimGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.24)");
    botRimGrad.addColorStop(1.0, "rgba(255, 255, 255, 0.04)");
    rimCtx.fillStyle = botRimGrad;
    rimCtx.fill(path);

    rimCtx.globalCompositeOperation = "destination-out";
    rimCtx.save();
    rimCtx.translate(0, -1.25);
    rimCtx.fillStyle = "#000";
    rimCtx.fill(path);
    rimCtx.restore();

    ctx.drawImage(rimCanvas, 0, 0, canvasCssW, canvasCssH);

    // 2e. Bright upper-left specular catchlight (matching Reference Image 2)
    const specR = Math.min(20, bh * 0.34);
    const specGrad = ctx.createRadialGradient(
      highlightX,
      highlightY,
      0.5,
      highlightX,
      highlightY,
      specR
    );
    specGrad.addColorStop(0.0, "rgba(255, 255, 255, 0.88)");
    specGrad.addColorStop(0.32, "rgba(255, 255, 255, 0.28)");
    specGrad.addColorStop(1.0, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = specGrad;
    ctx.beginPath();
    ctx.arc(highlightX, highlightY, specR, 0, Math.PI * 2);
    ctx.fill();

    // 2f. Moving liquid specular glint on the poured mercury head when stretching
    const head = sim.pour[2];
    if (head.r > 5) {
      const hx = head.x + PAD_X - head.r * 0.26;
      const hy = head.y + PAD_Y - head.r * 0.34;
      const hr = head.r * 0.62;
      const headSpec = ctx.createRadialGradient(hx, hy, 0.5, hx, hy, hr);
      headSpec.addColorStop(0.0, "rgba(255, 255, 255, 0.52)");
      headSpec.addColorStop(0.45, "rgba(255, 255, 255, 0.14)");
      headSpec.addColorStop(1.0, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = headSpec;
      ctx.beginPath();
      ctx.arc(hx, hy, hr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     Mega Menu Open / Close & Pointer Triangle Alignment
     ------------------------------------------------------------------------ */
  function updatePointerPosition() {
    if (window.innerWidth <= 960 || !megaPointer) return;
    const menuRect = megaMenu.getBoundingClientRect();
    const moreRect = moreBtn.getBoundingClientRect();
    if (!menuRect.width || !moreRect.width) return;

    const moreCenter = moreRect.left + moreRect.width / 2;
    const pointerOffset = Math.max(
      36,
      Math.min(menuRect.width - 36, moreCenter - menuRect.left)
    );
    megaMenu.style.setProperty("--pointer-x", `${pointerOffset}px`);
  }

  function setMegaMenuOpen(open) {
    isMegaOpen = open;
    megaMenu.classList.toggle("is-open", open);
    megaBackdrop.classList.toggle("is-open", open);
    megaMenu.setAttribute("aria-hidden", String(!open));
    moreBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      requestAnimationFrame(updatePointerPosition);
    }
  }

  function updateSelectedClasses() {
    navItems.forEach((item) => {
      const active = item.dataset.nav === selectedNav;
      item.classList.toggle("is-selected", active);
      item.setAttribute("aria-selected", String(active));
    });
  }

  function selectNavItem(navKey) {
    const prevItem = navItems.find((el) => el.dataset.nav === selectedNav);
    const targetItem = navItems.find((el) => el.dataset.nav === navKey);
    if (!targetItem) return;

    if (navKey === "more") {
      if (selectedNav === "more") {
        setMegaMenuOpen(!isMegaOpen);
        startClickPour(prevItem, targetItem);
      } else {
        selectedNav = "more";
        updateSelectedClasses();
        startClickPour(prevItem, targetItem);
        setMegaMenuOpen(true);
      }
      return;
    }

    selectedNav = navKey;
    updateSelectedClasses();
    startClickPour(prevItem, targetItem);
    setMegaMenuOpen(false);
  }

  /* ------------------------------------------------------------------------
     Pointer, Keyboard & Resize Events
     ------------------------------------------------------------------------ */
  function handlePointerMove(event) {
    if (event.pointerType !== "mouse") return;
    if (!finePointerQuery.matches || reducedMotionQuery.matches) return;

    const trackRect = navTrack.getBoundingClientRect();
    sim.mouseX = event.clientX - trackRect.left;
    sim.mouseY = event.clientY - trackRect.top;

    if (!sim.hoverActive) {
      // Seed pour lobes cleanly inside the pill center so emergence is 100% seamless
      sim.pour.forEach((p) => {
        if (p.r < 1) {
          p.x = sim.pill.cx;
          p.y = sim.pill.cy;
          p.vx = 0;
          p.vy = 0;
        }
      });
    }

    sim.hoverActive = true;
    startLoop();
  }

  function handlePointerLeave(event) {
    if (event.pointerType !== "mouse") return;
    sim.hoverActive = false;
    // Gentle jelly recoil as the mercury flows back into the reservoir
    sim.jelly.vx += (sim.pill.cx - sim.pour[2].x) * 0.012;
    sim.jelly.vy += (sim.pill.cy - sim.pour[2].y) * 0.012;
    startLoop();
  }

  navTrack.addEventListener("pointerenter", handlePointerMove);
  navTrack.addEventListener("pointermove", handlePointerMove);
  navTrack.addEventListener("pointerleave", handlePointerLeave);

  navItems.forEach((item) => {
    item.addEventListener("click", () => {
      selectNavItem(item.dataset.nav);
    });
  });

  megaBackdrop.addEventListener("click", () => {
    setMegaMenuOpen(false);
  });

  document.addEventListener("click", (event) => {
    if (!isMegaOpen) return;
    const clickedInsideMenu = megaMenu.contains(event.target);
    const clickedInsideNav = navTrack.contains(event.target);
    if (!clickedInsideMenu && !clickedInsideNav) {
      setMegaMenuOpen(false);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isMegaOpen) {
      setMegaMenuOpen(false);
      moreBtn.focus();
    }
  });

  window.addEventListener("resize", () => {
    const currentItem = navItems.find((el) => el.dataset.nav === selectedNav);
    snapToItem(currentItem);
    updatePointerPosition();
  });

  /* ------------------------------------------------------------------------
     Initial Mount ("More" selected, Mega Menu open)
     ------------------------------------------------------------------------ */
  function init() {
    updateSelectedClasses();
    snapToItem(moreBtn);
    setMegaMenuOpen(true);
    updatePointerPosition();
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(init);
  } else {
    window.addEventListener("load", init);
  }
  init();
})();