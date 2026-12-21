import type { BranchFlowStyle, EquipmentCategory, IsoClass, PressureRule, RoomType } from "../types/layout";

export const ALL_ROOM_TYPES: RoomType[] = [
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
];

export interface BranchFlowStyleSpec {
  color: string;
  dashed: boolean;
  label: string;
}

export const BRANCH_FLOW_STYLES: Record<BranchFlowStyle, BranchFlowStyleSpec> = {
  shared_upstream: { color: "#2563eb", dashed: false, label: "Shared Upstream Flow" },
  heating: { color: "#f59e0b", dashed: true, label: "Heating / Thermal Branch" },
  cooling: { color: "#06b6d4", dashed: true, label: "Cooling Branch" },
  extra_chemical: { color: "#9333ea", dashed: true, label: "Extra Chemical Branch" },
  packaging_split: { color: "#10b981", dashed: true, label: "Packaging Split" },
  standard: { color: "#2585D8", dashed: false, label: "Standard Flow" },
};

export const ISO_CLASSES: IsoClass[] = ["ISO 5", "ISO 6", "ISO 7", "ISO 8", "CNC"];

export const ISO_RANK: Record<IsoClass, number> = {
  "ISO 5": 5,
  "ISO 6": 6,
  "ISO 7": 7,
  "ISO 8": 8,
  CNC: 9,
};

export interface IsoColorSpec {
  fill: string;
  stroke: string;
  hex3d: string;
  label: string;
}

export const ISO_COLORS: Record<IsoClass, IsoColorSpec> = {
  "ISO 5": {
    fill: "rgba(56, 189, 248, 0.24)",
    stroke: "#38bdf8",
    hex3d: "#38bdf8",
    label: "ISO 5 (Grade A/B)",
  },
  "ISO 6": {
    fill: "rgba(45, 212, 191, 0.22)",
    stroke: "#2dd4bf",
    hex3d: "#2dd4bf",
    label: "ISO 6 (Grade B)",
  },
  "ISO 7": {
    fill: "rgba(167, 139, 250, 0.22)",
    stroke: "#a78bfa",
    hex3d: "#a78bfa",
    label: "ISO 7 (Grade C)",
  },
  "ISO 8": {
    fill: "rgba(251, 191, 36, 0.18)",
    stroke: "#fbbf24",
    hex3d: "#fbbf24",
    label: "ISO 8 (Grade D)",
  },
  CNC: {
    fill: "rgba(148, 163, 184, 0.16)",
    stroke: "#94a3b8",
    hex3d: "#94a3b8",
    label: "CNC (Controlled Not Classified)",
  },
};

export const DEFAULT_ROOM_DEFAULTS: Record<
  RoomType,
  { length: number; width: number; height: number; isoClass: IsoClass; pressurePa: number; capacity: number }
