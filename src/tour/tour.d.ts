import type {
  Apartment,
  Building,
  MarkerChannel,
  MarkerPatch,
  Site,
  SpaceKind,
  XYZ,
} from '../index.js'

export type TourInput =
  | Building
  | Site
  | Apartment
  | { document(): Building | Site | Apartment }
export type TourMode = 'overview' | 'plan' | 'visit' | 'walk'
export type TourLighting = 'day' | 'dusk' | 'night'
export type TourTransfer = 'walk' | 'transfer' | 'direct' | 'cut'
export type TourBounds = [number, number, number, number, number, number]

export interface TourPose {
  eye: XYZ
  target: XYZ
  /** Vertical field of view in degrees. */
  fov: number
}

export interface TourBody {
  bodyRadius: number
  eyeHeight: number
  headroom: number
  near: number
}

export interface TourOptions extends Partial<TourBody> {
  /** Host apartment address to open when the tour starts. */
  apartment?: string
  presentation?: boolean
  revision?: number
  /** Room addresses mapped to world-space camera overrides in metres. */
  overrides?: Record<string, { eye: XYZ; target: XYZ; fov?: number }>
}

export type TourScope = {
  id: string
  name: string
  element: string
  origin: XYZ
  angle: number
  bounds: TourBounds
} & (
  | { exterior: true }
  | {
      exterior: false
      apartment: string
      level: string
      index: number
      prefix: string
    }
)

export type TourStop = {
  id: string
  name: string
  scope: string
  element: string
  focus: XYZ
  fov: number
} & (
  | {
      kind: 'overview' | 'building' | 'apartment' | 'floor'
      roomKind?: undefined
      bounds: TourBounds
      available: true
      eye: XYZ
      target: XYZ
    }
  | ({
      kind: 'room'
      roomKind: SpaceKind
      alternatives: Array<{ eye: XYZ; target: XYZ }>
    } & (
      | { available: true; eye: XYZ; target: XYZ }
      | {
          available: false
          reason: string
          eye?: undefined
          target?: undefined
        }
    ))
)

export interface TourTransition {
  from: string
  to: string
  opening?: string
  type: 'portal' | 'direct' | 'transfer'
  clear: boolean
  reason?: string
}

export interface TourPlan {
  version: 1
  kind: 'bellotto-tour'
  frame: 'world-z-up-metres'
  source: string
  revision: number
  presentation: boolean
  overrides: NonNullable<TourOptions['overrides']>
  document: Site | Apartment
  body: TourBody
  scopes: TourScope[]
  stops: TourStop[]
  transitions: TourTransition[]
  initial: string
  diagnostics: string[]
  modes: TourMode[]
}

export interface TourAnnotation {
  element: string
  title: string
  text?: string
  photo?: { src: string; alt: string }
}

export interface TourViewerOptions extends TourOptions {
  controls?: boolean
  mode?: TourMode
  lighting?: TourLighting
  quality?: 'auto' | 'low' | 'high'
  webgl?: boolean
  reducedMotion?: boolean
  annotations?: TourAnnotation[]
  markerChannel?: MarkerChannel
}

export interface TourStats {
  frames: number
  builds: number
  uploads: number
  uploadBytes: number
  bytes: number
  gpuBytes: number
  buildMs: number
  cacheBytes: number
  peakCacheBytes: number
  cacheHits: number
  fixtureHits: number
  fixtureBuilds: number
  fallbacks: number
  overlayFrames: number
  triangles?: number
  drawCalls?: number
  detail?: 'low' | 'high'
}

export interface TourLocation {
  stop: string
  scope: string
  mode: TourMode
  lighting: TourLighting
  selection: string | null
  transfer: TourTransfer
}

export interface TourEvent extends TourLocation {
  type:
    | 'arrive'
    | 'depart'
    | 'room'
    | 'mode'
    | 'cancel'
    | 'select'
    | 'lighting'
    | 'markers'
    | 'replace'
    | 'fallback'
    | 'restored'
}

export interface TourMarker extends MarkerPatch {
  element: string
  room?: string
  point: XYZ
  title: string
  annotated: true
}

export interface TourState extends TourLocation {
  backend: 'webgl2' | 'svg'
  reason?: string
  revision: number
  markers: TourMarker[]
  pose: TourPose
  transition: string | null
  modes: TourMode[]
  stats: TourStats
  diagnostics: string[]
}

export interface TourViewer {
  /** Resolves to false if another command interrupts the visit. */
  goTo(id: string): Promise<boolean>
  next(): Promise<boolean> | void
  previous(): Promise<boolean> | void
  back(): Promise<boolean> | void
  reset(): Promise<boolean>
  setMode(mode: TourMode): Promise<boolean> | void
  setLighting(lighting: TourLighting): void
  move(forward: number, right?: number): void
  select(element: string): void
  /** CSS pixels from the top left of the tour viewport. */
  pick(x: number, y: number): { element: string; point: XYZ; distance: number } | undefined
  subscribe(listener: (event: TourEvent) => void): () => void
  getState(): TourState
  replace(input: TourInput | TourPlan, options?: TourOptions & { expectedRevision?: number }): void
  destroy(): void
}

export function compileTour(input: TourInput, options?: TourOptions): TourPlan
export function createTourViewer(
  host: HTMLElement,
  input: TourInput | TourPlan,
  options?: TourViewerOptions,
): TourViewer
