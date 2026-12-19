export type Usage='residential'|'office'|'school'|'hospital'|'industrial'
export type Form='rectangle'|'L'|'U'|'T'|'H'|'courtyard'|'stepped'|'tower'|'row'|'connected'|'hall'|'mixed'
export type Roof='pitched'|'gabled'|'terrace'|'flat'|'halfHip'|'mansard'|'shed'|'butterfly'|'sawtooth'|'green'
export type Style='siteframe'|'blueprint'|'sandstone'|'graphite'|'wireframe'|'minimal'|'clay'|'industrial'|'night'|'sketch'|'ink'|'storybook'|'technical'|'watercolor'|'fresco'
export type DrawingMaterial='wall'|'shadow'|'roof'|'ground'|'lawn'|'road'|'parking'|'path'|'leaf'|'water'|'glass'|'floor'|'stone'|'wood'|'fabric'|'linen'|'tile'|'metal'|'accent'
export type MaterialPattern='solid'|'hatch'|'crosshatch'|'grain'|'stipple'|'glint'|'tile'|'shingles'|'meadow'|'weave'|'wash'|'lantern'|'seam'|'sheet'|'joint'|'block'|'stripe'|'pencil'
export interface StyleDefinition{
 name:string
 base?:Style
 palette?:Partial<Record<DrawingMaterial|'ink'|'paper',string>>
 outlines?:Partial<Record<'exterior'|'interior'|'furniture',number>>
 materials?:Partial<Record<DrawingMaterial,MaterialPattern>>
 shadows?:'none'|'hatched'|'soft'
}
export type DrawingStyle={readonly [K in keyof StyleDefinition]-?:Readonly<Required<StyleDefinition>[K]>}
export function defineStyle(definition:StyleDefinition):DrawingStyle
export function styleInfo(style:Style|DrawingStyle):Readonly<{name:string;paper:string;ink:string;roof:string;leaf:string}>
export type View='site'|'plan'|'elevation'|'section'|'apartment'|'floor'|'exploded'|'site-exploded'|'cutaway'
export type Equipment='solar'|'heatPump'|'ventilation'|'tanks'
export type RoomKind='living'|'dining'|'bedroom'|'workspace'|'meeting'|'classroom'|'library'|'ward'|'clinic'|'production'|'storage'|'workshop'|'kitchen'|'bathroom'|'empty'
export type Item='plant'|'sofa'|'light'|'dining'|'bed'|'cabinet'|'desk'|'board'|'shelf'|'monitor'|'machine'|'crate'|'basin'|'bath'
export interface Room{id:string;kind:RoomKind;name?:string;items?:Item[];apartment?:string}
export interface Floor{voids?:(SlabOpening|({id:string;profile:CurveLoop;tolerance?:number}))[];height?:number;heightSource?:'interior';plate?:Point[];id:string;name:string;rooms:Room[]}
export interface Building{version:1;type:Usage;name:string;roof:'pitched'|'flat'|'gabled'|'terrace';basement:boolean;equipment:Equipment[];floors:Floor[]}
export interface Wing{profile?:CurveLoop;tolerance?:number;roofCuts?:(SlabOpening & {depth:number})[];basementVoids?:(SlabOpening|{id:string;profile:CurveLoop;tolerance?:number})[][];facadeOpenings?:FacadeOpening[];facade?:boolean;cores?:VerticalCore[];basements?:number[];mounts?:RoofMount[];roofAxis?:'x'|'y';footprint?:Point[];id:string;x:number;y:number;z:number;width:number;depth:number;pitch:number;roof:Roof;model:Building}
export interface Block{id:string;name:string;x:number;y:number;rotation:number;wings:Wing[]}
export interface Feature{id:string;kind:'path'|'parking'|'road'|'tree'|'water'|'lawn';x:number;y:number;width:number;depth:number}
export type Anchor={element:string}&({mode?:'semantic'}|{mode:'named';name:string}|{mode:'relative'|'local';x:number;y:number;z:number}|{mode:'wall';loop?:number;edge:number;u:number;v:number;offset?:number}|{mode:'surface';u:number;v:number;offset?:number})
export interface Attachment{id:string;object:string;anchor:Anchor;siteAttachmentId?:string}
/** Include site-owned annotations by default. Use false when editing the stored interior alone. */
export interface OpenApartmentOptions{inherit?:boolean}
export type Overlay={fill?:string;text?:string;priority?:number;category?:string;hidden?:boolean}&(
 {type:'badge'|'label'|'marker'|'callout';attachment:string}|
 {type:'icon';attachment:string;path:string}|
 {type:'region'|'highlight'|'boundary';element:string}|
 {type:'heatmap';element:string;value:number}|
 ({type:'connection'|'dimension'|'path';dashed?:boolean}&({from:string;to:string}|{via:string[]})))
