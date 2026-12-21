from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field, field_validator


RoomType = Literal[
    "Raw Material Storage",
    "Weighing and Dispensing",
    "Compounding",
    "Mixing",
    "Granulation",
    "Drying",
    "Compression",
    "Coating",
    "Aseptic Filling",
    "Packaging",
    "Quality Control",
    "MAL",
    "PAL",
    "Change Room",
    "Equipment Washing",
    "Clean Corridor",
    "Utility Room",
    "Bottle Washing & Filling",
    "Liquid Compounding",
    "Bandage Coating & Slitting",
    "Thermal Heating/Curing Room",
    "Cold/Cooling Stabilization Room",
    "Secondary Packaging (Blister/Strip/Bottle)",
    "Divergence Distribution Hub",
]

LineRole = Literal[
    "shared_upstream",
    "divergence_hub",
    "branch_a",
    "branch_b",
    "branch_c",
    "packaging",
]

BranchFlowStyle = Literal[
    "shared_upstream",
    "heating",
    "cooling",
    "extra_chemical",
    "packaging_split",
    "standard",
]

ProductCategory = Literal["tablet", "bottle_liquid", "bandage_dressing", "capsule", "ointment", "other"]

ProcessModifier = Literal["heating", "cooling", "extra_chemical", "coating", "custom_packaging"]


class ProductFormula(BaseModel):
    name: str
    product_category: ProductCategory = "tablet"
    apis: list[str] = Field(default_factory=list)
    shared_base_key: str = ""
    process_modifiers: list[ProcessModifier] = Field(default_factory=list)
    packaging_type: str = "Blister Pack"


class ProcessNode(BaseModel):
    node_id: str
    stage_name: str
    room_type: RoomType
    is_shared: bool = True
    served_products: list[str] = Field(default_factory=list)
    is_divergence_point: bool = False
    modifier_applied: str | None = None


class ProcessEdge(BaseModel):
    from_node_id: str
    to_node_id: str
    flow_type: Literal["shared_upstream", "branched_downstream", "packaging_split"] = "shared_upstream"
    product_names: list[str] = Field(default_factory=list)
    branch_style: BranchFlowStyle | None = None


class ProcessGraph(BaseModel):
    nodes: list[ProcessNode] = Field(default_factory=list)
    edges: list[ProcessEdge] = Field(default_factory=list)

IsoClass = Literal["ISO 5", "ISO 6", "ISO 7", "ISO 8", "CNC"]

EquipmentCategory = Literal[
    "mixing_vessel",
    "reactor",
    "storage_tank",
    "autoclave",
    "filling_machine",
    "tablet_press",
    "granulator",
    "dryer",
    "coating_machine",
    "packaging_machine",
    "hvac_unit",
]

WallSide = Literal["north", "south", "east", "west"]
SwingDirection = Literal["inward_left", "inward_right", "outward_left", "outward_right", "sliding"]
FlowType = Literal["material", "personnel"]


class Point2D(BaseModel):
    x: float
    y: float


class RoomSchema(BaseModel):
    id: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1)
    type: RoomType
    x: float
    y: float
    length: float = Field(..., gt=0)
    width: float = Field(..., gt=0)
    height: float = Field(default=3.2, gt=0)
    rotation: float = 0.0
    isoClass: IsoClass = "ISO 8"
    pressurePa: float = 15.0
    capacity: int = Field(default=4, ge=0)
    function: str = ""
    assignedAirlockId: str | None = None
    connectedRoomIds: list[str] = Field(default_factory=list)
    lineRole: LineRole | None = None
    servedProducts: list[str] = Field(default_factory=list)
    thermalOrChemicalTag: str | None = None
    isDivergencePoint: bool = False


class EquipmentSchema(BaseModel):
    id: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1)
    category: EquipmentCategory
    roomId: str = Field(..., min_length=1)
    x: float
    y: float
    length: float = Field(..., gt=0)
    width: float = Field(..., gt=0)
    height: float = Field(..., gt=0)
    rotation: float = 0.0
    maintenanceClearance: float = Field(default=0.8, ge=0)
    operatorClearance: float = Field(default=1.0, ge=0)
    allowOutsideRoom: bool = False


