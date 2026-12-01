// The sheet of a bar (round 20, task 5 fills it in): chord and rhythm.
import { domEl } from './dom.js';
import { ownPanel } from './ownui.js';

export function openBarSheet({ onClose = null }) {
  return ownPanel('Battuta', (card, close) => { card.append(domEl('h2', { class: 'dlg-title' }, 'Battuta'), domEl('button', { type: 'button', class: 'btn primary big', onclick: close }, 'Fatto')); }, { onClose });
}
