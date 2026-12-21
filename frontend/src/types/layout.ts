export type RoomType =
  | "Raw Material Storage"
  | "Weighing and Dispensing"
  | "Compounding"
  | "Mixing"
  | "Granulation"
  | "Drying"
  | "Compression"
  | "Coating"
  | "Aseptic Filling"
  | "Packaging"
  | "Quality Control"
  | "MAL"
  | "PAL"
  | "Change Room"
  | "Equipment Washing"
  | "Clean Corridor"
  | "Utility Room"
  | "Bottle Washing & Filling"
  | "Liquid Compounding"
  | "Bandage Coating & Slitting"
  | "Thermal Heating/Curing Room"
  | "Cold/Cooling Stabilization Room"
  | "Secondary Packaging (Blister/Strip/Bottle)"
  | "Divergence Distribution Hub";

export type LineRole =
  | "shared_upstream"
  | "divergence_hub"
  | "branch_a"
  | "branch_b"
  | "branch_c"
  | "packaging";

export type BranchFlowStyle =
  | "shared_upstream"
  | "heating"
  | "cooling"
  | "extra_chemical"
  | "packaging_split"
  | "standard";

export type ProductCategory =
  | "tablet"
  | "bottle_liquid"
  | "bandage_dressing"
  | "capsule"
  | "ointment"
  | "other";

export type ProcessModifier =
  | "heating"
  | "cooling"
  | "extra_chemical"
  | "coating"
  | "custom_packaging";

export interface ProductFormula {
  name: string;
  product_category: ProductCategory;
  apis: string[];
  shared_base_key: string;
  process_modifiers: ProcessModifier[];
  packaging_type: string;
}

export interface ProcessNode {
  node_id: string;
  stage_name: string;
  room_type: RoomType;
  is_shared: boolean;
  served_products: string[];
  is_divergence_point: boolean;
  modifier_applied: string | null;
}

export interface ProcessEdge {
  from_node_id: string;
  to_node_id: string;
  flow_type: "shared_upstream" | "branched_downstream" | "packaging_split";
  product_names: string[];
  branch_style?: BranchFlowStyle | null;
}

export interface ProcessGraph {
  nodes: ProcessNode[];
  edges: ProcessEdge[];
}

export type IsoClass = "ISO 5" | "ISO 6" | "ISO 7" | "ISO 8" | "CNC";

export type EquipmentCategory =
  | "mixing_vessel"
  | "reactor"
  | "storage_tank"
  | "autoclave"
  | "filling_machine"
  | "tablet_press"
  | "granulator"
  | "dryer"
  | "coating_machine"
  | "packaging_machine"
  | "hvac_unit";

export type WallSide = "north" | "south" | "east" | "west";
export type SwingDirection =
  | "inward_left"
  | "inward_right"
  | "outward_left"
  | "outward_right"
  | "sliding";

export type FlowType = "material" | "personnel";
export type FlowLayerFilter = "both" | "material" | "personnel" | "none";
export type ZoningOverlayMode = "iso" | "pressure";

export type DisplayUnit = "m" | "ft";

export type EditorTool =
  | "select"
  | "pan"
  | "add_room"
  | "add_door"
  | "draw_material_flow"
  | "draw_personnel_flow"
  | "measure";

export type ViewLayoutMode = "2d" | "split" | "3d";

export type ViewMode3D =
  | "full"
  | "single_room"
  | "exploded"
  | "transparent_walls"
  | "cutaway"
  | "equipment_only"
  | "pressure";

export type CameraPreset3D = "isometric" | "top" | "front" | "side" | "fit";

export type SaveStatus = "saved" | "saving" | "unsaved" | "error";

export interface Point2D {
  x: number;
  y: number;
}

export interface Room {
  id: string;
  name: string;
  type: RoomType;
  x: number;
  y: number;
  length: number;
  width: number;
  height: number;
  rotation: number; // degrees, clockwise in 2D plan (x-right, y-down)
  isoClass: IsoClass;
  pressurePa: number;
  capacity: number;
  function: string;
  assignedAirlockId: string | null;
  connectedRoomIds: string[];
  lineRole?: LineRole | null;
  servedProducts?: string[];
  thermalOrChemicalTag?: string | null;
  isDivergencePoint?: boolean;
}

export interface Equipment {
  id: string;
  name: string;
  category: EquipmentCategory;
  roomId: string;
  x: number;
  y: number;
  length: number;
  width: number;
  height: number;
  rotation: number; // degrees, clockwise in 2D plan
  maintenanceClearance: number;
  operatorClearance: number;
  allowOutsideRoom: boolean;
}

export interface Door {
  id: string;
  roomId: string;
  connectedRoomId: string | null;
  wall: WallSide;
  position: number; // 0..1 along wall
  width: number;
  swingDirection: SwingDirection;
  doorType: "standard" | "interlock" | "emergency";
}

export interface Connection {
  id: string;
  fromRoomId: string;
  toRoomId: string;
  connectionType: "door" | "airlock" | "corridor" | "pass_through";
}

export interface FlowRoute {
  id: string;
  name: string;
  type: FlowType;
  points: Point2D[];
  roomIds: string[];
  branchStyle?: BranchFlowStyle | null;
  productNames?: string[];
}

export interface PressureRule {
  id: string;
  name: string;
  minDifferentialPa: number;
  highCascadeDifferentialPa: number;
  maxIsoJumpWithoutAirlock: number;
  airlockRequiredRoomTypes: RoomType[];
  allowedTransitions: [IsoClass, IsoClass][];
}

export interface CanonicalLayout {
  id: string;
  name: string;
  alternativeLabel: string | null;
  alternativeGroup: string | null;
  isPreferred: boolean;
  units: "m";
  coordinateSystem: string;
  allowRoomOverlap: boolean;
  rooms: Room[];
  equipment: Equipment[];
  doors: Door[];
  connections: Connection[];
  flowRoutes: FlowRoute[];
  pressureRules: PressureRule[];
  products?: ProductFormula[];
  processGraph?: ProcessGraph | null;
  divergenceSummary?: string | null;
}

export interface LayoutSummary {
  id: string;
  name: string;
  alternativeLabel: string | null;
  alternativeGroup: string | null;
  isPreferred: boolean;
  sourceType: string;
  roomCount: number;
  equipmentCount: number;
  totalAreaM2: number;
  version: number;
  updatedAt: string;
}

export type ComplianceSeverity = "PASS" | "WARNING" | "FAIL";

export interface ComplianceRuleDef {
  id: string;
  title: string;
  description: string;
  category:
    | "adjacency"
    | "separation"
    | "flow"
    | "zoning"
    | "pressure"
    | "airlock"
    | "equipment"
    | "clearance"
    | "space"
    | "connectivity";
}

export interface ComplianceResult {
  id: string;
  ruleId: string;
  title: string;
  severity: ComplianceSeverity;
  message: string;
  affectedRoomIds: string[];
  affectedEquipmentIds: string[];
  affectedFlowIds: string[];
}

export type SelectionTarget =
  | { kind: "room"; ids: string[] }
  | { kind: "equipment"; ids: string[] }
  | { kind: "door"; ids: string[] }
  | { kind: "flow"; ids: string[] }
  | null;

export interface Viewer3DSettings {
  showGrid: boolean;
  showRoomLabels: boolean;
  showEquipmentLabels: boolean;
  showRoomBoundaries: boolean;
  showDimensions: boolean;
  showDoors: boolean;
  showClearances: boolean;
  showFlows: boolean;
  showAirlocks: boolean;
}
