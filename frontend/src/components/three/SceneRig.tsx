import { useEffect, useRef, type MutableRefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { OrganId } from "@/types/opas";
import { organBounds } from "./manifest";

export const FOV = 28;
export interface RigApi {
  zoom: (factor: number) => void;
  reset: () => void;
}

// The angle from which each organ is easiest to recognise.
const BEST: Record<OrganId | "body", [number, number, number]> = {
  body: [0, 0, 1],
  nasal: [0.9, 0.12, 0.55],
  lung: [0.12, 0.04, 1],
  gut: [0.12, 0.06, 1],
  cns: [0.85, 0.22, 0.6],
  liver: [-0.15, 0.1, 1],
};

/** Offline image-based lighting, generated on the GPU instead of fetched from a CDN. */
export function StudioLight() {
  const { gl, scene, invalidate } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const target = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.55;
    invalidate();
    return () => {
      scene.environment = null;
      target.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, invalidate]);
  return (
    <>
      <directionalLight position={[1.5, 3, 3]} intensity={2.1} color="#fff6ee" />
      <directionalLight position={[-2.5, 1.5, -2]} intensity={1.2} color="#cfdcff" />
    </>
  );
}

/** Round stand under the feet. */
export function Pedestal() {
  return (
    <group>
      <mesh position={[0, -0.014, 0]}>
        <cylinderGeometry args={[0.33, 0.34, 0.022, 96]} />
        <meshStandardMaterial color="#ffffff" roughness={0.6} />
      </mesh>
      <mesh position={[0, -0.036, 0]}>
        <cylinderGeometry args={[0.41, 0.42, 0.022, 96]} />
        <meshStandardMaterial color="#dde5fb" roughness={0.7} />
      </mesh>
    </group>
  );
}

interface Props {
  organ: OrganId | null;
  inBody: boolean;
  /** Frame the camera on head down to shoulders for the Hero showcase. */
  bust?: boolean;
  /** Rotate horizontally as the user scrolls up or down. */
  scrollRotate?: boolean;
  /** Pixels covered by labels on each side. */
  sideInset: number;
  spin: boolean;
  wheelZoom: boolean;
  api: MutableRefObject<RigApi | null>;
  onUserMove: () => void;
}

export function CameraRig({ organ, inBody, bust = false, scrollRotate = false, sideInset, spin, wheelZoom, api, onUserMove }: Props) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, size, invalidate } = useThree();
  const goal = useRef<{ target: THREE.Vector3; position: THREE.Vector3 } | null>(null);
  const started = useRef(false);
  // On phones (<640px viewport) the organ strip sits above the canvas; at >=640px it moves to the right rail.
  const narrow = size.width < 480;
  const rightRail = typeof window !== "undefined" ? window.matchMedia("(min-width: 640px)").matches : size.width >= 640;
  const effectiveSideInset = rightRail ? sideInset : 0;
  const aspect = Math.max(size.width - 2 * effectiveSideInset, size.width * 0.4) / size.height;

  useEffect(() => {
    const go = (target: THREE.Vector3, position: THREE.Vector3, jump = false) => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (jump || reduced) {
        camera.position.copy(position);
        controls.current?.target.copy(target);
        controls.current?.update();
        goal.current = null;
      } else {
        goal.current = { target, position };
      }
      invalidate();
    };
    const frame = (jump = false) => {
      const b = organ ? organBounds(organ) : undefined;
      const center = bust ? new THREE.Vector3(0, 1.46, 0) : new THREE.Vector3(0, 0.71, 0) /* a little low: leaves room for the toolbar */;
      const extent = bust ? new THREE.Vector3(0.48, 0.56, 0.42) : new THREE.Vector3(0.5, 2.3, 0.3);
      if (b) {
        extent.set(...b.max).sub(new THREE.Vector3(...b.min));
        center.set(...b.min).addScaledVector(extent, 0.5);
        extent.multiplyScalar(inBody ? 2.6 : 1.45); // room for the controls around it
        center.y -= extent.y * 0.04;
      }
      if (narrow && !bust) extent.y *= 1.18;
      const dir = new THREE.Vector3(...(BEST[organ ?? "body"])).normalize();
      const [ax, ay, az] = [Math.abs(dir.x), Math.abs(dir.y), Math.abs(dir.z)];
      const width = extent.x * Math.max(az, ay) + extent.z * ax;
      const height = extent.y * Math.max(az, ax) + extent.z * ay;
      const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
      const distance = Math.max(height, width / aspect) / 2 / half;
      go(center, center.clone().addScaledVector(dir, distance), jump);
    };
    api.current = {
      reset: () => frame(),
      zoom: (factor) => {
        const target = controls.current?.target.clone() ?? new THREE.Vector3();
        const from = goal.current?.position ?? camera.position;
        const offset = from.clone().sub(target);
        offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, 0.12, 8));
        go(target, target.clone().add(offset));
      },
    };
    frame(!started.current);
    started.current = true;
  }, [organ, inBody, bust, aspect, narrow, camera, invalidate, api]);

  useEffect(() => {
    if (!scrollRotate) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    const onScroll = () => {
      if (!controls.current) return;
      const y = window.scrollY || 0;
      const angle = -0.35 + y * 0.0025;
      const target = controls.current.target;
      const dist = camera.position.distanceTo(target);
      const polar = controls.current.getPolarAngle();
      camera.position.set(
        target.x + dist * Math.sin(polar) * Math.sin(angle),
        target.y + dist * Math.cos(polar),
        target.z + dist * Math.sin(polar) * Math.cos(angle),
      );
      controls.current.update();
      invalidate();
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [scrollRotate, camera, invalidate]);

  useFrame((_, delta) => {
    const ctl = controls.current;
    if (!ctl) return;

    if (goal.current) {
      const t = 1 - Math.exp(-7 * Math.min(delta, 0.05));
      camera.position.lerp(goal.current.position, t);
      ctl.target.lerp(goal.current.target, t);
      ctl.update();
      if (camera.position.distanceTo(goal.current.position) < 0.002) goal.current = null;
      invalidate();
      return;
    }

    // This canvas renders on demand, so OrbitControls' autoRotate gets no
    // frames once the camera has settled. The turn has to keep asking for
    // them, which also keeps an idle view from drawing at all.
    if (spin) {
      ctl.update();
      invalidate();
    }
  });

  useEffect(() => {
    if (spin) invalidate();
  }, [spin, invalidate]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableZoom={wheelZoom}
      enablePan={false}
      autoRotate={spin}
      autoRotateSpeed={1.6}
      minDistance={0.12}
      maxDistance={8}
      onStart={() => {
        goal.current = null; // the user's drag wins over the animation
        onUserMove();
      }}
    />
  );
}
