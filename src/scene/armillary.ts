import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry,
  RepeatWrapping, RingGeometry, ShaderMaterial, SphereGeometry, type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { smooth } from '../path.ts';
import { RUNES } from './wordmark.ts';

/** Graduation marks and runes, like the engraved limb of a real armillary sphere. */
function engraving(withRunes: boolean): Texture {
  const c = document.createElement('canvas');
  c.width = 4096;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 5;
  g.strokeRect(-10, 9, c.width + 20, 110);
  const n = 90;
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * c.width;
    const len = i % 15 === 0 ? 74 : i % 5 === 0 ? 42 : 24;
    g.fillRect(x - 2.5, 12, 5, len);
  }
  if (withRunes) {
    g.font = '400 66px "Noto Sans Runic"';
    g.textAlign = 'center';
    RUNES.forEach((r, i) => g.fillText(r, ((i + 0.5) / RUNES.length) * c.width, 112));
  }
  const t = new CanvasTexture(c);
  t.wrapS = RepeatWrapping;
  t.repeat.x = 4;
  t.anisotropy = 8;
  return t;
}

function flip(geo: BufferGeometry) {
  const idx = geo.index!;
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i);
    idx.setX(i, idx.getX(i + 2));
    idx.setX(i + 2, a);
  }
  const n = geo.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return geo;
}

/** A flat metal hoop, facing +z. */
function hoop(r: number, h: number, t: number, engraved: MeshStandardMaterial, plain: MeshStandardMaterial) {
  const SEG = 256;
  const walls = mergeGeometries([
    new CylinderGeometry(r + t / 2, r + t / 2, h, SEG, 1, true),
    flip(new CylinderGeometry(r - t / 2, r - t / 2, h, SEG, 1, true)),
  ])!.rotateX(Math.PI / 2);
  const rims = mergeGeometries([
    new RingGeometry(r - t / 2, r + t / 2, SEG).translate(0, 0, h / 2),
    new RingGeometry(r - t / 2, r + t / 2, SEG).rotateX(Math.PI).translate(0, 0, -h / 2),
  ])!;
  const g = new Group();
  g.add(new Mesh(walls, engraved), new Mesh(rims, plain));
  return g;
}

const RAMP_UP = 4.7;
const HOLD = 1.4;
const RAMP_DOWN = 4.6;

/**
 * The three rings of the original Arkheon page: three axes, three directions,
 * the same slow drift and the same "awaken" curve (4.7 s up, 1.4 s hold, 4.6 s down).
 */
