import {
  AdditiveBlending, BackSide, BoxGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry,
  InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, RepeatWrapping, RingGeometry,
  ShaderMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, BufferAttribute, Vector2, Vector3, type Texture,
} from 'three';
import { painted } from './glsl.ts';
import { createCar } from './rocket.ts';

export interface Planet {
  root: Group;
  update(time: number): void;
}

const ball = (r: number) => new SphereGeometry(r, 96, 64);

function paint2d(w: number, h: number, fn: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  fn(c.getContext('2d')!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function atmosphere(r: number, color: string, power = 3.2, gain = 0.9) {
  return new Mesh(
    ball(r),
    new ShaderMaterial({
      side: BackSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uC: { value: new Color(color) } },
      vertexShader: `varying vec3 vN,vV; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vN,vV; uniform vec3 uC; void main(){ float f=pow(clamp(dot(vN,-vV),0.,1.),${power.toFixed(1)}); gl_FragColor=vec4(uC*f*${gain.toFixed(2)},1.); }`,
    }),
  );
}

const WOOD = /* glsl */ `
void surf(vec3 p, inout Surf s){
  vec3 q=p*vec3(1.,.32,1.); float w=fbm(q*1.6)*1.5;
  float ring=length(q.xz+vec2(.6,-.35))*4.6+w*2.4; float g=.5+.5*sin(ring*3.1);
  float fine=fbm(p*vec3(9.,1.6,9.));
  vec3 c=mix(vec3(.17,.065,.02),vec3(.58,.3,.115),g*.62+fine*.42);
  c=mix(c,vec3(.07,.025,.01),smoothstep(.62,.8,fbm(q*2.3+4.))*.75);
  s.c=c; s.r=.34+.25*fine; s.h=(g*.02+fine*.03);
}`;

/** Rosarium: an olive-wood bead with a full five-decade rosary for a ring. */
function rosarium(env: Texture): Planet {
  const root = new Group();
  const wood = painted({ envMap: env, envMapIntensity: 0.7, clearcoat: 0.35, clearcoatRoughness: 0.4 }, WOOD);
  const gold = new MeshPhysicalMaterial({ color: '#c7963f', metalness: 1, roughness: 0.26, envMap: env, envMapIntensity: 1.5 });
  const bead = new Group();
  bead.add(new Mesh(ball(2.5), wood));
  const cap = new LatheGeometry([[0.2, 0.5], [0.32, 0.46], [0.5, 0.36], [0.86, 0.14], [1.02, -0.06], [0.98, -0.1]].map(([x, y]) => new Vector2(x, y)), 48);
  for (const s of [1, -1]) {
    const c = new Mesh(cap, gold);
    c.position.y = 2.36 * s;
    c.scale.y = s;
    c.material.side = DoubleSide;
    bead.add(c);
  }
  root.add(bead);

  const R = 4.25;
  const loop = new Group();
  loop.add(new Mesh(new TorusGeometry(R, 0.028, 8, 220).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#4a3520', roughness: 0.9 })));
  // five decades of ten, with a gold bead between them
  const slots: { big: boolean }[] = [];
  for (let d = 0; d < 5; d++) {
    slots.push({ big: true });
    for (let i = 0; i < 10; i++) slots.push({ big: false });
  }
  const small = new InstancedMesh(new SphereGeometry(0.175, 24, 18), painted({ envMap: env, envMapIntensity: 0.8 }, WOOD.replace('p*vec3(1.,.32,1.)', '(p*4.)*vec3(1.,.32,1.)').replace(/s\.h=.*?;/, 's.h=0.;')), 50);
  const large = new InstancedMesh(new SphereGeometry(0.27, 28, 20), gold, 5);
  const m = new Matrix4();
  let a = 0;
  let si = 0;
  let li = 0;
  for (const s of slots) {
    const w = s.big ? 1.9 : 1;
    a += w / 2;
    const t = (a / (50 + 5 * 1.9)) * Math.PI * 2;
    m.makeRotationY(t * 3).setPosition(Math.cos(t) * R, 0, Math.sin(t) * R);
    if (s.big) large.setMatrixAt(li++, m);
    else small.setMatrixAt(si++, m);
    a += w / 2;
  }
  loop.add(small, large);
  const tilt = new Group();
  tilt.rotation.set(0.5, 0, 0.3);
  tilt.add(loop);
  root.add(tilt, atmosphere(3.0, '#ff9a3c', 3.4, 0.55));
  bead.rotation.z = 0.22;
  return { root, update: (t) => { bead.rotation.y = t * 0.07; loop.rotation.y = -t * 0.09; } };
}

/** Axiom: obsidian engraved with light, circled by a matrix puzzle whose last piece is missing. */
function axiom(env: Texture): Planet {
  const root = new Group();
  const uT = { value: 0 };
  const globe = new Mesh(ball(2.55), painted({ envMap: env, envMapIntensity: 0.9, clearcoat: 1, clearcoatRoughness: 0.08 }, /* glsl */ `
    float ln(float d,float w){ return smoothstep(w+fwidth(d)*1.2,w,abs(d)); }
    float box(vec2 p,float b){ vec2 d=abs(p)-b; return max(d.x,d.y); }
    void surf(vec3 p, inout Surf s){
      vec3 n=p/2.55; vec2 q=n.xy; float r=length(q); float a=atan(q.y,q.x);
      mat2 R=mat2(.7071,-.7071,.7071,.7071);
      float l=0.;
      l=max(l,ln(r-.8,.007)); l=max(l,ln(r-.755,.003)); l=max(l,ln(box(q,.44),.006)); l=max(l,ln(box(R*q,.44),.006));
      l=max(l,ln(r-.44,.003));
      float spoke=abs(sin(a*4.))*r; l=max(l,ln(spoke,.003)*step(r,.622)*.8);
      float tick=smoothstep(.3,.1,abs(fract(a/6.28318*72.)-.5))*step(.68,r)*step(r,.74); l=max(l,tick*.7);
      float lat=abs(fract(asin(clamp(n.y,-1.,1.))/3.14159*12.)-.5), lon=abs(fract(atan(n.z,n.x)/6.28318*24.)-.5);
      float grid=max(smoothstep(.47,.5,lat),smoothstep(.47,.5,lon))*smoothstep(.82,.86,r)*.55; l=max(l,grid);
      float scan=exp(-pow((n.y-sin(uT*.35)*1.1)*7.,2.));
      s.c=vec3(.006,.008,.03); s.r=.22; s.m=.3; s.h=-l*.02;
      s.e=mix(vec3(.05,.13,1.),vec3(.75,.85,1.),clamp(l*.6+scan*.4,0.,1.))*l*(1.15+scan*1.6)+vec3(.0,.012,.12)*(1.-r*.6);
    }`, { uT }));
  root.add(globe);

  const tile = (k: number) => paint2d(256, 256, (g) => {
    g.fillStyle = '#080a18';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = g.fillStyle = k === 8 ? '#5d7bff' : '#eef2ff';
    g.lineWidth = 8;
    if (k === 8) {
      g.setLineDash([22, 16]);
      g.strokeRect(18, 18, 220, 220);
      g.font = '600 130px "Familjen Grotesk Variable"';
      g.textAlign = 'center';
      g.fillText('?', 128, 174);
      return;
    }
    g.strokeRect(14, 14, 228, 228);
    // rows add shapes, columns change the shape: a real progressive matrix
    const row = Math.floor(k / 3);
    const col = k % 3;
    const spots = [[[128, 128]], [[84, 128], [172, 128]], [[128, 82], [82, 168], [174, 168]]][row];
    for (const [x, y] of spots) {
      g.beginPath();
      if (col === 0) g.arc(x, y, 30, 0, 7);
      else if (col === 1) g.rect(x - 28, y - 28, 56, 56);
      else { g.moveTo(x, y - 38); g.lineTo(x + 34, y); g.lineTo(x, y + 38); g.lineTo(x - 34, y); g.closePath(); }
      g.fill();
    }
  });
  const ring = new Group();
  const geo = new BoxGeometry(0.98, 0.98, 0.06);
  const edge = new MeshStandardMaterial({ color: '#11163a', roughness: 0.3, metalness: 0.6, envMap: env });
  for (let i = 0; i < 9; i++) {
    const face = new MeshStandardMaterial({ map: tile(i), emissiveMap: tile(i), emissive: '#ffffff', emissiveIntensity: i === 8 ? 1.6 : 0.5, roughness: 0.35, envMap: env });
    const b = new Mesh(geo, [edge, edge, edge, edge, face, face]);
    const a = (i / 9) * Math.PI * 2;
    b.position.set(Math.sin(a) * 4.3, 0, Math.cos(a) * 4.3);
    b.rotation.y = a;
    ring.add(b);
  }
  const tilt = new Group();
  tilt.rotation.set(0.34, 0, -0.26);
  tilt.add(ring);
  root.add(tilt, atmosphere(3.05, '#2f55ff', 3, 0.9));
  return { root, update: (t) => { uT.value = t; globe.rotation.set(Math.sin(t * 0.11) * 0.12, Math.sin(t * 0.17) * 0.45, 0); ring.rotation.y = t * 0.1; } };
}

/** Mini Cars Arcade: a low-poly toy world with one track around it and four cars that never stop. */
function miniCars(env: Texture): Planet {
  const root = new Group();
  const spin = new Group();
  const geo = new IcosahedronGeometry(2.6, 7);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const zones = ['#2fc4a4', '#ef8a3c', '#7a45e6', '#cfeaf7'].map((c) => new Color(c));
  const shade = ['#f4cf4e', '#c95a28', '#e04ac0', '#7cc0ea'].map((c) => new Color(c));
  const v = new Vector3();
  const height = (n: Vector3) => 0.16 * Math.sin(n.x * 5.1 + 1) * Math.sin(n.y * 6.3) * Math.sin(n.z * 4.7 + 2) + 0.05 * Math.sin(n.x * 13 + n.z * 11);
  for (let f = 0; f < p.count; f += 3) {
    const mid = new Vector3();
    for (let k = 0; k < 3; k++) mid.add(v.fromBufferAttribute(p, f + k));
    mid.normalize();
    const zone = Math.floor(((Math.atan2(mid.z, mid.x) / (Math.PI * 2) + 1.02) * 4) % 4);
    const c = height(mid) > 0.045 ? shade[zone] : zones[zone];
    for (let k = 0; k < 3; k++) {
      v.fromBufferAttribute(p, f + k).normalize();
      const flat = Math.min(1, Math.abs(v.y) * 3.2);
      v.multiplyScalar(2.6 + height(v) * 1.5 * flat);
      p.setXYZ(f + k, v.x, v.y, v.z);
      col.set([c.r, c.g, c.b], (f + k) * 3);
    }
  }
  geo.setAttribute('color', new BufferAttribute(col, 3));
  geo.computeVertexNormals();
  spin.add(new Mesh(geo, new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.65, envMap: env, envMapIntensity: 0.5 })));

  const R = 2.78;
  const road = paint2d(1024, 256, (g) => {
    g.fillStyle = '#23242e';
    g.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 16; i++) {
      g.fillStyle = i % 2 ? '#f6f4ee' : '#e2342d';
      g.fillRect(i * 64, 0, 64, 26);
      g.fillRect(i * 64, 230, 64, 26);
      g.fillStyle = '#f3d04a';
      if (i % 2) g.fillRect(i * 64, 122, 64, 11);
    }
  });
  road.wrapS = RepeatWrapping;
  road.repeat.x = 9;
  spin.add(new Mesh(new CylinderGeometry(R, R, 1.05, 160, 1, true), new MeshStandardMaterial({ map: road, roughness: 0.75, side: DoubleSide, envMap: env, envMapIntensity: 0.4 })));
  const deck = new MeshStandardMaterial({ color: '#15161d', side: DoubleSide });
  for (const y of [0.525, -0.525]) spin.add(new Mesh(new RingGeometry(2.45, R, 120).rotateX(Math.PI / 2).translate(0, y, 0), deck));

  // trees, away from the track
  const cone = new ConeGeometry(0.13, 0.36, 5).translate(0, 0.2, 0);
  const trees = new InstancedMesh(cone, new MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 0.8, envMap: env, envMapIntensity: 0.4 }), 70);
  const o = new Object3D();
  for (let i = 0; i < 70; i++) {
    const y = (i % 2 ? 1 : -1) * (0.36 + ((i * 0.618) % 1) * 0.55);
    const a = i * 2.39996;
    v.set(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
    o.position.copy(v).multiplyScalar(2.58 + height(v) * 1.5);
    o.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), v);
    o.scale.setScalar(0.7 + ((i * 7) % 5) * 0.14);
    o.updateMatrix();
    trees.setMatrixAt(i, o.matrix);
    const zone = Math.floor(((a / (Math.PI * 2) + 1.02) * 4) % 4);
    trees.setColorAt(i, new Color(['#1c7f5c', '#8c3d1e', '#36f0ff', '#ffffff'][zone]));
  }
  spin.add(trees);

  const cars = [['#22d3c5', 0], ['#f04438', 0.16], ['#ffce2e', 1.9], ['#9d5cff', 3.7]].map(([c, a], i) => {
    const pivot = new Group();
    const car = createCar(c as string, env, 0.16);
    car.scale.setScalar(1.05);
    // wheels on the track: "up" points away from the planet and the nose follows the lap
    car.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, -1)));
    car.position.set(R, i % 2 ? 0.24 : -0.24, 0);
    pivot.add(car);
    spin.add(pivot);
    return { pivot, start: a as number, speed: 0.42 + i * 0.035, lane: car, i };
  });
  spin.rotation.set(0.62, 0, 0.3);
  root.add(spin, atmosphere(3.1, '#49e6d2', 3.2, 0.7));
  return {
    root,
    update(t) {
      spin.rotation.y = -t * 0.05;
      for (const c of cars) {
        c.pivot.rotation.y = c.start + t * c.speed;
        c.lane.position.y = Math.sin(t * 0.7 + c.i * 1.9) * 0.27;
      }
    },
  };
}

