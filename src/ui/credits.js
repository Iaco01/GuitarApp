// The credits page: the attribution of the recorded guitar samples (licence CC BY 3.0 asks to show it), reachable from the library and
// from the sound settings of a tab song.

import { choiceDialog } from './dialog.js';
import { creditsBlocks } from '../credits.js';

const plain = (t) => t.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');

export function openCredits() {
  const lines = creditsBlocks().filter((b) => b.kind === 'p').map((b) => plain(b.text));
  return choiceDialog({
    title: 'Crediti',
    message: 'Il suono della chitarra usa registrazioni di chitarre vere, con licenza Creative Commons Attribution 3.0. Il testo che segue è quello dell’attribuzione originale.',
    details: lines,
    buttons: [{ label: 'Chiudi', value: 'close', primary: true }],
    cancel: 'close',
  });
}