> = {
  "Raw Material Storage": { length: 8, width: 6, height: 3.6, isoClass: "CNC", pressurePa: 5, capacity: 4 },
  "Weighing and Dispensing": { length: 6, width: 5, height: 3.2, isoClass: "ISO 7", pressurePa: 30, capacity: 3 },
  Compounding: { length: 7, width: 6, height: 3.4, isoClass: "ISO 7", pressurePa: 30, capacity: 4 },
  Mixing: { length: 6, width: 6, height: 3.4, isoClass: "ISO 7", pressurePa: 30, capacity: 3 },
  Granulation: { length: 7, width: 6, height: 3.4, isoClass: "ISO 8", pressurePa: 15, capacity: 3 },
  Drying: { length: 6, width: 6, height: 3.4, isoClass: "ISO 8", pressurePa: 15, capacity: 3 },
  Compression: { length: 6, width: 6, height: 3.2, isoClass: "ISO 7", pressurePa: 30, capacity: 3 },
  Coating: { length: 6, width: 6, height: 3.4, isoClass: "ISO 7", pressurePa: 30, capacity: 3 },
  "Aseptic Filling": { length: 8, width: 6, height: 3.5, isoClass: "ISO 5", pressurePa: 45, capacity: 3 },
  Packaging: { length: 7, width: 6, height: 3.2, isoClass: "ISO 8", pressurePa: 15, capacity: 5 },
  "Quality Control": { length: 6, width: 5, height: 3.2, isoClass: "ISO 8", pressurePa: 15, capacity: 4 },
  MAL: { length: 4, width: 4, height: 3.2, isoClass: "ISO 8", pressurePa: 15, capacity: 2 },
  PAL: { length: 4, width: 4, height: 3.2, isoClass: "ISO 7", pressurePa: 25, capacity: 2 },
  "Change Room": { length: 5, width: 5, height: 3.2, isoClass: "ISO 8", pressurePa: 15, capacity: 6 },
  "Equipment Washing": { length: 6, width: 5, height: 3.2, isoClass: "ISO 8", pressurePa: 15, capacity: 2 },
  "Clean Corridor": { length: 12, width: 3, height: 3.2, isoClass: "ISO 8", pressurePa: 20, capacity: 8 },
  "Utility Room": { length: 6, width: 6, height: 4.0, isoClass: "CNC", pressurePa: 0, capacity: 2 },
  "Bottle Washing & Filling": { length: 8, width: 6, height: 3.6, isoClass: "ISO 7", pressurePa: 32, capacity: 4 },
  "Liquid Compounding": { length: 8, width: 6, height: 3.6, isoClass: "ISO 7", pressurePa: 30, capacity: 3 },
  "Bandage Coating & Slitting": { length: 8, width: 6, height: 3.6, isoClass: "ISO 7", pressurePa: 28, capacity: 4 },
  "Thermal Heating/Curing Room": { length: 6, width: 6, height: 3.6, isoClass: "ISO 7", pressurePa: 28, capacity: 3 },
  "Cold/Cooling Stabilization Room": { length: 6, width: 6, height: 3.6, isoClass: "ISO 7", pressurePa: 28, capacity: 3 },
  "Secondary Packaging (Blister/Strip/Bottle)": { length: 7, width: 6, height: 3.2, isoClass: "ISO 8", pressurePa: 15, capacity: 5 },
  "Divergence Distribution Hub": { length: 6, width: 7, height: 3.6, isoClass: "ISO 7", pressurePa: 32, capacity: 4 },
};

export interface EquipmentSpec {
  category: EquipmentCategory;
  label: string;
  defaultLength: number;
  defaultWidth: number;
  defaultHeight: number;
  maintenanceClearance: number;
  operatorClearance: number;
  resizable: boolean;
  shape3D: "box" | "cylinder";
  color: string;
  compatibleRoomTypes: RoomType[];
  description: string;
}

