import { CanvasTexture, Color, LinearFilter, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector2 } from 'three';

const NAME = [...'ARKHEON'];
/** The same name, letter by letter, in Elder Futhark. The glitch swaps one for the other. */
export const RUNES = [...'ᚨᚱᚲᚺᛖᛟᚾ'];

const W = 3072;
const H = 640;
export const WORD_WIDTH = 13;

function draw(paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.textBaseline = 'alphabetic';
  paint(g);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  return t;
}

/** ARKHEON as a plane in the scene, so the rings really pass in front of it and behind it. */
export function createWordmark() {
  const size = 400;
  const gap = 34;
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = `900 ${size}px "Cinzel Decorative"`;
  const widths = NAME.map((ch) => probe.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (NAME.length - 1);
  const scale = Math.min(1, (W * 0.93) / total);
  const lefts: number[] = [];
  let x = (W - total * scale) / 2;
  for (const w of widths) {
    lefts.push(x);
    x += (w + gap) * scale;
  }
  const base = H * 0.7;

  const latin = draw((g) => {
    g.font = `900 ${size * scale}px "Cinzel Decorative"`;
    NAME.forEach((ch, i) => g.fillText(ch, lefts[i], base));
  });
  const runes = draw((g) => {
    g.font = `400 ${size * scale * 0.95}px "Noto Sans Runic"`;
    g.textAlign = 'center';
    g.strokeStyle = '#fff';
    g.lineWidth = 9;
    RUNES.forEach((ch, i) => {
      const cx = lefts[i] + (widths[i] * scale) / 2;
      g.fillText(ch, cx, base);
      g.strokeText(ch, cx, base);
    });
  });

  const uniforms = {
    tLatin: { value: latin },
    tRunes: { value: runes },
    uEdges: { value: [...lefts.map((l) => (l - (gap * scale) / 2) / W), 1] },
    uTexel: { value: new Vector2(1 / W, 1 / H) },
    uTime: { value: 0 },
    uGlitch: { value: 0 },
    uEnergy: { value: 0 },
    uOpacity: { value: 0 },
    uGold: { value: new Color('#d9b45a') },
  };
  const mat = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D tLatin, tRunes; uniform float uEdges[8]; uniform vec2 uTexel;
      uniform float uTime, uGlitch, uEnergy, uOpacity; uniform vec3 uGold;
      float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
      float ink(vec2 uv, float beat){
        int k=0; for(int i=0;i<7;i++){ if(uv.x>=uEdges[i]) k=i; }
        float swap = step(h(vec2(float(k),beat)), uGlitch*.75);
        return mix(texture2D(tLatin,uv).a, texture2D(tRunes,uv).a, swap);
      }
      void main(){
        float beat=floor(uTime*16.);
        vec2 uv=vUv;
        float row=floor(uv.y*18.+h(vec2(beat,3.))*4.);
        float r=h(vec2(row,beat));
        uv.x += (r-.5)*.16*uGlitch*step(.52,r);
        float split=(.0011+.013*uGlitch*(.4+h(vec2(beat,9.))));
        float a=ink(uv,beat), ar=ink(uv+vec2(split,0.),beat), ab=ink(uv-vec2(split,0.),beat);
        // metal: a slow sweep of light over a vertical gold ramp
        float sweep=exp(-pow((fract(uv.x*.55-uv.y*.12-uTime*.045)-.5)*9.,2.));
        float y=smoothstep(.25,.78,uv.y);
        vec3 gold=mix(uGold*.62,mix(uGold,vec3(1.,.86,.55),.4),y)*.82+vec3(1.,.85,.5)*sweep*.3;
        float line=.93+.07*step(.5,fract(gl_FragCoord.y*.25));
        gold*=line*(1.+uEnergy*.55);
        float g=clamp(uGlitch*1.6+.12,0.,1.);
        vec3 col=gold*a + vec3(1.,.16,.2)*max(ar-a,0.)*g*1.6 + vec3(.1,.85,1.)*max(ab-a,0.)*g*1.6;
        float alpha=max(a,max(ar,ab)*g);
        if(alpha<.004) discard;
        gl_FragColor=vec4(col/max(alpha,.001),alpha*uOpacity);
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(WORD_WIDTH, (WORD_WIDTH * H) / W), mat);
  mesh.renderOrder = 5;
  // A faint copy that ignores depth: where a ring crosses in front, the letters still read through it.
  const through = mat.clone();
  through.uniforms = { ...uniforms, uOpacity: { value: 0 } };
  through.depthTest = false;
  const ghost = new Mesh(mesh.geometry, through);
  ghost.renderOrder = 6;
  ghost.onBeforeRender = () => void (through.uniforms.uOpacity.value = uniforms.uOpacity.value * 0.5);
  mesh.add(ghost);
  return { mesh, uniforms };
}
