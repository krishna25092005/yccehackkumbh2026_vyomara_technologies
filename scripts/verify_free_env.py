#!/usr/bin/env python3
"""Verify local free tech stack readiness and run mechanistic ODE & AUROC smoke checks."""

from __future__ import annotations

import importlib
import platform
import shutil
import subprocess
import sys


REQUIRED_PACKAGES = [
    ("fastapi", "FastAPI web framework"),
    ("uvicorn", "ASGI server"),
    ("Bio", "Biopython FASTA & alignment"),
    ("torch", "PyTorch CPU runtime"),
    ("esm", "fair-esm (ESM-2 protein LM)"),
    ("scipy", "SciPy solve_ivp ODE solver"),
    ("sklearn", "Scikit-learn AUROC/Recall metrics"),
    ("pandas", "Pandas tabular engine"),
    ("numpy", "NumPy array math"),
    ("duckdb", "DuckDB analytical warehouse"),
]


def check_cli(cmd: str) -> str:
    path = shutil.which(cmd)
    if not path:
        return "NOT FOUND"
    try:
        out = subprocess.check_output([cmd, "--version"], text=True, stderr=subprocess.STDOUT).strip()
        return f"OK ({out.splitlines()[0]})"
    except Exception:
        return f"FOUND ({path})"


def smoke_test_ode_responsiveness() -> tuple[bool, str]:
    import numpy as np
    from scipy.integrate import solve_ivp

    # 5 compartments: Nasal, Lung, Gut, CNS, Liver
    base_tropism = np.array([1.2, 1.0, 0.45, 0.15, 0.30])
    clearance = np.array([0.35, 0.30, 0.40, 0.25, 0.45])
    spillover = np.array(
        [
            [0.00, 0.12, 0.02, 0.03, 0.01],
            [0.05, 0.00, 0.04, 0.02, 0.04],
            [0.00, 0.01, 0.00, 0.01, 0.08],
            [0.01, 0.01, 0.00, 0.00, 0.00],
            [0.00, 0.02, 0.03, 0.01, 0.00],
        ]
    )

    def run_sim(affinity_mult: float, neutralization: float) -> np.ndarray:
        def rhs(_t: float, y: np.ndarray) -> np.ndarray:
            T = y[0:5]
            I = y[5:10]
            V = y[10:15]
            A = y[15]
            beta = 0.08 * affinity_mult * base_tropism
            dT = 0.02 * (1.0 - T) - beta * T * V
            dI = beta * T * V - 0.15 * I
            inflow = spillover.T @ V
            outflow = spillover.sum(axis=1) * V
            dV = 2.2 * I - clearance * V - neutralization * 0.4 * A * V + inflow - outflow
            total_v = float(np.sum(V))
            dA = 0.08 * (total_v / (1.0 + total_v)) * (1.0 - A) - 0.01 * A
            return np.concatenate([dT, dI, dV, [dA]])

        y0 = np.array([1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0.2, 0.02, 0.0, 0.0, 0.0, 0.15], dtype=float)
        sol = solve_ivp(rhs, (0.0, 168.0), y0, method="RK45", max_step=2.0)
        return sol.y[10:15].max(axis=1)

    wt_peaks = run_sim(1.0, 1.0)
    high_aff_peaks = run_sim(2.2, 1.0)
    high_neut_peaks = run_sim(1.0, 2.5)

    aff_ok = bool(np.all(high_aff_peaks > wt_peaks))
    neut_ok = bool(np.all(high_neut_peaks < wt_peaks))
    if aff_ok and neut_ok:
        return True, f"PASS (Lung peak WT={wt_peaks[1]:.2f}, 2.2x Aff={high_aff_peaks[1]:.2f}, 2.5x Neut={high_neut_peaks[1]:.2f})"
    return False, f"FAIL (WT={wt_peaks}, Aff={high_aff_peaks}, Neut={high_neut_peaks})"


def smoke_test_metrics() -> tuple[bool, str]:
    from sklearn.metrics import roc_auc_score

    y_true = [0, 0, 0, 1, 1, 1]
    y_score = [0.1, 0.2, 0.3, 0.7, 0.85, 0.92]
    auc = roc_auc_score(y_true, y_score)
    return auc > 0.9, f"PASS (sample AUROC={auc:.3f})"


def main() -> int:
    print("=== PATHOSCOPE Free Tech Environment Verification ===")
    print(f"Python : {sys.version.split()[0]} ({platform.system()} {platform.machine()})")
    print(f"Node   : {check_cli('node')}")
    print(f"npm    : {check_cli('npm')}")
    print(f"Git    : {check_cli('git')}")
    print("\n--- Python Packages ---")

    missing: list[str] = []
    for mod, desc in REQUIRED_PACKAGES:
        try:
            loaded = importlib.import_module(mod)
            if mod == "torch" and not hasattr(loaded, "Tensor"):
                raise RuntimeError("namespace/incomplete torch package (no Tensor attribute)")
            print(f"  [OK]      {mod:<12} - {desc}")
        except Exception as exc:
            print(f"  [MISSING] {mod:<12} - {desc} ({type(exc).__name__}: {exc})")
            missing.append(mod)

    if "scipy" not in missing and "numpy" not in missing:
        ok_ode, msg_ode = smoke_test_ode_responsiveness()
        print(f"\n[Smoke Test] Coupled 5-Organ ODE: {msg_ode}")
    else:
        ok_ode = False

    if "sklearn" not in missing:
        ok_auc, msg_auc = smoke_test_metrics()
        print(f"[Smoke Test] Evaluation Metrics : {msg_auc}")
    else:
        ok_auc = False

    if missing:
        print("\nNext step to install missing free Python packages inside a venv:")
        print("  python -m venv .venv")
        print("  .\\.venv\\Scripts\\Activate.ps1")
        print("  pip install torch --index-url https://download.pytorch.org/whl/cpu")
        print("  pip install -r backend\\requirements.txt")
        return 1

    if not (ok_ode and ok_auc):
        return 1

    print("\nAll free backend technologies & mechanistic smoke tests PASSED.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
