// Atlas rectangles in pixels (x,y from top-left) shared by canvas painter (main thread) and geometry workers.
export const ATLAS = 2048;
export const R = { white: [8, 8, 48, 48], plate: [0, 1792, 512, 128], plateR: [0, 1920, 512, 128], tread: [64, 0, 128, 128], sidewall: [0, 192, 2048, 64], honey: [256, 0, 256, 128], led: [512, 0, 1024, 128], post: [0, 288, 1536, 192], van: [0, 512, 1536, 384], bark: [0, 960, 512, 256], logend: [512, 960, 256, 256], hay: [768, 960, 256, 256], wood: [1024, 960, 512, 256], blur: [1536, 960, 256, 256], head: [1792, 960, 256, 256], vent: [1536, 0, 256, 128], hayend: [0, 1280, 256, 256], stripe: [256, 1280, 512, 128], gauge: [768, 1280, 256, 128], disc: [1024, 1280, 256, 256] };
/** uv offset for plate variant i (0..7): 4 columns x 2 banks */
export const plateOffset = i => [(i % 4) * .25, i >= 4 ? 256 / ATLAS : 0];
const I = 1 / ATLAS;
/** map u,v in 0..1 (v up) inside rect -> atlas uv (flipY texture) */
export const uvIn = (n, u, v, pad = 1.5) => { const r = R[n]; return [(r[0] + pad + u * (r[2] - 2 * pad)) * I, 1 - (r[1] + pad + (1 - v) * (r[3] - 2 * pad)) * I]; };
