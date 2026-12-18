# 3D Assets, Anatomical Layers & Component Requirements Analysis
## PATHOSCOPE — MED-02: Predictive Pathogen Escape, Host-Entry & In-Body Tropism Simulator

**Purpose of This Document:**  
Pure functional and architectural **requirement analysis** of every 3D asset, anatomical layer, molecular structure, and interactive 3D component required across PATHOSCOPE—**before** selecting specific libraries, repositories, or implementation code.

> **Input Basis:** MED-02 Problem Statement & 100-Point Judging Rubric, [PRD.md](./PRD.md), and [rough.md](../rough.md). *(Note: If you have an additional generated body/UI concept image you would like incorporated, share it in the next turn to refine visual styling.)*

---

## 1. Why PATHOSCOPE Needs a Multi-Layer 3D System

In MED-02, **35% of the total rubric** directly depends on connecting molecular mutations to organ-level host progression:
- **Tropism Mapping & Organ Spread Kinetics (25 pts):** Receptor-expression mapping + coupled 5-compartment within-host ODE kinetics (**Nasal, Lung, Gut, CNS, Liver**).
- **Interactive 3D Protein & Body Trajectory UX (10 pts):** Clear visual linkage between molecular mutations on the pathogen protein and organ-level progression inside the human body.

To achieve this cleanly, PATHOSCOPE requires **two synchronized 3D domains**:
1. **Macro-Scale Domain — Adjustable Layered Human Body Digital Twin** (Organ Explorer + Simulation Lab)
2. **Micro-Scale Domain — Pathogen Protein & Target Complex 3D Viewer** (Sequence Lab + Evidence Center + Conserved Vulnerability Finder)

---

## 2. Macro-Scale: Adjustable Layered Human Body 3D Model Requirements

The human body model **must not be a single static mesh**. It must be a **hierarchical, layer-toggleable anatomical assembly** where each physiological system can be independently shown, hidden, or faded via opacity sliders, and where the 5 target ODE compartments are individually clickable.

### 2.1 Complete Anatomical Layer Breakdown

