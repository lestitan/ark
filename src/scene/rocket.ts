import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group,
  LatheGeometry, Mesh, MeshPhysicalMaterial, Points, Shape, ShaderMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3, type Texture,
} from 'three';

/** A small ivory and brass rocket. Its nose points to +z, so lookAt() can steer it. */
export function createRocket(env: Texture) {
  const root = new Group();
  const ship = new Group();
  ship.rotation.x = Math.PI / 2;
  root.add(ship);

  const std = (color: string, metalness: number, roughness: number) =>
    new MeshPhysicalMaterial({ color, metalness, roughness, envMap: env, envMapIntensity: 1.6, side: DoubleSide });
  const hull = std('#efe6d3', 0.1, 0.32);
  const brass = std('#d6a447', 1, 0.25);
  const red = std('#b4322a', 0.1, 0.4);
  const glass = new MeshPhysicalMaterial({ color: '#0d2a44', roughness: 0.08, metalness: 0.2, envMap: env, envMapIntensity: 2.2, emissive: '#3f9fd8', emissiveIntensity: 0.35 });

  const profile = [[0.17, -0.78], [0.25, -0.6], [0.315, -0.25], [0.33, 0.08], [0.29, 0.42], [0.2, 0.72]].map(([x, y]) => new Vector2(x, y));
  ship.add(new Mesh(new LatheGeometry(profile, 40), hull));
  const nose = [[0.2, 0.72], [0.135, 0.9], [0.06, 1.05], [0, 1.13]].map(([x, y]) => new Vector2(x, y));
  ship.add(new Mesh(new LatheGeometry(nose, 40), red));
  for (const [y, r] of [[0.715, 0.203], [-0.5, 0.275]]) {
    const band = new Mesh(new TorusGeometry(r, 0.022, 10, 48), brass);
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    ship.add(band);
  }
  const bell = new Mesh(new CylinderGeometry(0.1, 0.2, 0.2, 32, 1, true), brass);
  bell.position.y = -0.86;
  ship.add(bell);
  for (const s of [1, -1]) {
    const rim = new Mesh(new TorusGeometry(0.115, 0.026, 12, 36), brass);
    rim.position.set(0, 0.28, 0.305 * s);
    const pane = new Mesh(new SphereGeometry(0.105, 24, 16).scale(1, 1, 0.4), glass);
    pane.position.copy(rim.position);
    ship.add(rim, pane);
  }
  const fin = new Shape();
  fin.moveTo(0.26, -0.2);
  fin.quadraticCurveTo(0.62, -0.42, 0.64, -1.02);
  fin.lineTo(0.52, -0.94);
  fin.quadraticCurveTo(0.42, -0.7, 0.22, -0.66);
  const finGeo = new ExtrudeGeometry(fin, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }).translate(0, 0, -0.0175);
  for (let i = 0; i < 4; i++) {
    const f = new Mesh(finGeo, red);
    f.rotation.y = (i / 4) * Math.PI * 2 + Math.PI / 4;
    ship.add(f);
  }

  const flameU = { uTime: { value: 0 }, uPower: { value: 0.4 } };
  const flame = new Mesh(
    new ConeGeometry(0.17, 1.7, 28, 12, true).rotateX(Math.PI).translate(0, -1.75, 0),
    new ShaderMaterial({
      uniforms: flameU, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      vertexShader: /* glsl */ `uniform float uTime,uPower; varying float vK; void main(){ vec3 p=position; float k=clamp((-.9-p.y)/1.7,0.,1.); vK=k;
        p.y=-.9-(-.9-p.y)*(.45+uPower); p.x+=sin(uTime*31.+k*9.)*.035*k; p.z+=cos(uTime*27.+k*8.)*.035*k; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying float vK; uniform float uPower; void main(){ vec3 c=mix(vec3(1.,.93,.75),vec3(1.,.36,.08),smoothstep(0.,.55,vK)); gl_FragColor=vec4(c*pow(1.-vK,1.6)*(1.1+uPower),1.); }`,
    }),
  );
  ship.add(flame);

  // exhaust: a ring buffer of world positions that fade with age
  const N = 260;
  const pos = new Float32Array(N * 3).fill(9999);
  const born = new Float32Array(N).fill(-99);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('aBorn', new BufferAttribute(born, 1));
  const trailU = { uTime: { value: 0 }, uDpr: { value: 1 }, uScale: { value: 1 } };
  const trail = new Points(
    geo,
    new ShaderMaterial({
      uniforms: trailU, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `attribute float aBorn; uniform float uTime,uDpr,uScale; varying float vL; void main(){ float age=(uTime-aBorn)/2.6; vL=clamp(1.-age,0.,1.);
        vec4 mv=viewMatrix*vec4(position,1.); gl_PointSize=min(uScale*uDpr*(60.+90.*age)/max(-mv.z,.5),26.*uDpr)*step(0.001,vL); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying float vL; void main(){ float d=length(gl_PointCoord-.5); vec3 c=mix(vec3(.75,.2,.12),vec3(1.,.7,.35),vL); gl_FragColor=vec4(c*smoothstep(.5,0.,d)*vL*vL*.34,1.); }`,
    }),
  );
  trail.frustumCulled = false;

  let head = 0;
  const prev = new Vector3();
  const vel = new Vector3(0, 0, 1);
  const tail = new Vector3();
  const aim = new Vector3();
  let started = false;
  return {
    root,
    trail,
    trailU,
    update(target: Vector3, scale: number, power: number, dt: number, time: number) {
      if (!started) prev.copy(target);
      started = true;
      const step = aim.subVectors(target, prev);
      if (dt > 0 && step.length() / dt > 0.15 * scale) vel.lerp(step.normalize(), 1 - Math.exp(-dt * 9)).normalize();
      root.position.copy(target);
      root.scale.setScalar(scale);
      root.lookAt(aim.copy(target).add(vel));
      ship.rotation.y = time * 0.5;
      prev.copy(target);
      flameU.uTime.value = trailU.uTime.value = time;
      flameU.uPower.value = power;
      trailU.uScale.value = scale;
      if (dt > 0) {
        for (let k = 0; k < 2; k++) {
          tail.copy(target).addScaledVector(vel, -(1.2 + Math.random() * 0.4) * scale);
          pos.set([tail.x + (Math.random() - 0.5) * 0.12 * scale, tail.y + (Math.random() - 0.5) * 0.12 * scale, tail.z + (Math.random() - 0.5) * 0.12 * scale], head * 3);
          born[head] = time;
          head = (head + 1) % N;
        }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.aBorn.needsUpdate = true;
      }
    },
  };
}

