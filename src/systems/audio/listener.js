/* Shared listener frame: camera position + right/forward axes, no allocations. rel() fills L.dist / L.pan / L.front for a world point */
export const L = { x: 0, y: 0, z: 0, rx: 1, rz: 0, fx: 0, fz: -1, dist: 0, pan: 0, front: 0 };
export function setListener(cam) { const e = cam.matrixWorld.elements; L.x = e[12]; L.y = e[13]; L.z = e[14]; let m = Math.hypot(e[0], e[2]) || 1; L.rx = e[0] / m; L.rz = e[2] / m; m = Math.hypot(e[8], e[10]) || 1; L.fx = -e[8] / m; L.fz = -e[10] / m; }
export function rel(x, y, z) { const dx = x - L.x, dy = y - L.y, dz = z - L.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || .01; L.dist = d; L.pan = (dx * L.rx + dz * L.rz) / d; L.front = (dx * L.fx + dz * L.fz) / d; return d; }
/** tolerant position reader: Vector3 | {pos} | {position} | Object3D | {x,z} | [x,y,z] */
export function readPos(o, out) { if (!o) return false; const p = Array.isArray(o) ? null : o.pos ?? o.position ?? o; if (p) { if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) return false; out.x = p.x; out.y = Number.isFinite(p.y) ? p.y : 0; out.z = p.z; return true; } if (!Number.isFinite(o[0])) return false; out.x = o[0]; out.y = o[1]; out.z = o[2]; return true; }
