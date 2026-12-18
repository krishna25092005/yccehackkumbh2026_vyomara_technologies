# PATHOSCOPE — Master Frontend Development Plan & Architecture Guide

**Project:** MED-02 — Predictive Pathogen Escape, Host-Entry & In-Body Tropism Simulator  
**Repository:** `hackkumbh26_vyomara_technologies`  
**Stack (Verified Free & Open-Source):** Next.js 16 (App Router) + TypeScript + Tailwind CSS v4 + `shadcn/ui` + React Three Fiber / Three.js + `3Dmol.js` + Plotly.js / Recharts  
**Visual Design Language:** Light, luminous MedTech editorial aesthetic (cloned from `https://althea-template.framer.website/`)  
**Dashboard Structural Blueprint:** 3-column multimodal Digital Twin command-center layout (adapted from the reference dashboard wireframe—**layout & hierarchy only; zero dark/cyberpunk colors or fonts copied**)

---

## 1. Visual Language & Design System (Althea-Aligned)

> **Strict Styling Rule:** Do **NOT** use the dark teal/black cyberpunk palette, monospace HUD fonts, or neon glows from the dashboard layout reference image. Every screen—including the landing page and the 3-column dashboard—must strictly follow the **Althea** visual identity:

### 1.1 Color Palette & Semantic Tokens
| Token Name | Hex / Value | Usage |
| --- | --- | --- |
| `--bg-outer` | `#DCE3F2` → `#E4E8F3` | Outer viewport radial gradient base |
| `--bg-center` | `#F7F9FC` | Luminous pale ice-white center glow |
| `--surface-card` | `#FFFFFF` | Primary elevated cards (`20px–28px` radius) |
| `--surface-glass` | `rgba(255, 255, 255, 0.72)` + `backdrop-blur-md` | Frosted overlay panels, HUD badges, floating layer controls |
| `--border-subtle` | `rgba(42, 44, 53, 0.08)` | Hairline card borders & dividers |
| `--shadow-halo` | `0 12px 40px rgba(140, 158, 198, 0.16)` | Diffused cool-periwinkle outer glow (no harsh black drop shadows) |
| `--text-primary` | `#2A2C35` | Display serif headings, nav links, primary numbers |
| `--text-secondary` | `#5C6070` | Body copy, subtitles, axis labels, table cells |
| `--cta-primary` | `#555666` (hover `#3F404E`) | Dark slate-charcoal pill buttons with `#FFFFFF` text |
| `--cta-ghost` | `#FFFFFF` with soft ambient glow | Sticky header primary action pill (`Upload Blind FASTA`) |
| `--status-safe` | `#00B67A` | Zero-Leakage `PASS`, Neutral Decoy, Low Escape |
| `--status-warn` | `#F59E0B` | Uncertain tier, Moderate Tropism shift |
| `--status-threat` | `#E11D48` | High-Risk Escape/AMR Threat, Peak Organ Load |

### 1.2 Typography
- **Display / Editorial Serif (`--font-display`):** `Cormorant Garamond` or `Instrument Serif` (free Google Fonts) — used for Hero H1, Section H2s, Panel titles, and oversized KPI numerals (`01`, `02`, `0.89 AUROC`).
- **UI & Body Sans (`--font-sans`):** `Plus Jakarta Sans` or `Inter` (free Google Fonts) — used for tables, controls, FASTA mutation badges, ODE axis ticks, and tooltips.
- **Data / Sequence Mono (`--font-mono`):** `JetBrains Mono` — used strictly for amino-acid sequences, mutation codes (`N501Y`, `E484K`), and SHA-256 audit hashes.

### 1.3 Background Atmosphere
- Global CSS radial gradient (`#F7F9FC` center → `#DCE3F2` edges) paired with a lightweight SVG **concentric contour ring** watermark layer (`pointer-events-none`, `opacity: 0.35`) behind the Hero and Digital Twin viewport.

---

## 2. Routing & Information Architecture (Next.js App Router)

