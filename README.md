# Visionic 2.0 — Liquid Bottom Nav

Live: https://VYROpro-ai.github.io/visionic-liquid-nav/

Home v2 "Mega Menu / More" from Figma (Visionic 2.0, node 9530-24508):
floating white bottom capsule — Home / Services / Projects / More + Let's Talk —
with a 4-column mega menu (gradient promo card, Industries, Services, Company).

Code by Gemini (Neon, 2026-11-30) from Arthen's brief, saved verbatim.
Revision 2 (2026-11-30, after Arthen's round-2 feedback) is live.

Liquid behaviour (Revision 2):
- Selected state = glossy black liquid pill (top rim light, upper-left sheen,
  charcoal-to-black body). The pill itself has NO drop shadow.
- Hover (mouse only): liquid visibly detaches from the selected pill, travels
  to the cursor and floats/orbits around the mouse; on mouse leave it
  re-absorbs into the selected pill.
- Click: the old pill visibly drains, liquid launches out, travels with
  wobble/jiggle, merges with the hover liquid and locks onto the clicked item.
  More starts selected with the mega menu open; clicking More toggles the menu.
- High resolution: vector SVG gooey/metaball liquid (feGaussianBlur +
  feColorMatrix + feSpecularLighting), 1:1 CSS pixels at native devicePixelRatio,
  razor-sharp edges, 60fps.
- No Venom effect: no strands, tendrils, spikes, glove or WebGL.
- Responsive: desktop floating capsule; mobile/tablet = bottom-sheet mega menu,
  no horizontal scroll. Reduced motion = simple slide, no hover orb.
