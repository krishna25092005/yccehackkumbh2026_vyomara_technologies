"""Host and environmental conditions that reshape a within-host simulation.

The same pathogen does not behave the same way in every host or every
setting. A virus that stays in the upper airway of a healthy adult can reach
the lower airway in someone with COPD; cold dry air slows the mucociliary
escalator that would otherwise clear it; an antiviral given on day one
changes the curve far more than the same drug given on day five.

This module carries those differences as explicit, named multipliers on the
ODE parameters in `ode_simulator`, so a scenario is a pathogen plus a set of
conditions rather than a separate hand-tuned model.

A caution that belongs with every number here: these multipliers are
MODELLING ASSUMPTIONS, not measurements. The receptor expression driving
organ tropism is measured (HPA/GTEx); the direction and rough size of each
effect below is taken from the clinical literature named in `source`, but
the exact factor is a modelling choice made for this simulator. They are
useful for asking "which way, and roughly how much" and for comparing
conditions against each other. They are not calibrated to any cohort, and
nothing here should be read as a prediction for an individual patient.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Final

from app.tropism.receptor_mapper import ORGANS_ORDER

# Parameters of SimulationParams that a condition is allowed to scale.
SCALABLE_PARAMS: Final[frozenset[str]] = frozenset(
    {
        "receptor_affinity",
        "furin_cleavage_factor",
        "neutralization_rate",
        "antibody_escape",
        "viability_factor",
        "base_replication_rate",
        "base_infection_rate",
        "cell_clearance_rate",
        "viral_clearance_rate",
        "immune_onset_hours",
        "systemic_transfer_scale",
        "initial_nasal_load",
    }
)


@dataclass(frozen=True)
class Condition:
    """One host state, comorbidity, environment or treatment.

    `param_multipliers` scale ODE parameters; `organ_entry_multipliers` scale
    the per-organ entry index, which is how a condition says "this changes
    where the pathogen gets to", not just "how fast it grows".
    """

    id: str
    label: str
    category: str
    summary: str
    rationale: str
    source: str
    param_multipliers: dict[str, float] = field(default_factory=dict)
    organ_entry_multipliers: dict[str, float] = field(default_factory=dict)
    is_baseline: bool = False

    def as_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "label": self.label,
            "category": self.category,
            "summary": self.summary,
            "rationale": self.rationale,
            "source": self.source,
            "param_multipliers": dict(self.param_multipliers),
            "organ_entry_multipliers": dict(self.organ_entry_multipliers),
            "is_baseline": self.is_baseline,
        }


CATEGORY_ORDER: Final[tuple[str, ...]] = (
    "immune_status",
    "comorbidity",
    "environment",
    "treatment",
)

CATEGORY_LABELS: Final[dict[str, str]] = {
    "immune_status": "Host immune status",
    "comorbidity": "Comorbidity",
    "environment": "Environment",
    "treatment": "Treatment",
}

CATEGORY_HELP: Final[dict[str, str]] = {
    "immune_status": "How quickly and how strongly adaptive immunity answers the infection.",
    "comorbidity": "A chronic condition that changes clearance, barrier integrity or a specific organ's susceptibility.",
    "environment": "The setting the host is in, which mostly acts on airway clearance and the dose that establishes.",
    "treatment": "What is given, and when, relative to the start of infection.",
}


# --------------------------------------------------------------------------
# Host immune status
# --------------------------------------------------------------------------

_IMMUNE_STATUS: tuple[Condition, ...] = (
    Condition(
        id="healthy_adult",
        label="Healthy adult",
        category="immune_status",
        summary="Reference host. Every other condition is expressed relative to this one.",
        rationale="All multipliers are 1.0, so this scenario runs the model's own baseline parameters.",
        source="Baseline of this simulator; not a literature value.",
        is_baseline=True,
    ),
    Condition(
        id="vaccinated_recent",
        label="Recently vaccinated",
        category="immune_status",
        summary="Circulating antibody plus a memory response that starts early.",
        rationale=(
            "Memory B and T cells shorten the lag before neutralizing titres rise, so the adaptive "
            "term both starts sooner and reaches a higher plateau. Modelled as stronger "
            "neutralization with an earlier onset."
        ),
        source="Khoury et al., Nature Medicine 2021 (neutralization titre vs protection).",
        param_multipliers={"neutralization_rate": 2.40, "immune_onset_hours": 0.45},
    ),
    Condition(
        id="prior_infection",
        label="Prior infection",
        category="immune_status",
        summary="Convalescent immunity: real but typically narrower than recent vaccination.",
        rationale=(
            "Recall immunity is faster than a naive response but wanes, and is more easily evaded by "
            "antigenic drift. Modelled as a smaller version of the vaccinated effect."
        ),
        source="Hall et al., Lancet 2021 (SIREN reinfection cohort).",
        param_multipliers={"neutralization_rate": 1.80, "immune_onset_hours": 0.60},
    ),
    Condition(
        id="immunocompromised",
        label="Immunocompromised",
        category="immune_status",
        summary="Blunted adaptive response and slower clearance of infected cells.",
        rationale=(
            "B-cell depletion or immunosuppressive therapy lowers the neutralizing response and "
            "delays it; cytotoxic clearance of infected cells also drops, which is what drives the "
            "prolonged shedding seen in these patients."
        ),
        source="Corey et al., NEJM 2021 (persistent infection in the immunocompromised).",
        param_multipliers={
            "neutralization_rate": 0.35,
            "immune_onset_hours": 1.60,
            "cell_clearance_rate": 0.70,
        },
    ),
    Condition(
        id="infant",
        label="Infant (under 2)",
        category="immune_status",
        summary="Immature adaptive response, narrower airways, more permeable blood-brain barrier.",
        rationale=(
            "The adaptive response is slower and weaker. Narrow small airways raise the effective "
            "lower-airway burden, and a less mature blood-brain barrier raises CNS access, which is "
            "why neuroinvasive presentations are over-represented in this age group."
        ),
        source="Simon et al., Proc R Soc B 2015 (immune system development with age).",
        param_multipliers={"neutralization_rate": 0.60, "immune_onset_hours": 1.25},
        organ_entry_multipliers={"lung": 1.15, "cns": 1.30},
    ),
    Condition(
        id="elderly",
        label="Elderly (65+)",
        category="immune_status",
        summary="Immunosenescence with reduced mucociliary clearance.",
        rationale=(
            "Naive T-cell repertoire and antibody response both decline with age, and the "
            "mucociliary escalator slows, so the airway clears virus less well. Lower-airway "
            "involvement is correspondingly more likely."
        ),
        source="Bajaj et al., Front Physiol 2021 (ageing, immunosenescence and COVID-19).",
        param_multipliers={
            "neutralization_rate": 0.70,
            "immune_onset_hours": 1.30,
            "viral_clearance_rate": 0.80,
        },
        organ_entry_multipliers={"lung": 1.20},
    ),
)


# --------------------------------------------------------------------------
# Comorbidity
# --------------------------------------------------------------------------

_COMORBIDITY: tuple[Condition, ...] = (
    Condition(
        id="no_comorbidity",
        label="None",
        category="comorbidity",
        summary="No chronic condition modelled.",
        rationale="All multipliers are 1.0.",
        source="Baseline of this simulator; not a literature value.",
        is_baseline=True,
    ),
    Condition(
        id="copd_asthma",
        label="COPD / asthma",
        category="comorbidity",
        summary="Impaired airway clearance and a markedly more susceptible lung.",
        rationale=(
            "Chronic airway disease damages the mucociliary escalator and remodels the epithelium, "
            "so virus that reaches the lower airway is cleared more slowly and establishes more "
            "readily. This is the strongest single lung effect in the catalogue."
        ),
        source="Higham et al., Eur Respir Rev 2020 (COPD and viral respiratory infection).",
        param_multipliers={"viral_clearance_rate": 0.65},
        organ_entry_multipliers={"lung": 1.35},
    ),
    Condition(
        id="type2_diabetes",
        label="Type 2 diabetes",
        category="comorbidity",
        summary="Dampened immune response with more systemic dissemination.",
        rationale=(
            "Hyperglycaemia impairs neutrophil and lymphocyte function and endothelial integrity, "
            "which raises spread between compartments as well as weakening the response."
        ),
        source="Lim et al., Nat Rev Endocrinol 2021 (COVID-19 and diabetes mellitus).",
        param_multipliers={"neutralization_rate": 0.80, "systemic_transfer_scale": 1.25},
        organ_entry_multipliers={"liver": 1.15},
    ),
    Condition(
        id="obesity",
        label="Obesity (BMI 30+)",
        category="comorbidity",
        summary="Restricted lung mechanics with chronic low-grade inflammation.",
        rationale=(
            "Reduced functional residual capacity impairs clearance from the lower airway, and "
            "adipose-driven inflammation raises endothelial permeability."
        ),
        source="Popkin et al., Obes Rev 2020 (obesity and COVID-19 outcomes).",
        param_multipliers={"viral_clearance_rate": 0.80, "systemic_transfer_scale": 1.20},
        organ_entry_multipliers={"lung": 1.20},
    ),
    Condition(
        id="chronic_kidney_disease",
        label="Chronic kidney disease",
        category="comorbidity",
        summary="Uraemic immune dysfunction with raised systemic spread.",
        rationale=(
            "Uraemia suppresses both innate and adaptive responses and is accompanied by endothelial "
            "dysfunction, so pathogen moves between compartments more freely."
        ),
        source="Syed-Ahmed & Narayanan, Adv Chronic Kidney Dis 2019 (immune dysfunction in CKD).",
        param_multipliers={"neutralization_rate": 0.75, "systemic_transfer_scale": 1.15},
    ),
    Condition(
        id="cirrhosis",
        label="Cirrhosis",
        category="comorbidity",
        summary="A far more susceptible liver, with cirrhosis-associated immune dysfunction.",
        rationale=(
            "Loss of Kupffer-cell filtering and portosystemic shunting raise hepatic involvement "
            "sharply, while cirrhosis-associated immune dysfunction weakens the systemic response."
        ),
        source="Albillos et al., J Hepatol 2014 (cirrhosis-associated immune dysfunction).",
        param_multipliers={"neutralization_rate": 0.70},
        organ_entry_multipliers={"liver": 1.50},
    ),
)


# --------------------------------------------------------------------------
# Environment
# --------------------------------------------------------------------------

_ENVIRONMENT: tuple[Condition, ...] = (
    Condition(
        id="temperate_indoor",
        label="Temperate indoor",
        category="environment",
        summary="Reference setting: roughly 20 degrees C at 40-60% relative humidity.",
        rationale="All multipliers are 1.0.",
        source="Baseline of this simulator; not a literature value.",
        is_baseline=True,
    ),
    Condition(
        id="cold_dry_air",
        label="Cold, dry air",
        category="environment",
        summary="Winter conditions: slower airway clearance and a higher nasal burden.",
        rationale=(
            "Cold dry air thickens airway mucus, slows ciliary beat frequency and blunts the nasal "
            "interferon response, so the upper airway both acquires and retains more virus. This is "
            "the mechanism usually offered for respiratory seasonality."
        ),
        source="Kudo et al., PNAS 2019 (low humidity impairs antiviral defence).",
        param_multipliers={"viral_clearance_rate": 0.60, "base_infection_rate": 1.20},
        organ_entry_multipliers={"nasal": 1.30, "lung": 1.10},
    ),
    Condition(
        id="hot_humid",
        label="Hot, humid",
        category="environment",
        summary="Tropical conditions: airway clearance works better than at baseline.",
        rationale=(
            "Higher absolute humidity keeps the mucus layer hydrated and the ciliary escalator "
            "working, and shortens the survival of many enveloped viruses in droplets."
        ),
        source="Kudo et al., PNAS 2019; Marr et al., J R Soc Interface 2019 (humidity and survival).",
        param_multipliers={"viral_clearance_rate": 1.15, "base_infection_rate": 0.85},
        organ_entry_multipliers={"nasal": 0.85},
    ),
    Condition(
        id="high_altitude_hypoxia",
        label="High altitude / hypoxia",
        category="environment",
        summary="Low inspired oxygen: more lower-airway and CNS involvement.",
        rationale=(
            "Hypoxia raises minute ventilation, which carries more inoculum into the lower airway, "
            "and hypoxia-driven endothelial change raises blood-brain barrier permeability."
        ),
        source="Arias-Reyes et al., Respir Physiol Neurobiol 2020 (altitude and COVID-19).",
        param_multipliers={"viral_clearance_rate": 0.85},
        organ_entry_multipliers={"lung": 1.25, "cns": 1.15},
    ),
    Condition(
        id="high_pm25_pollution",
        label="High PM2.5 pollution",
        category="environment",
        summary="Polluted air: damaged epithelium across the whole respiratory tract.",
        rationale=(
            "Particulate exposure injures airway epithelium, slows mucociliary clearance and raises "
            "receptor expression on exposed surfaces, so both the nasal and lower airway become "
            "easier to infect."
        ),
        source="Wu et al., Sci Adv 2020 (PM2.5 exposure and COVID-19 mortality).",
        param_multipliers={"viral_clearance_rate": 0.70, "base_infection_rate": 1.15},
        organ_entry_multipliers={"nasal": 1.20, "lung": 1.30},
    ),
)


# --------------------------------------------------------------------------
# Treatment
# --------------------------------------------------------------------------

_TREATMENT: tuple[Condition, ...] = (
    Condition(
        id="no_treatment",
        label="None",
        category="treatment",
        summary="Untreated course.",
        rationale="All multipliers are 1.0.",
        source="Baseline of this simulator; not a literature value.",
        is_baseline=True,
    ),
    Condition(
        id="early_antiviral",
        label="Antiviral, started early",
        category="treatment",
        summary="Polymerase or protease inhibitor begun while load is still rising.",
        rationale=(
            "A direct-acting antiviral cuts production per infected cell. Given before the peak it "
            "removes most of the area under the curve, which is why trials of these drugs are "
            "built around early dosing windows."
        ),
        source="Hammond et al., NEJM 2022 (nirmatrelvir-ritonavir, EPIC-HR).",
        param_multipliers={"base_replication_rate": 0.45, "viral_clearance_rate": 1.30},
    ),
    Condition(
        id="late_antiviral",
        label="Antiviral, started late",
        category="treatment",
        summary="The same drug begun after the peak has passed.",
        rationale=(
            "The same mechanism applied once most target cells are already infected removes far "
            "less burden. Included so the contrast with early dosing is visible rather than assumed."
        ),
        source="Hammond et al., NEJM 2022 (effect by time from symptom onset).",
        param_multipliers={"base_replication_rate": 0.80, "viral_clearance_rate": 1.10},
    ),
    Condition(
        id="monoclonal_antibody",
        label="Monoclonal antibody",
        category="treatment",
        summary="Passive neutralization, independent of the host's own response.",
        rationale=(
            "A neutralizing monoclonal raises effective neutralization immediately. Its benefit is "
            "blunted against a variant with high antibody escape, which the model already applies "
            "to the neutralization term."
        ),
        source="Weinreich et al., NEJM 2021 (REGN-COV2 in outpatients).",
        param_multipliers={"neutralization_rate": 2.80},
    ),
)


ALL_CONDITIONS: Final[tuple[Condition, ...]] = (
    _IMMUNE_STATUS + _COMORBIDITY + _ENVIRONMENT + _TREATMENT
)

_BY_ID: Final[dict[str, Condition]] = {c.id: c for c in ALL_CONDITIONS}

MODELLING_DISCLAIMER: Final[str] = (
    "Condition effects are modelling assumptions, not measurements. Organ tropism is driven by "
    "measured HPA/GTEx receptor expression, but each condition's multipliers are a modelling "
    "choice informed by the cited literature, not calibrated to any cohort. Use them to compare "
    "conditions against each other, not as a prediction for an individual."
)


def get_condition(condition_id: str) -> Condition | None:
    """Look up one condition, or None if the id is not in the catalogue."""
    return _BY_ID.get(condition_id)


def baseline_condition_ids() -> list[str]:
    """The reference pick from every category: a healthy adult, untreated, indoors."""
    return [c.id for c in ALL_CONDITIONS if c.is_baseline]


def list_conditions() -> list[dict[str, Any]]:
    """The catalogue grouped by category, in the order the UI should offer them."""
    groups: list[dict[str, Any]] = []
    for category in CATEGORY_ORDER:
        members = [c for c in ALL_CONDITIONS if c.category == category]
        groups.append(
            {
                "category": category,
                "label": CATEGORY_LABELS[category],
                "help": CATEGORY_HELP[category],
                "baseline_id": next((c.id for c in members if c.is_baseline), None),
                "conditions": [c.as_dict() for c in members],
            }
        )
    return groups


def resolve_conditions(condition_ids: list[str]) -> tuple[list[Condition], list[str]]:
    """Split requested ids into the conditions that exist and the ids that do not.

    Unknown ids are reported rather than ignored: a scenario silently missing
    one of its conditions would be read as a result for the full scenario.
    """
    found: list[Condition] = []
    unknown: list[str] = []
    seen: set[str] = set()
    for cid in condition_ids:
        if cid in seen:
            continue
        seen.add(cid)
        cond = _BY_ID.get(cid)
        if cond is None:
            unknown.append(cid)
        else:
            found.append(cond)
    return found, unknown


def combine_conditions(conditions: list[Condition]) -> dict[str, Any]:
    """Multiply a set of conditions into one set of parameter and organ factors.

    Effects compose multiplicatively: an elderly host with COPD in cold air
    clears virus more slowly than any one of those alone. That is the right
    direction, though it almost certainly overstates the size of the combined
    effect, since real risk factors overlap rather than stacking cleanly.
    """
    param_factors: dict[str, float] = {}
    organ_factors: dict[str, float] = {organ: 1.0 for organ in ORGANS_ORDER}

    for cond in conditions:
        for key, mult in cond.param_multipliers.items():
            if key not in SCALABLE_PARAMS:
                continue
            param_factors[key] = param_factors.get(key, 1.0) * float(mult)
        for organ, mult in cond.organ_entry_multipliers.items():
            if organ in organ_factors:
                organ_factors[organ] *= float(mult)

    return {
        "param_factors": param_factors,
        "organ_entry_factors": organ_factors,
        "condition_ids": [c.id for c in conditions],
        "condition_labels": [c.label for c in conditions],
        "non_baseline_labels": [c.label for c in conditions if not c.is_baseline],
    }
