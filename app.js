(() => {
  const navTrack = document.getElementById("navTrack");
  const navItems = Array.from(navTrack.querySelectorAll(".nav-item"));
  const liquidPill = document.getElementById("liquidPill");
  const dropEls = Array.from(document.querySelectorAll(".liquid-drop"));

  const megaMenu = document.getElementById("megaMenu");
  const megaBackdrop = document.getElementById("megaBackdrop");
  const megaPointer = document.getElementById("megaPointer");
  const moreBtn = document.getElementById("moreBtn");

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");

  // .liquid-drops container is inset -40px -28px around the track,
  // so drop coordinates (track space) need this offset.
  const DROP_OFF_X = 28;
  const DROP_OFF_Y = 40;

  let selectedNav = "more";
  let isMegaOpen = true;

  /* ------------------------------------------------------------------------
     Helper: Item Geometry (track coordinates)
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

  /* ------------------------------------------------------------------------
     Liquid State — one pill (the liquid itself) + 6 tiny droplets.
     No SVG goo filter anywhere: pure CSS gradients, so edges are perfectly
     smooth and anti-aliased at any DPI. No stroke on any shape.
     ------------------------------------------------------------------------ */
  const sim = {
    rafId: null,
    lastTime: 0,
    elapsed: 0,

    // Pill: spring toward target box, with jelly wobble on arrival
    pill: {
      x: 0, // left edge, track coords
      w: 96,
      vx: 0,
      targetX: 0,
      targetW: 96,
      scaleX: 1,
      scaleY: 1,
      wobble: 0,
      wobbleVel: 0,
      vertWobble: 0,
      vertWobbleVel: 0,
      settled: true,
    },

    // Hover droplets: 6 tiny beads orbiting + wobbling around the cursor.
    // Each spawns from the pill's top edge (seamless — same liquid, same
    // gradient, overlapping the pill) and shrinks back into it on leave.
    drops: {
      active: false,
      absorbing: false,
      mouseX: 0,
      mouseY: 0,
      items: dropEls.map((el, i) => ({
        el,
        // much smaller than the old single blob: 7–12px diameter
        size: [12, 9, 10, 7, 11, 8][i],
        orbitR: [24, 18, 26, 15, 21, 17][i],
        speed: [2.6, -2.1, 1.9, -3.1, 2.3, -1.7][i],
        phase: [0, 1.1, 2.4, 3.5, 4.6, 5.5][i],
        wobbleAmp: [4.5, 3.5, 5, 3, 4, 3.2][i],
        x: 0,
        y: 0,
        scale: 0,
        targetScale: 0,
      })),
    },
  };

  function ensureLoop() {
    if (reducedMotionQuery.matches) return;
    if (!sim.rafId) {
      sim.lastTime = performance.now();
      sim.rafId = requestAnimationFrame(tick);
    }
  }

  function renderPill() {
    const p = sim.pill;
    liquidPill.style.width = `${p.w.toFixed(2)}px`;
    liquidPill.style.transform =
      `translate3d(${p.x.toFixed(2)}px, 0, 0) ` +
      `scale(${p.scaleX.toFixed(3)}, ${p.scaleY.toFixed(3)})`;
  }

  function renderDrops() {
    for (const d of sim.drops.items) {
      const s = d.size * Math.max(0, d.scale);
      d.el.style.width = `${s.toFixed(2)}px`;
      d.el.style.height = `${s.toFixed(2)}px`;
      d.el.style.opacity = d.scale > 0.02 ? "1" : "0";
      d.el.style.transform = `translate3d(${(d.x + DROP_OFF_X - s / 2).toFixed(2)}px, ${(d.y + DROP_OFF_Y - s / 2).toFixed(2)}px, 0)`;
    }
  }

  function snapToSelected(item) {
    if (!item) return;
    const box = getItemBox(item);
    const p = sim.pill;
    p.x = box.x;
    p.w = box.w;
    p.targetX = box.x;
    p.targetW = box.w;
    p.vx = 0;
    p.scaleX = 1;
    p.scaleY = 1;
    p.wobble = 0;
    p.wobbleVel = 0;
    p.vertWobble = 0;
    p.vertWobbleVel = 0;
    p.settled = true;
    for (const d of sim.drops.items) {
      d.scale = 0;
      d.targetScale = 0;
    }
    renderPill();
    renderDrops();
  }

  /* ------------------------------------------------------------------------
     Click: pill drains, stretches toward the target, wobbles into place.
     The pill itself travels — it never hides behind anything, and the
     droplets converge into it, so the whole move reads as one liquid.
     ------------------------------------------------------------------------ */
  function triggerClickLiquid(fromItem, toItem) {
    const fromBox = getItemBox(fromItem);
    const toBox = getItemBox(toItem);
    const p = sim.pill;
    p.targetX = toBox.x;
    p.targetW = toBox.w;

    if (reducedMotionQuery.matches) {
      snapToSelected(toItem);
      return;
    }

    // Same-item click (e.g. toggling "More"): subtle in-place wobble
    if (fromItem === toItem) {
      p.wobbleVel += 2.4;
      p.vertWobbleVel -= 1.4;
      p.settled = false;
      ensureLoop();
      return;
    }

    const dir = Math.sign(toBox.cx - fromBox.cx) || 1;
    // Launch: squash + stretch toward the target, then spring across
    p.vx = dir * Math.min(1400, 420 + Math.abs(toBox.cx - fromBox.cx) * 3.2);
    p.scaleX = 1.28;
    p.scaleY = 0.82;
    p.wobbleVel = 3.4;
    p.vertWobbleVel = -1.8;
    p.settled = false;

    // Droplets (if any are out) converge into the arriving pill
    if (sim.drops.active || sim.drops.items.some((d) => d.scale > 0.02)) {
      sim.drops.active = false;
      sim.drops.absorbing = true;
      sim.drops.mouseX = toBox.cx;
      sim.drops.mouseY = toBox.cy;
      for (const d of sim.drops.items) d.targetScale = 0;
    }

    ensureLoop();
  }

  /* ------------------------------------------------------------------------
     Hover: 6 tiny droplets emerge from the pill's top edge and swarm
     around the cursor, each orbiting + wobbling on its own path.
     ------------------------------------------------------------------------ */
  function updateHoverTarget(item, clientX, clientY) {
    if (!finePointerQuery.matches || reducedMotionQuery.matches) return;

    const trackRect = navTrack.getBoundingClientRect();
    const mx = clientX - trackRect.left;
    const my = clientY - trackRect.top;
    const clampedX = Math.max(6, Math.min(trackRect.width - 6, mx));
    const clampedY = Math.max(-16, Math.min(trackRect.height + 16, my));

    const wasInactive = !sim.drops.active;
    sim.drops.active = true;
    sim.drops.absorbing = false;
    sim.drops.mouseX = clampedX;
    sim.drops.mouseY = clampedY;

    if (wasInactive) {
      // Spawn each droplet ON the pill's top edge, nearest the cursor,
      // so the liquid visibly grows out of the pill itself — seamless,
      // never from behind it.
      const p = sim.pill;
      const pillTop = 4;
      const edgeX = Math.max(p.x + 6, Math.min(p.x + p.w - 6, clampedX));
      sim.drops.items.forEach((d, i) => {
        d.x = edgeX + (i - 2.5) * 3;
        d.y = pillTop + 2 + (i % 2) * 3;
        d.scale = 0;
        d.targetScale = 1;
      });
    } else {
      for (const d of sim.drops.items) d.targetScale = 1;
    }

    ensureLoop();
  }

  function releaseHoverLiquid() {
    if (!sim.drops.active && !sim.drops.items.some((d) => d.scale > 0.02)) return;
    sim.drops.active = false;
    sim.drops.absorbing = true;
    for (const d of sim.drops.items) d.targetScale = 0;
    ensureLoop();
  }

  /* ------------------------------------------------------------------------
     60fps Physics Tick
     ------------------------------------------------------------------------ */
  function tick(now) {
    const dt = Math.min((now - sim.lastTime) / 1000, 0.032);
    sim.lastTime = now;
    sim.elapsed += dt;
    const t = sim.elapsed;
    const p = sim.pill;

    // 1. Pill spring toward target (stiff spring, light damping = jelly)
    const springK = 170;
    const damp = 13.5;
    const ax = (p.targetX - p.x) * springK;
    p.vx = (p.vx + ax * dt) * Math.exp(-damp * dt);
    p.x += p.vx * dt;
    // Width eases to target width
    p.w += (p.targetW - p.w) * Math.min(1, dt * 14);

    // Stretch with velocity, then relax back to 1
    const speedStretch = Math.min(0.22, Math.abs(p.vx) * 0.00016);
    const targetScaleX = 1 + speedStretch;
    const targetScaleY = 1 - speedStretch * 0.55;
    p.scaleX += (targetScaleX - p.scaleX) * Math.min(1, dt * 12);
    p.scaleY += (targetScaleY - p.scaleY) * Math.min(1, dt * 12);

    // 2. Damped jelly wobble on arrival
    p.wobbleVel = (p.wobbleVel - p.wobble * 210 * dt) * Math.exp(-8.4 * dt);
    p.wobble += p.wobbleVel * dt;
    p.vertWobbleVel = (p.vertWobbleVel - p.vertWobble * 170 * dt) * Math.exp(-9.2 * dt);
    p.vertWobble += p.vertWobbleVel * dt;
    if (Math.abs(p.wobble) < 0.0015 && Math.abs(p.wobbleVel) < 0.01) {
      p.wobble = 0;
      p.wobbleVel = 0;
    }
    if (Math.abs(p.vertWobble) < 0.0015 && Math.abs(p.vertWobbleVel) < 0.01) {
      p.vertWobble = 0;
      p.vertWobbleVel = 0;
    }
    // Apply wobble as extra squash/stretch (volume-preserving), scaled
    // around the pill's centre — no width compensation math needed.
    const wSX = Math.max(0.85, 1 + p.wobble * 0.09);
    const wSY = Math.max(0.85, 1 - p.wobble * 0.07 + p.vertWobble * 0.05);
    liquidPill.style.width = `${p.w.toFixed(2)}px`;
    liquidPill.style.transform =
      `translate3d(${p.x.toFixed(2)}px, ${(p.vertWobble * 2).toFixed(2)}px, 0) ` +
      `scale(${(p.scaleX * wSX).toFixed(3)}, ${(p.scaleY * wSY).toFixed(3)})`;

    // 3. Droplets: orbit + wobble around cursor, or sink back into the pill
    const drops = sim.drops;
    const pillCx = p.x + p.w / 2;
    const pillCy = 4 + (navTrack.getBoundingClientRect().height - 8) / 2;
    let anyDropVisible = false;

    drops.items.forEach((d, i) => {
      // Grow / shrink toward target scale (staggered by index)
      const rate = d.targetScale > 0 ? 9 + i * 1.4 : 11;
      d.scale += (d.targetScale - d.scale) * Math.min(1, dt * rate);
      if (d.scale < 0.02 && d.targetScale === 0) d.scale = 0;
      if (d.scale > 0.02) anyDropVisible = true;

      if (drops.active) {
        // Orbit the cursor, each on its own radius/speed, with wobble
        const angle = t * d.speed + d.phase;
        const wob = Math.sin(t * 5.2 + d.phase * 2.1) * d.wobbleAmp;
        const wobY = Math.cos(t * 4.3 + d.phase * 1.7) * d.wobbleAmp * 0.8;
        const tx = drops.mouseX + Math.cos(angle) * d.orbitR + wob * 0.35;
        const ty = drops.mouseY + Math.sin(angle) * d.orbitR * 0.72 + wobY * 0.35;
        d.x += (tx - d.x) * Math.min(1, dt * 10);
        d.y += (ty - d.y) * Math.min(1, dt * 10);
      } else if (drops.absorbing) {
        // Sink back into the pill centre
        d.x += (pillCx - d.x) * Math.min(1, dt * 12);
        d.y += (pillCy - d.y) * Math.min(1, dt * 12);
      }
    });

    if (drops.absorbing && !anyDropVisible) drops.absorbing = false;

    renderDrops();

    // 4. Settle check
    const pillSettled =
      Math.abs(p.targetX - p.x) < 0.6 &&
      Math.abs(p.vx) < 12 &&
      Math.abs(p.targetW - p.w) < 0.6 &&
      Math.abs(p.wobble) < 0.004 &&
      Math.abs(p.vertWobble) < 0.004;
    if (pillSettled) {
      p.x = p.targetX;
      p.w = p.targetW;
      p.vx = 0;
      p.scaleX = 1;
      p.scaleY = 1;
      p.wobble = 0;
      p.vertWobble = 0;
      renderPill();
    }

    if (!pillSettled || drops.active || drops.absorbing || anyDropVisible) {
      sim.rafId = requestAnimationFrame(tick);
    } else {
      sim.rafId = null;
    }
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
        triggerClickLiquid(prevItem, targetItem);
      } else {
        selectedNav = "more";
        updateSelectedClasses();
        triggerClickLiquid(prevItem, targetItem);
        setMegaMenuOpen(true);
      }
      return;
    }

    selectedNav = navKey;
    updateSelectedClasses();
    triggerClickLiquid(prevItem, targetItem);
    setMegaMenuOpen(false);
  }

  /* ------------------------------------------------------------------------
     Event Listeners
     ------------------------------------------------------------------------ */
  navItems.forEach((item) => {
    item.addEventListener("click", () => {
      selectNavItem(item.dataset.nav);
    });

    item.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse") return;
      updateHoverTarget(item, event.clientX, event.clientY);
    });

    item.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      updateHoverTarget(item, event.clientX, event.clientY);
    });
  });

  navTrack.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "mouse") return;
    releaseHoverLiquid();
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
    snapToSelected(currentItem);
    updatePointerPosition();
  });

  /* ------------------------------------------------------------------------
     Initial Mount ("More" selected, Mega Menu open)
     ------------------------------------------------------------------------ */
  function init() {
    updateSelectedClasses();
    snapToSelected(moreBtn);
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