PATHOSCOPE combines an **Althea-style Editorial Landing Experience** (`/`) with a **Full-Screen Multimodal Surveillance Dashboard** (`/dashboard`) and focused deep-dive routes:

| Route | Purpose | Key User Action |
| --- | --- | --- |
| `/` | Editorial Showcase & Overview | Understand MED-02, explore the 5-organ fanned arc, scrub the sticky 3D Digital Twin story, launch Dashboard |
| `/dashboard` | **Primary 3-Column Command Center** *(Image 2 layout)* | Upload blind FASTA, inspect 7-level 3D Body + `3Dmol.js` Protein, drag live ODE sliders, view Leakage Audit |
| `/sequence-lab` | Dedicated FASTA & Mutation Triage | Batch multi-FASTA QC, alignment diff, Threat vs Decoy table, SHAP-like feature breakdown |
| `/organ-explorer` | Full-Viewport 7-Level 3D Human Twin | Deep anatomical layer peeling (Levels 1–7), HPA/GTEx receptor charts, Evidence Timeline |
| `/simulation-lab` | Full-Screen Coupled 5-Organ ODE Lab | Interactive `solve_ivp` curves, What-If parameter matrix, WT vs Variant delta table |
| `/evaluation` | Retrospective Time-Machine & Reports | Pre-cutoff `T_cutoff` audit, ROC/PR curves vs random baseline, 1-click `EVAL_REPORT.md` + PDF export |

---

## 3. Dashboard Layout Blueprint (Structural Mapping from Reference Image)

Adapted **structurally** from the 3-column *Full Body Diagnostics* reference image while styled **100% in Althea's light periwinkle/ice-white aesthetic**:

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ROW 1: [PATHOSCOPE Logo + Subtitle]     [RUN ID / CUTOFF: 2021-10-31] [ZERO-LEAKAGE] │
│ ROW 2: [01 OVERVIEW][02 SEQUENCE][03 ORGANS][04 SIMULATION][05 EVAL]   [5/5 READY]   │
├────────────────────┬───────────────────────────────────────────┬─────────────────────┤
│ LEFT COLUMN (27%)  │         CENTER VIEWPORT (46%)             │ RIGHT COLUMN (27%)  │
│                    │                                           │                     │
│ [01 ODE KINETICS]  │       [02 HUMAN DIGITAL TWIN]             │ [05 MOLECULAR /     │
│ 4 KPI metrics +    │  - 7-Level Adjustable 3D Body (R3F)       │     ORGAN FOCUS]    │
│ mini live waveform │  - Height ruler (0-180cm) & slice ring    │ Toggle: 3Dmol.js    │
│                    │  - 6 radial callouts (CNS, Nasal, Lung,   │ Spike/RBD Heatmap   │
├────────────────────┤    Vascular, Gut/Liver, Spine)            │ OR Selected Organ   │
│ [03 RECEPTOR &     │  - Bottom-left: 7-Layer Opacity Panel     │ (Axial/Sag/Cor/3D)  │
│  TROPISM MATRIX]   │  - Bottom-right: 3D Axis Gizmo            ├─────────────────────┤
│ Nasal/Lung/Gut/    │  - Bottom-center: 01 SEQ | 02 TROP |      │ [06 GENOMIC SEQ &   │
│ CNS/Liver HPA/GTEx │                   03 ODE status pills     │  BLIND DECOY GATE]  │
│ expression bars    │                                           │ WT vs Mut diff +    │
├────────────────────┤                                           │ Threat/Decoy badges │
│ [04 CONSERVED      │                                           ├─────────────────────┤
│  VULNERABILITIES]  │                                           │ [07 EVALUATION &    │
│ Top durable sites  │                                           │  LEAKAGE AUDIT]     │
│ + cocktail targets │                                           │ AUROC ring + 3 gate │
│ + 3Dmol highlight  │                                           │ check rows + Export │
├────────────────────┴───────────────────────────────────────────┴─────────────────────┤
│ FOOTER BAR: PATHOSCOPE SURVEILLANCE | RESEARCH SIMULATION (NON-CLINICAL) | READY     │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Complete Frontend Folder Structure

