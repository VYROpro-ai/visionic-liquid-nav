    
    (() => {
      const navTrack = document.getElementById("navTrack");
      const navItems = Array.from(navTrack.querySelectorAll(".nav-item"));
      const liquidSvg = document.getElementById("liquidSvg");
      const liquidPillRest = document.getElementById("liquidPillRest");
      const liquidKeyLight = document.getElementById("liquidKeyLight");
    
      const pillMainEl = document.getElementById("pillMain");
      const pillSourceEl = document.getElementById("pillSource");
      const travelLeadEl = document.getElementById("travelLead");
      const travelMidEl = document.getElementById("travelMid");
      const travelTailEl = document.getElementById("travelTail");
      const hoverBridgeEl = document.getElementById("hoverBridge");
      const hoverCoreEl = document.getElementById("hoverCore");
      const hoverSatEls = [
        document.getElementById("hoverSat0"),
        document.getElementById("hoverSat1"),
        document.getElementById("hoverSat2"),
      ];
    
      const megaMenu = document.getElementById("megaMenu");
      const megaBackdrop = document.getElementById("megaBackdrop");
      const megaPointer = document.getElementById("megaPointer");
      const moreBtn = document.getElementById("moreBtn");
    
      const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      const finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
    
      const SVG_PAD_X = 28;
      const SVG_PAD_Y = 40;
    
      let selectedNav = "more";
      let isMegaOpen = true;
      let trackWidth = 0;
      let trackHeight = 0;
    
      /* ------------------------------------------------------------------------
         Helper: Item Geometry in Track & SVG Coordinates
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
    
      function syncSvgDimensions() {
        const rect = navTrack.getBoundingClientRect();
        trackWidth = rect.width;
        trackHeight = rect.height;
    
        const svgW = Math.max(1, Math.round(trackWidth + SVG_PAD_X * 2));
        const svgH = Math.max(1, Math.round(trackHeight + SVG_PAD_Y * 2));
    
        // Match 1:1 CSS pixels so browser rasterizes SVG filter at native devicePixelRatio
        liquidSvg.setAttribute("width", String(svgW));
        liquidSvg.setAttribute("height", String(svgH));
        liquidSvg.setAttribute("viewBox", `0 0 ${svgW} ${svgH}`);
      }
    
      function toSvgX(trackX) {
        return trackX + SVG_PAD_X;
      }
    
      function toSvgY(trackY) {
        return trackY + SVG_PAD_Y;
      }
    
      function setRect(el, x, y, w, h) {
        if (w <= 0.5 || h <= 0.5) {
          el.setAttribute("width", "0");
          el.setAttribute("height", "0");
          return;
        }
        const r = Math.min(w, h) * 0.5;
        el.setAttribute("x", x.toFixed(2));
        el.setAttribute("y", y.toFixed(2));
        el.setAttribute("width", w.toFixed(2));
        el.setAttribute("height", h.toFixed(2));
        el.setAttribute("rx", r.toFixed(2));
        el.setAttribute("ry", r.toFixed(2));
      }
    
      function setCircle(el, cx, cy, r) {
        if (r <= 0.35) {
          el.setAttribute("r", "0");
          return;
        }
        el.setAttribute("cx", cx.toFixed(2));
        el.setAttribute("cy", cy.toFixed(2));
        el.setAttribute("r", r.toFixed(2));
      }
    
      function positionRestPill(box) {
        liquidPillRest.style.width = `${box.w}px`;
        liquidPillRest.style.transform = `translate3d(${box.x}px, 0, 0)`;
      }
    
      /* ------------------------------------------------------------------------
         Liquid Simulation State (60fps Spring + Wobble + Hover Orbit)
         ------------------------------------------------------------------------ */
      const sim = {
        rafId: null,
        lastTime: 0,
        elapsed: 0,
    
        // Target selected pill box (track coords)
        target: { x: 0, y: 4, w: 96, h: 54, cx: 48, cy: 31 },
    
        // Arriving / resting main pill (grows into target with jelly wobble)
        main: {
          cx: 0,
          cy: 31,
          w: 96,
          h: 54,
          scale: 1,
          vScale: 0,
          targetScale: 1,
        },
    
        // Source pill remnant that visibly drains when click launches liquid out
        source: {
          cx: 0,
          cy: 31,
          w: 0,
          h: 0,
          scale: 0,
          targetCx: 0,
        },
    
        // Traveling liquid blobs (lead, mid, tail) that leave old pill & merge into target
        travel: {
          active: false,
          progress: 1,
          lead: { x: 0, y: 31, vx: 0, vy: 0, r: 0 },
          mid: { x: 0, y: 31, vx: 0, vy: 0, r: 0 },
          tail: { x: 0, y: 31, vx: 0, vy: 0, r: 0 },
        },
    
        // Damped harmonic wobble/jiggle when traveling & settling into clicked item
        wobble: {
          val: 0,
          vel: 0,
          vertVal: 0,
          vertVel: 0,
        },
    
        // Hover liquid mass that leaves selected pill & floats around cursor
        hover: {
          active: false,
          absorbing: false,
          hoveredNav: null,
          mouseX: 0,
          mouseY: 0,
          x: 0,
          y: 31,
          vx: 0,
          vy: 0,
          r: 0,
          targetR: 0,
          launchT: 1, // 0..1 while pulling out from selected pill
          bridgeX: 0,
          bridgeY: 31,
          bridgeR: 0,
        },
      };
    
      function ensureLoop() {
        if (reducedMotionQuery.matches) return;
        if (!sim.rafId) {
          sim.lastTime = performance.now();
          sim.rafId = requestAnimationFrame(tick);
        }
      }
    
      function snapToSelected(item) {
        if (!item) return;
        syncSvgDimensions();
        const box = getItemBox(item);
        sim.target = { ...box };
        sim.main.cx = box.cx;
        sim.main.cy = box.cy;
        sim.main.w = box.w;
        sim.main.h = box.h;
        sim.main.scale = 1;
        sim.main.vScale = 0;
        sim.main.targetScale = 1;
    
        sim.source.scale = 0;
        sim.source.w = 0;
        sim.source.h = 0;
    
        sim.travel.active = false;
        sim.travel.progress = 1;
        sim.travel.lead.r = 0;
        sim.travel.mid.r = 0;
        sim.travel.tail.r = 0;
    
        sim.wobble.val = 0;
        sim.wobble.vel = 0;
        sim.wobble.vertVal = 0;
        sim.wobble.vertVel = 0;
    
        positionRestPill(box);
        liquidPillRest.classList.add("is-settled");
        renderSvg();
      }
    
      /* ------------------------------------------------------------------------
         Click Transition: Liquid leaves old pill, merges with hover liquid,
         wobbles/jiggles as it travels & settles, fits exact clicked item.
         ------------------------------------------------------------------------ */
      function triggerClickLiquid(fromItem, toItem) {
        const fromBox = getItemBox(fromItem);
        const toBox = getItemBox(toItem);
    
        sim.target = { ...toBox };
        positionRestPill(toBox);
    
        if (reducedMotionQuery.matches) {
          snapToSelected(toItem);
          return;
        }
    
        // Same-item click (e.g. toggling "More"): subtle in-place liquid wobble
        if (fromItem === toItem) {
          liquidPillRest.classList.remove("is-settled");
          sim.wobble.vel += 2.2;
          sim.wobble.vertVel -= 1.2;
          ensureLoop();
          return;
        }
    
        liquidPillRest.classList.remove("is-settled");
    
        // 1. Source pill remnant starts full at old item and drains out toward target
        sim.source.cx = fromBox.cx;
        sim.source.cy = fromBox.cy;
        sim.source.w = fromBox.w;
        sim.source.h = fromBox.h;
        sim.source.scale = 1;
        sim.source.targetCx = fromBox.cx + Math.sign(toBox.cx - fromBox.cx) * 20;
    
        // 2. Main arriving pill starts small at new item and swells as liquid arrives
        sim.main.cx = toBox.cx;
        sim.main.cy = toBox.cy;
        sim.main.w = toBox.w;
        sim.main.h = toBox.h;
        sim.main.scale = 0.08;
        sim.main.vScale = 0;
        sim.main.targetScale = 1;
    
        // 3. Launch 3 coupled liquid blobs OUT of the old pill toward the new item
        const dir = Math.sign(toBox.cx - fromBox.cx) || 1;
        const baseR = Math.min(fromBox.h * 0.44, 24);
        sim.travel.active = true;
        sim.travel.progress = 0;
    
        sim.travel.lead = {
          x: fromBox.cx + dir * (fromBox.w * 0.22),
          y: fromBox.cy,
          vx: dir * 240,
          vy: -28,
          r: baseR * 0.96,
        };
        sim.travel.mid = {
          x: fromBox.cx,
          y: fromBox.cy,
          vx: dir * 130,
          vy: 14,
          r: baseR * 1.04,
        };
        sim.travel.tail = {
          x: fromBox.cx - dir * (fromBox.w * 0.22),
          y: fromBox.cy,
          vx: dir * 50,
          vy: -10,
          r: baseR * 0.88,
        };
    
        // 4. If hover liquid is already floating near the clicked item, pull it in to MERGE
        if (sim.hover.r > 1) {
          sim.hover.absorbing = true;
          sim.hover.active = false;
          sim.hover.mouseX = toBox.cx;
          sim.hover.mouseY = toBox.cy;
          sim.hover.targetR = baseR * 0.72;
        }
    
        // 5. Kick the wobble oscillator so arrival jiggles organically
        sim.wobble.val = 0;
        sim.wobble.vel = 3.1;
        sim.wobble.vertVal = 0;
        sim.wobble.vertVel = -1.6;
    
        ensureLoop();
      }
    
      /* ------------------------------------------------------------------------
         Hover Liquid: Leaves selected pill & floats/orbits around mouse cursor
         ------------------------------------------------------------------------ */
      function updateHoverTarget(item, clientX, clientY) {
        if (!finePointerQuery.matches || reducedMotionQuery.matches) return;
    
        const trackRect = navTrack.getBoundingClientRect();
        const mx = clientX - trackRect.left;
        const my = clientY - trackRect.top;
    
        // Clamp slightly outside track vertically so it can float naturally around cursor
        const clampedX = Math.max(8, Math.min(trackRect.width - 8, mx));
        const clampedY = Math.max(-14, Math.min(trackRect.height + 14, my));
    
        const wasInactive = !sim.hover.active && sim.hover.r < 1.5;
    
        sim.hover.active = true;
        sim.hover.absorbing = false;
        sim.hover.hoveredNav = item.dataset.nav;
        sim.hover.mouseX = clampedX;
        sim.hover.mouseY = clampedY;
        sim.hover.targetR = item.dataset.nav === selectedNav ? 10.5 : 13.5;
    
        if (wasInactive) {
          // Spawn liquid right at the edge of the currently selected pill so it visibly leaves it
          const pillEdgeX =
            clampedX >= sim.target.cx
              ? sim.target.cx + sim.target.w * 0.32
              : sim.target.cx - sim.target.w * 0.32;
          sim.hover.x = pillEdgeX;
          sim.hover.y = sim.target.cy;
          sim.hover.vx = (clampedX - pillEdgeX) * 2.4;
          sim.hover.vy = (clampedY - sim.target.cy) * 2.4;
          sim.hover.r = 9;
          sim.hover.launchT = 0;
          sim.hover.bridgeX = pillEdgeX;
          sim.hover.bridgeY = sim.target.cy;
          sim.hover.bridgeR = 12;
        }
    
        ensureLoop();
      }
    
      function releaseHoverLiquid() {
        if (!sim.hover.active && sim.hover.r < 0.5) return;
        sim.hover.active = false;
        sim.hover.absorbing = true;
        sim.hover.hoveredNav = null;
        sim.hover.targetR = 0;
        ensureLoop();
      }
    
      /* ------------------------------------------------------------------------
         60fps Physics Tick
         ------------------------------------------------------------------------ */
      function tick(now) {
        const dt = Math.min((now - sim.lastTime) / 1000, 0.032);
        sim.lastTime = now;
        sim.elapsed += dt;
    
        const target = sim.target;
    
        // 1. Drain source pill remnant on click
        if (sim.source.scale > 0.005) {
          sim.source.scale += (0 - sim.source.scale) * Math.min(1, dt * 15);
          sim.source.cx += (sim.source.targetCx - sim.source.cx) * Math.min(1, dt * 11);
          if (sim.source.scale < 0.015) sim.source.scale = 0;
        }
    
        // 2. Travel blobs (lead -> mid -> tail) racing into target pill
        if (sim.travel.active) {
          sim.travel.progress = Math.min(1, sim.travel.progress + dt * 2.7);
          const t = sim.elapsed;
    
          const stepBlob = (blob, targetX, targetY, stiff, damp, wobbleOffset) => {
            const ax = (targetX - blob.x) * stiff;
            const ay = (targetY - blob.y) * stiff + Math.sin(t * 24 + wobbleOffset) * 180 * (1 - sim.travel.progress);
            blob.vx = (blob.vx + ax * dt) * Math.exp(-damp * dt);
            blob.vy = (blob.vy + ay * dt) * Math.exp(-damp * dt);
            blob.x += blob.vx * dt;
            blob.y += blob.vy * dt;
          };
    
          const leadTargetX = target.cx + Math.sign(target.cx - sim.source.cx) * (target.w * 0.14);
          const tailTargetX = target.cx - Math.sign(target.cx - sim.source.cx) * (target.w * 0.14);
    
          stepBlob(sim.travel.lead, leadTargetX, target.cy, 290, 16, 0);
          stepBlob(sim.travel.mid, target.cx, target.cy, 225, 14.5, 1.8);
          stepBlob(sim.travel.tail, tailTargetX, target.cy, 175, 13.5, 3.6);
    
          // As lead/mid arrive at target, swell the main pill smoothly
          const distLead = Math.hypot(target.cx - sim.travel.lead.x, target.cy - sim.travel.lead.y);
          const arrival = Math.max(0, Math.min(1, 1 - distLead / Math.max(target.w * 1.15, 90)));
          sim.main.targetScale = Math.max(sim.main.targetScale, 0.15 + arrival * 0.85);
    
          // Shrink travel blobs once absorbed inside the arriving pill
          if (distLead < target.w * 0.35) {
            const shrinkRate = Math.min(1, dt * 11);
            sim.travel.lead.r *= 1 - shrinkRate;
            sim.travel.mid.r *= 1 - shrinkRate * 0.85;
            sim.travel.tail.r *= 1 - shrinkRate * 0.72;
          }
    
          const tailDist = Math.hypot(target.cx - sim.travel.tail.x, target.cy - sim.travel.tail.y);
          if (
            tailDist < 12 &&
            sim.travel.lead.r < 1.2 &&
            sim.travel.mid.r < 1.2 &&
            sim.travel.tail.r < 1.2
          ) {
            sim.travel.active = false;
            sim.travel.lead.r = 0;
            sim.travel.mid.r = 0;
            sim.travel.tail.r = 0;
            sim.main.targetScale = 1;
          }
        }
    
        // 3. Main pill arrival spring
        const scaleForce = (sim.main.targetScale - sim.main.scale) * 260;
        sim.main.vScale = (sim.main.vScale + scaleForce * dt) * Math.exp(-16 * dt);
        sim.main.scale += sim.main.vScale * dt;
    
        // 4. Damped harmonic jelly wobble on arrive / settle
        const wobbleStiff = 210;
        const wobbleDamp = 8.2;
        sim.wobble.vel = (sim.wobble.vel - sim.wobble.val * wobbleStiff * dt) * Math.exp(-wobbleDamp * dt);
        sim.wobble.val += sim.wobble.vel * dt;
    
        sim.wobble.vertVel =
          (sim.wobble.vertVel - sim.wobble.vertVal * 170 * dt) * Math.exp(-9.0 * dt);
        sim.wobble.vertVal += sim.wobble.vertVel * dt;
    
        if (Math.abs(sim.wobble.val) < 0.0015 && Math.abs(sim.wobble.vel) < 0.01) {
          sim.wobble.val = 0;
          sim.wobble.vel = 0;
        }
        if (Math.abs(sim.wobble.vertVal) < 0.0015 && Math.abs(sim.wobble.vertVel) < 0.01) {
          sim.wobble.vertVal = 0;
          sim.wobble.vertVel = 0;
        }
    
        // 5. Hover liquid mass: float & orbit smoothly around cursor, or return into selected pill
        if (sim.hover.active || sim.hover.absorbing || sim.hover.r > 0.35) {
          const destX = sim.hover.active ? sim.hover.mouseX : target.cx;
          const destY = sim.hover.active ? sim.hover.mouseY : target.cy;
    
          // Subtle organic floating drift around the cursor
          const floatX = sim.hover.active ? Math.cos(sim.elapsed * 3.1) * 3.5 : 0;
          const floatY = sim.hover.active ? Math.sin(sim.elapsed * 2.4) * 2.8 : 0;
    
          const hStiff = sim.hover.active ? 150 : 240;
          const hDamp = sim.hover.active ? 14 : 17;
    
          const ax = (destX + floatX - sim.hover.x) * hStiff;
          const ay = (destY + floatY - sim.hover.y) * hStiff;
    
          sim.hover.vx = (sim.hover.vx + ax * dt) * Math.exp(-hDamp * dt);
          sim.hover.vy = (sim.hover.vy + ay * dt) * Math.exp(-hDamp * dt);
          sim.hover.x += sim.hover.vx * dt;
          sim.hover.y += sim.hover.vy * dt;
    
          // Smoothly grow/shrink hover droplet radius
          const desiredR = sim.hover.active ? sim.hover.targetR : 0;
          sim.hover.r += (desiredR - sim.hover.r) * Math.min(1, dt * (sim.hover.active ? 12 : 10));
    
          // Bridge droplet that stretches briefly out of the selected pill when hover begins
          if (sim.hover.launchT < 1) {
            sim.hover.launchT = Math.min(1, sim.hover.launchT + dt * 3.4);
            const edgeX =
              sim.hover.x >= target.cx
                ? target.cx + target.w * 0.34
                : target.cx - target.w * 0.34;
            const mix = 0.42 + sim.hover.launchT * 0.32;
            sim.hover.bridgeX = edgeX + (sim.hover.x - edgeX) * mix;
            sim.hover.bridgeY = target.cy + (sim.hover.y - target.cy) * mix;
            sim.hover.bridgeR = Math.sin(sim.hover.launchT * Math.PI) * 11.5;
          } else {
            sim.hover.bridgeR = 0;
          }
    
          if (!sim.hover.active && sim.hover.r < 0.45) {
            sim.hover.r = 0;
            sim.hover.absorbing = false;
            sim.hover.bridgeR = 0;
          }
        }
    
        renderSvg();
    
        // Determine whether the selected pill is completely settled (fade in ultra-crisp resting CSS pill)
        const pillSettled =
          !sim.travel.active &&
          sim.source.scale === 0 &&
          Math.abs(sim.main.scale - 1) < 0.008 &&
          Math.abs(sim.main.vScale) < 0.04 &&
          Math.abs(sim.wobble.val) < 0.004 &&
          Math.abs(sim.wobble.vertVal) < 0.004;
    
        if (pillSettled) {
          sim.main.scale = 1;
          sim.main.vScale = 0;
          // Keep SVG cleanly visible while hover liquid is active on the same pill,
          // and show crisp resting CSS overlay whenever pill itself is settled
          liquidPillRest.classList.add("is-settled");
        } else {
          liquidPillRest.classList.remove("is-settled");
        }
    
        const hoverActiveOrMoving = sim.hover.active || sim.hover.r > 0.35;
        if (!pillSettled || hoverActiveOrMoving) {
          sim.rafId = requestAnimationFrame(tick);
        } else {
          sim.rafId = null;
        }
      }
    
      /* ------------------------------------------------------------------------
         Render Crisp Vector SVG Shapes
         ------------------------------------------------------------------------ */
      function renderSvg() {
        const t = sim.elapsed;
    
        // Keep upper-left key light tracking the active pill for consistent Reference 2 gloss
        if (liquidKeyLight) {
          liquidKeyLight.setAttribute("x", (toSvgX(sim.target.x) + 18).toFixed(1));
          liquidKeyLight.setAttribute("y", (toSvgY(sim.target.y) - 44).toFixed(1));
        }
    
        // 1. Main selected/arriving pill with volume-preserving jelly wobble
        const wScaleX = Math.max(0.1, sim.main.scale * (1 + sim.wobble.val * 0.14));
        const wScaleY = Math.max(0.1, sim.main.scale * (1 - sim.wobble.val * 0.105));
        const mainW = sim.main.w * wScaleX;
        const mainH = sim.main.h * wScaleY;
        const mainYOffset = sim.wobble.vertVal * 3.5;
    
        setRect(
          pillMainEl,
          toSvgX(sim.main.cx - mainW * 0.5),
          toSvgY(sim.main.cy - mainH * 0.5 + mainYOffset),
          mainW,
          mainH
        );
    
        // 2. Source pill remnant draining out on click
        if (sim.source.scale > 0.01) {
          const sW = sim.source.w * sim.source.scale;
          const sH = sim.source.h * Math.pow(sim.source.scale, 0.72);
          setRect(
            pillSourceEl,
            toSvgX(sim.source.cx - sW * 0.5),
            toSvgY(sim.source.cy - sH * 0.5),
            sW,
            sH
          );
        } else {
          setRect(pillSourceEl, 0, 0, 0, 0);
        }
    
        // 3. Traveling liquid blobs
        setCircle(travelLeadEl, toSvgX(sim.travel.lead.x), toSvgY(sim.travel.lead.y), sim.travel.lead.r);
        setCircle(travelMidEl, toSvgX(sim.travel.mid.x), toSvgY(sim.travel.mid.y), sim.travel.mid.r);
        setCircle(travelTailEl, toSvgX(sim.travel.tail.x), toSvgY(sim.travel.tail.y), sim.travel.tail.r);
    
        // 4. Hover bridge droplet + orbiting liquid cluster around cursor
        setCircle(hoverBridgeEl, toSvgX(sim.hover.bridgeX), toSvgY(sim.hover.bridgeY), sim.hover.bridgeR);
        setCircle(hoverCoreEl, toSvgX(sim.hover.x), toSvgY(sim.hover.y), sim.hover.r);
    
        if (sim.hover.r > 1.2) {
          const satConfigs = [
            { speed: 2.7, phase: 0.0, orbitX: 9.5, orbitY: 6.5, rFactor: 0.62 },
            { speed: -2.1, phase: 2.2, orbitX: 8.0, orbitY: 8.5, rFactor: 0.54 },
            { speed: 1.65, phase: 4.3, orbitX: 11.0, orbitY: 5.0, rFactor: 0.46 },
          ];
          const satVisibility = Math.min(1, sim.hover.r / 11);
    
          satConfigs.forEach((cfg, idx) => {
            const angle = t * cfg.speed + cfg.phase;
            const sx = sim.hover.x + Math.cos(angle) * cfg.orbitX * satVisibility;
            const sy = sim.hover.y + Math.sin(angle) * cfg.orbitY * satVisibility;
            setCircle(hoverSatEls[idx], toSvgX(sx), toSvgY(sy), sim.hover.r * cfg.rFactor);
          });
        } else {
          hoverSatEls.forEach((el) => setCircle(el, 0, 0, 0));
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