export interface Site{passages?:{from:string;to:string}[];placements?:Record<string,UnitPlacement>;interiors?:Record<string,Apartment>;version:2;id:string;name:string;buildings:Block[];features:Feature[];attachments:Attachment[];overlays:Overlay[]}
export interface Options{hiddenSurfaces?:boolean;physical?:boolean;rotation?:number;walls?:'low'|'full'|'auto'|'off';cut?:number;spread?:number;dimensions?:boolean;cores?:boolean;collision?:'fixed'|'avoid';solid?:boolean;view?:View;style?:Style|DrawingStyle;wing?:string;floor?:string;rooms?:string[];prefix?:string;transparent?:boolean;furnished?:boolean;selected?:string;zoom?:number;overlays?:Overlay[];detail?:'auto'|'full'|'overview';visibility?:'always'|'hide'|'summarize';aggregate?:'individual'|'container'|'category'|'proximity'|'space'|'priority'|'semantic'}
export type Point=[number,number]
export interface RenderLayers{readonly head:string;readonly base:string;readonly overlay:string;readonly items:readonly {readonly key:string;readonly svg:string}[]}
export interface ProjectionStats{builds:number;reuses:number}
export interface Projection{visibilityStats?:Readonly<VisibilityStats>;floorFrame?:{readonly id:string;toFloor(p:Point):Point;toDrawing(p:Point):Point};polygons?(id:string):Point[][];layers:RenderLayers;w:number;h:number;svg:string;point(a:Anchor):Point|null;polygon(id:string):Point[];hit(x:number,y:number):{attachments:string[]}|{element:string}|null;clusters:{x:number;y:number;radius:number;ids:string[];box?:[number,number,number,number];labelOmitted?:boolean;anchor?:Point;collision?:boolean}[]}
export interface Scene{projectionStats():ProjectionStats;openApartment(id:string,options?:OpenApartmentOptions):UnitScene|undefined;document():Site;elements():{id:string;kind:string;parent:string|null}[];render(options?:Options):string;project(options?:Options):Projection;resolve(a:Anchor):{id:string;mode:string;position:[number,number,number]};inspectRemoval(id:string):{element:string;descendants:number;attachments:string[];objects:string[];hasDependencies:boolean};attach(a:Attachment):Scene;move(id:string,a:Anchor):Scene;relocate(m:Record<string,Anchor>):Scene}
export type Acceleration='svg'|'auto'|'gpu'
export interface GraphicsOptions{acceleration?:Acceleration;allowSoftware?:boolean;maxTexture?:number}
export interface GraphicsStatus{backend:'svg'|'webgl2';state:'idle'|'loading'|'ready'|'fallback';requested:Acceleration;reason?:string;renderer?:string;software?:boolean|null;uploads?:number;display?:'vector'|'raster'}
export interface RenderStats{baseRetained?:number;baseInserted?:number;baseRemoved?:number;baseCommits:number;overlayCommits:number;inserted:number;replaced:number;removed:number;reused:number;sparseCommits:number;transformed?:number}
export interface RetainedRenderer{commit(p:Projection):{baseChanged:boolean;overlaysChanged:boolean};setAcceleration(mode:Acceleration):void;setVectorInteraction(value:boolean):void;refreshGraphics():void;stats():RenderStats;graphics():GraphicsStatus;exportSVG():string;destroy():void}
export function createRetainedRenderer(host:HTMLElement,options?:GraphicsOptions):RetainedRenderer
export interface MarkerPatch{attachment:string;fill?:string;text?:string;path?:string}
export interface MarkerChannel{
 patchMarkers(patches:MarkerPatch[]):void
 subscribe(ids:string[],receive:(updates:ReadonlyArray<Readonly<MarkerPatch>>)=>void):()=>void
 get(id:string):Readonly<MarkerPatch>|undefined
 matches(id:string,object:string):boolean
 stats():{revision:number;subscribers:number;retained:number;disposed:boolean}
 destroy():void
}
export function createMarkerChannel(source:Site|{document():Site}):MarkerChannel
export interface Viewer{patchMarkers(patches:MarkerPatch[]):void;queueOverlays(overlays:Overlay[]):void;updateOverlays(overlays:Overlay[]):void;stats():RenderStats;graphics():GraphicsStatus;setAcceleration(mode:Acceleration):void;fit(ids?:string[]):boolean;update(patch:Options|UnitOptions):void;focus(id:string,zoom?:number):boolean;reveal(id:string):void;reset():void;setScene(s:Scene|UnitScene,patch?:Options|UnitOptions):void;exportSVG():string;destroy():void}
export function createViewer(host:HTMLElement,scene:Scene|UnitScene,options?:(Options|UnitOptions)&GraphicsOptions&{markerChannel?:MarkerChannel}):Viewer
export function building(type?:Usage,count?:number):Building
export function block(id:string,form?:Form,options?:Partial<Pick<Block,'name'|'x'|'y'|'rotation'>>&{type?:Usage;floors?:number;pitch?:number;roofAxis?:'x'|'y';roof?:Roof}):Block
export function site(buildings?:Block[],name?:string):Site
export function upgrade(model:Building):Site
export function createScene(input:Site|Building):Scene
export function render(input:Site|Building,options?:Options):string
export function renderItem(name:Item,options?:{style?:BuildingStyle;transparent?:boolean;prefix?:string}):string
export type BuildingStyle=Style|DrawingStyle
export const styles:readonly Style[],views:readonly View[],roofs:readonly Roof[]
export const catalog:Readonly<Record<'types'|'furniture'|'rooms'|'roofs'|'equipment'|'styles'|'views',readonly string[]>>
export const forms:Record<Form,number[][]>
export type FixtureKind="sofa"|"chair"|"armchair"|"stool"|"bench"|"table"|"coffeeTable"|"desk"|"sideTable"|"wardrobe"|"shelf"|"cabinet"|"dresser"|"bed"|"singleBed"|"bunk"|"cot"|"counter"|"sink"|"oven"|"hob"|"fridge"|"dishwasher"|"island"|"hood"|"toilet"|"basin"|"bath"|"shower"|"bidet"|"mirror"|"washer"|"dryer"|"basket"|"radiator"|"towelRail"|"boiler"|"manifold"|"heatPump"|"tank"|"pump"|"pipe"|"vent"|"panel"|"socket"|"switch"|"light"|"tv"|"monitor"|"plant"|"picture"|"curtain"|"rug"|"blind"|"planter"|"parasol"|"grill"|"grabRail"|"ramp"|"stairs"|"rack"|"bicycle"|"bin"
export type SpaceKind="living"|"bedroom"|"guest"|"nursery"|"dressing"|"office"|"study"|"library"|"kitchen"|"openKitchen"|"kitchenette"|"dining"|"utility"|"storage"|"laundry"|"bathroom"|"shower"|"wc"|"toilet"|"accessibleBath"|"corridor"|"landing"|"entrance"|"vestibule"|"stairs"|"elevator"|"stairwell"|"balcony"|"garden"|"patio"|"winterGarden"|"boilerRoom"|"heating"|"electrical"|"meterRoom"|"server"|"ventilation"|"bicycleStore"|"parking"|"waste"|"empty"
export type Template="studio"|"oneBedroom"|"twoBedroom"|"family"|"openPlan"|"penthouse"|"maisonette"|"loft"|"accessible"|"student"|"shared"|"historic"
export type Balcony="cantilevered"|"supported"|"loggia"|"corner"|"french"|"continuous"|"enclosed"|"roofTerrace"|"juliet"
export type Rail="glass"|"metal"|"timber"|"concrete"|"masonry"|"perforated"|"horizontal"
export type Kitchen="single"|"galley"|"L"|"U"|"island"|"peninsula"|"kitchenette"
export type XYZ=[number,number,number]
export interface Placement{x:number;y:number;z:number;width:number;depth:number;height:number;rotation:number}
export interface Fixture extends Placement{parts?:FixturePart[];id:string;kind:FixtureKind}
export interface Space{profile?:CurveLoop;holes?:RegionLoop[];tolerance?:number;id:string;kind:SpaceKind;name?:string;polygon:Point[];items?:Fixture[];variant?:Balcony;rail?:Rail;omitted?:FixtureKind[]}
export interface Opening{id:string;kind:'door'|'sliding'|'entrance'|'balconyDoor'|'window'|'arch'|'skylight'|'divider';start:Point;end:Point;a:string;b:string|null;hinge?:'left'|'right';swing?:'in'|'out'}
export interface Level{id:string;name:string;z:number;height:number;spaces:Space[];openings:Opening[]}
export interface Apartment{identity?:string;id:string;name:string;version:3;source:'generated'|'measured'|'supplied'|'inferred';levels:Level[];links:{a:string;b:string}[];attachments:Attachment[];overlays:Overlay[]}
export type Edit={id:string}&({action:'move'}&Partial<Placement>|{action:'place';item:Fixture}|{action:'remove'}|{action:'region';profile?:CurveLoop|null;holes?:RegionLoop[]}|{action:'reshape';polygon:Point[]}|{action:'addRoom';room:Space}|{action:'addOpening';opening:Opening}|{action:'removeRoom'|'removeOpening'}|{action:'levelHeight';height:number}|{action:'finish';kind?:SpaceKind;name?:string;rail?:Rail})
export type UnitOptions=Pick<Options,'prefix'|'hiddenSurfaces'|'collision'|'style'|'floor'|'furnished'|'selected'|'transparent'|'zoom'|'overlays'|'aggregate'>&{visibility?:'always'|'hide';walls?:'auto'|'low'|'full'|'off';labels?:boolean;labelPlacement?:'center'|'clear';rotation?:number;route?:string[];view?:'floor'|'plan'|'apartment'|'isometric'|'section'|'exploded'|'cutaway'}
export interface UnitProjection extends Projection{readonly roomLabels:readonly {readonly id:string;readonly box?:readonly number[];readonly size?:number}[];unproject(id:string,x:number,y:number,z?:number):Point}
export interface Summary{area:number;warnings:string[];walls:{a:string;b:string;start:Point;end:Point}[]}
export interface UnitScene extends Pick<Scene,'resolve'|'inspectRemoval'|'elements'|'projectionStats'>{
 document():Apartment;workStats():UnitWork;retention():UnitRetention;edit(command:Edit):UnitScene;summary():Summary;render(o?:UnitOptions):string;project(o?:UnitOptions):UnitProjection
 attach(a:Attachment):UnitScene;move(id:string,a:Anchor):UnitScene;relocate(m:Record<string,Anchor>):UnitScene
 route(from:string,to:string):string[]|null
}
export function createScene(input:Apartment):UnitScene
export function unitScene(input:Apartment):UnitScene
export function render(input:Apartment,options?:UnitOptions):string
export function apartment(template?:Template,o?:{id?:string;name?:string;width?:number;depth?:number;height?:number;kitchen?:Kitchen;rail?:Rail;balcony?:Balcony|false}):Apartment
export function fixture(kind:FixtureKind,id:string,x:number,y:number,options?:Partial<Placement>):Fixture
export function furnish(r:Space,layout?:Kitchen,clearances?:Point[][]):Space
export function edit(doc:Apartment,cmd:Edit):Apartment
export function inspect(doc:Apartment):Summary&{doc:Apartment;registry:Map<string,{id:string;kind:string;parent:string|null;data:unknown}>;graph:Map<string,Set<string>>;route:UnitScene['route']}
export function interchange(doc:Apartment):{type:'FeatureCollection';features:unknown[];unit:'m'}
export function importPlan(input:string|{type:string;features:unknown[]},scale?:number):Apartment
export interface Face{p:XYZ[];normal:XYZ;k:number;tag:unknown}
export interface SolidReport{closed:boolean;volume:number;surfaceArea:number;openEdges:number;nonManifoldEdges:number;orientationErrors:number;edges:number}
export interface RoofRun{kind:'ridge'|'valley'|'hip'|'abutment'|'eave'|'verge';a:XYZ;b:XYZ;length:number}
export function inspectSolid(input:XYZ[][]|Face[]):SolidReport
export function roofNetwork(faces:Face[]):RoofRun[]
export function unionSolids(input:XYZ[][][]):XYZ[][]
export function unionWings(b:Block):Face[]
export function valleys(fs:Face[]):[XYZ,XYZ][]
export const fixtures:Record<FixtureKind,XYZ>,rooms:Record<SpaceKind,FixtureKind[]>,templates:Record<Template,SpaceKind[][]>
export const balconies:readonly Balcony[],layouts:readonly Kitchen[],rails:readonly Rail[]

