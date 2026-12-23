// Skeleton + bind pose. Model space: +Y up, faces +Z, LEFT = +X. Bind pose is a relaxed half-bent stance so skinning stays clean in riding crouches.
// Limb bones: local -Y runs down the bone, +Z is the front (knee / inside of elbow). Hand: thumb +Z, palm medial. Foot: +Z toes, sole down.
import * as THREE from 'three';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const NAMES = ['hips', 'spine1', 'spine2', 'chest', 'neck', 'head', 'clavL', 'upperL', 'foreL', 'handL', 'fingersL', 'clavR', 'upperR', 'foreR', 'handR', 'fingersR', 'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR', 'hood', 'pack'];
export const B = Object.fromEntries(NAMES.map((n, i) => [n, i]));
export const LEN = { upper: .28, fore: .25, thigh: .42, shin: .41, ankle: .088, ball: .118, knuckle: .088 };
export const J = {}; // bind joint positions
J.hips = V(0, .90, 0); J.spine1 = V(0, 1.0, -.006); J.spine2 = V(0, 1.12, -.012); J.chest = V(0, 1.25, -.012); J.neck = V(0, 1.445, -.018); J.head = V(0, 1.53, .008);
J.hood = V(0, 1.42, -.10); J.pack = V(0, 1.22, -.13);
const qb = {}; const X = V(1, 0, 0);
/** basis quaternion: -Y along dir, +Z as close as possible to front */
const _x = V(), _y = V(), _z = V(), _m = new THREE.Matrix4();
export function limbQuat(dir, front, out) { _y.copy(dir).multiplyScalar(-1).normalize(); _z.copy(front).addScaledVector(_y, -front.dot(_y)); if (_z.lengthSq() < 1e-8) _z.set(0, 0, 1).addScaledVector(_y, -_y.z); _z.normalize(); _x.crossVectors(_y, _z); _m.makeBasis(_x, _y, _z); return out.setFromRotationMatrix(_m); }
/** basis quaternion from a bone direction and the hinge axis (+X) of the limb's bend plane: never flips, however deep the bend */
export function hingeQuat(dir, axis, out) { _y.copy(dir).multiplyScalar(-1).normalize(); _x.copy(axis).addScaledVector(_y, -axis.dot(_y)).normalize(); _z.crossVectors(_x, _y); _m.makeBasis(_x, _y, _z); return out.setFromRotationMatrix(_m); }
for (const [S, s] of [['L', 1], ['R', -1]]) {
  J['clav' + S] = V(.03 * s, 1.41, .01); J['upper' + S] = V(.182 * s, 1.388, -.016);
  const ud = V(.60 * s, -.80, .04).normalize(), fd = V(.44 * s, -.80, .40).normalize();
  J['fore' + S] = J['upper' + S].clone().addScaledVector(ud, LEN.upper); J['hand' + S] = J['fore' + S].clone().addScaledVector(fd, LEN.fore);
  const pole = V(0, .3, 1); qb['upper' + S] = limbQuat(ud, pole, new THREE.Quaternion()); qb['fore' + S] = limbQuat(fd, pole, new THREE.Quaternion()); qb['hand' + S] = qb['fore' + S].clone(); qb['fingers' + S] = qb['fore' + S].clone();
  J['fingers' + S] = V(0, -LEN.knuckle, 0).applyQuaternion(qb['hand' + S]).add(J['hand' + S]);
  J['thigh' + S] = V(.092 * s, .865, .002); const td = V(.07 * s, -.93, .34).normalize(), sd = V(.03 * s, -.94, -.33).normalize();
  J['shin' + S] = J['thigh' + S].clone().addScaledVector(td, LEN.thigh); J['foot' + S] = J['shin' + S].clone().addScaledVector(sd, LEN.shin);
  qb['thigh' + S] = limbQuat(td, V(0, 0, 1), new THREE.Quaternion()); qb['shin' + S] = limbQuat(sd, V(0, 0, 1), new THREE.Quaternion());
  J['toe' + S] = J['foot' + S].clone().add(V(0, -.06, LEN.ball));
}
export const QB = qb;
export function createSkeleton() {
  const bones = NAMES.map(n => { const b = new THREE.Bone(); b.name = n; b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; return b; }), one = V(1, 1, 1), id = new THREE.Quaternion();
  const inv = NAMES.map(n => new THREE.Matrix4().compose(J[n], qb[n] ?? id, one).invert());
  bones.forEach((b, i) => b.matrixWorld.copy(inv[i]).invert());
  const skeleton = new THREE.Skeleton(bones, inv);
  return { bones, skeleton, pos: NAMES.map(n => J[n].clone()), quat: NAMES.map(n => (qb[n] ?? id).clone()), commit() { for (let i = 0; i < bones.length; i++) { bones[i].matrixWorld.compose(this.pos[i], this.quat[i], one); } } };
}
/** transform a mesh modelled in the bone's local space to bind space */
export function toBind(m, bone) { const M = new THREE.Matrix4().compose(J[bone], qb[bone] ?? new THREE.Quaternion(), V(1, 1, 1)), v = V(); for (let i = 0; i < m.position.length; i += 3) { v.fromArray(m.position, i).applyMatrix4(M).toArray(m.position, i); v.fromArray(m.normal, i).transformDirection(M).toArray(m.normal, i); } return m; }