/** Little boxy car used on two of the planets. Nose to +z, wheels on y = 0. */
export function createCar(body: string, env: Texture, wheel = 0.13, boxy = false) {
  const g = new Group();
  const paint = new MeshPhysicalMaterial({ color: body, roughness: 0.3, clearcoat: 1, envMap: env, envMapIntensity: 1.2, flatShading: true });
  const dark = new MeshPhysicalMaterial({ color: '#15151a', roughness: 0.6, envMap: env });
  const add = (w: number, h: number, d: number, y: number, z: number, m = paint) => {
    const b = new Mesh(new BoxGeometry(w, h, d), m);
    b.position.set(0, y, z);
    g.add(b);
  };
  add(0.36, 0.13, 0.72, wheel + 0.1, 0);
  add(0.31, 0.13, boxy ? 0.42 : 0.32, wheel + 0.23, -0.05, dark);
  add(0.32, 0.03, boxy ? 0.4 : 0.28, wheel + 0.305, -0.05);
  const tyre = new CylinderGeometry(wheel, wheel, 0.11, 14).rotateZ(Math.PI / 2);
  for (const x of [-0.2, 0.2]) for (const z of [-0.23, 0.23]) {
    const w = new Mesh(tyre, dark);
    w.position.set(x, wheel, z);
    g.add(w);
  }
  return g;
}