/** Retained direct-geometry preview. Buffers belong to the model; treat as read-only. */
export interface UnitMesh {
 readonly opaque:Float32Array;readonly transparent:Float32Array;readonly centers:Float64Array
 readonly bounds:readonly number[];readonly origin:readonly number[];readonly vertexCount:number;readonly surfaceCount:number;readonly stride:7
}
export type MeshOptions=Pick<UnitOptions,'floor'|'walls'|'furnished'|'rotation'>&{view?:'isometric'|'cutaway'}
export interface UnitRetention {
 readonly levels:number;readonly rooms:number;readonly fixtures:number;readonly walls:number
}
export interface ValidationWork {
 readonly scope:'unit'|'fixture';readonly room?:string;readonly fixturePairs?:number;readonly anchorsChecked:number
}
export interface VisibilityWork {
 readonly builtFaces:number;readonly reusedFaces:number;readonly depthTests:number;readonly reusedEdges:number
 readonly splitGroups:number;readonly reusedGroups:number;readonly paintedFaces:number;readonly reusedPaint:number;readonly cachedLevels:number
}
export interface PlanWork {readonly reusedRooms:number;readonly builtRooms:number;readonly reusedWalls:boolean}
export interface UnitWork {validation:ValidationWork;visibility?:VisibilityWork;plan?:PlanWork}
export interface UnitEditResult {
 readonly validation:ValidationWork
 readonly revision:number;readonly floor:string;readonly target:string;readonly retained:UnitRetention
 readonly activeFloor?:string;readonly visibleChanged:boolean;readonly retainedChunks:number
 readonly rebuiltChunks:number;readonly removedChunks:number;readonly changedBytes:number
}
export interface UnitChunk extends SiteChunk {
 readonly element:string;readonly kind:'fixture'|'slab'|'wall'|'interior';readonly transparent:Float32Array
 readonly centers:Float64Array;readonly pickBounds:readonly number[]
}
export interface RetainedUnitMesh extends UnitMesh {
 readonly chunks:readonly UnitChunk[];readonly opaqueCount:number;readonly variant:string
}
export interface UnitMeshModel {mesh(options?:MeshOptions):RetainedUnitMesh;edit(command:Edit):UnitEditResult;document():Apartment;stats():{builds:number;reuses:number}}
export function createUnitMeshModel(input:Apartment):UnitMeshModel
export interface MeshCamera {cs:number[];mid:number[];factors:number[];project(p:XYZ):XYZ;clip(p:XYZ):XYZ}
export function meshCamera(mesh:UnitMesh,angle:number,width:number,height:number):MeshCamera
export interface GeometryPreviewStats {style:Style|DrawingStyle;work:UnitWork;retained?:RenderStats;requested:SitePreviewBackend;backend:'svg'|'webgl2-geometry'|'cpu-reference';draws:number;lastEdit?:UnitEditResult;selected?:string;state:'idle'|'loading'|'ready'|'fallback';reason?:string;mesh:{builds:number;reuses:number};graphics?:{renderer:string;software:boolean|null;draws:number;meshUploads:number;transparentUploads:number;bytesUploaded:number;rangeUploads:number;bytesCopied:number;bufferMigrations:number;pixels:number}}
export interface GeometryPreview {
 document():Apartment;edit(command:Edit):UnitEditResult;select(id?:string):void
 point(anchor:Anchor):Point|null;hit:Projection['hit']
 plan(options?:{selection?:boolean;labelPlacement?:'center'|'clear'}):UnitProjection
 render(options?:MeshOptions&{style?:Style|DrawingStyle}):void;setBackend(value:SitePreviewBackend):void;exportSVG():string;stats():GeometryPreviewStats;destroy():void}
