import {
  ACESFilmicToneMapping, AmbientLight, CatmullRomCurve3, Color, HalfFloatType, MathUtils, PerspectiveCamera, PointLight, Quaternion,
  Scene, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, Matrix4,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { lerp, onArm, smooth } from '../path.ts';
import { createArmillary } from './armillary.ts';
import { bakeSky, bakeStudio, createDust, createGalaxy } from './cosmos.ts';
import { PLANETS } from './planets.ts';
import { createRocket } from './rocket.ts';
import { createWordmark, WORD_WIDTH } from './wordmark.ts';

const FOV = 40;
const RADII = [56, 80, 106, 132, 158];
const LIFT = [3, -4, 5, -3, 4];
/** Dust and streak colour at each stop. */
const TINT = ['#ffe2b0', '#ffc387', '#8fa8ff', '#7df0df', '#ffb27a', '#a8ccff', '#ffe2b0'];

const FINAL_SHADER = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGlitch: { value: 0 }, uSpeed: { value: 0 }, uRes: { value: new Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: /* glsl */ `
    varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uTime,uGlitch,uSpeed; uniform vec2 uRes;
    float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 uv=vUv, c=uv-.5; float beat=floor(uTime*7.); // slow enough not to strobe the whole screen
      float row=floor(uv.y*26.+h(vec2(beat,1.))*5.); float r=h(vec2(row,beat));
      uv.x+=(r-.5)*.09*uGlitch*step(.8,r);
      vec2 s=c*(dot(c,c)*(.006+.03*uSpeed))+vec2(.007*uGlitch,0.);
      vec3 col=vec3(texture2D(tDiffuse,uv+s).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-s).b);
      col*=1.-smoothstep(.35,.95,length(c*vec2(1.,.9)))*.55;
      col+=(h(gl_FragCoord.xy+fract(uTime)*91.7)-.5)*.028;
      gl_FragColor=vec4(col,1.);
    }`,
};

export interface Label { x: number; y: number; visible: boolean }

export interface Stage {
  /** 0 = origin, 1..5 = the apps, 6 = the whole galaxy. */
  setStop(stop: number): void;
  awaken(): void;
  glitch(amount: number): void;
  onFrame(cb: (stop: number, labels: Label[]) => void): void;
  /** For tests and screenshots: jump to a stop without flying there. */
  jump(stop: number): void;
}

export function createStage(canvas: HTMLCanvasElement, opts: { calm: boolean; small: boolean }): Stage {
  const { calm, small } = opts;
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const maxDpr = Math.min(devicePixelRatio, small ? 1.75 : 2);
  let dpr = maxDpr;

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 1400);
  const env = bakeStudio(renderer);
  scene.background = bakeSky(renderer, small ? 512 : 1024);

  const sun = new PointLight('#ffdcae', 3.1, 0, 0);
  scene.add(sun, new AmbientLight('#4a5480', 0.35));

  const word = createWordmark();
  const rings = createArmillary(env);
  const galaxy = createGalaxy(small ? 26000 : 70000);
  const dust = createDust(small ? 500 : 1100);
  const rocket = createRocket(env);
  const centers = RADII.map((r, i) => new Vector3(...onArm(r, LIFT[i])));
  const planets = PLANETS.map((make, i) => {
    const p = make(env);
    p.root.position.copy(centers[i]);
    scene.add(p.root);
    return p;
  });
  scene.add(word.mesh, rings.root, rings.glow, galaxy.points, dust.lines, rocket.root, rocket.trail);

  const N = PLANETS.length;
  const LAST = N + 1;
  const targets = [new Vector3(), ...centers, new Vector3()];

  // --- where the camera parks ---------------------------------------------------------------
  const parks: Vector3[] = [];
  const shifts: [number, number][] = [];
  let curve = new CatmullRomCurve3([new Vector3(), new Vector3(0, 0, 1)]);
  let portrait = false;
  function layout() {
    const w = innerWidth;
    const h = innerHeight;
    portrait = w / h < 0.95;
    const aspect = w / h;
    const tan = Math.tan(MathUtils.degToRad(FOV / 2));
    const fitWidth = (width: number) => width / 2 / (tan * aspect);
    parks.length = shifts.length = 0;
    // The first planet lies ahead of the origin, so the opening view already looks along the flight.
    const start = centers[0].clone().setY(0).normalize();
    parks.push(start.multiplyScalar(-Math.max(17.5, fitWidth(WORD_WIDTH + 1))).setY(2.6));
    shifts.push([0, portrait ? 0.05 : 0.035]);
    centers.forEach((c, i) => {
      const from = i ? centers[i - 1] : new Vector3();
      const side = i % 2 ? -1 : 1;
      const dir = c.clone().sub(from).setY(0).normalize().applyAxisAngle(new Vector3(0, 1, 0), 0.6 * side).negate();
      const dist = portrait ? Math.max(15, fitWidth(11)) : Math.max(15.5, fitWidth(21));
      parks.push(c.clone().addScaledVector(dir, dist).add(new Vector3(0, dist * 0.24, 0)));
      // +z of every planet faces the parked camera
      planets[i].root.lookAt(parks[i + 1]);
      shifts.push(portrait ? [0, 0.23] : [0.2 * side, 0]);
    });
    const far = portrait ? Math.max(330, fitWidth(330)) : Math.max(330, fitWidth(620));
    parks.push(new Vector3(0.42, 0.66, 0.62).normalize().multiplyScalar(far));
    shifts.push(portrait ? [0, 0.27] : [0.19, 0]);
    curve = new CatmullRomCurve3(parks, false, 'centripetal');

    camera.aspect = aspect;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    final.uniforms.uRes.value.set(w * dpr, h * dpr);
    galaxy.uniforms.uDpr.value = rocket.trailU.uDpr.value = dpr;
  }

  // --- post --------------------------------------------------------------------------------
  const composer = new EffectComposer(renderer, new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: small ? 2 : 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(4, 4), 0.5, 0.75, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const final = new ShaderPass(FINAL_SHADER);
  composer.addPass(final);

  // --- state -------------------------------------------------------------------------------
  let want = 0;
  let stop = 0;
  let time = 0;
  let glitch = 0;
  let nextGlitch = 3.5;
  let speed = 0;
  let born = 0;
  let frameCb: (stop: number, labels: Label[]) => void = () => {};
  const labels: Label[] = targets.slice(0, LAST).map(() => ({ x: 0, y: 0, visible: false }));

  const camPos = new Vector3();
  const lastCam = new Vector3();
  const camVel = new Vector3();
  const orbitA = new Vector3();
  const orbitB = new Vector3();
  const flight = new Vector3();
  const v = new Vector3();
  const qa = new Quaternion();
  const qb = new Quaternion();
  const mat = new Matrix4();
  const UP = new Vector3(0, 1, 0);
  const pointer = new Vector2();
  const lean = new Vector2();
  const tints = TINT.map((c) => new Color(c));

  addEventListener('pointermove', (e) => pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1), { passive: true });

  /** Where the rocket circles while the camera is parked at stop i. */
  function orbit(i: number, out: Vector3) {
    const r = i === 0 ? 7.3 : i === LAST ? 118 : 5.7;
    const a = time * (i === LAST ? 0.16 : 0.62) + i * 1.7;
    out.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    if (i !== LAST) out.applyAxisAngle(v.set(1, 0, 0), i % 2 ? -0.42 : 0.5).applyAxisAngle(v.set(0, 0, 1), i % 2 ? 0.3 : -0.38);
    else out.y = 16;
    return out.add(targets[i]);
  }

  const aimAt = (from: Vector3, to: Vector3, out: Quaternion) => out.setFromRotationMatrix(mat.lookAt(from, to, UP));

  function frame(dt: number) {
    time += dt;
    const before = stop;
    if (calm) stop = Math.round(want);
    else stop += (want - stop) * (1 - Math.exp(-dt * 3.4));
    if (Math.abs(want - stop) < 0.0004) stop = want;

    const i = Math.min(LAST - 1, Math.floor(stop));
    const f = stop - i;
    const hero = 1 - smooth(0.12, 0.42, stop);
    const finale = smooth(LAST - 0.75, LAST - 0.05, stop);

    // camera
    curve.getPoint(stop / LAST, camPos);
    if (finale > 0) camPos.applyAxisAngle(UP, time * 0.018 * finale);
    aimAt(camPos, targets[i], qa);
    aimAt(camPos, targets[i + 1], qb);
    camera.quaternion.copy(qa).slerp(qb, smooth(0.04, 0.6, f));
    const rate = dt > 0 ? Math.abs(stop - before) / dt : 0;
    speed += (Math.min(1, rate / 1.1) - speed) * (1 - Math.exp(-dt * 6));
    lean.lerp(pointer, 1 - Math.exp(-dt * 2.5));
    camera.position.copy(camPos);
    if (!calm) {
      const far = lerp(1, 16, finale);
      camera.position.add(v.set(lean.x * 0.9 * far, -lean.y * 0.6 * far, 0).applyQuaternion(camera.quaternion));
      camera.rotateY(lean.x * 0.035);
      camera.rotateX(-lean.y * -0.03);
    }
    camera.rotateZ((hero * 0.1 + Math.sin(f * Math.PI) * 0.12 * (i % 2 ? 1 : -1)) * (portrait ? 0.4 : 1));
    camera.fov = FOV + speed * 20;
    const sx = lerp(shifts[i][0], shifts[i + 1][0], smooth(0.25, 0.85, f));
    const sy = lerp(shifts[i][1], shifts[i + 1][1], smooth(0.25, 0.85, f));
    camera.setViewOffset(innerWidth, innerHeight, -sx * innerWidth, sy * innerHeight, innerWidth, innerHeight);
    camera.updateMatrixWorld();

    if (dt > 0) camVel.lerp(v.subVectors(camPos, lastCam).divideScalar(dt), 1 - Math.exp(-dt * 8));
    lastCam.copy(camPos);

    // glitch: on its own every few seconds near the origin, and at the peak of an awakening
    if (!calm && stop < 0.3) {
      nextGlitch -= dt;
      if (nextGlitch <= 0) {
        glitch = Math.max(glitch, 0.5 + Math.random() * 0.35);
        nextGlitch = 4.5 + Math.random() * 4.5;
      }
    }
    if (rings.update(dt, time)) glitch = 1.25;
    glitch = Math.max(0, glitch - dt * 1.9);
    const energy = rings.energy;

    // the name
    born = Math.min(1, born + dt / 1.6);
    word.uniforms.uTime.value = time;
    word.uniforms.uGlitch.value = Math.max(glitch, (1 - born) * 0.9, smooth(0.08, 0.4, stop) * 1.1) * (calm ? 0 : 1);
    word.uniforms.uEnergy.value = smooth(0.4, 0.9, energy);
    word.uniforms.uOpacity.value = hero * (calm ? 1 : smooth(0, 0.6, born));
    word.mesh.visible = hero > 0.001;
    word.mesh.quaternion.copy(camera.quaternion);
    word.mesh.scale.setScalar(1 + energy * 0.045);

    rings.glow.quaternion.copy(camera.quaternion);
    rings.glow.scale.setScalar(lerp(34, 150, finale));
    rings.glowU.uFinale.value = finale;
    rings.root.scale.setScalar(lerp(1, 3.4, finale));

    planets.forEach((p, k) => {
      const seen = Math.abs(stop - (k + 1)) < 1.35 || finale > 0;
      p.root.visible = seen;
      p.root.scale.setScalar(lerp(1, portrait ? 3.4 : 2.7, finale));
      if (seen) p.update(time);
    });

    sun.intensity = lerp(0.7, 3, smooth(0.1, 0.6, stop));

    galaxy.uniforms.uTime.value = time;
    galaxy.uniforms.uFinale.value = finale;
    galaxy.uniforms.uBoost.value = energy * hero;
    dust.uniforms.uCam.value.copy(camPos);
    dust.uniforms.uSpeed.value = speed;
    dust.uniforms.uStretch.value.copy(camVel).multiplyScalar(-0.07).clampLength(0, 9);
    dust.uniforms.uColor.value.lerpColors(tints[i], tints[i + 1], f);

    // rocket: circles the stop, or flies just ahead of the camera on the way to the next one
    orbit(i, orbitA);
    orbit(i + 1, orbitB);
    const scale = lerp(1, 13, smooth(0.35, 1, finale));
    flight.set((portrait ? 0.4 : 1.6) * Math.sin(time * 0.9) * scale, (-1.1 + Math.sin(time * 1.4) * 0.5) * scale, -11 * scale).applyQuaternion(camera.quaternion).add(camPos);
    const inFlight = smooth(0.06, 0.36, f) * (1 - smooth(0.64, 0.94, f));
    const pos = orbitA.lerp(orbitB, smooth(0.4, 0.6, f)).lerp(flight, inFlight);
    rocket.update(pos, scale, 0.35 + speed * 1.5 + energy * hero * 0.6, dt, time);

    if (finale > 0.5) {
      labels.forEach((l, k) => {
        v.copy(targets[k]).project(camera);
        l.x = (v.x * 0.5 + 0.5) * innerWidth;
        l.y = (-v.y * 0.5 + 0.5) * innerHeight;
        l.visible = finale > 0.92;
      });
    } else for (const l of labels) l.visible = false;

    bloom.strength = 0.4 + energy * hero * 0.12 + speed * 0.2;
    final.uniforms.uTime.value = time;
    final.uniforms.uGlitch.value = calm ? 0 : glitch * 0.55 * hero;
    final.uniforms.uSpeed.value = speed;
    composer.render(dt);
    frameCb(stop, labels);
  }

  // --- loop --------------------------------------------------------------------------------
  let prev = 0;
  let slow = 0;
  let samples = 0;
  let still = false;
  function tick(now: number) {
    requestAnimationFrame(tick);
    const raw = prev ? (now - prev) / 1000 : 0;
    prev = now;
    if (calm) {
      // nothing moves by itself: draw only when the visitor has gone somewhere else
      if (still && Math.round(want) === stop) return;
      frame(0);
      still = true;
      return;
    }
    frame(Math.min(raw, 0.05));
    // give up resolution before giving up smoothness
    if (raw > 0 && raw < 0.25) {
      samples++;
      if (raw > 1 / 42) slow++;
      if (samples === 90) {
        if (slow > 45 && dpr > 0.8) {
          dpr = Math.max(0.75, dpr * 0.8);
          layout();
        }
        samples = slow = 0;
      }
    }
  }

  layout();
  addEventListener('resize', () => {
    layout();
    still = false;
  });
  if (calm) time = 6;
  else rings.arrive();
  requestAnimationFrame(tick);

  return {
    setStop: (s) => void (want = s),
    awaken: () => {
      if (calm) return;
      rings.awaken();
      glitch = Math.max(glitch, 0.6);
    },
    glitch: (a) => void (glitch = Math.max(glitch, a)),
    onFrame: (cb) => void (frameCb = cb),
    jump: (s) => {
      want = stop = s;
      still = false;
    },
  };
}
