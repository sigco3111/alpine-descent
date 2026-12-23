/* "Passhöhe" - original score, D major, 116 bpm. Chords carry explicit voicings (pad, arpeggio, bass) so that every change is voice-led by hand. */
export const BPM = 116;
const N = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midi = s => { const m = /^([A-G])(#|b)?(\d)$/.exec(s); return N[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12; };
const V = s => s.split(' ').map(midi), C = (bass, pad, arp, fifth) => ({ bass: midi(bass), fifth: midi(fifth), pad: V(pad), arp: V(arp) });
export const CH = {
  D:    C('D2', 'A3 D4 E4 F#4', 'D3 A3 D4 F#4 A4', 'A1'),   Dmaj: C('D2', 'A3 D4 F#4 A4', 'D3 A3 D4 F#4 A4', 'A1'),
  'A/C#': C('C#2', 'A3 C#4 E4 A4', 'C#3 A3 C#4 E4 A4', 'A1'), A: C('A1', 'A3 C#4 E4 A4', 'A2 E3 A3 C#4 E4', 'E2'), Asus: C('A1', 'A3 D4 E4 A4', 'A2 E3 A3 D4 E4', 'E2'),
  Bm7:  C('B1', 'A3 D4 F#4 A4', 'B2 F#3 D4 F#4 A4', 'F#2'), Bm: C('B1', 'B3 D4 F#4 B4', 'B2 F#3 B3 D4 F#4', 'F#2'),
  Gmaj9: C('G1', 'B3 D4 F#4 A4', 'G2 D3 B3 D4 F#4', 'D2'),  G: C('G1', 'B3 D4 G4 B4', 'G2 D3 B3 D4 G4', 'D2'), 'G/B': C('B1', 'B3 D4 G4 B4', 'B2 G3 B3 D4 G4', 'G1'),
  'D/F#': C('F#2', 'A3 D4 F#4 A4', 'F#2 A3 D4 F#4 A4', 'D2'), Em7: C('E2', 'B3 D4 G4 B4', 'E3 B3 D4 G4 B4', 'B1'), Em9: C('E2', 'B3 D4 F#4 G4', 'E3 B3 F#4 G4 B4', 'B1'),
  'F#m7': C('F#1', 'A3 C#4 E4 A4', 'F#2 C#3 A3 C#4 E4', 'C#2') };
// melody: "note:sixteenths" ; '-' = rest
const mel = s => { const o = []; let t = 0; for (const x of s.trim().split(/\s+/)) { if (x === '|') continue; const [n, l] = x.split(':'); if (n !== '-') o.push([t, midi(n), +l]); t += +l; } if (t % 16) throw new Error('melody does not fill its bars: ' + t); const by = Array.from({ length: t / 16 * 16 }, () => null); for (const e of o) by[e[0]] = e; return by; };
export const MEL = {
  // A: rising call with the alpine leap of a sixth, answered by a falling step line
  A: mel(`D5:2 F#5:2 A5:6 F#5:2 B5:4 | A5:6 E5:2 E5:4 C#5:2 D5:2 | F#5:6 D5:2 F#5:4 A5:4 | B5:8 A5:2 G5:2 F#5:4 |
          D5:2 F#5:2 A5:6 B5:2 D6:4 | B5:6 G5:2 D6:4 B5:4 | G5:6 B5:2 A5:4 G5:2 F#5:2 | E5:6 D5:2 C#5:8`),
  // B: lower, conversational, Dorian-tinted
  B: mel(`B4:4 D5:2 F#5:6 E5:4 | D5:6 B4:2 D5:8 | A4:4 D5:2 F#5:6 G5:2 F#5:2 | E5:10 C#5:2 E5:4 |
          G5:6 F#5:2 E5:4 D5:4 | F#5:6 E5:2 D5:8 | B4:2 D5:2 G5:6 F#5:2 E5:4 | E5:8 C#5:4 A4:4`),
  // C: chorus over IV-V-vi-I
  C: mel(`D6:6 B5:2 G5:4 B5:4 | C#6:6 A5:2 E5:4 A5:4 | D6:4 C#6:2 B5:2 F#5:4 B5:4 | A5:10 F#5:2 A5:4 |
          B5:4 A5:2 G5:2 B5:4 D6:4 | C#6:4 E6:4 C#6:4 A5:4 | G5:4 A5:2 B5:6 D6:4 | C#6:8 B5:4 A5:4`),
  // T: terse ostinato for the cliff
  T: mel(`B4:2 -:1 F#5:3 E5:2 -:2 F#5:2 D5:4 | B4:2 -:1 F#5:3 G5:2 -:2 F#5:2 D5:4 | B4:2 -:1 D5:3 G5:2 -:2 F#5:2 D5:4 | A4:2 -:1 D5:3 F#5:2 -:2 E5:2 C#5:4 |
          B4:2 -:1 F#5:3 E5:2 -:2 F#5:2 D5:4 | B4:2 -:1 F#5:3 G5:2 -:2 A5:2 B5:4 | B5:4 A5:2 G5:4 F#5:2 E5:4 | F#5:6 E5:2 C#5:8`),
  // M: menu - theme A at half the density
  M: mel(`D5:4 F#5:4 A5:8 | E5:12 -:4 | F#5:4 D5:4 A5:8 | B5:6 A5:2 F#5:8 | D5:4 F#5:4 A5:4 B5:4 | D6:8 B5:8 | G5:6 A5:2 B5:4 A5:4 | E5:16`) };
// alphorn answers: natural harmonics only [bar, step, note, sixteenths]
export const HORN = { A: [[0, 8, 'F#4', 8], [2, 0, 'D4', 12], [4, 8, 'A4', 8], [5, 0, 'D4', 14], [7, 0, 'A3', 14]], C: [[0, 0, 'D4', 14], [1, 0, 'A4', 14], [2, 0, 'F#4', 14], [3, 0, 'D4', 14], [4, 0, 'D4', 14], [5, 0, 'A4', 14], [7, 0, 'A3', 14]], M: [[1, 0, 'A3', 14], [3, 8, 'D4', 8], [5, 0, 'D4', 14], [7, 0, 'A3', 14]] };
for (const k in HORN) HORN[k] = HORN[k].map(([b, s, n, l]) => [b * 16 + s, midi(n), l]);
const P = s => s.split(' ');
export const SECTIONS = {
  menu:     { prog: P('D A/C# Bm7 Gmaj9 D/F# G Em7 A'), mel: ['M', null, 'M', 'M'], lead: 'hack', horn: 'M', arp: 'calm', bass: 'long', drums: 'none', max: .32 },
  count:    { prog: P('Em9 Em9 Gmaj9 Gmaj9 Asus Asus A A'), mel: [null], lead: 'hack', arp: 'eight', bass: 'pedal', drums: 'build', max: .5 },
  summit:   { prog: P('D A/C# Bm7 Gmaj9 D/F# G Em7 A'), mel: ['A', 'A', null, 'A'], lead: 'hack', horn: 'A', arp: 'eight', bass: 'drive', drums: 'drive', max: 1 },
  hairpins: { prog: P('Bm G Dmaj A/C# Em7 Bm G A'), mel: ['B', null, 'B', 'B'], lead: 'gtr', arp: 'six', bass: 'pulse', drums: 'break', max: 1 },
  cliff:    { prog: P('Bm Em9 G F#m7 Bm Em9 Em7 F#m7'), mel: ['T', null, 'T', 'T'], lead: 'syn', arp: 'six', bass: 'pulse', drums: 'half', max: 1 },
  forest:   { prog: P('Bm G Dmaj A/C# Em7 Bm G A'), mel: ['B', 'B', null, 'B'], lead: 'hack', arp: 'eight', bass: 'bounce', drums: 'break', max: 1 },
  meadow:   { prog: P('G A Bm7 D/F# G A Em7 A'), mel: ['C', 'C', null, 'C'], lead: 'hack', horn: 'C', arp: 'six', bass: 'drive', drums: 'drive', max: 1 },
  village:  { prog: P('D A/C# Bm7 Gmaj9 D/F# G Em7 A'), mel: ['A', 'A', null, 'A'], lead: 'gtr', horn: 'A', arp: 'eight', bass: 'bounce', drums: 'folk', max: 1 },
  lake:     { prog: P('G A Bm7 D/F# G A Em7 A'), mel: ['C', 'C', 'A', 'C'], lead: 'hack', horn: 'C', arp: 'six', bass: 'drive', drums: 'drive', max: 1 },
};
SECTIONS.lake.mel[2] = null; // theme A does not fit these changes; breathe instead
export const PENTA = V('D5 E5 F#5 A5 B5 D6 E6 F#6 A6 B6 D7');