export function createGeometryPreview(host:HTMLElement,input:Apartment,settings?:{markerChannel?:MarkerChannel;initialBackend?:SitePreviewBackend;allowSoftware?:boolean;maxPixels?:number}):GeometryPreview

/** A building identity stays fixed. Supplying wings replaces that entire array. */
export type BuildingPatch=Partial<Pick<Block,'name'|'x'|'y'|'rotation'|'wings'>>
export interface BuildingEdit {
 readonly id:string;readonly revision:number;readonly rebuiltBuildings:number;readonly retainedBuildings:number;readonly baseChanged:boolean
 readonly changedWings:readonly string[];readonly removedWings:readonly string[];readonly retainedWings:number
 readonly changedAttachments:readonly string[];readonly changedBytes:number
}
export interface SiteChunk {
 readonly mounts?:readonly {readonly id:string;readonly start:number;readonly end:number;readonly footprint:readonly (readonly number[])[]|null}[]
 readonly id:string;readonly vertexCount:number;readonly surfaceCount:number;readonly bounds:readonly number[]
 readonly opaque:Float32Array
}

/** Retained opaque site massing; arrays are borrowed read-only buffers. */
export interface SiteMesh extends UnitMesh {
 readonly chunks:readonly SiteChunk[];readonly owners:readonly string[];readonly triangleOwners:Uint32Array;readonly building?:string
}
export interface SiteTreeEdits {
 updateWing(id:string,wing:string,patch:Partial<Omit<Wing,'id'>>):BuildingEdit
 updateFloor(id:string,wing:string,floor:string,patch:Partial<Omit<Floor,'id'|'heightSource'>>):BuildingEdit
 updateRoom(id:string,wing:string,floor:string,room:string,patch:Partial<Omit<Room,'id'>>):BuildingEdit
 openApartment(id:string,options?:OpenApartmentOptions):UnitScene|undefined
 editApartment(id:string,command:Edit):{readonly revision:number;readonly apartment:string;readonly retained:UnitRetention}
}
export interface SiteMeshModel extends SiteTreeEdits {
 updateBuilding(id:string,patch:BuildingPatch):BuildingEdit
 mesh(options?:{building?:string}):SiteMesh
 project(mesh:SiteMesh,camera:MeshCamera,width:number,height:number,options?:SitePresentation):Projection
 document():Site;stats():ProjectionStats
}
export type SitePresentation=Pick<Options,'collision'|'overlays'|'aggregate'|'selected'|'zoom'>&{visibility?:'always'}
export function createSiteMeshModel(input:Site|Building):SiteMeshModel
export function meshScreenPoint(mesh:SiteMesh|RetainedUnitMesh,camera:MeshCamera,position:XYZ,width:number,height:number):XYZ
export function pickSiteMesh(mesh:SiteMesh|RetainedUnitMesh,camera:MeshCamera,width:number,height:number,x:number,y:number):{element:string;depth:number}|null
export type SitePreviewBackend='svg'|'gpu'|'cpu'|'auto'
export interface SitePreviewStats {
 requested:SitePreviewBackend;backend:'svg'|'webgl2-geometry'|'cpu-reference';state:'idle'|'ready'|'fallback';reason?:string
 rotation:number;building?:string;draws:number;overlayUpdates:number;sparseUpdates:number;mesh:ProjectionStats;vertices:number;meshBytes:number
 architecture:{componentBuilds:number;componentReuses:number;inputWingBuilds:number;inputWingReuses:number;solidBuilds:number;solidReuses:number;wingBuilds:number;wingReuses:number}
 lastEdit?:BuildingEdit;markerPass?:{mode:'plan'|'local'|'camera'|'outside';projected:number;moved?:number}
 graphics?:GeometryPreviewStats['graphics'];retained?:RenderStats
}
export interface SiteGeometryPreview extends SiteTreeEdits {
 updateBuilding(id:string,patch:BuildingPatch):BuildingEdit;document():Site
 render(options?:{rotation?:number;building?:string;style?:Style|DrawingStyle}):void
 setBackend(backend:SitePreviewBackend):void
 updateOverlays(overlays:Overlay[]):void;setAggregation(value:NonNullable<Options['aggregate']>):void
 patchMarkers(patches:MarkerPatch[]):void;select(id?:string):void;point(anchor:Anchor):Point|null
 /** Canonical complete site SVG, at its standard camera orientation. */
 exportSVG():string;stats():SitePreviewStats;destroy():void
}
export function createSiteGeometryPreview(host:HTMLElement,input:Site|Building,settings?:{markerChannel?:MarkerChannel;initialBackend?:SitePreviewBackend;allowSoftware?:boolean;maxPixels?:number}):SiteGeometryPreview

