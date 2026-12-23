/** All handling numbers in one place. SI units. */
export const H = 1 / 120;
export const CFG = {
  g: 9.81, slopeGain: 1.5, crr: .007,           // gravity along slope is exaggerated a little: shorter build-up, same terminal speed
  dragTuck: .00131, dragUp: .0021,              // terminal on 9 %: ~110 km/h tucked, ~86 km/h standing
  pushMax: 10.2, pushPeriod: .82, pushImpulse: 2.5, pumpAcc: .5, pumpMax: 21,
  footBrake: 5.2,
  kappa0: .42, aSteer: 8.3, aGrip: 9.4,         // tightest low-speed arc, lateral accel at full lean, hard limit of the wheels
  steerAttack: 32, steerRelease: 19, leanOmega: 32,
  assistFF: .88, assistAlign: 1.25,
  slideDecel: 6.5, slideLat: 11, slideMin: 3.2, slideOmega: 13,
  wobbleV: 28,
  gAir: 7.75, popMin: 3.0, popMax: 4.75, quickPop: 3.55, rampVyMax: 8.4, rampVyMin: 3.3, coyote: .15, buffer: .15, chargeT: .42,
  spinRate: 7.4,
  nearMiss: 1.7, clip: .28, r: .32, wallBail: 7, sideBail: 4.8, frontBail: 3.2, impactBail: 13.5,
  bailTime: 2.6, invuln: 2, respawnV: 8,
  board: .11,                                   // deck centre above wheel contact: flips rotate around this point
};
const T = Math.PI * 2;
/** flip/shuv/imp in turns. Sign: flip + = kickflip, shuv + = backside. */
export const FLIPS = {
  kickflip:   { name: '킥플립', flip: 1, shuv: 0, dur: .5, pts: 150 },
  heelflip:   { name: '힐플립', flip: -1, shuv: 0, dur: .5, pts: 150 },
  shuvit:     { name: '팝 셔빗', flip: 0, shuv: .5, dur: .44, pts: 120 },
  varialkick: { name: '배리얼 킥플립', flip: 1, shuv: .5, dur: .56, pts: 260 },
  varialheel: { name: '배리얼 힐플립', flip: -1, shuv: -.5, dur: .56, pts: 260 },
  tre:        { name: '360 플립', flip: 1, shuv: 1, dur: .64, pts: 420 },
  hardflip:   { name: '하드플립', flip: 1, shuv: -.5, dur: .58, pts: 340 },
  inward:     { name: '인워드 힐플립', flip: -1, shuv: .5, dur: .58, pts: 340 },
  impossible: { name: '임파서블', flip: 0, shuv: 0, imp: 1, dur: .6, pts: 380 },
  shuv360:    { name: '360 셔빗', flip: 0, shuv: 1, dur: .58, pts: 280 },
};
export const FLIP_MAP = { q: { n: 'kickflip', l: 'shuvit', r: 'varialkick', u: 'hardflip', d: 'shuv360' }, e: { n: 'heelflip', l: 'varialheel', r: 'tre', u: 'inward', d: 'impossible' } };
export const GRABS = { indy: ['인디', 200], melon: ['멜론', 220], stalefish: ['스테일피시', 280], nose: ['노즈 그랩', 220], tail: ['테일 그랩', 220], method: ['메서드', 320], japan: ['재팬 에어', 320], mute: ['뮤트', 240], rocket: ['로켓 에어', 340], airwalk: ['에어워크', 360] };
export const GRAB_MAP = { q: { n: 'indy', l: 'melon', r: 'stalefish', u: 'nose', d: 'tail' }, e: { n: 'method', l: 'japan', r: 'mute', u: 'rocket', d: 'airwalk' } };
/** closest pose the character rig knows for the rarer grabs */
export const GRAB_POSE = { japan: 'mute', rocket: 'nose', airwalk: 'nose' };
export const GRINDS = { fifty: ['50-50', 1], board: ['보드슬라이드', 1.35], fiveo: ['5-0', 1.3], nose: ['노즈그라인드', 1.4] };
export const TAU = T;
