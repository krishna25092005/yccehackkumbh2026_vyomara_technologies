import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { OrganProfile } from '@/lib/types';

interface Props {
  organs: OrganProfile[];
  selectedOrgan: string;
  onSelectOrgan: (organ: string) => void;
  /** Optional dynamic loads from ODE timeline scrubber (overrides static tropism index for glow/radius). */
  liveLoads?: Record<string, number>;
  heightClass?: string;
}

function scoreColor(val: number, maxRef: number): number {
  const ratio = Math.min(1, Math.max(0, val / Math.max(maxRef, 0.2)));
  if (ratio >= 0.65) return 0xef4444;
  if (ratio >= 0.35) return 0xf59e0b;
  return 0x38bdf8;
}

export function HumanOrganTwin3D({
  organs,
  selectedOrgan,
  onSelectOrgan,
  liveLoads,
  heightClass = 'h-[430px]',
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const selectCb = useRef(onSelectOrgan);
  selectCb.current = onSelectOrgan;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const width = el.clientWidth || 480;
    const height = el.clientHeight || 430;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f1d38);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 50);
    camera.position.set(0.15, 1.18, 2.35);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    el.replaceChildren(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.18, 0);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 1.2;
    controls.maxDistance = 4.0;
    controls.update();

    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const keyLight = new THREE.DirectionalLight(0x90a8ef, 1.3);
    keyLight.position.set(2, 3, 2);
    scene.add(keyLight);

    // Subtle anatomical human torso/head wireframe silhouette matching backend position_xyz (y ~ 0.6..1.85)
    const bodyGroup = new THREE.Group();
    const wireMat = new THREE.MeshBasicMaterial({ color: 0x4569dc, wireframe: true, transparent: true, opacity: 0.18 });
    const glassMat = new THREE.MeshPhongMaterial({
      color: 0x345bd6,
      transparent: true,
      opacity: 0.12,
      shininess: 80,
    });

    const addPart = (geo: THREE.BufferGeometry, y: number, x = 0, z = 0, rx = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, glassMat);
      m.position.set(x, y, z);
      m.rotation.set(rx, 0, rz);
      bodyGroup.add(m);
      const w = new THREE.Mesh(geo, wireMat);
      w.position.copy(m.position);
      w.rotation.copy(m.rotation);
      bodyGroup.add(w);
    };

    addPart(new THREE.SphereGeometry(0.15, 16, 14), 1.72, 0, 0); // Head / Cranium
    addPart(new THREE.CylinderGeometry(0.065, 0.075, 0.14, 12), 1.54, 0, 0); // Neck
    addPart(new THREE.CylinderGeometry(0.24, 0.21, 0.56, 18), 1.20, 0, 0); // Thorax / Chest
    addPart(new THREE.CylinderGeometry(0.20, 0.18, 0.42, 16), 0.74, 0, 0); // Abdomen / Pelvis
    addPart(new THREE.CylinderGeometry(0.055, 0.045, 0.55, 10), 1.15, -0.31, 0, 0, 0.14); // Left arm
    addPart(new THREE.CylinderGeometry(0.055, 0.045, 0.55, 10), 1.15, 0.31, 0, 0, -0.14); // Right arm

    // Vascular & airway connecting lines between compartments
    const grid = new THREE.GridHelper(1.8, 12, 0x345bd6, 0x1f3470);
    grid.position.y = 0.48;
    scene.add(grid);
    scene.add(bodyGroup);

    const maxVal = liveLoads
      ? Math.max(...Object.values(liveLoads), 0.5)
      : Math.max(...organs.map((o) => o.tropism_entry_index), 0.8);

    const interactives: THREE.Mesh[] = [];
    const halos: { mesh: THREE.Mesh; baseScale: number; phase: number }[] = [];

    organs.forEach((org, idx) => {
      const [ox, oy, oz] = org.position_xyz;
      const metricVal = liveLoads ? (liveLoads[org.organ] ?? 0) : org.tropism_entry_index;
      const ratio = Math.min(1, Math.max(0.15, metricVal / Math.max(maxVal, 0.1)));
      const radius = 0.045 + ratio * 0.045;
      const col = scoreColor(metricVal, maxVal);
      const isSelected = org.organ === selectedOrgan;

      const core = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 24, 24),
        new THREE.MeshPhongMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: isSelected ? 0.85 : 0.45,
          shininess: 90,
        }),
      );
      core.position.set(ox, oy, oz);
      core.userData = { organ: org.organ };
      scene.add(core);
      interactives.push(core);

      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 1.65, 20, 20),
        new THREE.MeshBasicMaterial({
          color: isSelected ? 0xffffff : col,
          transparent: true,
          opacity: isSelected ? 0.34 : 0.18,
          wireframe: isSelected,
        }),
      );
      halo.position.copy(core.position);
      scene.add(halo);
      halos.push({ mesh: halo, baseScale: 1, phase: idx * 1.1 });
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactives, false);
      if (hits.length > 0) {
        const organName = hits[0].object.userData?.organ;
        if (typeof organName === 'string') selectCb.current(organName);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    const onResize = () => {
      const w = el.clientWidth || width;
      const h = el.clientHeight || height;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      bodyGroup.rotation.y = Math.sin(t * 0.22) * 0.12;
      for (const h of halos) {
        const s = h.baseScale + Math.sin(t * 2.4 + h.phase) * 0.12;
        h.mesh.scale.setScalar(s);
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      controls.dispose();
      renderer.dispose();
    };
  }, [organs, selectedOrgan, liveLoads]);

  return (
    <div className="relative overflow-hidden rounded-3xl bg-[#0f1d38] shadow-lift">
      <div ref={hostRef} className={heightClass} />
      <div className="pointer-events-none absolute left-4 top-4 flex flex-wrap gap-2">
        <span className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md">
          Drag to orbit · Click organ sphere to inspect
        </span>
      </div>
      <div className="pointer-events-none absolute bottom-3 left-4 right-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/75">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-sky-400" /> Low
          <span className="ml-2 h-2.5 w-2.5 rounded-full bg-amber-400" /> Moderate
          <span className="ml-2 h-2.5 w-2.5 rounded-full bg-red-500" /> High Tropism / Load
        </span>
        <span>3D Coordinates: backend `position_xyz`</span>
      </div>
    </div>
  );
}
