# Visionic 2.0 — Liquid Bottom Nav

Live: https://VYROpro-ai.github.io/visionic-liquid-nav/

Home v2 "Mega Menu / More" from Figma (Visionic 2.0, node 9530-24508):
floating white bottom capsule — Home / Services / Projects / More + Let's Talk —
with a 4-column mega menu (gradient promo card, Industries, Services, Company).

Code by Gemini (Neon, 2026-11-30) from Arthen's brief, saved verbatim.

Liquid behaviour:
- Selected state = glossy black liquid pill (pure CSS gradients, top rim light,
  upper-left sheen, charcoal-to-black body). The pill itself has NO drop shadow.
- Hover (mouse only): a small liquid droplet rises and tracks the cursor's
  x-position within that item — a teaser, not the full pill.
- Click: the full liquid pill morphs with spring stretch-and-settle to the
  clicked item. More starts selected with the mega menu open; clicking More
  toggles the menu, other items close it.
- No Venom effect: no strands, tendrils, glove or WebGL.
- Responsive: desktop floating capsule; mobile/tablet = bottom-sheet mega menu,
  no horizontal scroll. Reduced motion = simple slide, no droplet.