/** Barn to Road: rust on one side, fresh paint on the other, and a road for a ring. */
function barnToRoad(env: Texture): Planet {
  const root = new Group();
  const uT = { value: 0 };
  const globe = new Mesh(ball(2.5), painted({ envMap: env, envMapIntensity: 1.25, clearcoat: 1, clearcoatRoughness: 0.05 }, /* glsl */ `
    void surf(vec3 p, inout Surf s){
      vec3 n=p/2.5; float cut=dot(n,normalize(vec3(.95,.28,0.)))-sin(uT*.22)*.3;
      float a=fbm(p*1.3+5.), b=fbm(p*4.2+a*3.), f=fbm(p*15.);
      vec3 rust=mix(vec3(.055,.02,.012),vec3(.33,.115,.035),smoothstep(.25,.7,b)); rust=mix(rust,vec3(.52,.25,.09),smoothstep(.5,.72,f)*.4);
      // what is left of the old cream paint, peeling off in patches
      float old=smoothstep(.5,.53,a*.8+f*.2); rust=mix(rust,mix(vec3(.5,.45,.34),vec3(.3,.25,.18),f),old);
      float k=smoothstep(-.012,.012,cut), line=smoothstep(.03,.022,abs(cut));
      // two chrome trims, only on the restored side
      float trim=smoothstep(.022,.014,abs(abs(n.y-.02)-.09))*k;
      s.c=mix(rust,vec3(.6,.02,.012),k); s.c=mix(s.c,vec3(.85),trim); s.c=mix(s.c,vec3(1.),line);
      s.r=mix(mix(.95,.6,old),mix(.24,.12,trim),k); s.m=max(.2*k,trim);
      s.h=mix(b*.07+f*.03+old*.025,trim*.02,k); s.e=vec3(1.,.9,.75)*line*.35;
    }`, { uT }));
  globe.rotation.z = -0.12;
  root.add(globe);

  const asphalt = paint2d(64, 1024, (g) => {
    g.fillStyle = '#26262a';
    g.fillRect(0, 0, 64, 1024);
    g.fillStyle = '#efe9da';
    g.fillRect(5, 0, 3, 1024);
    g.fillRect(56, 0, 3, 1024);
    for (let i = 0; i < 8; i++) g.fillRect(30, i * 128 + 20, 4, 74);
  });
  asphalt.wrapT = RepeatWrapping;
  asphalt.repeat.y = 8;
  const inner = 3.35;
  const outer = 4.6;
  const ringGeo = new RingGeometry(inner, outer, 200, 1);
  const uv = ringGeo.attributes.uv;
  const rp = ringGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    const row = Math.floor(i / 201);
    uv.setXY(i, (Math.hypot(rp.getX(i), rp.getY(i)) - inner) / (outer - inner), (i - row * 201) / 200);
  }
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new Group();
  ring.add(new Mesh(ringGeo, new MeshStandardMaterial({ map: asphalt, roughness: 0.85, side: DoubleSide, envMap: env, envMapIntensity: 0.6 })));
  const drive = (color: string, r: number, dir: number) => {
    const pivot = new Group();
    const car = createCar(color, env, 0.11, true);
    car.position.x = r;
    car.rotation.y = dir > 0 ? Math.PI : 0;
    car.scale.setScalar(1.25);
    pivot.add(car);
    ring.add(pivot);
    return pivot;
  };
  const a = drive('#d3271b', 4.26, 1);
  const b = drive('#3c6e47', 3.68, -1);
  ring.rotation.set(0.42, 0, 0.24);
  root.add(ring, atmosphere(2.95, '#ff7a2e', 3.4, 0.55));
  return { root, update: (t) => { uT.value = t; globe.rotation.y = Math.sin(t * 0.1) * 0.25; a.rotation.y = t * 0.24; b.rotation.y = 2 - t * 0.2; } };
}