export function createArmillary(env: Texture) {
  const root = new Group();
  const mats: MeshStandardMaterial[] = [];
  const ring = (withRunes: boolean, color: string) => {
    const map = engraving(withRunes);
    const base = { color, metalness: 1, envMap: env, envMapIntensity: 1.5 };
    const engraved = new MeshStandardMaterial({ ...base, roughness: 0.34, emissive: new Color('#ffc65c'), emissiveMap: map, emissiveIntensity: 0.3 });
    const plain = new MeshStandardMaterial({ ...base, roughness: 0.2, emissive: new Color('#ffb84a'), emissiveIntensity: 0 });
    mats.push(engraved, plain);
    return [engraved, plain] as const;
  };
  const m1 = ring(true, '#c9a04c');
  const m2 = ring(false, '#b98d4e');
  const m3 = ring(true, '#d8c08a');

  const r1 = hoop(5.7, 0.42, 0.13, ...m1);
  const r2 = new Group();
  const pair = [hoop(4.86, 0.13, 0.09, ...m2), hoop(4.86, 0.13, 0.09, ...m2)];
  pair[0].position.z = 0.19;
  pair[1].position.z = -0.19;
  r2.add(...pair);
  const r3 = hoop(4.05, 0.32, 0.1, ...m3);
  const r3Axis = new Group();
  r3Axis.rotation.z = (55 * Math.PI) / 180;
  r3Axis.add(r3);

  const pin = new SphereGeometry(0.17, 24, 16);
  for (const y of [5.7, -5.7]) {
    const p = new Mesh(pin, m1[1]);
    p.position.y = y;
    r1.add(p);
  }
  for (const x of [4.86, -4.86]) {
    const p = new Mesh(pin, m2[1]);
    p.position.x = x;
    r2.add(p);
  }
  for (const y of [4.05, -4.05]) {
    const p = new Mesh(pin, m3[1]);
    p.position.y = y;
    r3.add(p);
  }

  const glowU = { uEnergy: { value: 0 }, uFinale: { value: 0 }, uTime: { value: 0 } };
  const glow = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({
      uniforms: glowU, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform float uEnergy,uFinale,uTime;
        void main(){ float d=length(vUv); float a=atan(vUv.y,vUv.x);
          float ray=.75+.25*sin(a*7.+uTime*.3)*sin(a*11.-uTime*.21);
          float g=pow(max(0.,1.-d),3.2)*(.1+.2*uEnergy+1.2*uFinale)*ray + pow(max(0.,1.-d*2.6),4.)*uFinale*2.4;
          gl_FragColor=vec4(mix(vec3(1.,.55,.2),vec3(1.,.86,.62),clamp(1.-d*1.6,0.,1.))*g,1.); }`,
    }),
  );
  glow.renderOrder = -1;

  const waveU = { uT: { value: 1 } };
  const wave = new Mesh(
    new PlaneGeometry(160, 160).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      uniforms: waveU, transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2,
      vertexShader: `varying vec2 vUv; varying float vZ; void main(){ vUv=uv*2.-1.; vec4 mv=modelViewMatrix*vec4(position,1.); vZ=-mv.z; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec2 vUv; varying float vZ; uniform float uT; void main(){ float d=length(vUv); float r=uT*.95+.05;
        float w=exp(-pow((d-r)*26.,2.))*(1.-uT)*step(d,1.); gl_FragColor=vec4(vec3(1.,.72,.38)*w*.7*smoothstep(12.,30.,vZ),1.); }`,
    }),
  );
  root.add(r1, r2, r3Axis, wave);

  let clock = -1; // < 0 means asleep
  let mult = 0;
  let peaked = false;
  const spin = { gyro: 0.35, a: 0.95, b: 0.75, c: 0.6 };
  const TAU = Math.PI * 2;

  return {
    root,
    glow,
    glowU,
    get energy() {
      return mult;
    },
    /** First click wakes the rings; a second click while they run lets them settle early. */
    awaken() {
      if (clock >= 0 && clock < RAMP_UP + HOLD) {
        clock = RAMP_UP + HOLD + RAMP_DOWN * Math.cbrt(1 - Math.min(mult, 1));
        return;
      }
      clock = RAMP_UP * Math.sqrt(mult);
      peaked = false;
    },
    /** Arrive already turning and glowing, then settle: shows what the rings can do. */
    arrive() {
      clock = RAMP_UP + HOLD + RAMP_DOWN * 0.45;
      peaked = true;
    },
    /** Returns true on the single frame in which the rings reach full speed. */
    update(dt: number, time: number) {
      let peak = false;
      if (clock >= 0) {
        clock += dt;
        const down = clock - RAMP_UP - HOLD;
        if (clock < RAMP_UP) mult = (clock / RAMP_UP) ** 2;
        else if (down < 0) {
          mult = 1;
          if (!peaked) peak = peaked = true;
        } else if (down < RAMP_DOWN) mult = 1 - (down / RAMP_DOWN) ** 3;
        else {
          mult = 0;
          clock = -1;
        }
        if (peak) waveU.uT.value = 0;
      }
      waveU.uT.value = Math.min(1, waveU.uT.value + dt / 2.6);
      wave.visible = waveU.uT.value < 1;

      const v = (idle: number, active: number) => (TAU / idle + (TAU / active - TAU / idle) * mult) * dt;
      spin.gyro += v(40, 14);
      spin.a += v(48, 5.6);
      spin.b -= v(36, 4.5);
      spin.c += v(60, 7.7);
      root.rotation.set(((6 + 16 * mult) * Math.PI) / 180 * Math.sin(spin.gyro), Math.sin(spin.gyro * 0.5) * 0.35, 0);
      r1.rotation.y = spin.a;
      r2.rotation.x = spin.b;
      r3.rotation.y = spin.c;

      // the middle ring lights first, then the inner one, then the outer one
      const lit = [smooth(0.2, 0.55, mult), smooth(0, 0.18, mult), smooth(0.07, 0.35, mult)];
      lit.forEach((e, i) => {
        mats[i * 2].emissiveIntensity = 0.3 + e * 1.25;
        mats[i * 2 + 1].emissiveIntensity = e * 0.16;
      });
      glowU.uEnergy.value = mult;
      glowU.uTime.value = time;
      return peak;
    },
  };
}
