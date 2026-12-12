export type StylePreset =
  | 'auto'
  | 'pixel-art'
  | 'anime'
  | '2d-cartoon'
  | '3d-render'
  | 'watercolor'
  | 'comic';

export type TurnaroundAngle = 'front' | 'three_quarter' | 'side' | 'back';

export type GenerationMode = 'detailed' | 'fast';

export type SheetStatus = 'queued' | 'running' | 'completed' | 'failed';

export type PipelineStepId =
  | 'character'
  | 'palette'
  | 'turnaround'
  | 'expressions'
  | 'master_sheet'
  | 'animate';

export type StepStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface ImageAsset {
  id: string;
  label: string;
  filename: string;
  url: string;
  width: number;
  height: number;
  mime_type: string;
  prompt?: string;
  cost_usd?: number;
  latency_ms?: number;
}

export interface PaletteColor {
  hex: string;
  rgb: [number, number, number];
  ratio: number;
  role: string;
  name: string;
}

export interface SheetRegion {
  id: string;
  section: 'hero' | 'palette' | 'turnaround' | 'expression';
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PipelineStep {
  id: PipelineStepId;
  title: string;
  description: string;
  status: StepStatus;
  started_at: string | null;
  completed_at: string | null;
  duration_ms: number | null;
  error: string | null;
}

export interface TurnaroundAssets {
  views: Record<TurnaroundAngle, ImageAsset | null>;
  strip: ImageAsset | null;
}

export interface ExpressionAssets {
  faces: Record<string, ImageAsset | null>;
  strip: ImageAsset | null;
}

export interface SheetAssets {
  /** Optional user-supplied reference the hero character is redrawn from. */
  reference?: ImageAsset | null;
  character: ImageAsset | null;
  palette: {
    colors: PaletteColor[];
    image: ImageAsset | null;
  } | null;
  turnaround: TurnaroundAssets;
  expressions: ExpressionAssets;
  master_sheet: ImageAsset | null;
}

export interface SheetLayout {
  width: number;
  height: number;
  regions: SheetRegion[];
}

export interface AnimationManifest {
  ready: boolean;
  master_sheet_url: string | null;
  character_reference_url: string | null;
  palette_hex: string[];
  angles: TurnaroundAngle[];
  expressions: string[];
  recommended_prompt_prefix: string;
}

export type AnimationAction = 'idle' | 'walk' | 'run' | 'fight' | 'jump';

export type AnimationStatus = 'running' | 'completed' | 'failed';

export interface SheetAnimation {
  action: AnimationAction;
  label: string;
  status: AnimationStatus;
  frames: number;
  fps: number;
  /** Looping animated GIF built from the extracted frames. */
  gif: ImageAsset | null;
  /** Normalized horizontal sprite strip (all frames, equal cells) for game engines. */
  spritesheet: ImageAsset | null;
  /** Raw model output the frames were cut from. */
  source: ImageAsset | null;
  frame_size: { width: number; height: number } | null;
  error: string | null;
  started_at: string;
  completed_at: string | null;
  cost_usd: number;
}

export interface CreateAnimationsInput {
  actions: AnimationAction[];
  frames?: number;
  fps?: number;
  model?: string;
  wait?: boolean;
}

export interface SheetUsage {
  total_cost_usd: number;
  total_images: number;
  total_latency_ms: number;
}

export interface MasterSheet {
  id: string;
  status: SheetStatus;
  demo_mode: boolean;
  prompt: string;
  character_name: string;
  style: StylePreset;
  model: string;
  generation_mode: GenerationMode;
  requested_expressions: string[];
  steps: PipelineStep[];
  assets: SheetAssets;
  layout: SheetLayout | null;
  animation_manifest: AnimationManifest;
  usage: SheetUsage;
  /** Stage 6 output, keyed by action. Absent on sheets created before Animate existed. */
  animations?: Partial<Record<AnimationAction, SheetAnimation>>;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateSheetInput {
  prompt: string;
  character_name?: string;
  style?: StylePreset;
  model?: string;
  generation_mode?: GenerationMode;
  expressions?: string[];
  /** Reference image as a data URL (data:image/png;base64,…) or raw base64. */
  reference_image?: string;
  wait?: boolean;
  demo?: boolean;
}

export interface OpenRouterModelInfo {
  id: string;
  name: string;
  description: string;
  max_reference_images: number;
  supported_aspect_ratios: string[];
  supported_resolutions: string[];
  recommended?: boolean;
}

export interface SheetEvent {
  type: 'snapshot' | 'step_update' | 'asset_ready' | 'completed' | 'failed';
  sheet: MasterSheet;
  step?: PipelineStepId;
  asset_key?: string;
  message?: string;
  timestamp: string;
}