/** Garaj: a globe of night roads inside a ring made of number plates. */
function garaj(env: Texture): Planet {
  const root = new Group();
  const uT = { value: 0 };
  const globe = new Mesh(ball(2.45), painted({ envMap: env, envMapIntensity: 0.8, clearcoat: 0.6, clearcoatRoughness: 0.2 }, /* glsl */ `
    void surf(vec3 p, inout Surf s){
      vec3 n=p/2.45; float road=0., flow=0.;
      for(int i=0;i<4;i++){ float fi=float(i); vec3 ax=normalize(vec3(sin(fi*2.1+.4),cos(fi*1.7),sin(fi*3.3+1.)));
        float d=abs(dot(n,ax)-.16*sin(fi*2.+3.*dot(n,ax.yzx))-.1*fi+.14); float k=smoothstep(.02,.012,d); road=max(road,k);
        float along=atan(dot(n,ax.zxy),dot(n,ax.yzx)); flow+=k*smoothstep(.9,1.,sin(along*9.+uT*(1.+fi*.3))); }
      float land=smoothstep(.48,.52,fbm(p*1.1+2.));
      s.c=mix(vec3(.012,.07,.29),vec3(.02,.12,.43),land); s.c=mix(s.c,vec3(.8,.88,1.),road*.55);
      s.r=.42; s.h=land*.02; s.e=vec3(1.,.82,.5)*flow*1.5+vec3(.1,.2,.5)*road*.12;
    }`, { uT }));
  root.add(globe);

  const plate = (text: string) => paint2d(1024, 256, (g) => {
    g.fillStyle = '#0b0c10';
    g.beginPath();
    g.roundRect(0, 0, 1024, 256, 40);
    g.fill();
    g.fillStyle = '#f7f8fa';
    g.beginPath();
    g.roundRect(12, 12, 1000, 232, 30);
    g.fill();
    g.fillStyle = '#0a45a6';
    g.beginPath();
    g.roundRect(12, 12, 118, 232, [30, 0, 0, 30]);
    g.fill();
    g.fillStyle = '#ffd23c';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath();
      g.arc(71 + Math.cos(a) * 34, 84 + Math.sin(a) * 34, 5, 0, 7);
      g.fill();
    }
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = '700 58px "Familjen Grotesk Variable"';
    g.fillText('RO', 71, 206);
    g.fillStyle = '#0b0c10';
    g.font = '700 178px "Familjen Grotesk Variable"';
    g.fillText(text, 570, 190, 830);
  });
  const ring = new Group();
  const words = ['ITP', 'RCA', 'ROVINIETĂ', 'SERVICE', 'GARAJ'];
  const arc = ((Math.PI * 2) / words.length) * 0.86;
  words.forEach((w, i) => {
    const map = plate(w);
    const geo = new CylinderGeometry(3.75, 3.75, (3.75 * arc) / 4, 48, 1, true, (i / words.length) * Math.PI * 2, arc);
    ring.add(new Mesh(geo, new MeshStandardMaterial({ map, color: '#8d9097', transparent: true, alphaTest: 0.4, roughness: 0.6, metalness: 0.05, envMap: env, envMapIntensity: 0.9 })));
    ring.add(new Mesh(geo, new MeshStandardMaterial({ color: '#8f97a6', metalness: 0.9, roughness: 0.4, side: BackSide, envMap: env, envMapIntensity: 1 })));
  });
  const tilt = new Group();
  tilt.rotation.set(0.3, 0, -0.2);
  tilt.add(ring);
  root.add(tilt, atmosphere(2.95, '#5b9bff', 3.1, 0.85));
  return { root, update: (t) => { uT.value = t; globe.rotation.y = t * 0.06; ring.rotation.y = -t * 0.13; } };
}

/** In the order of the sections on the page. */
export const PLANETS = [rosarium, axiom, miniCars, barnToRoad, garaj];