```text
frontend/
├── public/
│   ├── models/                          # Optimized Draco-compressed .glb anatomical levels
│   │   ├── levels.manifest.json         # Layer metadata, default opacities, mesh IDs, callout anchors
│   │   ├── level1_skin.glb
│   │   ├── level2_skeleton.glb
│   │   ├── level3_muscular.glb
│   │   ├── level4_respiratory.glb       # Contains named nodes: nasal_cavity, lungs_trachea
│   │   ├── level5_digestive.glb         # Contains named nodes: gut_intestine, liver
│   │   ├── level6_nervous.glb           # Contains named nodes: cns_brain, spinal_nerves
│   │   └── level7_vascular.glb          # Contains named nodes: heart, arterial_venous_tree
│   └── structures/                      # Offline cached RCSB PDBs for 3Dmol.js
│       ├── 6M0J.pdb
│       └── 6VXX.pdb
├── src/
│   ├── app/
│   │   ├── layout.tsx                   # Fonts (Cormorant Garamond, Plus Jakarta Sans, JetBrains Mono) + QueryProvider
│   │   ├── globals.css                  # Althea CSS tokens, radial gradient, contour rings, print-to-PDF styles
│   │   ├── page.tsx                     # Althea-inspired Landing Showcase
│   │   ├── dashboard/page.tsx           # 3-Column Multimodal Command Center
│   │   ├── sequence-lab/page.tsx
│   │   ├── organ-explorer/page.tsx
│   │   ├── simulation-lab/page.tsx
│   │   └── evaluation/page.tsx
│   ├── components/
│   │   ├── ui/                          # shadcn/ui primitives (card, button, slider, switch, badge, tabs, dialog, tooltip, skeleton)
│   │   ├── layout/
│   │   │   ├── Navbar.tsx               # Sticky Althea glass header
│   │   │   ├── DashboardHeader.tsx      # 2-tier Command Center header + sub-nav tabs
│   │   │   ├── ContourBackdrop.tsx      # Subtle concentric SVG rings
│   │   │   └── StatusFooter.tsx         # Non-clinical disclaimer + provenance status
│   │   ├── three/                       # React Three Fiber 3D Human Digital Twin
│   │   │   ├── HumanTwinCanvas.tsx      # R3F <Canvas>, OrbitControls, CameraRig, lighting, WebGL fallback
│   │   │   ├── AnatomicalLayer.tsx      # Generic GLB loader + per-level opacity/visibility/emissive binder
│   │   │   ├── TargetOrganMesh.tsx      # Raycast picking, hover rim, Tropism/ODE color shader
│   │   │   ├── SpilloverFlowLines.tsx   # Animated 3D splines/particles for ODE inter-organ flux M_ij
│   │   │   ├── TwinHudOverlays.tsx      # Height ruler, slice ring, 6 radial callouts, 3D axis gizmo
│   │   │   ├── LayerControlDrawer.tsx   # 7-Level visibility switches, opacity sliders, anatomy presets
│   │   │   └── ProceduralFallbackTwin.tsx # Lightweight procedural geometry if a .glb fails to load
│   │   ├── molecular/
│   │   │   └── Protein3DViewer.tsx      # 3Dmol.js client-only wrapper (escape heatmap, mutation & conserved pocket focus)
│   │   ├── charts/
│   │   │   ├── OdeTrajectoryChart.tsx   # Plotly.js / Recharts 5-organ coupled curves + WT baseline overlay
│   │   │   ├── ReceptorExpressionChart.tsx # HPA/GTEx horizontal grouped bars
│   │   │   └── RocPrComparisonChart.tsx # Temporal holdout ROC/PR vs random baseline
│   │   └── panels/                      # Dashboard Panels 01–07 + FASTA Upload Dropzone + Export Modal
│   ├── store/
│   │   └── usePathoscopeStore.ts        # Zustand global state (active run, 7-layer state, ODE sliders, selected organ/mutation)
│   ├── lib/
│   │   ├── api.ts                       # Typed FastAPI client (/api/v1/*) + offline mock/fixture fallback guard
│   │   ├── colorScales.ts               # Escape risk & viral load continuous color ramps
│   │   └── exportReport.ts              # EVAL_REPORT.md download + window.print() PDF helper
│   └── types/
│       └── pathoscope.ts                # Shared TypeScript interfaces matching FastAPI Pydantic schemas
└── next.config.ts
```