export const ROOM_PURPOSES: Record<RoomType, string> = {
  "Raw Material Storage": "Staging and quarantine of incoming APIs, excipients, and packaging components prior to release.",
  "Weighing and Dispensing": "Controlled weighing and subdivision of active ingredients and excipients under laminar/negative containment.",
  Compounding: "Preparation, dissolution, and sterile filtration of bulk liquid or semi-solid formulations.",
  Mixing: "Homogeneous blending of powders, granules, or liquid suspensions prior to downstream processing.",
  Granulation: "Wet or dry granulation to form uniform, free-flowing granules for tablet compression.",
  Drying: "Fluid-bed or tray drying of wet granules to achieve target moisture content.",
  Compression: "High-speed rotary pressing of blended granules into solid oral dosage tablets.",
  Coating: "Application of film, enteric, or sugar coatings onto compressed tablets for stability and release control.",
  "Aseptic Filling": "ISO 5 critical zone for sterile vial/syringe filling, stoppering, and sealing under laminar airflow.",
  Packaging: "Primary blistering/bottling and secondary cartoning, serialization, and labeling.",
  "Quality Control": "Analytical, chemical, and microbiological testing of raw materials, in-process samples, and finished batches.",
  MAL: "Material Airlock providing pressure-controlled decontamination and transfer of goods between classified zones.",
  PAL: "Personnel Airlock enforcing gowning transitions and pressure separation for operators entering cleanrooms.",
  "Change Room": "Primary and secondary gowning area for cleanroom apparel, hand hygiene, and air-shower entry.",
  "Equipment Washing": "Cleaning, CIP/SIP, and autoclave sterilization of process utensils, vessels, and machine parts.",
  "Clean Corridor": "Classified spine or loop corridor connecting suites while maintaining positive pressure cascade.",
  "Utility Room": "Non-classified mechanical zone housing AHUs, WFI loops, clean steam generators, and vacuum systems.",
  "Bottle Washing & Filling": "Automated washing, depyrogenation, liquid filling, and capping line for oral syrups and bottles.",
  "Liquid Compounding": "Bulk liquid formulation, dissolution, mixing, and filtration prior to bottle filling.",
  "Bandage Coating & Slitting": "Substrate prep, adhesive/medicated coating, and precision slitting for medical dressings.",
  "Thermal Heating/Curing Room": "Controlled elevated-temperature curing and stabilization zone isolated from cold rooms.",
  "Cold/Cooling Stabilization Room": "Temperature-controlled chilling/stabilization zone for heat-sensitive products and gel caps.",
  "Secondary Packaging (Blister/Strip/Bottle)": "Dedicated downstream packaging split for blister, strip, bottle, or sterile pouch formats.",
  "Divergence Distribution Hub": "Central multi-product split hub directing shared upstream intermediates to isolated downstream branches.",
};