| # | Anatomical Layer | Required 3D Sub-Assets / Meshes | Necessity | Primary Purpose in PATHOSCOPE | Project Modules |
| :-: | --- | --- | --- | --- | --- |
| **1** | **Skin / Integumentary Layer** | Full-body outer human silhouette (head, neck, torso, limbs) | **Required** (Context Shell) | Provides spatial orientation and a sleek translucent "Digital Twin" boundary so internal organs do not float in empty space. Must support 0%–100% opacity and wireframe/hologram shell mode. | Overview, Organ Explorer, Simulation Lab |
| **2** | **Skeletal System** | Cranium/skull (with nasal cavity framing), cervical/thoracic/lumbar spine, ribcage, sternum, pelvis | **Required** (Landmarking) | Frames the **Nasal/CNS** region (skull) and **Lung** compartment (ribcage). Needs independent opacity/toggle so the ribcage can fade to ghosted wireframe when clicking the Lungs. | Organ Explorer |
| **3** | **Muscular System** | Superficial torso/neck musculature + diaphragm dome | **Optional / Toggleable** | Supports full anatomical "layer peeling" requested for the adjustable human body; the diaphragm visually separates thoracic (**Lung**) vs abdominal (**Liver, Gut**) compartments. Default hidden/low-opacity during ODE playback. | Organ Explorer |
| **4** | **Respiratory System** *(MED-02 Core #1 & #2)* | **Mesh 4A:** Nasal cavity, nasopharynx & upper airway<br>**Mesh 4B:** Trachea, bronchi & Left/Right Lungs | **CRITICAL** | Represents **Compartment 1 (Nasal)** and **Compartment 2 (Lung)**—primary viral entry, ACE2/TMPRSS2 expression hotspots, and primary replication curves $V_{\text{Nasal}}(t), V_{\text{Lung}}(t)$. Both must be separately clickable. | Sequence Lab (link), Organ Explorer, Simulation Lab |
| **5** | **Digestive / GI System** *(MED-02 Core #3 & #5)* | **Mesh 5A:** Small intestine & colon (**Gut**)<br>**Mesh 5B:** Liver (left/right lobes)<br>*(Optional context: stomach/esophagus)* | **CRITICAL** | Represents **Compartment 3 (Gut)** and **Compartment 5 (Liver)**—high enterocyte/cholangiocyte receptor expression and systemic clearance/pathology curves $V_{\text{Gut}}(t), V_{\text{Liver}}(t)$. | Organ Explorer, Simulation Lab |
| **6** | **Nervous System** *(MED-02 Core #4)* | **Mesh 6A:** Brain (cerebral cortex, olfactory bulb, brainstem — **CNS**)<br>**Mesh 6B:** Spinal cord & major peripheral nerve trunks | **CRITICAL** (Brain) / **Supporting** (Nerves) | Brain/Olfactory bulb represents **Compartment 4 (CNS)**—visualizes neurotropism risk (Nasal → Olfactory/NRP1 → CNS and BBB spillover) and ODE curve $V_{\text{CNS}}(t)$. Spinal/nerve trunks complete the toggleable Nervous System layer. | Organ Explorer, Simulation Lab |
| **7** | **Cardiovascular / Blood Vessels** | Heart (central landmark) + major arterial/venous trunks (Aorta, Vena Cava, Pulmonary, Carotid/Cerebral, Hepatic/Mesenteric branches) | **CRITICAL** (For Coupled ODEs) | Visually explains **inter-organ spillover coupling ($M_{ij}$)** in the ODE solver—showing how pathogen load in Nasal/Lung spills hematogenously into Gut, Liver, and CNS. Supports animated flow/pulse. | Organ Explorer, Simulation Lab |
| **8** | **Immune / Lymphoid Overlay** *(Supporting)* | Cervical/mediastinal lymph nodes & spleen | **Optional / Enhancement** | Visually anchors the systemic neutralizing antibody / adaptive immune pressure term $A(t)$ when the user drags the **Neutralization Pressure** slider in Simulation Lab. | Simulation Lab |

---

## 3. Micro-Scale: Molecular & Pathogen 3D Model Requirements

To satisfy the *"Interactive 3D Protein and Body Trajectory UX"* rubric criterion and *"Conserved Vulnerability Identification (20 pts)"*, we need the following molecular 3D assets:

| Asset ID | 3D Asset Type | Required Capabilities | Project Modules |
| --- | --- | --- | --- |
| **M1** | **Viral Surface Protein + Host Receptor Complex** *(e.g., Spike Trimer & RBD–ACE2 Interface)* | - Ribbon, cartoon, and solvent-accessible surface rendering<br>- Per-residue color mapping for **Escape Risk Heatmap** (Green/Neutral → Red/High Escape)<br>- Highlighting of **exact mutated positions** from uploaded blind FASTA<br>- Highlighting of **receptor-binding interface** (linking to Organ Explorer)<br>- Highlighting of **conserved low-escape vulnerability pockets / epitopes** | Sequence Lab, Evidence Center, Organ Explorer (linked), Vulnerability Finder |
| **M2** | **Bacterial AMR Target Protein Structure** *(e.g., PBP / Beta-lactamase / Gyrase)* | - Highlight point-mutation sites conferring antibiotic resistance<br>- Highlight conserved active/allosteric pockets for durable drug combinations | Sequence Lab (AMR Mode), Vulnerability Finder |
| **M3** | **ODE Trajectory Flow Markers / Spillover Splines** | - 3D curved pathways inside the human body (`Nasal → Lung`, `Nasal → CNS`, `Lung → Vasculature → Gut/Liver`)<br>- Particle/pulse speed & density scaled by inter-organ flux $M_{ij} V_i(t)$ | Simulation Lab |

---

## 4. Mandatory Interactive & Technical Capabilities of the 3D Assets

Every macro-scale 3D model and layer must satisfy these functional requirements:

1. **Independent Layer Controls (Adjustable Digital Twin):**
   - Per-layer **Visibility Toggle** (On/Off)
   - Per-layer **Opacity Slider** (`0%` to `100%`) + quick presets:
     - *Clinical Organ Focus* (Skin 10%, Skeleton 15%, Muscular 0%, Vessels 35%, 5 Target Organs 100%)
     - *Full Anatomy Peel* (All layers active for inspection)
     - *Neuro-Respiratory Focus* (Skin 10%, Cranium 20%, Nasal + Brain + Lungs + Carotid/Airway 100%)
2. **Individual Target Organ Picking & Camera Focus:**
   - Raycast selection on the 5 mandatory MED-02 organs (**Nasal, Lung, Gut, CNS, Liver**).
   - Clicking an organ smoothly focuses the camera, highlights the organ, opens the right-side **HPA/GTEx Receptor Expression & Uncertainty Panel**, and filters/highlights its curve in the ODE chart.
3. **Real-Time Data-Driven Shading (Two Visualization Modes):**
   - **Tropism Mode:** Organ color/emissive intensity mapped to receptor susceptibility score (`TropismScore_i`).
   - **ODE Time-Playback Mode:** A timeline scrubber (`0h → 336h`) animates organ glow intensity and vascular spillover pulses in real time according to $V_i(t)$ from `scipy.integrate.solve_ivp`.
4. **Molecular-to-Body Bidirectional Linkage:**
   - Selecting a mutation in the **3D Protein Viewer** (e.g., an ACE2-affinity-enhancing or Furin-cleavage mutation) immediately updates the **3D Human Body** organ highlights and ODE curves.
5. **Performance & Offline Stage Reliability:**
   - Total macro 3D scene polygon budget kept lightweight enough for smooth 60 FPS WebGL rendering on standard laptop GPUs/integrated graphics, with **all 3D geometry and protein structures stored locally** (zero reliance on external CDNs during the live stage test).

---

## 5. Summary Checklist of Required 3D Assets

- [ ] **Body Envelope:** Outer translucent Skin/Silhouette mesh
- [ ] **Skeletal Frame:** Skull + Spine + Ribcage + Pelvis
- [ ] **Muscular Layer:** Optional torso/diaphragm layer
- [ ] **Target Organ 1:** Nasal Cavity / Upper Airway mesh
- [ ] **Target Organ 2:** Lungs + Trachea/Bronchi mesh
- [ ] **Target Organ 3:** Gut (Small Intestine + Colon) mesh
- [ ] **Target Organ 4:** CNS (Brain + Olfactory Bulb + Spinal Cord/Nerves) mesh
- [ ] **Target Organ 5:** Liver mesh
- [ ] **Vascular Coupling Network:** Heart + Major Arteries/Veins connecting the 5 compartments
- [ ] **Optional Immune Overlay:** Lymph nodes / Spleen
- [ ] **Molecular 3D Assets:** Viral Surface Protein–Receptor Complex + Bacterial AMR Target Protein
- [ ] **3D Spatial Overlays:** Organ callout anchors + directional spillover flow splines