---

## 5. Complete 3D Model Development Workflow (All 7 Anatomical Levels)

### 5.1 Creation, Sourcing & Blender Preparation Pipeline
1. **Asset Origin:** Start from open-access anatomical meshes (e.g., **BodyParts3D / DBCLS CC-BY-SA** or **NIH 3D Print Exchange CC0**), or clean low-poly procedural/sculpted anatomical meshes in **Blender** (free).
2. **Standardized Coordinate & Scale Normalization (Mandatory in Blender before export):**
   - **Scale:** `1 Blender unit = 1 meter`. Total standing human height = `1.75m` (`Y: 0.0` at soles of feet to `Y: 1.75` at crown).
   - **Origin:** World origin `(0, 0, 0)` centered between feet, facing `+Z` (front). All 7 `.glb` files share this **exact same origin** so they align with 0-pixel offset when toggled together.
   - **Polygon Budget:** Keep total combined triangle count across all 7 levels **under 120,000 triangles** (`~8k–25k` per level) for guaranteed 60 FPS on integrated laptop GPUs.
3. **Export Format:** Export each level as binary **`.glb` (glTF 2.0)** with **Draco mesh compression** enabled, normals baked, and **exact semantic node names** preserved so Three.js can bind materials and raycasting directly by node name.

### 5.2 Complete Specification of All 7 Anatomical Levels

| Level | Asset File | Named Mesh Nodes Inside `.glb` | Default State | Visual Material & Shader | Frontend Interaction & Data Binding |
| :-: | --- | --- | --- | --- | --- |
| **Level 1** | `level1_skin.glb` | `skin_envelope` | **ON** (`12%` opacity) | Translucent frosted glass / Fresnel rim shader (`#DCE3F2` tint) | Opacity slider (`0–100%`), cutaway slice toggle. Never blocks raycasting (`raycast={() => null}` when `<50%` opacity). |
| **Level 2** | `level2_skeleton.glb` | `skull_cranium`, `spine_column`, `ribcage_sternum`, `pelvis_limbs` | **ON** (`22%` opacity) | Matte ivory/cool-slate bone (`#E8ECF5`) | Provides anatomical framing for Nasal/CNS (`skull`) and Lungs (`ribcage`). Click-through enabled in Organ Focus preset so lungs remain clickable. |
| **Level 3** | `level3_muscular.glb` | `torso_musculature`, `diaphragm_dome` | **OFF** (`0%` opacity; `35%` in Full Peel preset) | Soft muted rose-slate (`#C9B8C4`) | Toggled on during anatomical layer-peel demo; `diaphragm_dome` separates thoracic vs abdominal ODE compartments. |
| **Level 4** | `level4_respiratory.glb` | **`nasal_cavity`** *(Compartment 1)*, **`lungs_trachea`** *(Compartment 2)* | **ON** (`90%` opacity) | Physical PBR + dynamic emissive overlay | **Individually Pickable.** Color/emissive intensity driven live by `TropismScore` (Tropism mode) or $V_{\text{Nasal}}(t), V_{\text{Lung}}(t)$ (ODE playback). |
| **Level 5** | `level5_digestive.glb` | **`gut_intestine`** *(Compartment 3)*, **`liver`** *(Compartment 5)* | **ON** (`90%` opacity) | Physical PBR + dynamic emissive overlay | **Individually Pickable.** Driven by HPA/GTEx enterocyte/hepatocyte susceptibility and $V_{\text{Gut}}(t), V_{\text{Liver}}(t)$. |
| **Level 6** | `level6_nervous.glb` | **`cns_brain`** *(Compartment 4)*, `olfactory_bulb`, `spinal_nerves` | **ON** (`90%` brain, `35%` nerves) | Translucent pearl-indigo + dynamic emissive CNS core | **`cns_brain` Pickable.** Highlights Nasal → Olfactory → CNS neuro-invasion risk and $V_{\text{CNS}}(t)$. |
| **Level 7** | `level7_vascular.glb` | `heart_landmark`, `arterial_venous_tree` | **ON** (`40%` opacity) | Semi-transparent coral/indigo vessels + **animated particle splines** | Represents inter-organ spillover matrix $M_{ij}$. Particle speed/density along `Lung → Heart → Gut/Liver/CNS` scales with live ODE flux. |

