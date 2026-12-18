import * as THREE from "three";

/** Bump depth, noise frequency (cycles per metre) and colour mottling for each tissue. */
const DETAIL: Record<string, [bump: number, freq: number, mottle: number]> = {
  fabric: [0.25, 900, 0.08],
  bone: [0.22, 420, 0.1],
  cartilage: [0.08, 300, 0.05],
  teeth: [0.03, 300, 0.03],
  disc: [0.15, 400, 0.08],
  muscle: [0.3, 520, 0.2],
  tendon: [0.2, 620, 0.1],
  diaphragm: [0.3, 520, 0.18],
  mucosa: [0.22, 900, 0.16],
  lung: [0.26, 330, 0.24],
  airway: [0.18, 500, 0.1],
  intestine: [0.2, 420, 0.18],
  colon: [0.2, 380, 0.18],
  stomach: [0.2, 320, 0.16],
  pancreas: [0.45, 420, 0.16],
  liver: [0.14, 420, 0.2],
  brain: [0.16, 620, 0.16],
  cerebellum: [0.22, 820, 0.16],
  heart: [0.22, 420, 0.22],
};

const NOISE = /* glsl */ `
varying vec3 vTissuePos;
uniform vec3 uTissue;
float tHash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float tNoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(tHash(i),tHash(i+vec3(1,0,0)),f.x),mix(tHash(i+vec3(0,1,0)),tHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(tHash(i+vec3(0,0,1)),tHash(i+vec3(1,0,1)),f.x),mix(tHash(i+vec3(0,1,1)),tHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float tHeight(vec3 p){return tNoise(p)*.65+tNoise(p*2.3)*.35;}
`;

export interface SkinMaps {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  orm: THREE.Texture;
}

/** Realistic skin: tiled pore, tone and roughness maps projected from three sides (the scan has no UVs). */
function addSkinShading(material: THREE.MeshPhysicalMaterial, maps: SkinMaps) {
  const uniforms = {
    uSkinAlbedo: { value: maps.albedo },
    uSkinNormal: { value: maps.normal },
    uSkinOrm: { value: maps.orm },
    uGhost: { value: 0 },
  };
  material.userData.ghost = uniforms.uGhost;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTissuePos;\nvarying vec3 vTissueNormal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTissuePos = position;\nvTissueNormal = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        ${NOISE}
        varying vec3 vTissueNormal;
        uniform sampler2D uSkinAlbedo; uniform sampler2D uSkinNormal; uniform sampler2D uSkinOrm; uniform float uGhost;
        vec3 skinBlend() { vec3 b = pow(abs(normalize(vTissueNormal)), vec3(5.)); return b/(b.x+b.y+b.z); }
        vec3 skinTri(sampler2D t, vec3 p, vec3 b) {
          return texture2D(t,p.zy).rgb*b.x + texture2D(t,p.xz).rgb*b.y + texture2D(t,p.xy).rgb*b.z; }`
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        vec3 sP = vTissuePos/.085; vec3 sB = skinBlend();
        vec3 sOrm = skinTri(uSkinOrm, sP, sB);
        // Divide by the map's mean so it adds variation without changing the base tone.
        diffuseColor.rgb *= mix(vec3(1.), skinTri(uSkinAlbedo, sP, sB)/vec3(.546,.286,.180), .75);
        float sTone = tNoise(vTissuePos*9.)*.6 + tNoise(vTissuePos*31.)*.4 - .5;
        diffuseColor.rgb *= 1. + sTone*vec3(.10,.16,.16);`
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(roughness*sOrm.g/.53, .3, .9);")
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        {
          vec2 nx = texture2D(uSkinNormal,sP.zy).xy*2.-1., ny = texture2D(uSkinNormal,sP.xz).xy*2.-1., nz = texture2D(uSkinNormal,sP.xy).xy*2.-1.;
          vec3 sd = vec3(0.,nx.y,nx.x)*sB.x + vec3(ny.x,0.,ny.y)*sB.y + vec3(nz.x,nz.y,0.)*sB.z;
          normal = normalize(normal + .55*(viewMatrix*vec4(sd,0.)).xyz);
        }`
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        float sRim = pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.4);
        outgoingLight += diffuseColor.rgb*vec3(.22,.06,.03)*sRim*(1.-uGhost); // light scattered through thin edges
        // Faded skin turns into a clear shell with a visible outline instead of a flat veil.
        outgoingLight = mix(outgoingLight, vec3(.50,.62,.86), uGhost*.75);
        diffuseColor.a = mix(diffuseColor.a, clamp(diffuseColor.a*(.35 + 4.*sRim), 0., 1.), uGhost);
        #include <opaque_fragment>`
      );
  };
  material.customProgramCacheKey = () => "tissue-skin";
}

