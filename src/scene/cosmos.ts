import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, CubeCamera, HalfFloatType, LineSegments, Mesh,
  PMREMGenerator, PlaneGeometry, MeshBasicMaterial, Points, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLCubeRenderTarget,
  type WebGLRenderer,
} from 'three';
import { ARM_TIGHTNESS } from '../path.ts';
import { NOISE } from './glsl.ts';

const gauss = () => {
  let s = 0;
  for (let i = 0; i < 4; i++) s += Math.random();
  return (s - 2) / 0.58;
};

/** Two spiral arms of points. The app planets sit on the first arm. */
export function createGalaxy(count: number) {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const core = new Float32Array(count);
  const warm = new Color('#ffc98a');
  const rose = new Color('#d9747f');
  const cool = new Color('#6f8fe0');
  const c = new Color();
  for (let i = 0; i < count; i++) {
    const isCore = i < count * 0.16;
    let r: number, a: number, y: number;
    if (isCore) {
      r = Math.abs(gauss()) * 17;
      a = Math.random() * Math.PI * 2;
      y = gauss() * 5 * Math.exp(-r / 26);
    } else {
      r = 34 + Math.pow(Math.random(), 0.8) * 165;
      const arm = Math.random() < 0.5 ? 0 : Math.PI;
      const loose = Math.random() < 0.3 ? 1.15 : 0.24;
      a = ARM_TIGHTNESS * Math.log(r / 20) + arm + gauss() * loose;
      y = gauss() * (1.2 + 5 * Math.exp(-r / 60));
    }
    pos.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3);
    const t = r / 190;
    if (t < 0.38) c.lerpColors(warm, rose, t / 0.38);
    else c.lerpColors(rose, cool, Math.min(1, (t - 0.38) / 0.36));
    const l = 0.45 + Math.random() * 0.75;
    col.set([c.r * l, c.g * l, c.b * l], i * 3);
    size[i] = Math.random() < 0.02 ? 2.6 + Math.random() * 2 : 0.7 + Math.random() * 0.9;
    core[i] = isCore ? 1 : 0;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('color', new BufferAttribute(col, 3));
  geo.setAttribute('aSize', new BufferAttribute(size, 1));
  geo.setAttribute('aCore', new BufferAttribute(core, 1));
  const uniforms = { uTime: { value: 0 }, uDpr: { value: 1 }, uFinale: { value: 0 }, uBoost: { value: 0 } };
  const mat = new ShaderMaterial({
    uniforms, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: /* glsl */ `attribute float aSize,aCore; uniform float uTime,uDpr,uFinale,uBoost; varying vec3 vC;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); float d=-mv.z;
        float tw=.72+.28*sin(uTime*1.3+position.x*3.1+position.z*1.7);
        float near=smoothstep(8.,26.,d);
        vC=color*tw*near*mix(1.,uFinale,aCore)*(.8+uFinale*.5+uBoost*1.4);
        gl_PointSize=clamp(aSize*70./max(d,1.),1.15,4.5)*uDpr; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vC*smoothstep(.5,.05,d),1.); }`,
  });
  const points = new Points(geo, mat);
  points.frustumCulled = false;
  return { points, uniforms };
}

/** Close dust around the camera. At rest it is a few specks; in flight it stretches into streaks. */
export function createDust(count: number) {
  const BOX = 70;
  const pos = new Float32Array(count * 6);
  const end = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const p = [Math.random() * BOX, Math.random() * BOX, Math.random() * BOX];
    pos.set([...p, ...p], i * 6);
    end[i * 2 + 1] = 1;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('aEnd', new BufferAttribute(end, 1));
  const uniforms = { uCam: { value: new Vector3() }, uStretch: { value: new Vector3() }, uColor: { value: new Color('#ffe2b0') }, uSpeed: { value: 0 } };
  const mat = new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: /* glsl */ `attribute float aEnd; uniform vec3 uCam,uStretch; uniform float uSpeed; varying float vA;
      void main(){ const float B=${BOX.toFixed(1)}; vec3 p=mod(position-uCam,B)-B*.5; float d=length(p);
        vA=smoothstep(B*.5,B*.22,d)*smoothstep(1.5,5.,d)*(1.-aEnd*.9)*(.1+.9*uSpeed);
        vec4 mv=viewMatrix*vec4(p+uCam+uStretch*aEnd+vec3(.03)*aEnd,1.); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; uniform vec3 uColor; void main(){ gl_FragColor=vec4(uColor*vA,1.); }`,
  });
  const lines = new LineSegments(geo, mat);
  lines.frustumCulled = false;
  return { lines, uniforms };
}

/** Distant stars and faint nebulae, painted once into a cube texture so they cost nothing per frame. */
export function bakeSky(renderer: WebGLRenderer, size: number) {
  const mat = new ShaderMaterial({
    side: BackSide, depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */ `varying vec3 vD; ${NOISE}
      float stars(vec3 d,float s,float cut){ vec3 p=d*s; vec3 i=floor(p); float h=hash1(i); vec3 o=vec3(hash1(i+3.1),hash1(i+5.7),hash1(i+9.3))*.6+.2;
        return step(cut,h)*smoothstep(.16,.0,length(fract(p)-o))*(.3+.7*hash1(i+1.7)); }
      void main(){ vec3 d=normalize(vD);
        float n=fbm(d*2.1+3.), m=fbm(d*3.7-n*2.2);
        float cloud=smoothstep(.46,.86,n*.55+m*.62);
        vec3 c=vec3(.0065,.006,.0135);
        c+=mix(vec3(.05,.018,.075),vec3(.012,.05,.075),smoothstep(.3,.7,fbm(d*1.3+9.)))*cloud;
        c+=vec3(.1,.045,.02)*pow(cloud,3.)*.8;
        c+=vec3(.95,.93,1.)*stars(d,95.,.986)*.9+vec3(1.,.8,.6)*stars(d,52.,.992)*1.1;
        gl_FragColor=vec4(c,1.); }`,
  });
  const scene = new Scene();
  scene.add(new Mesh(new SphereGeometry(10, 48, 32), mat));
  const target = new WebGLCubeRenderTarget(size, { type: HalfFloatType });
  new CubeCamera(0.1, 50, target).update(renderer, scene);
  mat.dispose();
  return target.texture;
}

/** A small studio for the metal to reflect: warm key, cold rim, dark everywhere else. */
export function bakeStudio(renderer: WebGLRenderer) {
  const scene = new Scene();
  scene.add(new Mesh(new SphereGeometry(20, 32, 16), new MeshBasicMaterial({ color: new Color(0.02, 0.018, 0.035), side: BackSide })));
  const panel = (color: Color, w: number, h: number, at: [number, number, number]) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color, side: 2 }));
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  panel(new Color(9, 6.4, 3.4), 9, 4, [6, 9, 8]);
  panel(new Color(5, 3.4, 1.7), 3, 12, [-11, 1, 6]);
  panel(new Color(1.2, 2.1, 4.4), 4, 10, [9, -2, -9]);
  panel(new Color(2.4, 1, 1.4), 12, 2, [0, -10, 3]);
  const pmrem = new PMREMGenerator(renderer);
  const tex = pmrem.fromScene(scene, 0.03).texture;
  pmrem.dispose();
  return tex;
}