### 5.3 Asset Organization (`levels.manifest.json`)
`public/models/levels.manifest.json` acts as the single configuration contract between Blender exports and React Three Fiber:
- Defines `id` (`level1`–`level7`), `label`, `glbUrl`, `defaultVisible`, `defaultOpacity`, `pickableNodes[]`, `compartmentMap` (node name → `'nasal' | 'lung' | 'gut' | 'cns' | 'liver'`), and `calloutAnchor` `[x, y, z]` coordinates for the 6 radial HUD leader lines.

### 5.4 Molecular 3D Integration (`3Dmol.js`)
- `Protein3DViewer.tsx` dynamically imports `3dmol` (`ssr: false`) and loads local `/structures/6M0J.pdb` (RBD–ACE2) or `/structures/6VXX.pdb` (Spike trimer).
- **Bidirectional Sync:**
  1. Clicking a mutation in **Panel 06** highlights that residue sphere + zooms camera in `3Dmol.js` AND updates organ tropism colors on the **7-Level Human Twin**.
  2. Clicking a conserved site in **Panel 04** highlights the durable pocket in emerald green (`#00B67A`) inside `3Dmol.js`.

---

## 6. State Management & Data Flow

Use **Zustand** (`usePathoscopeStore.ts`) for synchronous 60 FPS UI/3D state + **TanStack Query** (or lightweight async hooks) for FastAPI requests:

- **Zustand Store Slices:**
  1. `analysisSlice`: `activeRunId`, `pathogenMode` (`viral` | `bacterial_amr`), `mutations[]`, `selectedMutation`, `blindGateSummary` (threats vs decoys).
  2. `anatomySlice`: `layers: Record<LevelId, { visible: boolean; opacity: number }>`, `selectedOrgan` (`nasal` | `lung` | `gut` | `cns` | `liver` | `null`), `anatomyPreset` (`clinical_focus` | `full_peel` | `neuro_respiratory`), `rightViewMode` (`protein_3dmol` | `organ_detail`), `organCameraPlane` (`axial` | `sagittal` | `coronal` | `3d`).
  3. `simulationSlice`: `affinityMult` (`0.2–3.0`), `neutralization` (`0.0–2.5`), `abTiter` (`0.0–1.0`), `spilloverMult` (`0.1–2.5`), `scrubHour` (`0–336`), `isPlaying`, `odeSeries` (from `/api/v1/simulate/ode`).
  4. `auditSlice`: `cutoffDate`, `leakagePassed`, `auroc`, `recallAt10`, `randomBaselineAuroc`.

- **Slider Debouncing:** When the user drags `affinityMult` or `neutralization`, update Zustand immediately for smooth slider UI and debounce FastAPI `POST /api/v1/simulate/ode` by `80ms` (canceling in-flight `AbortController` requests) so curves update in `<150ms` without request queuing.

---

## 7. Animations, Performance, Accessibility & Resilience

### 7.1 Animations
- **Landing Page:** Subtle CSS/Framer-style scroll-linked sticky positioning for the 3D Human Twin section; gentle float/fade transitions (`200–350ms cubic-bezier(0.22, 1, 0.36, 1)`).
- **3D Scene:** `useFrame` updates ODE playback time (`scrubHour` `0h → 336h`), pulsing organ emissive glow smoothly (`MathUtils.lerp`) and advancing vascular spillover particles along `CatmullRomCurve3` splines.
- **Reduced Motion:** Respect `prefers-reduced-motion: reduce`—pause auto-rotation and particle animation while keeping interactive scrubbers functional.

