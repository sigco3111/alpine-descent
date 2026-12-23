import * as THREE from 'three';
/** ?posttest: calibration objects on the road in front of the start */
export function add(ctx) { const g = new THREE.Group(), s0 = +(ctx.Q.get('s') ?? 12) + 9, f = ctx.track.frame(s0); const put = (m, ds, d, h) => { ctx.track.point(s0 + ds, d, h, m.position); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), f.U); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const S = (o) => new THREE.MeshPhysicalMaterial(o); const sph = new THREE.SphereGeometry(.7, 64, 32), box = new THREE.BoxGeometry(1.2, 2.4, 1.2);
  put(new THREE.Mesh(new THREE.BoxGeometry(6.5, .06, 14), S({ color: 0x33363a, roughness: .12 })), 5, 0, .03); put(new THREE.Mesh(box, S({ color: 0xb01808, roughness: .8 })), 4, 1.6, 1.25); put(new THREE.Mesh(box, S({ color: 0xe8e4dc, roughness: .9 })), 6, -1.8, 1.25);
  put(new THREE.Mesh(sph, S({ color: 0x1144aa, roughness: .5, metalness: .3, clearcoat: 1, clearcoatRoughness: .05 })), 1.5, .2, .75); put(new THREE.Mesh(sph, S({ color: 0xffffff, roughness: .12, metalness: 1 })), 3, -2.2, .75); put(new THREE.Mesh(sph, S({ color: 0x55aa33, roughness: 1 })), 0, 2.4, .7);
  for (let i = 0; i < 12; i++) put(new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 1.2), S({ color: 0x888888 })), 9, -3 + i * .5, .6);
  const p = put(new THREE.Mesh(new THREE.PlaneGeometry(2, 1.4), new THREE.MeshBasicMaterial({ color: 0xffeedd, transparent: true, opacity: .4, depthWrite: false, side: 2 })), 2, 1, 1.4); p.castShadow = false; ctx.scene.add(g); }
