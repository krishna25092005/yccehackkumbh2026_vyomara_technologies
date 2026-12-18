#!/usr/bin/env python3
"""Download verified, 100% free open-access datasets for PATHOSCOPE (MED-02).

Uses Python standard library only so it runs immediately on stock Python 3.11+
without requiring third-party packages first.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import lzma
import shutil
import urllib.error
import urllib.request
import zipfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path


@dataclass(frozen=True)
class DatasetSpec:
    key: str
    url: str
    rel_path: str
    preset: str
    description: str
    extract_mode: str = "none"  # none | zip | xz | gz


DATASETS: list[DatasetSpec] = [
    DatasetSpec(
        key="evescape_dms",
        url="https://marks.hms.harvard.edu/evescape/escape_dms_data_20220109.zip",
        rel_path="raw/evescape/escape_dms_data_20220109.zip",
        preset="core",
        description="EVEscape open DMS & escape validation benchmark (Harvard Marks Lab)",
        extract_mode="zip",
    ),
    DatasetSpec(
        key="bloom_rbd_dms",
        url="https://media.githubusercontent.com/media/jbloomlab/SARS-CoV-2-RBD_DMS/master/results/single_mut_effects/single_mut_effects.csv",
        rel_path="raw/bloom_dms/single_mut_effects.csv",
        preset="core",
        description="Bloom Lab SARS-CoV-2 Wuhan-Hu-1 RBD expression & ACE2 binding DMS",
    ),
    DatasetSpec(
        key="bloom_omicron_dms",
        url="https://media.githubusercontent.com/media/jbloomlab/SARS-CoV-2-RBD_DMS_Omicron/main/results/final_variant_scores/final_variant_scores.csv",
        rel_path="raw/bloom_dms/omicron_final_variant_scores.csv",
        preset="core",
        description="Bloom Lab Omicron BA.1/BA.2 RBD DMS holdout validation scores",
    ),
    DatasetSpec(
        key="nextstrain_ref_fasta",
        url="https://raw.githubusercontent.com/nextstrain/ncov/master/defaults/reference_seq.fasta",
        rel_path="raw/nextstrain/reference_seq.fasta",
        preset="core",
        description="Canonical SARS-CoV-2 Wuhan-Hu-1 (NC_045512.2) reference FASTA",
    ),
    DatasetSpec(
        key="uniprot_spike_p0dtc2",
        url="https://rest.uniprot.org/uniprotkb/P0DTC2.fasta",
        rel_path="raw/nextstrain/P0DTC2_spike.fasta",
        preset="core",
        description="UniProt P0DTC2 canonical SARS-CoV-2 Spike glycoprotein amino-acid FASTA",
    ),
    DatasetSpec(
        key="nextstrain_global_metadata",
        url="https://data.nextstrain.org/files/ncov/open/global/metadata.tsv.xz",
        rel_path="raw/nextstrain/global_metadata.tsv.xz",
        preset="core",
        description="Nextstrain Open Global nCoV metadata with collection dates & clades",
        extract_mode="xz",
    ),
    DatasetSpec(
        key="nextstrain_global_sequences",
        url="https://data.nextstrain.org/files/ncov/open/global/sequences.fasta.xz",
        rel_path="raw/nextstrain/global_sequences.fasta.xz",
        preset="core",
        description="Nextstrain Open Global nCoV representative FASTA sequences",
        extract_mode="xz",
    ),
    DatasetSpec(
        key="hpa_consensus_rna",
        url="https://www.proteinatlas.org/download/tsv/rna_tissue_consensus.tsv.zip",
        rel_path="raw/receptors/rna_tissue_consensus.tsv.zip",
        preset="core",
        description="Human Protein Atlas consensus tissue nTPM expression table",
        extract_mode="zip",
    ),
    DatasetSpec(
        key="gtex_v8_median_tpm",
        url="https://storage.googleapis.com/adult-gtex/bulk-gex/v8/rna-seq/GTEx_Analysis_2017-06-05_v8_RNASeQCv1.1.9_gene_median_tpm.gct.gz",
        rel_path="raw/receptors/GTEx_v8_gene_median_tpm.gct.gz",
        preset="core",
        description="GTEx v8 median gene TPM across 54 human tissues",
        extract_mode="gz",
    ),
    DatasetSpec(
        key="ncbi_amr_catalog",
        url="https://ftp.ncbi.nlm.nih.gov/pathogen/Antimicrobial_resistance/AMRFinderPlus/database/latest/ReferenceGeneCatalog.txt",
        rel_path="raw/amr/ReferenceGeneCatalog.txt",
        preset="core",
        description="NCBI NDARO AMRFinderPlus bacterial resistance gene/mutation catalog",
    ),
    DatasetSpec(
        key="pdb_6m0j",
        url="https://files.rcsb.org/download/6M0J.pdb",
        rel_path="raw/structures/6M0J.pdb",
        preset="core",
        description="RCSB PDB 6M0J (SARS-CoV-2 RBD bound to human ACE2)",
    ),
    DatasetSpec(
        key="pdb_6vxx",
        url="https://files.rcsb.org/download/6VXX.pdb",
        rel_path="raw/structures/6VXX.pdb",
        preset="core",
        description="RCSB PDB 6VXX (SARS-CoV-2 Spike glycoprotein closed trimer)",
    ),
    DatasetSpec(
        key="bloom_ab_escape_maps",
        url="https://media.githubusercontent.com/media/jbloomlab/SARS2_RBD_Ab_escape_maps/main/processed_data/escape_data.csv",
        rel_path="raw/bloom_dms/escape_data.csv",
        preset="full",
        description="Bloom Lab aggregated antibody/sera escape dataset (~71 MB)",
    ),
    DatasetSpec(
        key="bvbrc_amr_sample",
        url="https://www.bv-brc.org/api/genome_amr/?limit(1000)&http_accept=application/json",
        rel_path="raw/amr/bvbrc_genome_amr_sample.json",
        preset="full",
        description="BV-BRC bacterial AMR phenotypes sample (1,000 records)",
    ),
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def download_file(url: str, dest: Path, force: bool = False) -> bool:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0 and not force:
        print(f"  [skip] already exists: {dest}")
        return True

    req = urllib.request.Request(url, headers={"User-Agent": "PATHOSCOPE-MED02/1.0"})
    tmp = dest.with_suffix(dest.suffix + ".part")
    try:
        with urllib.request.urlopen(req, timeout=60) as resp, tmp.open("wb") as out:
            shutil.copyfileobj(resp, out, length=1024 * 256)
        tmp.replace(dest)
        return True
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        if tmp.exists():
            tmp.unlink()
        print(f"  [FAIL] {url} -> {exc}")
        return False


def extract_artifact(src: Path, mode: str) -> list[str]:
    extracted: list[str] = []
    if mode == "none":
        return extracted
    if mode == "zip":
        target_dir = src.parent / src.stem.replace(".tsv", "")
        target_dir.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(src, "r") as zf:
            zf.extractall(target_dir)
            extracted = [str((target_dir / name).as_posix()) for name in zf.namelist()]
    elif mode == "xz":
        out_path = src.with_suffix("")
        if not out_path.exists():
            with lzma.open(src, "rb") as f_in, out_path.open("wb") as f_out:
                shutil.copyfileobj(f_in, f_out, length=1024 * 256)
        extracted = [str(out_path.as_posix())]
    elif mode == "gz":
        out_path = src.with_suffix("")
        if not out_path.exists():
            with gzip.open(src, "rb") as f_in, out_path.open("wb") as f_out:
                shutil.copyfileobj(f_in, f_out, length=1024 * 256)
        extracted = [str(out_path.as_posix())]
    return extracted


def copy_structures_to_frontend(repo_root: Path) -> None:
    src_dir = repo_root / "data" / "raw" / "structures"
    dst_dir = repo_root / "frontend" / "public" / "structures"
    if not src_dir.exists():
        return
    dst_dir.mkdir(parents=True, exist_ok=True)
    for pdb_file in src_dir.glob("*.pdb"):
        shutil.copy2(pdb_file, dst_dir / pdb_file.name)


def main() -> int:
    parser = argparse.ArgumentParser(description="Download free open datasets for PATHOSCOPE.")
    parser.add_argument(
        "--preset",
        choices=["core", "full"],
        default="core",
        help="core (~25MB compressed) or full (~98MB compressed)",
    )
    parser.add_argument("--force", action="store_true", help="Re-download existing files")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    data_dir = repo_root / "data"
    data_dir.mkdir(parents=True, exist_ok=True)

    selected = [d for d in DATASETS if args.preset == "full" or d.preset == "core"]
    manifest: dict[str, object] = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "preset": args.preset,
        "datasets": [],
    }

    failures = 0
    for spec in selected:
        dest = data_dir / spec.rel_path
        print(f"[{spec.key}] {spec.description}")
        ok = download_file(spec.url, dest, force=args.force)
        if not ok:
            failures += 1
            continue
        extracted_paths = extract_artifact(dest, spec.extract_mode)
        entry = {
            "key": spec.key,
            "description": spec.description,
            "url": spec.url,
            "local_path": str(dest.relative_to(repo_root).as_posix()),
            "bytes": dest.stat().st_size,
            "sha256": sha256_file(dest),
            "extracted": extracted_paths,
        }
        manifest["datasets"].append(entry)  # type: ignore[attr-defined]
        print(f"  [ok] {entry['bytes']:,} bytes | sha256={entry['sha256'][:12]}...")

    copy_structures_to_frontend(repo_root)
    manifest_path = data_dir / "provenance_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"\nManifest saved to {manifest_path}")
    print(f"Completed with {failures} failure(s).")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