class DoorSchema(BaseModel):
    id: str = Field(..., min_length=1)
    roomId: str = Field(..., min_length=1)
    connectedRoomId: str | None = None
    wall: WallSide = "south"
    position: float = Field(default=0.5, ge=0.0, le=1.0)
    width: float = Field(default=1.0, gt=0.2, le=5.0)
    swingDirection: SwingDirection = "inward_right"
    doorType: Literal["standard", "interlock", "emergency"] = "standard"


class ConnectionSchema(BaseModel):
    id: str = Field(..., min_length=1)
    fromRoomId: str = Field(..., min_length=1)
    toRoomId: str = Field(..., min_length=1)
    connectionType: Literal["door", "airlock", "corridor", "pass_through"] = "door"


class FlowRouteSchema(BaseModel):
    id: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1)
    type: FlowType
    points: list[Point2D] = Field(default_factory=list)
    roomIds: list[str] = Field(default_factory=list)
    branchStyle: BranchFlowStyle | None = None
    productNames: list[str] = Field(default_factory=list)


class PressureRuleSchema(BaseModel):
    id: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1)
    minDifferentialPa: float = Field(default=15.0, ge=0)
    highCascadeDifferentialPa: float = Field(default=30.0, ge=0)
    maxIsoJumpWithoutAirlock: int = Field(default=1, ge=0, le=4)
    airlockRequiredRoomTypes: list[RoomType] = Field(
        default_factory=lambda: ["Aseptic Filling", "Compounding", "Weighing and Dispensing"]
    )
    allowedTransitions: list[tuple[IsoClass, IsoClass]] = Field(
        default_factory=lambda: [
            ("ISO 5", "ISO 6"),
            ("ISO 6", "ISO 7"),
            ("ISO 7", "ISO 8"),
            ("ISO 8", "CNC"),
            ("ISO 6", "ISO 5"),
            ("ISO 7", "ISO 6"),
            ("ISO 8", "ISO 7"),
            ("CNC", "ISO 8"),
        ]
    )


class CanonicalLayoutSchema(BaseModel):
    id: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1)
    alternativeLabel: str | None = None
    alternativeGroup: str | None = None
    isPreferred: bool = False
    units: Literal["m"] = "m"
    coordinateSystem: str = "2D_plan_x_right_y_down_3D_y_up"
    allowRoomOverlap: bool = False
    rooms: list[RoomSchema] = Field(default_factory=list)
    equipment: list[EquipmentSchema] = Field(default_factory=list)
    doors: list[DoorSchema] = Field(default_factory=list)
    connections: list[ConnectionSchema] = Field(default_factory=list)
    flowRoutes: list[FlowRouteSchema] = Field(default_factory=list)
    pressureRules: list[PressureRuleSchema] = Field(default_factory=list)
    products: list[ProductFormula] = Field(default_factory=list)
    processGraph: ProcessGraph | None = None
    divergenceSummary: str | None = None

    @field_validator("rooms")
    @classmethod
    def unique_room_ids(cls, v: list[RoomSchema]) -> list[RoomSchema]:
        ids = [r.id for r in v]
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate room IDs are not allowed")
        return v


class LayoutSummarySchema(BaseModel):
    id: str
    name: str
    alternativeLabel: str | None = None
    alternativeGroup: str | None = None
    isPreferred: bool = False
    sourceType: str
    roomCount: int
    equipmentCount: int
    totalAreaM2: float
    version: int
    updatedAt: str


class GenerateAlternativesRequest(BaseModel):
    facilityName: str = "Sterile & OSD Cleanroom Facility"
    count: int = Field(default=3, ge=1, le=3)
    seed: int = 42


class SaveLayoutRequest(BaseModel):
    layout: CanonicalLayoutSchema
    sourceType: Literal["generated", "user", "imported"] = "user"