export const EQUIPMENT_LIBRARY: Record<EquipmentCategory, EquipmentSpec> = {
  mixing_vessel: {
    category: "mixing_vessel",
    label: "Mixing Vessel",
    defaultLength: 2.2,
    defaultWidth: 2.2,
    defaultHeight: 2.5,
    maintenanceClearance: 0.9,
    operatorClearance: 1.1,
    resizable: true,
    shape3D: "cylinder",
    color: "#38bdf8",
    compatibleRoomTypes: ["Compounding", "Mixing"],
    description: "Jacketed stainless-steel agitation tank for liquid compounding, suspension blending, and CIP cleaning.",
  },
  reactor: {
    category: "reactor",
    label: "Reactor",
    defaultLength: 2.4,
    defaultWidth: 2.4,
    defaultHeight: 2.8,
    maintenanceClearance: 1.0,
    operatorClearance: 1.2,
    resizable: true,
    shape3D: "cylinder",
    color: "#0ea5e9",
    compatibleRoomTypes: ["Compounding", "Mixing"],
    description: "Pressurized temperature-controlled vessel for chemical synthesis, reaction, and sterile formulation.",
  },
  storage_tank: {
    category: "storage_tank",
    label: "Storage Tank",
    defaultLength: 2.2,
    defaultWidth: 2.2,
    defaultHeight: 2.6,
    maintenanceClearance: 0.8,
    operatorClearance: 1.0,
    resizable: true,
    shape3D: "cylinder",
    color: "#64748b",
    compatibleRoomTypes: ["Raw Material Storage", "Compounding", "Utility Room"],
    description: "Sanitary holding tank for WFI, purified water, bulk solutions, or liquid raw materials.",
  },
  autoclave: {
    category: "autoclave",
    label: "Autoclave",
    defaultLength: 2.5,
    defaultWidth: 1.8,
    defaultHeight: 2.2,
    maintenanceClearance: 1.0,
    operatorClearance: 1.2,
    resizable: false,
    shape3D: "box",
    color: "#f59e0b",
    compatibleRoomTypes: ["Equipment Washing", "Aseptic Filling", "Quality Control"],
    description: "Double-door steam sterilizer for pass-through sterilization of cleanroom tools, garments, and glassware.",
  },
  filling_machine: {
    category: "filling_machine",
    label: "Filling Machine",
    defaultLength: 4.2,
    defaultWidth: 2.2,
    defaultHeight: 2.3,
    maintenanceClearance: 1.0,
    operatorClearance: 1.2,
    resizable: true,
    shape3D: "box",
    color: "#22d3ee",
    compatibleRoomTypes: ["Aseptic Filling"],
    description: "ISO 5 isolator-integrated aseptic vial/syringe filling, stoppering, and crimping line.",
  },
  tablet_press: {
    category: "tablet_press",
    label: "Tablet Press",
    defaultLength: 2.0,
    defaultWidth: 2.0,
    defaultHeight: 2.2,
    maintenanceClearance: 0.8,
    operatorClearance: 1.0,
    resizable: false,
    shape3D: "box",
    color: "#a78bfa",
    compatibleRoomTypes: ["Compression"],
    description: "High-speed rotary tablet compression machine with dust extraction and weight-control sensors.",
  },
  granulator: {
    category: "granulator",
    label: "Granulator",
    defaultLength: 2.4,
    defaultWidth: 2.0,
    defaultHeight: 2.2,
    maintenanceClearance: 0.9,
    operatorClearance: 1.1,
    resizable: true,
    shape3D: "box",
    color: "#34d399",
    compatibleRoomTypes: ["Granulation", "Mixing"],
    description: "High-shear wet granulator or roller compactor for uniform particle agglomeration.",
  },
  dryer: {
    category: "dryer",
    label: "Dryer",
    defaultLength: 2.6,
    defaultWidth: 2.2,
    defaultHeight: 2.8,
    maintenanceClearance: 1.0,
    operatorClearance: 1.1,
    resizable: true,
    shape3D: "cylinder",
    color: "#fb923c",
    compatibleRoomTypes: ["Drying", "Granulation"],
    description: "Fluid-bed dryer for rapid, uniform moisture removal from pharmaceutical granulations.",
  },
  coating_machine: {
    category: "coating_machine",
    label: "Coating Machine",
    defaultLength: 2.6,
    defaultWidth: 2.2,
    defaultHeight: 2.4,
    maintenanceClearance: 0.9,
    operatorClearance: 1.1,
    resizable: true,
    shape3D: "box",
    color: "#f472b6",
    compatibleRoomTypes: ["Coating"],
    description: "Perforated pan tablet coater with automated spray guns and exhaust air handling.",
  },
  packaging_machine: {
    category: "packaging_machine",
    label: "Packaging Machine",
    defaultLength: 3.8,
    defaultWidth: 2.0,
    defaultHeight: 2.0,
    maintenanceClearance: 0.9,
    operatorClearance: 1.1,
    resizable: true,
    shape3D: "box",
    color: "#4ade80",
    compatibleRoomTypes: ["Packaging"],
    description: "Integrated blister/bottle packaging, cartoning, and serialization inspection line.",
  },
  hvac_unit: {
    category: "hvac_unit",
    label: "HVAC Unit",
    defaultLength: 3.0,
    defaultWidth: 4.5,
    defaultHeight: 2.8,
    maintenanceClearance: 1.2,
    operatorClearance: 1.0,
    resizable: true,
    shape3D: "box",
    color: "#94a3b8",
    compatibleRoomTypes: ["Utility Room"],
    description: "Cleanroom Air Handling Unit (AHU) with HEPA filtration, temperature/humidity control, and pressure balancing.",
  },
};

export const DEFAULT_PRESSURE_RULE: PressureRule = {
  id: "rule-default-cascade",
  name: "Standard Cleanroom Pressure Cascade",
  minDifferentialPa: 15,
  highCascadeDifferentialPa: 30,
  maxIsoJumpWithoutAirlock: 1,
  airlockRequiredRoomTypes: ["Aseptic Filling", "Compounding", "Weighing and Dispensing"],
  allowedTransitions: [
    ["ISO 5", "ISO 6"],
    ["ISO 6", "ISO 7"],
    ["ISO 7", "ISO 8"],
    ["ISO 8", "CNC"],
    ["ISO 6", "ISO 5"],
    ["ISO 7", "ISO 6"],
    ["ISO 8", "ISO 7"],
    ["CNC", "ISO 8"],
  ],
};