### 7.2 Performance Optimization
- **Code Splitting:** Load `HumanTwinCanvas`, `Protein3DViewer`, and `OdeTrajectoryChart` via `next/dynamic(..., { ssr: false })` so SSR stays instant and Three.js/`3Dmol.js` never touch Node.
- **Lazy Level Loading:** Preload Levels 1, 2, 4, 5, 6, 7 immediately; load `level3_muscular.glb` on-demand when toggled ON.
- **Material Memoization:** Reuse `MeshPhysicalMaterial` / `MeshStandardMaterial` instances across frames—mutate `.opacity` and `.emissiveIntensity` in `useFrame` instead of re-creating React elements.

### 7.3 Responsive Design Strategy
- **Desktop (`>= 1280px`):** Full 3-column Command Center (`27% | 46% | 27%`) matching the reference layout.
- **Tablet (`768px – 1279px`):** 2-column layout—Center 3D Twin spans top/left, Panels 01–07 collapse into tabbed/accordion drawers on the right.
- **Mobile (`< 768px`):** Sticky 3D Twin viewport (`45vh`) with touch orbit + bottom swipeable sheet for Sequence Lab, Organ Receptors, and ODE Sliders.

### 7.4 Accessibility (WCAG 2.2 AA)
- Maintain `>= 4.5:1` contrast (`#2A2C35` and `#5C6070` on `#FFFFFF` / `#F7F9FC`).
- **Keyboard-Accessible 3D:** Every 3D organ in the canvas has a mirrored keyboard-focusable pill button in the Layer/Organ Legend (`Tab` + `Enter` selects `Nasal`, `Lung`, `Gut`, `CNS`, `Liver` and moves the 3D camera identically to clicking the mesh).
- **Screen-Reader Status:** `aria-live="polite"` announcements when FASTA decoy separation finishes or ODE sliders recompute peak loads.

### 7.5 Loading, Error & Offline Stage-Fallback States
- **Loading States:** Frosted white card skeletons matching exact panel dimensions; 3D `<Suspense>` placeholder showing a clean concentric pulse ring while `.glb`s stream.
- **Error States:**
  - *Malformed FASTA upload:* Inline validation banner listing exact Biopython error (e.g., invalid IUPAC characters / empty record) with a 1-click **"Load Sample Blind FASTA"** recovery button.
  - *WebGL Context Loss / Missing `.glb`:* Automatic fallback to `ProceduralFallbackTwin.tsx` (clean geometric 3D organs) so the live stage demo can **never** crash to a blank screen.
  - *Backend Timeout:* Clear non-blocking toast with retry button and explicit `OFFLINE / RECONNECTING` badge in the top-right status ring.

---

## 8. Phased Frontend Build Order
1. **Phase 1 — Design Tokens & Layout Shell:** Configure Tailwind v4 tokens, fonts, `ContourBackdrop`, `Navbar`, `DashboardHeader`, and 3-column responsive grid.
2. **Phase 2 — 7-Level 3D Twin & Layer Controls:** Build `HumanTwinCanvas`, `AnatomicalLayer`, `levels.manifest.json` loader, `ProceduralFallbackTwin`, `LayerControlDrawer`, and radial callouts.
3. **Phase 3 — Molecular & Chart Panels (01–07):** Integrate `Protein3DViewer` (`3Dmol.js` with local `6M0J.pdb`/`6VXX.pdb`), `OdeTrajectoryChart` + live sliders, `ReceptorExpressionChart`, Sequence/Decoy table, and Temporal Audit panel.
4. **Phase 4 — Althea Landing & Full Wiring:** Build `/` landing showcase, connect all FastAPI `/api/v1/*` endpoints, verify `<150ms` ODE slider responsiveness, keyboard accessibility, and print-to-PDF/`EVAL_REPORT.md` export.
