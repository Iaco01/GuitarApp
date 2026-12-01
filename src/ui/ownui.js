// Small pieces shared by the screens of the own songs (round 20): the bottom panel and the − value + stepper.

import { domEl } from './dom.js';

// A panel that comes up from the bottom (the "foglio"): tap outside or Escape closes it. build(card, close) fills it. -> close()
export function ownPanel(label, build, { onClose = null, cls = '' } = {}) {
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    panel.remove();
    document.removeEventListener('keydown', onKey);
    if (onClose) onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const card = domEl('div', { class: 'sheet-card sv-panel ow-panel ' + cls });
  const panel = domEl('div', { class: 'sheet sv-sheet ow-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': label, onclick: (e) => { if (e.target === panel) close(); } }, card);
  build(card, close);
  document.addEventListener('keydown', onKey);
  document.body.append(panel);
  return close;
}

// − value +: holding a button repeats. format(v) is the text between them. -> { el, set(v) }
export function ownStepper({ id, value, min, max, step = 1, format = String, label = '', onChange }) {
  let v = value;
  const text = domEl('span', { class: 'ow-step-val', id: id + '-val', role: 'status' }, format(v));
  const mk = (sign, glyph, aria) => {
    let timer = null;
    let iv = null;
    const stop = () => { clearTimeout(timer); clearInterval(iv); timer = iv = null; };
    const go = () => {
      const next = Math.min(max, Math.max(min, v + sign * step));
      if (next === v) return;
      v = next;
      text.textContent = format(v);
      paint();
      onChange(v);
    };
    const b = domEl('button', { type: 'button', class: 'btn icon ow-step-btn', id: id + (sign < 0 ? '-minus' : '-plus'), 'aria-label': aria }, glyph);
    b.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button > 0) return;
      stop();
      go();
      timer = setTimeout(() => { iv = setInterval(go, 140); }, 450);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, stop);
    b.addEventListener('click', (e) => { if (e.detail === 0) go(); });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  };
  const minus = mk(-1, '−', label ? label + ' in meno' : 'Meno');
  const plus = mk(1, '+', label ? label + ' in più' : 'Più');
  function paint() { minus.disabled = v <= min; plus.disabled = v >= max; }
  paint();
  return { el: domEl('div', { class: 'ow-step', id }, minus, text, plus), set(x) { v = Math.min(max, Math.max(min, x)); text.textContent = format(v); paint(); } };
}

// A row of buttons of which one is on (aria-pressed): [{ value, label }].
export function ownSegment({ id, options, value, onPick, label = '' }) {
  const buttons = options.map((o) => domEl('button', { type: 'button', class: 'btn ow-seg-btn', 'data-value': String(o.value), 'aria-pressed': String(o.value === value), onclick: () => { for (const b of buttons) b.setAttribute('aria-pressed', String(b === btn(o))); onPick(o.value); } }, o.label));
  const btn = (o) => buttons[options.indexOf(o)];
  return domEl('div', { class: 'ow-seg', id, role: 'group', 'aria-label': label }, buttons);
}
