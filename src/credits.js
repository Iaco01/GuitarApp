// Credits of the app (pure): the text of assets/samples/ATTRIBUTION.md, word for word (a test keeps the two equal): the licence of the
// recorded guitar samples (CC BY 3.0) requires showing it. The page that shows it is ui/credits.js.

export const CREDITS_LINES = [
  '# Guitar samples',
  '',
  'The recordings in `guitar-nylon/`, `guitar-electric/` and `guitar-steel/` come from',
  '**tonejs-instruments** by Nicholas Brosowsky (npm packages `tonejs-instrument-guitar-*-mp3`,',
  'https://github.com/nbrosowsky/tonejs-instruments), collected from public-domain sources and edited',
  'by the author (trimming, ramps, volume matching, normalising, noise removal, pitch correction).',
  '',
  'Licence of the samples: **Creative Commons Attribution 3.0** (https://creativecommons.org/licenses/by/3.0/).',
  '',
  'Changes made for this app: re-encoded to mono MP3 at 112 kbit/s, metadata removed; in',
  '`guitar-steel/` only every other semitone is kept (the app transposes by one semitone at most).',
];
export const CREDITS_TEXT = CREDITS_LINES.join('\n');

// The credits as blocks for the page: paragraphs of the text (blank line = new block); the first line starting with # is the title.
export function creditsBlocks(text = CREDITS_TEXT) {
  const blocks = [];
  let cur = [];
  const flush = () => { if (cur.length) blocks.push(cur.join(' ')); cur = []; };
  for (const l of text.split('\n')) {
    if (/^#\s/.test(l)) { flush(); blocks.push(l); continue; }
    if (!l.trim()) { flush(); continue; }
    cur.push(l.trim());
  }
  flush();
  return blocks.map((b) => (/^#\s/.test(b) ? { kind: 'title', text: b.replace(/^#\s+/, '') } : { kind: 'p', text: b }));
}