export type Junction='cross'|'offset'|'court'|'atrium'|'sawtooth'|'polygon'
export const junctions:readonly Junction[]
export function junction(name?:Junction):Block
export interface EnvelopeOptions{transparent?:boolean;style?:Style|DrawingStyle;view?:'isometric'|'plan'|'elevation';rotation?:number;palette?:'slate'|'tile'|'graphite'|'ink';showEdges?:boolean;facade?:boolean;prefix?:string}
export function renderEnvelope(input:Block,options?:EnvelopeOptions):{svg:string;w:number;h:number;report:SolidReport;runs:RoofRun[]}

export interface UnitPlacement { x:number; y:number; rotation?:number }
export interface VerticalCore {flight?:'return'|'straight'; id:string; kind:'lift'|'stair'|'shaft'; x:number; y:number; width:number; depth:number; from:number; to:number }
export interface RoofMount extends UnitPlacement {height?:number;clearance?:number;id:string; kind:'solar'|'ventilation'|'heatPump'|'skylight'|'hatch'|'chimney'|'deck'; width:number; depth:number}
export interface SlabOpening { id:string; polygon:Point[];profile?:CurveLoop;tolerance?:number }
export interface SlabReport {
 id:string;index:number;elevation:number;height:number;outer:Point[];grossArea:number;netArea:number
 openings:(SlabOpening & {kind:'stair'|'lift'|'shaft'|'void'})[];cells:Point[][]
}
export interface SpatialQueries {
 handle(address:string):string
 address(handle:string):string|null
 route(a:string,b:string,options?:{exclude?:string[]}):string[]|null
 slab(id:string):SlabReport
 locate(p:XYZ):{id:string;kind:string;local:XYZ}[]
 local(id:string,p:XYZ):XYZ
 world(id:string,p:XYZ):XYZ
 unitToWorld(address:string,p:XYZ):XYZ
 worldToUnit(address:string,p:XYZ):XYZ
 nearestWall(p:XYZ):{room:string;point:XYZ;distance:number}|undefined
 adjacent(room:string):{id:string;length:number}[]
 objects(root?:string):LocatedAttachment[]
 nearby(p:XYZ,radius:number):LocatedAttachment[]
}
export interface LocatedAttachment extends Attachment {position:XYZ}
export interface AttachmentChange {
 nextId?:string
 id:string
 status:'preserved'|'transformed'|'remapped'|'ambiguous'|'invalid'|'orphaned'
 before?:XYZ
 after?:XYZ
 choices?:Anchor[]
}
export interface EditReport {applied:boolean;valid:boolean;revision:number;changes:AttachmentChange[];error?:string}
export interface EditPolicy {expect?:number;remap?:Record<string,Anchor|Anchor[]>}
export interface Workspace {
 transfer(from:string,to:string,options?:{placement?:UnitPlacement;preview?:boolean;expect?:number}):EditReport
 document():Site
 scene():Scene
 revision():number
 query():SpatialQueries
 preview(fn:(draft:Site)=>void,options?:EditPolicy):EditReport
 transact(fn:(draft:Site)=>void,options?:EditPolicy):EditReport
 undo():boolean
 redo():boolean
}
export function createWorkspace(input:Site,options?:{history?:number}):Workspace
export interface Portfolio {
 viewport(rect:[number,number,number,number],opts?:{pixelsPerMetre?:number;limit?:number;minPixels?:number;focus?:string}):{id:string;bounds:[number,number,number,number];size:number;distance:number;detail:'full'|'overview';scene?:Scene}[]
 visible(bounds:[number,number,number,number]):string[]
 scene(building:string):Scene
 clear():void
 stats():{buildings:number;resident:number;builds:number;hits:number;evictions:number}
}
export function createPortfolio(input:Site,options?:{cacheSize?:number}):Portfolio
export function readDXF(text:string,options?:{scale?:number;layer?:string;tolerance?:number;curveError?:number;nativeCurves?:boolean}):Apartment
export function writeDXF(doc:Apartment,level?:string):string
export function transformPlan(doc:Apartment,transform?:{rotation?:number;mirror?:boolean;x?:number;y?:number}):Apartment
export type WorkerRequest = {id:string|number} & ({reset:true}|{document?:Apartment|Site|Building;options?:Options|UnitOptions})
export type WorkerResponse = {id:string|number} & ({reset:true}|{error:string;code?:InputErrorCode|'RENDER_FAILED'}|Pick<Projection,'w'|'h'|'svg'|'clusters'>)

