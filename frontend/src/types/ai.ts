import type {
  CanonicalLayout,
  EquipmentCategory,
  IsoClass,
  LineRole,
  ProcessGraph,
  ProductFormula,
  RoomType,
} from "./layout";

export type PromptIntent =
  | "generate_single"
  | "generate_alternatives"
  | "modify_resize"
  | "modify_move"
  | "modify_add_airlock"
  | "optimize_travel"
  | "ui_action";

export interface RoomSpec {
  name: string;
  type: RoomType;
  iso_class: IsoClass;
  area: number;
  pressure_pa: number;
  required_equipment: EquipmentCategory[];
  adjacent_to: string[];
  line_role?: LineRole | null;
  served_products?: string[];
  thermal_or_chemical_tag?: string | null;
  is_divergence_point?: boolean;
}

export interface ParsedFacilitySpec {
  intent: PromptIntent;
  raw_prompt: string;
  facility: {
    name: string;
    total_area: number | null;
    length: number | null;
    width: number | null;
    height: number;
    floors: number;
    topology?: string;
  };
  rooms: RoomSpec[];
  missing_info_notes: string[];
  alternative_count: number;
  products?: ProductFormula[];
  process_graph?: Partial<ProcessGraph>;
  divergence_summary?: string;
}

export interface ValidationItem {
  category:
    | "geometry"
    | "spatial_constraint"
    | "iso_classification"
    | "pressure_zoning"
    | "regulatory_review"
    | "branching_contamination";
  severity: "PASS" | "WARNING" | "FAIL";
  title: string;
  detail: string;
  affected_room_ids: string[];
}

export interface ValidationReport {
  feasible: boolean;
  items: ValidationItem[];
  disclaimer: string;
}

export interface GenerationMetrics {
  total_area_m2: number;
  room_count: number;
  equipment_count: number;
  airlock_count: number;
  production_zone_count: number;
  corridor_count: number;
  spatial_utilization_pct: number;
  material_travel_distance_m: number;
  personnel_travel_distance_m: number;
  clearance_violations: number;
  adjacency_satisfaction_pct: number;
  constraint_violations: number;
  shared_rooms_saved?: number;
  estimated_area_saved_m2?: number;
  branch_crossings?: number;
}

export interface AlternativeCandidate {
  label: string;
  layout: CanonicalLayout;
  metrics: GenerationMetrics;
  validation: ValidationReport;
}

export interface CopilotResponse {
  conversation_id: string;
  message_id: string;
  assistant_text: string;
  parsed_spec: ParsedFacilitySpec;
  layout: CanonicalLayout | null;
  alternatives: AlternativeCandidate[];
  metrics: GenerationMetrics | null;
  validation: ValidationReport | null;
  ui_action: string | null;
  llm_provider?: string;
}

export interface AIJobStatus {
  job_id: string;
  status: "running" | "completed" | "failed";
  stage_index: number;
  stage_label: string;
  stages: string[];
  result: CopilotResponse | null;
  error: string | null;
}

export interface AIMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  payload: Partial<CopilotResponse> | null;
  created_at: string;
}

export interface AIConversation {
  id: string;
  title: string;
  active_layout_id: string | null;
  updated_at: string;
  messages: AIMessageItem[];
}
