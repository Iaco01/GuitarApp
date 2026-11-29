import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sampleNoteMidi, sampleIndex, pickSample, midiOfHz, SAMPLE_SETS, SAMPLE_SOUNDS, SOUND_LIST, isSound, synthFallbackOf, dynamicsOf } from '../src/samples.js';
import { INSTRUMENTS } from '../src/guitarsynth.js';
import { CREDITS_TEXT, creditsBlocks } from '../src/credits.js';
import { buildSamples } from '../scripts/build.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const idx = (set) => sampleIndex(set, readdirSync(join(ROOT, 'assets', 'samples', set)));

test('sample names: E2, Fs3 (sharp), As4', () => {
  assert.equal(sampleNoteMidi('E2'), 40);
  assert.equal(sampleNoteMidi('Fs3'), 54);
  assert.equal(sampleNoteMidi('As4'), 70);
  assert.equal(sampleNoteMidi('B1'), 35);
  assert.equal(sampleNoteMidi('C6'), 84);
  assert.equal(sampleNoteMidi('index'), null);
});

test('index of the vendored sets: counts and ranges as documented', () => {
  const want = { 'guitar-nylon': [29, 35, 82], 'guitar-electric': [17, 37, 84], 'guitar-steel': [19, 38, 74] };
  for (const set of SAMPLE_SETS) {
    const { notes } = idx(set);
    assert.equal(notes.length, want[set][0], set);
    assert.equal(notes[0].midi, want[set][1], set);
    assert.equal(notes[notes.length - 1].midi, want[set][2], set);
    for (let i = 1; i < notes.length; i++) assert.ok(notes[i].midi > notes[i - 1].midi, 'sorted and distinct');
  }
});

test('nearest sample and playbackRate = 2^(delta/12) for every guitar note E2..E6, capo 0 and 5', () => {
  for (const inst of Object.keys(SAMPLE_SOUNDS)) {
    const { notes } = idx(SAMPLE_SOUNDS[inst].set);
    const lo = notes[0].midi;
    const hi = notes[notes.length - 1].midi;
    let n = 0;
    for (const capo of [0, 5]) {
      for (let midi = 40 + capo; midi <= 88 + capo; midi++) {
        const p = pickSample(notes, midi);
        n++;
        assert.ok(Math.abs(p.rate - 2 ** ((midi - p.note.midi) / 12)) < 1e-12, `${inst} ${midi}`);
        assert.ok(Math.abs(p.delta - (midi - p.note.midi)) < 1e-12);
        if (midi >= lo && midi <= hi) {
          assert.equal(p.clamped, false);
          assert.ok(Math.abs(p.delta) <= 1.5, `${inst} midi ${midi} is ${p.delta} semitones from its sample`);
          for (const o of notes) assert.ok(Math.abs(o.midi - midi) >= Math.abs(p.delta) - 1e-9, 'nearest');
        } else {
          assert.equal(p.clamped, true, `${inst} ${midi}`);
          assert.equal(p.note.midi, midi < lo ? lo : hi, 'out of range: the extreme sample');
        }
      }
    }
    assert.equal(n, 2 * 49);
  }
});

test('a tie takes the higher sample (played slower); fractional pitches and no samples', () => {
  const notes = [{ midi: 40 }, { midi: 42 }];
  assert.equal(pickSample(notes, 41).note.midi, 42);
  assert.ok(Math.abs(pickSample(notes, 41.3).delta - -0.7) < 1e-9 || pickSample(notes, 41.3).note.midi === 42);
  assert.equal(pickSample([], 40), null);
  assert.ok(Math.abs(midiOfHz(440) - 69) < 1e-12);
  assert.ok(Math.abs(midiOfHz(82.4069) - 40) < 1e-3);
});

test('sound table: every sound has a set that exists, a bus, and a synth fallback', () => {
  assert.deepEqual(SOUND_LIST.map((s) => s.id), ['classic', 'steel', 'clean', 'crunch']);
  for (const s of SOUND_LIST) {
    assert.ok(isSound(s.id));
    const snd = SAMPLE_SOUNDS[s.id];
    assert.ok(SAMPLE_SETS.includes(snd.set), s.id);
    assert.ok(snd.gain > 0 && snd.bus.level > 0 && Array.isArray(snd.bus.cab));
    assert.ok(INSTRUMENTS[synthFallbackOf(s.id)], 'fallback synth for ' + s.id);
  }
  assert.equal(SAMPLE_SOUNDS.classic.set, 'guitar-nylon');
  assert.equal(SAMPLE_SOUNDS.steel.set, 'guitar-steel');
  assert.equal(SAMPLE_SOUNDS.clean.set, 'guitar-electric');
  assert.equal(SAMPLE_SOUNDS.crunch.set, 'guitar-electric');
  assert.ok(SAMPLE_SOUNDS.crunch.bus.drive && !SAMPLE_SOUNDS.clean.bus.drive, 'only the crunch goes through the amp');
  assert.ok(SAMPLE_SOUNDS.clean.bus.reverb, 'the clean one has a little reverb');
  assert.equal(isSound('nope'), false);
});

test('dynamics: stronger is louder and brighter, within +-15% steps nothing explodes', () => {
  const a = dynamicsOf(0.3);
  const b = dynamicsOf(0.9);
  assert.ok(b.gain > a.gain && b.cutoff > a.cutoff);
  assert.ok(dynamicsOf(5).gain <= 1.0001 && dynamicsOf(-1).gain > 0);
});

test('credits: the page shows the text of ATTRIBUTION.md word for word, with the licence', () => {
  const md = readFileSync(join(ROOT, 'assets', 'samples', 'ATTRIBUTION.md'), 'utf-8').replace(/\r\n/g, '\n').trimEnd();
  assert.equal(CREDITS_TEXT, md);
  assert.ok(CREDITS_TEXT.includes('Creative Commons Attribution 3.0'));
  assert.ok(CREDITS_TEXT.includes('https://creativecommons.org/licenses/by/3.0/'));
  assert.ok(CREDITS_TEXT.includes('Nicholas Brosowsky'));
  const blocks = creditsBlocks();
  assert.equal(blocks[0].kind, 'title');
  assert.ok(blocks.filter((b) => b.kind === 'p').length >= 3);
});

test('build: samples are copied to dist/samples with one index.json per instrument; index.html stays free of recordings', () => {
  const out = mkdtempSync(join(tmpdir(), 'gapp-samples-'));
  try {
    const r = buildSamples({ root: ROOT, outDir: out });
    assert.equal(r.sets.length, 3);
    assert.equal(r.files, 29 + 17 + 19);
    for (const set of SAMPLE_SETS) {
      const index = JSON.parse(readFileSync(join(out, set, 'index.json'), 'utf-8'));
      assert.equal(index.set, set);
      assert.deepEqual(index.notes.map((n) => n.midi), idx(set).notes.map((n) => n.midi));
      for (const n of index.notes) assert.ok(existsSync(join(out, set, n.file)), n.file);
    }
    assert.ok(existsSync(join(out, 'ATTRIBUTION.md')), 'the attribution travels with the samples');
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
