    
    (() => {
      const navTrack = document.getElementById("navTrack");
      const navItems = Array.from(navTrack.querySelectorAll(".nav-item"));
      const liquidPill = document.getElementById("liquidPill");
      const liquidDroplet = document.getElementById("liquidDroplet");
      const megaMenu = document.getElementById("megaMenu");
      const megaBackdrop = document.getElementById("megaBackdrop");
      const megaPointer = document.getElementById("megaPointer");
      const moreBtn = document.getElementById("moreBtn");
    
      const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      const finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
    
      let selectedNav = "more";
      let isMegaOpen = true;
    
      /* ------------------------------------------------------------------------
         Liquid Pill Spring State (stretch-and-settle on click)
         ------------------------------------------------------------------------ */
      const pillState = {
        x: 0,
        w: 0,
        vx: 0,
        vw: 0,
        targetX: 0,
        targetW: 0,
        rafId: null,
      };
    
      function getItemMetrics(item) {
        const trackRect = navTrack.getBoundingClientRect();
        const itemRect = item.getBoundingClientRect();
        return {
          x: itemRect.left - trackRect.left,
          w: itemRect.width,
        };
      }
    
      function applyPillTransform(x, w, scaleX = 1, scaleY = 1) {
        liquidPill.style.width = `${w}px`;
        liquidPill.style.transform = `translate3d(${x}px, 0, 0) scaleX(${scaleX}) scaleY(${scaleY})`;
      }
    
      function snapPillToItem(item) {
        if (!item) return;
        const { x, w } = getItemMetrics(item);
        pillState.x = x;
        pillState.w = w;
        pillState.targetX = x;
        pillState.targetW = w;
        pillState.vx = 0;
        pillState.vw = 0;
        applyPillTransform(x, w, 1, 1);
      }
    
      function animatePillToItem(item) {
        if (!item) return;
        const { x, w } = getItemMetrics(item);
        pillState.targetX = x;
        pillState.targetW = w;
    
        if (reducedMotionQuery.matches) {
          if (pillState.rafId) {
            cancelAnimationFrame(pillState.rafId);
            pillState.rafId = null;
          }
          pillState.x = x;
          pillState.w = w;
          applyPillTransform(x, w, 1, 1);
          return;
        }
    
        if (pillState.rafId) return;
    
        let lastTime = performance.now();
        const stiffness = 240;
        const damping = 18;
    
        function step(now) {
          const dt = Math.min((now - lastTime) / 1000, 0.032);
          lastTime = now;
    
          const fx = (pillState.targetX - pillState.x) * stiffness;
          const fw = (pillState.targetW - pillState.w) * stiffness;
    
          pillState.vx = (pillState.vx + fx * dt) * Math.exp(-damping * dt);
          pillState.vw = (pillState.vw + fw * dt) * Math.exp(-damping * dt);
    
          pillState.x += pillState.vx * dt;
          pillState.w += pillState.vw * dt;
    
          // Velocity-coupled liquid stretch & squash (no Venom strands/tendrils)
          const speed = Math.abs(pillState.vx);
          const stretch = Math.min(speed / 1900, 0.16);
          const scaleX = 1 + stretch;
          const scaleY = 1 - stretch * 0.42;
    
          applyPillTransform(pillState.x, pillState.w, scaleX, scaleY);
    
          const settled =
            Math.abs(pillState.targetX - pillState.x) < 0.25 &&
            Math.abs(pillState.targetW - pillState.w) < 0.25 &&
            Math.abs(pillState.vx) < 2 &&
            Math.abs(pillState.vw) < 2;
    
          if (settled) {
            pillState.x = pillState.targetX;
            pillState.w = pillState.targetW;
            pillState.vx = 0;
            pillState.vw = 0;
            applyPillTransform(pillState.x, pillState.w, 1, 1);
            pillState.rafId = null;
          } else {
            pillState.rafId = requestAnimationFrame(step);
          }
        }
    
        pillState.rafId = requestAnimationFrame(step);
      }
    
      /* ------------------------------------------------------------------------
         Small Hover Liquid Droplet (tracks cursor X within hovered item)
         ------------------------------------------------------------------------ */
      const droplet = {
        x: 0,
        targetX: 0,
        rise: 14,
        targetRise: 14,
        scale: 0.55,
        targetScale: 0.55,
        visible: false,
        rafId: null,
      };
    
      function tickDroplet() {
        droplet.x += (droplet.targetX - droplet.x) * 0.24;
        droplet.rise += (droplet.targetRise - droplet.rise) * 0.22;
        droplet.scale += (droplet.targetScale - droplet.scale) * 0.22;
    
        const dx = droplet.targetX - droplet.x;
        const tiltX = 1 + Math.min(Math.abs(dx) / 90, 0.24);
        const tiltY = 1 / Math.sqrt(tiltX);
    
        liquidDroplet.style.transform = `translate3d(${droplet.x - 16}px, ${droplet.rise}px, 0) scale(${
          droplet.scale * tiltX
        }, ${droplet.scale * tiltY})`;
    
        const stillMoving =
          Math.abs(droplet.targetX - droplet.x) > 0.15 ||
          Math.abs(droplet.targetRise - droplet.rise) > 0.15 ||
          Math.abs(droplet.targetScale - droplet.scale) > 0.01;
    
        if (droplet.visible || stillMoving) {
          droplet.rafId = requestAnimationFrame(tickDroplet);
        } else {
          droplet.rafId = null;
        }
      }
    
      function showDropletAt(item, clientX, clientY) {
        if (!finePointerQuery.matches || reducedMotionQuery.matches) return;
        if (item.dataset.nav === selectedNav) {
          hideDroplet();
          return;
        }
    
        const trackRect = navTrack.getBoundingClientRect();
        const itemRect = item.getBoundingClientRect();
        const pad = 18;
        const minX = itemRect.left - trackRect.left + pad;
        const maxX = itemRect.right - trackRect.left - pad;
        const rawX = clientX - trackRect.left;
        const clampedX = Math.max(minX, Math.min(maxX, rawX));
    
        // Slightly modulate rise height based on cursor proximity to bottom edge
        const relY = (clientY - itemRect.top) / Math.max(itemRect.height, 1);
        const riseOffset = 2 + Math.max(0, Math.min(1, relY)) * 3;
    
        if (!droplet.visible) {
          droplet.x = clampedX;
        }
    
        droplet.targetX = clampedX;
        droplet.targetRise = riseOffset;
        droplet.targetScale = 1;
        droplet.visible = true;
        liquidDroplet.classList.add("is-visible");
    
        if (!droplet.rafId) {
          droplet.rafId = requestAnimationFrame(tickDroplet);
        }
      }
    
      function hideDroplet() {
        droplet.visible = false;
        droplet.targetRise = 14;
        droplet.targetScale = 0.55;
        liquidDroplet.classList.remove("is-visible");
    
        if (!droplet.rafId && !reducedMotionQuery.matches) {
          droplet.rafId = requestAnimationFrame(tickDroplet);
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
    
      function selectNavItem(navKey) {
        const targetItem = navItems.find((el) => el.dataset.nav === navKey);
        if (!targetItem) return;
    
        if (navKey === "more") {
          if (selectedNav === "more") {
            setMegaMenuOpen(!isMegaOpen);
          } else {
            selectedNav = "more";
            updateSelectedClasses();
            animatePillToItem(targetItem);
            setMegaMenuOpen(true);
          }
          hideDroplet();
          return;
        }
    
        selectedNav = navKey;
        updateSelectedClasses();
        animatePillToItem(targetItem);
        setMegaMenuOpen(false);
        hideDroplet();
      }
    
      function updateSelectedClasses() {
        navItems.forEach((item) => {
          const active = item.dataset.nav === selectedNav;
          item.classList.toggle("is-selected", active);
          item.setAttribute("aria-selected", String(active));
        });
      }
    
      /* ------------------------------------------------------------------------
         Event Listeners
         ------------------------------------------------------------------------ */
      navItems.forEach((item) => {
        item.addEventListener("click", () => {
          selectNavItem(item.dataset.nav);
        });
    
        item.addEventListener("pointermove", (event) => {
          if (event.pointerType !== "mouse") return;
          showDropletAt(item, event.clientX, event.clientY);
        });
    
        item.addEventListener("pointerenter", (event) => {
          if (event.pointerType !== "mouse") return;
          showDropletAt(item, event.clientX, event.clientY);
        });
      });
    
      navTrack.addEventListener("pointerleave", () => {
        hideDroplet();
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
        snapPillToItem(currentItem);
        updatePointerPosition();
      });
    
      /* ------------------------------------------------------------------------
         Initial Mount ("More" selected, Mega Menu open)
         ------------------------------------------------------------------------ */
      function init() {
        updateSelectedClasses();
        snapPillToItem(moreBtn);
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