export function createSpatialIndex(doc:Site):SpatialQueries

export type FixturePart=[number,number,number,number,number,number,string]
export interface FacadeOpening {id:string;floor:string;edge:number;kind:'window'|'door'|'entrance';offset:number;sill:number;width:number;height:number;color?:string}
export function booleanSolid(a:XYZ[][],b:XYZ[][],mode:'intersect'|'subtract'|'union'):XYZ[][]
export function arcPoints(center:Point,radius:number,start:number,sweep:number,error?:number):Point[]
export interface SnapOptions {grid?:number;targets?:Point[];radius?:number}
export function snapPoint(p:Point,options?:SnapOptions):Point
export function moveCorner(u:Apartment,level:string,room:string,index:number,p:Point,options?:SnapOptions):Apartment
export function migrateDocument(input:Apartment):Apartment
export function migrateDocument(input:Building|Site):Site
export interface InteriorMeshModel {
 mesh(o?:Pick<Options,'wing'|'floor'|'furnished'|'cores'|'walls'|'rotation'|'spread'|'cut'>&{view?:'apartment'|'exploded'|'cutaway'}):RetainedUnitMesh
 replace(d:Site):void
 clear():void
 stats():{retained:number;rebuilt:number;bytes:number}
}
export function createInteriorMeshModel(d:Site):InteriorMeshModel
export function createMeshRenderer(canvas:HTMLCanvasElement,options?:{automatic?:boolean;allowSoftware?:boolean;maxPixels?:number},onLoss?:(reason:string)=>void):{
 draw(mesh:RetainedUnitMesh|SiteMesh,options?:{width?:number;height?:number;rotation?:number;dpr?:number}):MeshCamera
 dispose():void
 stats(): NonNullable<GeometryPreviewStats['graphics']>
}

