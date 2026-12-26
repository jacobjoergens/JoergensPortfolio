// Shared camera controls for the 3D model pages.
//
// Turntable orbit (OrbitControls) around a fixed up axis, with damping so a
// drag eases out instead of stopping dead. Rhino models are Z-up, so pass
// up = [0, 0, 1] for those. The up axis is read once when the controls are
// built, which is why it is set here and not changed later.
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createOrbit(camera, domElement, { up = [0, 1, 0], pan = true } = {}) {
  camera.up.set(up[0], up[1], up[2]);
  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.1;
  controls.rotateSpeed = 0.6;
  controls.zoomSpeed = 0.8;
  controls.enablePan = pan;
  controls.screenSpacePanning = true;
  controls.update();
  controls.saveState();
  return controls;
}

// Adds the "drag to orbit" hint and a "Reset view" button to the viewer.
// The hint goes away on the first drag or zoom; the button then takes its
// place and eases the camera back to the last saved view.
export function attachViewerChrome(container, controls, camera, { hint: hintText } = {}) {
  if (!container || container.querySelector('.viewer-chrome')) return;
  const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

  const wrap = document.createElement('div');
  wrap.className = 'viewer-chrome';

  const hint = document.createElement('span');
  hint.className = 'viewer-hint';
  hint.textContent = hintText ?? (touch ? 'Drag to orbit, pinch to zoom' : 'Drag to orbit, scroll to zoom');

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'viewer-reset';
  reset.textContent = 'Reset view';
  reset.hidden = true;

  wrap.append(hint, reset);
  container.appendChild(wrap);

  controls.addEventListener('start', () => {
    hint.hidden = true;
    reset.hidden = false;
  });

  reset.addEventListener('click', () => {
    reset.hidden = true;
    const fromPos = camera.position.clone();
    const fromTarget = controls.target.clone();
    const toPos = controls.position0.clone();
    const toTarget = controls.target0.clone();
    const start = performance.now();
    const duration = 450;
    controls.enabled = false;
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const k = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(fromPos, toPos, k);
      controls.target.lerpVectors(fromTarget, toTarget, k);
      controls.update();
      if (t < 1) requestAnimationFrame(step);
      else controls.enabled = true;
    };
    requestAnimationFrame(step);
  });

  controls.__viewerReset = reset;
}

// Call after the code frames the model: that framing becomes the view
// "Reset view" returns to.
export function markHomeView(controls) {
  controls.update();
  controls.saveState();
  if (controls.__viewerReset) controls.__viewerReset.hidden = true;
}

export const Z_UP = [0, 0, 1];
