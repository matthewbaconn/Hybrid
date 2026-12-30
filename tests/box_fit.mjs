// Dec 21: a box you type in or tap must stay inside its row, its sheet and the width of the main button under it.
// (The club meetup's "Where" box ran 12 px past the Save button; nothing left the screen, so no other check saw it.)
// Runs in the page: used by tests/layout_check.mjs on every screen and tests/community_ui.mjs on every friends sheet.
export const strayBoxes = () => {
  const out = [], clear = c => !c || c === "transparent" || /,\s*0\)$/.test(c) || /\/ 0\)$/.test(c);
  const shown = e => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && c.display !== "none" && c.visibility !== "hidden" && +c.opacity > .05; };
  const slides = (e, top) => { for (let p = e.parentElement; p && p !== top.parentElement; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1) return true; return false; };
  const say = (e, r, what, a, b) => out.push((e.getAttribute("aria-label") || e.placeholder || e.dataset.f || e.dataset.act || e.textContent || e.tagName).trim().slice(0, 30) + " runs " + Math.round(r.left) + ".." + Math.round(r.right) + " outside " + what + " " + Math.round(a) + ".." + Math.round(b));
  const tops = [...document.querySelectorAll(".back:not(.out) .sheet, .pane:not(.off) .view, #app > .view, .cm-join")].filter(shown);
  for (const top of tops){
    const main = [...top.querySelectorAll(".btn.primary")].filter(shown);
    for (const e of top.querySelectorAll("input:not([type=hidden]):not([type=range]):not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea, button")){
      if (!shown(e) || slides(e, top) || e.closest("[aria-hidden=true], .vh, .sr-only")) continue;
      const c = getComputedStyle(e); if (/absolute|fixed/.test(c.position)) continue;
      const field = e.tagName !== "BUTTON"; if (!field && clear(c.backgroundColor) && !(parseFloat(c.borderLeftWidth) > 0 && !clear(c.borderLeftColor))) continue;   // a plain text button has no box to see
      const r = e.getBoundingClientRect(), s = top.getBoundingClientRect(), p = e.parentElement, q = p.getBoundingClientRect(), k = getComputedStyle(p);
      if (r.right > s.right + 1 || r.left < s.left - 1){ say(e, r, "its sheet or screen", s.left, s.right); continue; }
      if (k.display !== "inline" && k.display !== "contents"){ const a = q.left + parseFloat(k.paddingLeft), b = q.right - parseFloat(k.paddingRight); if (r.right > b + 1.5 || r.left < a - 1.5){ say(e, r, "its row", a, b); continue; } }
      const m = field && main.find(x => x.parentElement === e.closest("form, .sheet, .card, .view") || x.closest(".sheet") === top); if (m && !m.closest(".two, .row, .btns")){ const g = m.getBoundingClientRect(); if (g.width > s.width * .7 && (r.right > g.right + 1.5 || r.left < g.left - 1.5)) say(e, r, "the main button's width", g.left, g.right); }
    }
  }
  return [...new Set(out)];
};
