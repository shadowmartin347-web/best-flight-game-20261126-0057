// Aircraft models: the player plane and the AI traffic planes, built from
// primitives so the aircraft looks built, not drawn.
import * as THREE from 'three';

// A single-prop bush plane in Ember Coast Airways livery (teal + cream).
export function buildPlayerAircraft() {
  const plane = new THREE.Group();
  plane.name = 'playerAircraft';
  const teal = new THREE.MeshLambertMaterial({ color: 0x0e7c7b });
  const cream = new THREE.MeshLambertMaterial({ color: 0xf2e8d5 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x22303a });
  const metal = new THREE.MeshLambertMaterial({ color: 0x9aa5ad });

  // Fuselage: tapered cylinder along -Z (nose forward = -Z).
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.55, 7.4, 12), teal);
  body.rotation.x = Math.PI / 2;
  body.position.z = 0.4;
  plane.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.6, 12), cream);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -3.9;
  plane.add(nose);
  // Canopy (glass, emissive at night).
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 14, 10),
    new THREE.MeshLambertMaterial({ color: 0x9fd4ff, emissive: 0x2a4a66, emissiveIntensity: 0.7 }),
  );
  canopy.scale.set(0.9, 0.75, 1.7);
  canopy.position.set(0, 0.75, -1.2);
  canopy.name = 'canopy';
  plane.add(canopy);
  // Wings.
  const wing = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.22, 1.9), cream);
  wing.position.set(0, 0.05, -0.6);
  plane.add(wing);
  const wingTipL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.5, 1.9), teal);
  wingTipL.position.set(-5.85, 0.05, -0.6);
  plane.add(wingTipL);
  const wingTipR = wingTipL.clone();
  wingTipR.position.x = 5.85;
  plane.add(wingTipR);
  // Tail.
  const tailH = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.18, 1.1), teal);
  tailH.position.set(0, 0.25, 3.9);
  plane.add(tailH);
  const tailV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.7, 1.3), teal);
  tailV.position.set(0, 0.9, 3.9);
  plane.add(tailV);
  // Propeller (spins with throttle) + spinner.
  const prop = new THREE.Group();
  prop.name = 'propeller';
  const bladeMat = new THREE.MeshLambertMaterial({ color: 0x1c1c1c });
  for (const a of [0, Math.PI]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.4, 0.12), bladeMat);
    blade.rotation.z = a;
    prop.add(blade);
  }
  prop.position.z = -4.75;
  plane.add(prop);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.8, 10), metal);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -4.8;
  plane.add(spinner);
  // Landing gear: two wheels + tail wheel.
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10);
  for (const x of [-1.1, 1.1]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 6), dark);
    strut.position.set(x, -0.9, -1.4);
    plane.add(strut);
    const wheel = new THREE.Mesh(wheelGeo, dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, -1.45, -1.4);
    plane.add(wheel);
  }
  // Nav lights: red left, green right, white tail strobe.
  const mkLight = (color, x, y, z) => {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color }));
    l.position.set(x, y, z);
    l.name = 'navLight';
    plane.add(l);
    return l;
  };
  mkLight(0xff2222, -5.9, 0.05, -0.6);
  mkLight(0x22ff66, 5.9, 0.05, -0.6);
  mkLight(0xffffff, 0, 0.4, 4.35);
  // Instrument panel: canvas-texture dials, lit, visible from the cockpit.
  const panelCanvas = document.createElement('canvas');
  panelCanvas.width = 512; panelCanvas.height = 128;
  const panelTex = new THREE.CanvasTexture(panelCanvas);
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 0.85),
    new THREE.MeshBasicMaterial({ map: panelTex }),
  );
  panel.position.set(0, 0.35, -2.6);
  panel.rotation.x = -0.35;
  panel.name = 'instrumentPanel';
  plane.add(panel);
  plane.userData.panelCanvas = panelCanvas;
  plane.userData.panelTexture = panelTex;
  return plane;
}

export function drawInstrumentPanel(plane, state) {
  const canvas = plane.userData.panelCanvas;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#10141a';
  ctx.fillRect(0, 0, 512, 128);
  const dial = (cx, label, value, max, unit) => {
    ctx.beginPath(); ctx.arc(cx, 64, 46, 0, Math.PI * 2);
    ctx.fillStyle = '#0a2a1e'; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = '#39ff88'; ctx.stroke();
    const a = -Math.PI * 0.75 + (Math.min(value / max, 1) * Math.PI * 1.5);
    ctx.beginPath(); ctx.moveTo(cx, 64);
    ctx.lineTo(cx + Math.cos(a) * 38, 64 + Math.sin(a) * 38);
    ctx.lineWidth = 4; ctx.strokeStyle = '#ffdd55'; ctx.stroke();
    ctx.fillStyle = '#e8fff2'; ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, 118);
    ctx.font = 'bold 20px monospace';
    ctx.fillText(String(Math.round(value)) + unit, cx, 40);
  };
  dial(70, 'ALT ft', state.altFt, 9000, '');
  dial(256, 'KTS', state.speedKts, 200, '');
  dial(442, 'HDG', state.headingDeg, 360, '°');
  plane.userData.panelTexture.needsUpdate = true;
}

// Small AI traffic plane (high-wing, white + orange), simpler than the player.
export function buildTrafficAircraft(color = 0xe8e8e8) {
  const plane = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color });
  const accent = new THREE.MeshLambertMaterial({ color: 0xe07830 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.45, 6, 10), bodyMat);
  body.rotation.x = Math.PI / 2;
  plane.add(body);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(9, 0.18, 1.5), accent);
  wing.position.set(0, 0.55, -0.4);
  plane.add(wing);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(3, 0.15, 0.9), accent);
  tail.position.set(0, 0.2, 3.1);
  plane.add(tail);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  light.position.set(0, 0.3, 3.5);
  plane.add(light);
  return plane;
}
