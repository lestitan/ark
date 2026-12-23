import { MeshPhysicalMaterial, type IUniform, type MeshPhysicalMaterialParameters } from 'three';

export const NOISE = /* glsl */ `
float hash1(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash1(i),hash1(i+vec3(1,0,0)),f.x),mix(hash1(i+vec3(0,1,0)),hash1(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash1(i+vec3(0,0,1)),hash1(i+vec3(1,0,1)),f.x),mix(hash1(i+vec3(0,1,1)),hash1(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+7.1; a*=.5; } return s; }
`;

/**
 * A physically lit material whose surface is painted in GLSL.
 * `body` must define: void surf(vec3 p, inout Surf s), with p the object-space position.
 */
export function painted(params: MeshPhysicalMaterialParameters, body: string, uniforms: Record<string, IUniform> = {}) {
  const m = new MeshPhysicalMaterial(params);
  const decl = Object.keys(uniforms).map((k) => `uniform float ${k};`).join('\n');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vP;
${decl}
struct Surf { vec3 c; float r; float m; vec3 e; float h; };
${NOISE}
${body}
vec3 bumpN(vec3 N, float h){
  vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition);
  vec3 r1=cross(sy,N), r2=cross(N,sx); float det=dot(sx,r1);
  vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
  return normalize(abs(det)*N-g);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
Surf sf = Surf(diffuseColor.rgb, roughness, metalness, vec3(0.), 0.);
surf(vP, sf); diffuseColor.rgb = sf.c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sf.r;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sf.m;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bumpN(normal, sf.h);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += sf.e;');
  };
  m.customProgramCacheKey = () => body;
  return m;
}
