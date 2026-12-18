import { useEffect, useMemo } from "react";
import { useGLTF, useTexture } from "@react-three/drei";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { ORGAN_IDS, type OrganImpactMap } from "@/lib/organImpact";
import type { OrganId } from "@/types/opas";
import type { AnatomyLevel } from "./manifest";
import { makeTissueMaterial, type SkinMaps } from "./tissueMaterial";

interface Props {
  level: AnatomyLevel;
  url: string;
  opacity: number; // 0..1
  /** Show just this organ's parts and hide the rest of the layer. */
  onlyOrgan: OrganId | null;
  /** How affected each organ is; its parts are tinted red by that much. */
  impact?: OrganImpactMap;
  onPick?: (organ: OrganId) => void;
}

// See-through layers are painted from the inside out, so the skin always lies over the muscles.
const DRAW_ORDER: Record<string, number> = {
  level7: 0, level6: 1, level5: 2, level4: 3, level2: 4, level3: 5, level1: 6,
};

/** The skin layer also needs its pore, tone and roughness maps. */
export function SkinLayer(props: Props) {
  const [albedo, normal, orm] = useTexture([
    "/textures/skin_albedo.jpg",
    "/textures/skin_normal.jpg",
    "/textures/skin_orm.jpg",
  ]);
  const maps = useMemo(() => {
    for (const t of [albedo, normal, orm]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      t.needsUpdate = true;
    }
    albedo.colorSpace = THREE.SRGBColorSpace;
    return { albedo, normal, orm };
  }, [albedo, normal, orm]);
  return <AnatomicalLayer {...props} skinMaps={maps} />;
}

function makeYellowOutlineMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uStrength: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vViewNorm;
      varying vec3 vViewPos;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPosition.xyz;
        vViewNorm = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uStrength;
      varying vec3 vViewNorm;
      varying vec3 vViewPos;
      void main() {
        float fresnel = 1.0 - abs(dot(normalize(vViewNorm), normalize(vViewPos)));
        float border = smoothstep(0.32, 0.68, fresnel);
        float alpha = border * clamp(0.65 + uStrength * 0.35, 0.0, 1.0);
        if (alpha < 0.04) discard;
        gl_FragColor = vec4(1.0, 0.82, 0.05, alpha);
      }
    `,
  });
}

export function AnatomicalLayer({
  level, url, opacity, onlyOrgan, impact, onPick, skinMaps,
}: Props & { skinMaps?: SkinMaps }) {
  const { scene } = useGLTF(url, "/draco/");
  const invalidate = useThree((s) => s.invalidate);

  // A private copy: the loader shares the original scene between viewers.
  const { root, parts } = useMemo(() => {
    const root = scene.clone(true);
    const compartments = new Map(level.nodes.map((n) => [n.name, n.compartment]));
    const parts: {
      mesh: THREE.Mesh;
      material: THREE.MeshPhysicalMaterial;
      outlineMesh: THREE.Mesh | null;
      outlineMat: THREE.ShaderMaterial | null;
      organ: OrganId | null;
    }[] = [];
    root.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      let node: THREE.Object3D | null = mesh;
      while (node && !compartments.has(node.name)) node = node.parent;
      const organ = node ? (compartments.get(node.name) ?? null) : null;
      const material = makeTissueMaterial(mesh.material as THREE.Material, skinMaps);
      mesh.material = material;
      mesh.renderOrder = DRAW_ORDER[level.id] ?? 0;
      mesh.userData.organ = organ;
      if (!organ) mesh.raycast = () => {}; // skin, bones, muscles and vessels never block picking
      parts.push({ mesh, material, outlineMesh: null, outlineMat: null, organ });
    });

    // Attach yellow outline meshes AFTER traverse completes so traverse never visits them
    for (const part of parts) {
      if (!part.organ) continue;
      const outlineMat = makeYellowOutlineMaterial();
      const outlineMesh = new THREE.Mesh(part.mesh.geometry, outlineMat);
      outlineMesh.renderOrder = 999; // draw yellow border above every anatomical layer
      outlineMesh.visible = false;
      outlineMesh.raycast = () => {};
      part.mesh.add(outlineMesh);
      part.outlineMesh = outlineMesh;
      part.outlineMat = outlineMat;
    }
    return { root, parts };
  }, [scene, level, skinMaps]);

  useEffect(
    () => () => {
      parts.forEach((p) => {
        p.material.dispose();
        p.outlineMat?.dispose();
      });
    },
    [parts],
  );

  // Light up the organs the pathogen reaches, and let the rest go quiet again.
  useEffect(() => {
    const anyHit = Boolean(impact) && ORGAN_IDS.some((id) => impact![id].tint > 0);
    for (const { material, outlineMesh, outlineMat, organ } of parts) {
      const strength = material.userData.impact as { value: number } | undefined;
      const colour = material.userData.impactColor as { value: THREE.Color } | undefined;
      const quiet = material.userData.quiet as { value: number } | undefined;
      const hit = organ && impact ? impact[organ] : null;
      if (outlineMesh && outlineMat) {
        const affected = Boolean(hit && hit.tint > 0);
        outlineMesh.visible = affected;
        outlineMat.uniforms.uStrength.value = hit ? hit.tint : 0;
      }
      if (!strength || !colour || !quiet) continue; // the skin carries no organ, so it never lights up
      strength.value = hit ? hit.tint : 0;
      // Greying only helps next to the organs that are lit; on its own an
      // organ keeps its real colour and the caption says whether it is affected.
      quiet.value = hit && hit.tint > 0 ? 0 : anyHit && !onlyOrgan ? 0.8 : 0;
      if (hit && hit.tint > 0) colour.value.set(hit.color);
    }
    invalidate();
  }, [parts, impact, onlyOrgan, invalidate]);

  useEffect(() => {
    for (const { mesh, material, organ } of parts) {
      mesh.visible = !onlyOrgan || organ === onlyOrgan;
      const transparent = opacity < 0.995;
      if (material.transparent !== transparent) material.needsUpdate = true;
      material.transparent = transparent;
      material.opacity = opacity;
      material.depthWrite = opacity > 0.5;
      if (material.userData.ghost) {
        material.userData.ghost.value = THREE.MathUtils.clamp((0.7 - opacity) / 0.4, 0, 1);
      }
    }
    invalidate();
  }, [parts, opacity, onlyOrgan, invalidate]);

  return (
    <primitive
      object={root}
      onClick={
        onPick &&
        ((e: ThreeEvent<MouseEvent>) => {
          const organ = e.object.userData.organ as OrganId | null;
          if (!organ || e.delta > 5) return; // ignore the end of a rotate drag
          e.stopPropagation();
          onPick(organ);
        })
      }
    />
  );
}
