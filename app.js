(() => {
  const navTrack = document.getElementById("navTrack");
  const navItems = Array.from(navTrack.querySelectorAll(".nav-item"));
  const liquidPill = document.getElementById("liquidPill");
  const liquidNeck = document.getElementById("liquidNeck");
  const liquidTip = document.getElementById("liquidTip");
  const liquidBeads = [
    document.getElementById("liquidBead0"),
    document.getElementById("liquidBead1"),
    document.getElementById("liquidBead2"),
  ];

  const megaMenu = document.getElementById("megaMenu");
  const megaBackdrop = document.getElementById("megaBackdrop");
  const megaPointer = document.getElementById("megaPointer");
  const moreBtn = document.getElementById("moreBtn");

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");

  let selectedNav = "more";
  let isMegaOpen = true;

  /* ------------------------------------------------------------------------
     Geometry Helper (track-local coordinates)
     ------------------------------------------------------------------------ */
  function getItemBox(item) {
    const trackRect = navTrack.getBoundingClientRect();
    const itemRect = item.getBoundingClientRect();
    const x = itemRect.left - trackRect.left;
    const y = itemRect.top - trackRect.top;
    const w = itemRect.width;
    const h = itemRect.height;
    return {
      x,
      y,
      w,
      h,
      cx: x + w * 0.5,
      cy: y + h * 0.5,
    };
  }

  /* ------------------------------------------------------------------------
     Heavy, Viscous Liquid Mercury & Jelly-Bounce Physics State
     - Pill is the liquid reservoir
     - Hover stretches mercury smoothly out of the pill toward the cursor
       from ANY side (left, right, top, bottom, diagonal)
     - A few tiny beads bud off ONLY at the leading edge during strong stretch
       and retract straight back into the pill (never drop down, never linger)
     - Click flows the entire reservoir + stretched mercury to the clicked item
       with a slow, heavy, bouncy jelly settle
     ------------------------------------------------------------------------ */
  const sim = {
    rafId: null,
    lastTime: 0,
    elapsed: 0,

    // Target selected item box
    target: { x: 0, y: 4, w: 96, h: 54, cx: 48, cy: 31 },

    // Reservoir pill spring state
    pill: {
      cx: 48,
      cy: 31,
      w: 96,
      h: 54,
      vx: 0,
      vy: 0,
      vw: 0,
      vh: 0,
    },

    // Elastic jelly wobble oscillator (bouncy-bouncy, slow & heavy)
    jelly: {
      x: 0,
      vx: 0,
      y: 0,
      vy: 0,
    },

    // Magnetic mercury stretch vector relative to reservoir pill center
    hoverActive: false,
    mouseX: 0,
    mouseY: 0,
    pull: {
      dx: 0,
      dy: 0,
      vx: 0,
      vy: 0,
    },

    // 3 leading-edge micro-beads (strictly coupled to stretch, zero gravity)
    beads: [
      { x: 0, y: 0, vx: 0, vy: 0, r: 0, lead: 11, side: -7, phase: 0.4, maxR: 4.8 },
      { x: 0, y: 0, vx: 0, vy: 0, r: 0, lead: 16, side: 5, phase: 2.3, maxR: 3.6 },
      { x: 0, y: 0, vx: 0, vy: 0, r: 0, lead: 6, side: 9, phase: 4.2, maxR: 3.1 },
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
    const box = getItemBox(item);
    sim.target = { ...box };
    sim.pill.cx = box.cx;
    sim.pill.cy = box.cy;
    sim.pill.w = box.w;
    sim.pill.h = box.h;
    sim.pill.vx = 0;
    sim.pill.vy = 0;
    sim.pill.vw = 0;
    sim.pill.vh = 0;

    sim.jelly.x = 0;
    sim.jelly.vx = 0;
    sim.jelly.y = 0;
    sim.jelly.vy = 0;

    sim.pull.dx = 0;
    sim.pull.dy = 0;
    sim.pull.vx = 0;
    sim.pull.vy = 0;

    sim.beads.forEach((b) => {
      b.x = box.cx;
      b.y = box.cy;
      b.vx = 0;
      b.vy = 0;
      b.r = 0;
    });

    renderLiquid();
  }

  /* ------------------------------------------------------------------------
     Compute Magnetic Pull Vector from Reservoir Pill toward Cursor (any side)
     ------------------------------------------------------------------------ */
  function getDesiredPull() {
    if (!sim.hoverActive) {
      return { dx: 0, dy: 0 };
    }

    const rawDx = sim.mouseX - sim.pill.cx;
    const rawDy = sim.mouseY - sim.pill.cy;

    // Soft asymptotic magnetic reach so liquid stays thick & connected to the pill
    const maxReachX = Math.max(sim.target.w * 1.18, 112);
    const maxReachY = 26;

    const pullX = (rawDx / (1 + Math.abs(rawDx) / (maxReachX * 1.45))) * 0.92;
    const pullY = (rawDy / (1 + Math.abs(rawDy) / (maxReachY * 1.4))) * 0.85;

    return {
      dx: Math.max(-maxReachX, Math.min(maxReachX, pullX)),
      dy: Math.max(-maxReachY, Math.min(maxReachY, pullY)),
    };
  }

  /* ------------------------------------------------------------------------
     60fps Heavy Viscous Mercury Simulation Tick
     ------------------------------------------------------------------------ */
  function tick(now) {
    const dt = Math.min((now - sim.lastTime) / 1000, 0.032);
    sim.lastTime = now;
    sim.elapsed += dt;

    // 1. Reservoir pill glides smoothly and heavily to target item (slow elastic spring)
    const pillStiff = 68;
    const pillDamp = 8.8;

    sim.pill.vx = (sim.pill.vx + (sim.target.cx - sim.pill.cx) * pillStiff * dt) * Math.exp(-pillDamp * dt);
    sim.pill.vy = (sim.pill.vy + (sim.target.cy - sim.pill.cy) * pillStiff * dt) * Math.exp(-pillDamp * dt);
    sim.pill.vw = (sim.pill.vw + (sim.target.w - sim.pill.w) * pillStiff * dt) * Math.exp(-pillDamp * dt);
    sim.pill.vh = (sim.pill.vh + (sim.target.h - sim.pill.h) * pillStiff * dt) * Math.exp(-pillDamp * dt);

    sim.pill.cx += sim.pill.vx * dt;
    sim.pill.cy += sim.pill.vy * dt;
    sim.pill.w += sim.pill.vw * dt;
    sim.pill.h += sim.pill.vh * dt;

    // 2. Magnetic stretch vector: slow heavy mercury pull toward cursor, bouncy snap-back on leave
    const desired = getDesiredPull();
    const pullStiff = sim.hoverActive ? 42 : 58;
    const pullDamp = sim.hoverActive ? 8.2 : 7.0;

    const prevPullVx = sim.pull.vx;
    const prevPullVy = sim.pull.vy;

    sim.pull.vx = (sim.pull.vx + (desired.dx - sim.pull.dx) * pullStiff * dt) * Math.exp(-pullDamp * dt);
    sim.pull.vy = (sim.pull.vy + (desired.dy - sim.pull.dy) * pullStiff * dt) * Math.exp(-pullDamp * dt);
    sim.pull.dx += sim.pull.vx * dt;
    sim.pull.dy += sim.pull.vy * dt;

    // Couple sudden acceleration changes softly into the jelly oscillator
    const pullAccelX = (sim.pull.vx - prevPullVx) * 0.0022;
    const pullAccelY = (sim.pull.vy - prevPullVy) * 0.0022;
    sim.jelly.vx += pullAccelX;
    sim.jelly.vy += pullAccelY;

    // 3. Soft, slow, bouncy-bouncy jelly oscillator
    const jellyStiff = 115;
    const jellyDamp = 4.9;

    sim.jelly.vx = (sim.jelly.vx - sim.jelly.x * jellyStiff * dt) * Math.exp(-jellyDamp * dt);
    sim.jelly.vy = (sim.jelly.vy - sim.jelly.y * jellyStiff * dt) * Math.exp(-jellyDamp * dt);
    sim.jelly.x += sim.jelly.vx * dt;
    sim.jelly.y += sim.jelly.vy * dt;

    // 4. Leading-edge micro-beads (only bud off when strongly stretched; retract straight into tip/pill)
    const pullDist = Math.hypot(sim.pull.dx, sim.pull.dy);
    const angle = Math.atan2(sim.pull.dy, sim.pull.dx);
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    // Tip center in track coordinates
    const tipX = sim.pill.cx + sim.pull.dx;
    const tipY = sim.pill.cy + sim.pull.dy;

    // Beads only emerge when mercury is stretched noticeably out from the pill
    const stretchThreshold = sim.pill.w * 0.44;
    const beadEnergy = sim.hoverActive
      ? Math.max(0, Math.min(1, (pullDist - stretchThreshold) / 48))
      : 0;

    sim.beads.forEach((bead) => {
      const targetR = beadEnergy > 0.05 ? bead.maxR * beadEnergy : 0;
      const wobble = Math.sin(sim.elapsed * 3.4 + bead.phase) * 2.2 * beadEnergy;

      // When active: ride right off the leading tip; when retracting: pull straight into pill center
      const destX =
        targetR > 0.4
          ? tipX + cosA * (bead.lead * beadEnergy) - sinA * (bead.side * beadEnergy + wobble)
          : sim.pill.cx + sim.pull.dx * 0.4;
      const destY =
        targetR > 0.4
          ? tipY + sinA * (bead.lead * beadEnergy) + cosA * (bead.side * beadEnergy + wobble)
          : sim.pill.cy + sim.pull.dy * 0.4;

      const bStiff = targetR > 0.4 ? 46 : 75;
      const bDamp = targetR > 0.4 ? 8.6 : 10.5;

      bead.vx = (bead.vx + (destX - bead.x) * bStiff * dt) * Math.exp(-bDamp * dt);
      bead.vy = (bead.vy + (destY - bead.y) * bStiff * dt) * Math.exp(-bDamp * dt);
      bead.x += bead.vx * dt;
      bead.y += bead.vy * dt;

      bead.r += (targetR - bead.r) * Math.min(1, dt * (targetR > bead.r ? 7 : 10));
      if (bead.r < 0.15) bead.r = 0;
    });

    renderLiquid();

    // Check if everything has fully settled to sleep the rAF loop cleanly
    const pillAtRest =
      Math.abs(sim.target.cx - sim.pill.cx) < 0.08 &&
      Math.abs(sim.target.cy - sim.pill.cy) < 0.08 &&
      Math.abs(sim.pill.vx) < 0.4 &&
      Math.abs(sim.pill.vy) < 0.4;

    const pullAtRest =
      !sim.hoverActive &&
      Math.abs(sim.pull.dx) < 0.08 &&
      Math.abs(sim.pull.dy) < 0.08 &&
      Math.abs(sim.pull.vx) < 0.4 &&
      Math.abs(sim.pull.vy) < 0.4;

    const jellyAtRest =
      Math.abs(sim.jelly.x) < 0.002 &&
      Math.abs(sim.jelly.vx) < 0.01 &&
      Math.abs(sim.jelly.y) < 0.002 &&
      Math.abs(sim.jelly.vy) < 0.01;

    const beadsAtRest = sim.beads.every((b) => b.r === 0);

    if (pillAtRest && pullAtRest && jellyAtRest && beadsAtRest) {
      sim.pill.cx = sim.target.cx;
      sim.pill.cy = sim.target.cy;
      sim.pill.w = sim.target.w;
      sim.pill.h = sim.target.h;
      sim.pull.dx = 0;
      sim.pull.dy = 0;
      sim.jelly.x = 0;
      sim.jelly.y = 0;
      renderLiquid();
      sim.rafId = null;
    } else {
      sim.rafId = requestAnimationFrame(tick);
    }
  }

  /* ------------------------------------------------------------------------
     Render Pure-CSS Liquid Mercury Shapes (crisp subpixel transforms, 60fps)
     ------------------------------------------------------------------------ */
  function renderLiquid() {
    const pullDist = Math.hypot(sim.pull.dx, sim.pull.dy);
    const angle = Math.atan2(sim.pull.dy, sim.pull.dx);
    const angleDeg = (angle * 180) / Math.PI;

    // 1. Reservoir Pill — gently leans & squashes/stretches with jelly bounce + magnetic pull
    const moveStretch = Math.min(Math.abs(sim.pill.vx) / 1450, 0.16);
    const leanX = sim.pull.dx * 0.14;
    const leanY = sim.pull.dy * 0.18;

    const scaleX = 1 + moveStretch + sim.jelly.x * 0.11;
    const scaleY = 1 - moveStretch * 0.42 - sim.jelly.x * 0.08 + sim.jelly.y * 0.08;

    const pillLeft = sim.pill.cx - sim.pill.w * 0.5 + leanX;
    const pillTop = sim.pill.cy - sim.pill.h * 0.5 + leanY;

    liquidPill.style.width = `${sim.pill.w.toFixed(2)}px`;
    liquidPill.style.height = `${sim.pill.h.toFixed(2)}px`;
    liquidPill.style.transform = `translate3d(${pillLeft.toFixed(2)}px, ${pillTop.toFixed(2)}px, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;

    // 2. Connected Mercury Stretch Neck + Leading Tip (seamless emergence from inside pill)
    const stretchIntensity = Math.max(0, Math.min(1, (pullDist - 5) / 34));

    if (stretchIntensity > 0.01 && !reducedMotionQuery.matches) {
      // Anchor the neck safely inside the pill body so there is ZERO gap or seam
      const anchorX = sim.pill.cx + leanX;
      const anchorY = sim.pill.cy + leanY;
      const tipX = sim.pill.cx + sim.pull.dx;
      const tipY = sim.pill.cy + sim.pull.dy;

      const spanDx = tipX - anchorX;
      const spanDy = tipY - anchorY;
      const spanLen = Math.hypot(spanDx, spanDy);
      const spanAngleDeg = (Math.atan2(spanDy, spanDx) * 180) / Math.PI;

      // Neck thins gracefully as mercury stretches further (surface tension)
      const neckThickness = Math.max(
        11,
        Math.min(sim.pill.h * 0.72, sim.pill.h * 0.68 - spanLen * 0.19)
      );
      const neckLen = Math.max(0, spanLen + neckThickness * 0.35);

      liquidNeck.style.opacity = stretchIntensity.toFixed(3);
      liquidNeck.style.width = `${neckLen.toFixed(2)}px`;
      liquidNeck.style.height = `${neckThickness.toFixed(2)}px`;
      liquidNeck.style.transform = `translate3d(${anchorX.toFixed(2)}px, ${(anchorY - neckThickness * 0.5).toFixed(2)}px, 0) rotate(${spanAngleDeg.toFixed(2)}deg)`;

      // Leading bulbous mercury head with soft bouncy organic deformation
      const tipBaseSize = Math.max(18, Math.min(34, 29 - spanLen * 0.055));
      const tipW = tipBaseSize * (1.12 + sim.jelly.x * 0.14);
      const tipH = tipBaseSize * (0.94 - sim.jelly.x * 0.1 + sim.jelly.y * 0.1);

      // Subtle organic border-radius breathing so the mercury head feels alive
      const b1 = 50 + Math.sin(sim.elapsed * 3.2) * 5 * stretchIntensity;
      const b2 = 100 - b1;
      const b3 = 50 + Math.cos(sim.elapsed * 2.7) * 5 * stretchIntensity;
      const b4 = 100 - b3;

      liquidTip.style.opacity = stretchIntensity.toFixed(3);
      liquidTip.style.width = `${tipW.toFixed(2)}px`;
      liquidTip.style.height = `${tipH.toFixed(2)}px`;
      liquidTip.style.borderRadius = `${b1.toFixed(1)}% ${b2.toFixed(1)}% ${b3.toFixed(1)}% ${b4.toFixed(1)}% / ${b3.toFixed(1)}% ${b1.toFixed(1)}% ${b4.toFixed(1)}% ${b2.toFixed(1)}%`;
      liquidTip.style.transform = `translate3d(${(tipX - tipW * 0.5).toFixed(2)}px, ${(tipY - tipH * 0.5).toFixed(2)}px, 0) rotate(${(angleDeg * 0.12).toFixed(2)}deg)`;
    } else {
      liquidNeck.style.opacity = "0";
      liquidTip.style.opacity = "0";
    }

    // 3. Leading-Edge Micro-Beads (only visible at strong stretch, pull straight back into pill)
    sim.beads.forEach((bead, idx) => {
      const el = liquidBeads[idx];
      if (!el) return;

      if (bead.r > 0.25 && !reducedMotionQuery.matches) {
        const d = bead.r * 2;
        const squish = 1 + Math.sin(sim.elapsed * 4.1 + bead.phase) * 0.08;
        el.style.opacity = Math.min(1, bead.r / 2.2).toFixed(3);
        el.style.width = `${(d * squish).toFixed(2)}px`;
        el.style.height = `${(d / squish).toFixed(2)}px`;
        el.style.transform = `translate3d(${(bead.x - bead.r * squish).toFixed(2)}px, ${(bead.y - bead.r / squish).toFixed(2)}px, 0)`;
      } else {
        el.style.opacity = "0";
      }
    });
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

  function flowToItem(item, isSameItem) {
    const box = getItemBox(item);
    sim.target = { ...box };

    if (reducedMotionQuery.matches) {
      snapToItem(item);
      return;
    }

    // Gently pull any stretched liquid right into the flowing reservoir (never drops down)
    sim.pull.dx *= 0.35;
    sim.pull.dy *= 0.2;
    sim.pull.vx = 0;
    sim.pull.vy = 0;

    // Kick a soft, bouncy jelly wobble for arrival
    if (isSameItem) {
      sim.jelly.vx += 1.65;
      sim.jelly.vy -= 0.9;
    } else {
      sim.jelly.vx += 2.35;
      sim.jelly.vy -= 1.25;
    }

    startLoop();
  }

  function selectNavItem(navKey) {
    const targetItem = navItems.find((el) => el.dataset.nav === navKey);
    if (!targetItem) return;

    if (navKey === "more") {
      if (selectedNav === "more") {
        setMegaMenuOpen(!isMegaOpen);
        flowToItem(targetItem, true);
      } else {
        selectedNav = "more";
        updateSelectedClasses();
        flowToItem(targetItem, false);
        setMegaMenuOpen(true);
      }
      return;
    }

    const isSame = selectedNav === navKey;
    selectedNav = navKey;
    updateSelectedClasses();
    flowToItem(targetItem, isSame);
    setMegaMenuOpen(false);
  }

  /* ------------------------------------------------------------------------
     Pointer & Keyboard Events
     ------------------------------------------------------------------------ */
  function handlePointerMove(event) {
    if (event.pointerType !== "mouse") return;
    if (!finePointerQuery.matches || reducedMotionQuery.matches) return;

    const trackRect = navTrack.getBoundingClientRect();
    sim.mouseX = event.clientX - trackRect.left;
    sim.mouseY = event.clientY - trackRect.top;
    sim.hoverActive = true;
    startLoop();
  }

  function handlePointerLeave(event) {
    if (event.pointerType !== "mouse") return;
    sim.hoverActive = false;
    // Soft jelly snap-back kick when mercury retracts into reservoir
    sim.jelly.vx -= sim.pull.dx * 0.015;
    sim.jelly.vy -= sim.pull.dy * 0.015;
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
