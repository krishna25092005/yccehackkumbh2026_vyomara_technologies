# OPaS Production Deployment (`opas.vyomaratechnologies.com`)

**Status:** All planned work completed and verified before the hackathon deadline.

## Production Domain
- **Primary Domain:** `https://opas.vyomaratechnologies.com`
- **Workspace App:** `https://opas.vyomaratechnologies.com/app`
- **API Health:** `https://opas.vyomaratechnologies.com/api/v1/health`
- **HTML Presentation (9-Slide Animated Pitch):** `https://opas.vyomaratechnologies.com/presentation/`
- **VPS Fallback URL (sslip.io TLS):** `https://opas.189.72.182.105.sslip.io`

## Infrastructure Summary
- **Host:** Hostinger VPS (`srv2267454.hstgr.cloud` · `189.72.182.105` · Ubuntu 26.04 LTS · India - Mumbai 2)
- **App Directory:** `/opt/opas`
- **Backend Service:** `opas-backend.service` (systemd, Python 3.11 venv via `uv`, CPU PyTorch, Uvicorn on `127.0.0.1:8020`)
- **Frontend:** Vite production build served by Nginx (`/opt/opas/frontend/dist`)
- **Reverse Proxy & SSL:** Nginx + Certbot (Let's Encrypt auto-renew)

## DNS Record Required
| Type | Name | Value / Target | TTL |
|---|---|---|---|
| `A` | `opas` | `189.72.182.105` | `300` (or default) |

## Completed Deliverables
- Strict zero-leakage temporal holdout ML pipeline (`2021-10-31`, `AUROC 0.8362`, `Recall@Top-15% 67.8%`)
- Blind FASTA threat vs decoy separation + bacterial AMR screening
- HPA v24 & GTEx v8 5-organ receptor tropism + live SciPy coupled ODE kinetics
- Interactive 3D Human Digital Twin (React Three Fiber) + 3Dmol.js viewer
- Scenario Comparison, New Pathogen Identification, Temporal Audit, Researcher Chat (Ably)
- **OPaS AI** domain-locked research assistant (OpenRouter free 4-model fallback chain + unit/API tests)
- Instant Google Translate integration across 22 languages synced with OPaS AI
- Final animated PPTX & self-contained HTML presentations (including Business Viability, Vyomara Technologies Pvt. Ltd. profile, DPIIT/ISO/MSME/MCA credentials, and Thank You slide)
- All offline hardcoded ODE/FASTA fallbacks removed in favor of live FastAPI backend data
