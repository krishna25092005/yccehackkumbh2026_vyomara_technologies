# Frontend Design & 3D Slot Mapping (`althea-template.framer.website` → PATHOSCOPE)

**Reference Analyzed:** `https://althea-template.framer.website/`

---

## 1. Visual Design System (Extracted from Reference)

| Token | Value / Style | PATHOSCOPE Usage |
| --- | --- | --- |
| **Outer Canvas Gradient** | `#DCE3F2` / `#E4E8F3` → `#F7F9FC` radial center + subtle concentric contour rings | Main app & landing background (light, luminous MedTech aesthetic) |
| **Card Surfaces** | `#FFFFFF` & frosted translucent glass (`backdrop-blur`), `20px–28px` radius, diffused white outer glow | Mutation cards, Organ cards, Bento panels, Benchmark cards |
| **Primary Headings** | High-contrast editorial serif (`#2A2C35`) + oversized serif numerals (`01`, `02`, `03`) | Hero H1, Section H2, KPI/AUROC numerals |
| **Body & UI Text** | Clean geometric sans-serif (`#5C6070` body, `#2A2C35` nav/buttons) | FASTA tables, ODE controls, biological tooltips |
| **Primary Pill CTA** | Muted slate-charcoal (`#555666`) with white text; Header CTA: `#FFFFFF` glowing pill | `"Run Blind FASTA"`, `"Launch Simulator"`, `"Export EVAL_REPORT.md"` |
| **Status Accents** | Emerald (`#00B67A`), Amber (`#F59E0B`), Rose/Coral (for high escape risk) | Zero-Leakage PASS badge, Uncertain tier, High-Risk Escape alert |

---

## 2. Section & 3D Replacement Mapping

Note: `althea-template.framer.website` uses **soft edge-feathered portrait visuals** (no native WebGL `<canvas>`). For PATHOSCOPE, we replace those visual slots with **real interactive Three.js + `3Dmol.js` canvases** styled with matching `#DCE3F2 → #F7F9FC` ambient lighting and soft radial edge-blending:

| Althea Reference Section | Visual / Layout Pattern | PATHOSCOPE Replacement (3D Models + Content) |
| --- | --- | --- |
| **Sticky Top Navbar** | Brand left, 4 centered links, white glowing pill CTA right | `PATHOSCOPE` wordmark \| `Sequence Lab`, `Organ Twin`, `Simulation`, `Evaluation` \| `Upload Blind FASTA` |
| **1. Hero Section** | `100vh` centered editorial headline + subtitle + pill CTA over concentric contour rings | `"Forecast escape. Map every organ."` + subtle live-rotating translucent 3D Spike/Human silhouette or clean editorial hero + `"Launch Surveillance Lab"` |
| **2. Mission Statement** | Centered large editorial serif quote | Scientific scope & defensive surveillance statement (pre-cutoff zero-leakage promise) |
| **3. Fanned 5-Card Arc** *(Our Services)* | 5 rounded white cards arranged on a gentle curved arc | **5 MED-02 Organ Compartments:** `Nasal Cavity`, `Lungs`, `Gut`, `CNS / Brain`, `Liver` (receptor expression summary + click to open Organ Explorer) |
| **4. Sticky Split-Screen** *(Your Care Journey)* | **Left:** Sticky feathered visual<br>**Right:** Scrolling `01`–`04` steps | **Left:** Interactive **Adjustable 3D Human Digital Twin** (toggleable Skin, Skeleton, Muscle, Vessels, Organs)<br>**Right:** `01 FASTA QC & Decoys` → `02 ESM-2 Escape & Viability` → `03 Tropism Mapping` → `04 Coupled ODE Kinetics` |
| **5. Asymmetric Bento Grid** *(Our Approach)* | 5 staggered white/frosted cards with integrated visuals | **Card 1:** Zero-Leakage Temporal Audit<br>**Card 2 (Wide):** `3Dmol.js` Spike RBD–ACE2 Escape Heatmap<br>**Card 3 (Tall):** Vascular Spillover & Neurotropism (`Nasal → CNS`)<br>**Card 4 (Wide):** Live `solve_ivp` 5-Organ ODE Curves<br>**Card 5:** Conserved Vulnerability Pockets |
| **6. 4-Column Frosted Cards** *(Pricing)* | 4 translucent metric/tier cards | **4 MED-02 Evaluation Benchmarks:** `Pre-Omicron AUROC`, `DMS Escape Recall@10%`, `Bacterial AMR Holdout`, `Blind Decoy Gate` |
| **7. Oversized Stat Row** *(Milestones)* | 3 huge serif numerals | e.g., `5` Coupled Organs • `0` Post-Cutoff Leakage • `100pt` Rubric Alignment |
| **8. 2-Column Editorial + FAQ + Footer** | Journal cards + 2-col accordion + clean sitemap | `EVAL_REPORT.md` preview + Methodology & Biosecurity FAQ + Dataset Provenance Footer |