export interface TraceOptions {adaptive?:boolean|{radius?:number;contrast?:number};invert?:boolean;diagonal?:boolean;minHolePixels?:number;strokes?:TraceStroke[];metresPerPixel:number;threshold?:number;gap?:number;minPixels?:number;simplifyPixels?:number}
export interface TraceResult {document:Apartment;warnings:string[];ignored:number;rejected:number;metresPerPixel:number}
export function calibratePlan(a:Point,b:Point,metres:number):number
export function tracePlan(input:{width:number;height:number;data:Uint8Array|Uint8ClampedArray},options:TraceOptions):TraceResult

/** One signed tan(sweep/4) value for each outgoing edge. Closure is implicit. */
export interface CurveLoop {points:Point[];bulges?:number[]}
export type RegionLoop=Point[]|CurveLoop
export type Region=({polygon:Point[];profile?:CurveLoop}|{profile:CurveLoop;polygon?:Point[]})&{holes?:RegionLoop[];tolerance?:number}
export interface CurveSegment {a:Point;b:Point;bulge:number;length:number;sweep:number;extra:number;radius?:number;center?:Point;start?:number}
export function circleProfile(center:Point,radius:number):CurveLoop
export function profileGeometry(loop:RegionLoop,tolerance?:number):{polygon:Point[];length:number;area:number;signedArea:number;segments:CurveSegment[]}
export function profileContains(loop:RegionLoop,p:Point,border?:boolean):boolean
export function wallSurface(loop:RegionLoop,edge:number,u:number,v:number,height:number):{point:XYZ;normal:XYZ;tangent:XYZ;area:number}
export function regionGeometry(input:Region):{outer:Point[];holes:Point[][];netArea:number;cells:Point[][]}
export function extrudeRegion(region:Region,height:number,z?:number):XYZ[][]
export type RevolvedSolid={center?:XYZ;radius:number;height:number;tolerance?:number}&({kind:'cylinder'|'dome'}|{kind:'frustum';topRadius:number})
export type SolidExpression=RevolvedSolid|{kind:'extrude';region:Region;height:number;z?:number}
 |{kind:'transform';input:SolidExpression;translation?:XYZ;rotation?:XYZ;scale?:XYZ}
 |{kind:'union'|'intersect'|'subtract'|'xor';operands:SolidExpression[]}
