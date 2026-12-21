from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field

from ..schemas import (
    CanonicalLayoutSchema,
    EquipmentCategory,
    IsoClass,
    LineRole,
    ProcessEdge,
    ProcessGraph,
    ProcessModifier,
    ProcessNode,
    ProductCategory,
    ProductFormula,
    RoomType,
)


PromptIntent = Literal[
    "generate_single",
    "generate_alternatives",
    "modify_resize",
    "modify_move",
    "modify_add_airlock",
    "optimize_travel",
    "ui_action",
]


TopologyStyle = Literal[
    "linear_spine",
    "central_core",
    "dual_corridor",
    "compact_grid",
    "u_shape",
    "branching_tree",
]


class FacilitySpec(BaseModel):
    name: str = "Pharmaceutical Manufacturing Facility"
    total_area: float | None = None
    length: float | None = None
    width: float | None = None
    height: float = 3.6
    floors: int = 1
    facility_type: str = "OSD & Sterile Manufacturing"
    personnel_count: int | None = None
    topology: TopologyStyle = "linear_spine"


class RoomSpec(BaseModel):
    name: str
    type: RoomType
    iso_class: IsoClass = "ISO 8"
    area: float = 36.0
    length: float | None = None
    width: float | None = None
    pressure_pa: float = 15.0
    required_equipment: list[EquipmentCategory] = Field(default_factory=list)
    adjacent_to: list[str] = Field(default_factory=list)
    isolated: bool = False
    line_role: LineRole | None = None
    served_products: list[str] = Field(default_factory=list)
    thermal_or_chemical_tag: str | None = None
    is_divergence_point: bool = False


class ConstraintSpec(BaseModel):
    avoid_room_overlap: bool = True
    respect_room_adjacency: bool = True
    maintain_equipment_clearance: bool = True
    enforce_pressure_zoning: bool = True
    preserve_external_dimensions: bool = False


class ModificationTarget(BaseModel):
    target_room_query: str | None = None
    secondary_room_query: str | None = None
    target_area_m2: float | None = None
    scale_factor: float | None = None
    airlock_type: Literal["MAL", "PAL"] = "MAL"
    ui_command: Literal["show_pressure", "show_flows", "show_3d", "show_2d"] | None = None


class ParsedFacilitySpec(BaseModel):
    intent: PromptIntent
    raw_prompt: str
    facility: FacilitySpec
    rooms: list[RoomSpec] = Field(default_factory=list)
    constraints: ConstraintSpec = Field(default_factory=ConstraintSpec)
    modification: ModificationTarget | None = None
    missing_info_notes: list[str] = Field(default_factory=list)
    alternative_count: int = 1
    products: list[ProductFormula] = Field(default_factory=list)
    process_graph: dict[str, Any] = Field(default_factory=dict)
    divergence_summary: str = ""


class ValidationItem(BaseModel):
    category: Literal[
        "geometry",
        "spatial_constraint",
        "iso_classification",
        "pressure_zoning",
        "regulatory_review",
        "branching_contamination",
    ]
    severity: Literal["PASS", "WARNING", "FAIL"]
    title: str
    detail: str
    affected_room_ids: list[str] = Field(default_factory=list)


class ValidationReport(BaseModel):
    feasible: bool
    items: list[ValidationItem] = Field(default_factory=list)
    disclaimer: str = (
        "Assigned ISO classifications and conceptual rule-based checks support engineering "
        "review only and do not constitute cGMP, EU GMP Annex 1, or ISO 14644 certification."
    )


class GenerationMetrics(BaseModel):
    total_area_m2: float
    room_count: int
    equipment_count: int
    airlock_count: int
    production_zone_count: int
    corridor_count: int
    spatial_utilization_pct: float
    material_travel_distance_m: float
    personnel_travel_distance_m: float
    clearance_violations: int
    adjacency_satisfaction_pct: float
    constraint_violations: int
    shared_rooms_saved: int = 0
    estimated_area_saved_m2: float = 0.0
    branch_crossings: int = 0


class GenerationConfig(BaseModel):
    seed: int
    population_size: int = 12
    similarity_threshold: float = 0.82
    max_diversity_attempts: int = 4
    explore_topologies: bool = True


class ObjectiveScores(BaseModel):
    material_flow_score: float
    personnel_flow_score: float
    spatial_utilization_score: float
    adjacency_score: float
    composite_score: float


class GenerationMetadata(BaseModel):
    generation_id: str
    seed: int
    config: GenerationConfig
    engine_info: str
    objective_scores: ObjectiveScores
    similarity_score: float | None = None
    diversity_achieved: bool = True
    diversity_note: str | None = None
    created_at: str


class AlternativeCandidate(BaseModel):
    label: str
    layout: CanonicalLayoutSchema
    metrics: GenerationMetrics
    validation: ValidationReport


class CopilotResponse(BaseModel):
    conversation_id: str
    message_id: str
    assistant_text: str
    parsed_spec: ParsedFacilitySpec
    layout: CanonicalLayoutSchema | None = None
    alternatives: list[AlternativeCandidate] = Field(default_factory=list)
    metrics: GenerationMetrics | None = None
    validation: ValidationReport | None = None
    ui_action: str | None = None
    llm_provider: str = "deterministic-parser"
    generation_metadata: GenerationMetadata | None = None


class PromptRequest(BaseModel):
    prompt: str = Field(..., min_length=1)
    conversation_id: str | None = None
    current_layout: CanonicalLayoutSchema | None = None
    groq_api_key: str | None = None
    groq_model: str | None = None
    seed: int | None = None
    similarity_threshold: float | None = Field(default=None, ge=0.1, le=1.0)
    facility_length: float | None = Field(default=None, gt=0)
    facility_width: float | None = Field(default=None, gt=0)
    facility_height: float | None = Field(default=None, gt=0)


class JobStartResponse(BaseModel):
    job_id: str


class JobStatusResponse(BaseModel):
    job_id: str
    status: Literal["running", "completed", "failed"]
    stage_index: int
    stage_label: str
    stages: list[str]
    result: CopilotResponse | None = None
    error: str | None = None


class AIMessageOut(BaseModel):
    id: str
    role: str
    content: str
    payload: dict[str, Any] | None = None
    created_at: str


class AIConversationOut(BaseModel):
    id: str
    title: str
    active_layout_id: str | None = None
    updated_at: str
    messages: list[AIMessageOut] = Field(default_factory=list)