/**
 * The atlas meshes have no UVs, so surface detail is computed from object-space
 * position. It fades out once a detail cell is smaller than a pixel.
 */
export function makeTissueMaterial(
  source: THREE.Material,
  skinMaps?: SkinMaps
): THREE.MeshPhysicalMaterial {
  const material = new THREE.MeshPhysicalMaterial();
  const base = source as THREE.MeshPhysicalMaterial;
  material.name = source.name;
  if (base.color) material.color.copy(base.color);
  material.roughness = base.roughness ?? 0.5;
  material.metalness = 0;
  material.clearcoat = base.clearcoat ?? 0;
  material.clearcoatRoughness = base.clearcoatRoughness ?? 0.25;
  material.side = THREE.DoubleSide;
  material.forceSinglePass = true; // otherwise three.js draws transparent double-sided meshes twice

  if (source.name === "T_skin" && skinMaps) {
    material.vertexColors = base.vertexColors; // painted lips, brows and redder areas
    material.side = THREE.FrontSide;
    material.sheen = 0.25;
    material.sheenRoughness = 0.5;
    material.sheenColor.set("#ffd9c7");
    addSkinShading(material, skinMaps);
    return material;
  }

  // How affected this organ is and in what colour. Organs are already pink and
  // red, so a flat tint disappears into them: light the organ from within and
  // rim its silhouette instead, which reads against any tissue colour.
  const uImpact = { value: 0 };
  const uImpactColor = { value: new THREE.Color("#ef4444") };
  const uQuiet = { value: 0 };
  material.userData.impact = uImpact;
  material.userData.impactColor = uImpactColor;
  material.userData.quiet = uQuiet;

  const detail = DETAIL[source.name.replace(/^T_/, "")];
  const uTissue = { value: new THREE.Vector3(...(detail ?? [0, 1, 0])) };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uImpact = uImpact;
    shader.uniforms.uImpactColor = uImpactColor;
    shader.uniforms.uQuiet = uQuiet;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uImpact;\nuniform vec3 uImpactColor;\nuniform float uQuiet;"
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        // Everything the pathogen does not reach falls back to grey, so the
        // affected organs are the only coloured thing in the body.
        if (uQuiet > 0.001) {
          float qLum = dot(outgoingLight, vec3(.299,.587,.114));
          outgoingLight = mix(outgoingLight, vec3(qLum)*.96, uQuiet);
        }
        // An affected organ burns through its own colour and gets a crisp yellow border.
        if (uImpact > 0.001) {
          float fresnel = 1. - abs(dot(normalize(vNormal), normalize(vViewPosition)));
          float iRim = pow(fresnel, 1.5);
          float yBorder = smoothstep(.50, .80, fresnel);
          outgoingLight = outgoingLight*(1. - uImpact*.72) + uImpactColor*uImpact*(.58 + iRim*1.2);
          outgoingLight = mix(outgoingLight, vec3(1., .88, .12), yBorder * clamp(uImpact * 1.4, 0., 1.));
        }
        #include <opaque_fragment>`
      );

    if (!detail) return;
    shader.uniforms.uTissue = uTissue;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTissuePos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTissuePos = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${NOISE}`)
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        float tMottle = tNoise(vTissuePos*70.)*.6 + tNoise(vTissuePos*190.)*.4 - .5;
        diffuseColor.rgb *= 1. + tMottle*2.*uTissue.z;`
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        {
          vec3 tp = vTissuePos*uTissue.y;
          float tFade = 1. - smoothstep(.35, 1.1, length(fwidth(tp)));
          if (tFade > 0.) {
            float th = tHeight(tp);
            vec3 tg = vec3(tHeight(tp+vec3(.12,0,0)),tHeight(tp+vec3(0,.12,0)),tHeight(tp+vec3(0,0,.12))) - th;
            vec3 tv = (viewMatrix*vec4(tg/.12,0.)).xyz;
            normal = normalize(normal - uTissue.x*tFade*(tv - normal*dot(tv,normal)));
          }
        }`
      );
  };
  material.customProgramCacheKey = () => (detail ? "tissue-detail" : "tissue-plain");
  return material;
}