export function revolutionSurface(spec:RevolvedSolid,u:number,v:number):{point:XYZ;normal:XYZ}
export function revolveSolid(spec:RevolvedSolid):XYZ[][]
export function evaluateSolid(tree:SolidExpression):{faces:XYZ[][];operations:{kind:SolidExpression['kind'];faces:number;volume:number}[];report:SolidReport|null}
export interface VisibilityStats{input:number;projected:number;tests:number;hidden:number;fragments:number}
export interface VisibilityOptions{rotation?:number;view?:'isometric'|'plan'|'section';maxFragments?:number;maxTests?:number}
export function visibleFragments<T extends {p:XYZ[];opacity?:number}>(faces:T[],options?:VisibilityOptions):{fragments:(Omit<T,'p'|'screen'>&{p:XYZ[];screen:Point[]})[];stats:VisibilityStats}
export interface PlanPixels {width:number;height:number;data:Uint8Array|Uint8ClampedArray}
export interface TraceStroke {points:Point[];mode:'ink'|'erase';width?:number}
export function rectifyPlan(image:PlanPixels,corners:Point[],width:number,height:number):{width:number;height:number;data:Uint8ClampedArray}

export type InputErrorCode='INVALID_LIMIT'|'INPUT_LIMIT'|'INVALID_JSON'|'UNSUPPORTED_VERSION'|'INVALID_DOCUMENT'
export class BellottoError extends Error {
 readonly code:InputErrorCode
 constructor(code:InputErrorCode,message:string,options?:ErrorOptions)
}
export interface InputLimits{maxBytes:number;maxDepth:number;maxNodes:number;maxArray:number;maxString:number}
export const inputLimits:Readonly<InputLimits>
export function parseInput(text:string,limits?:Partial<InputLimits>):unknown
export function parseDocument(text:string,limits?:Partial<InputLimits>):Site|Building|Apartment
export function createScene(input:Site|Building|Apartment):Scene|UnitScene
