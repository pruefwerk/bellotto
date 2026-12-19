import {apartment, createScene, fixture, importPlan, interchange, render, block, site, type Point, type UnitScene} from '../src/index.js'
const u: UnitScene = createScene(importPlan(interchange(apartment('maisonette'))))
const f = fixture('plant','sample',5,5)
const p = u.edit({action:'place',id:'l0-hall',item:f}).project({view:'isometric'})
const q:Point = p.unproject('l0-hall',0,0)
const s:string = render(site([block('west','L',{rotation:19.3})]),{solid:true})
console.log(s,q)
// @ts-expect-error Unknown templates are rejected.
apartment('car')
import {createViewer,createRetainedRenderer,type Overlay,type GraphicsStatus} from '../src/index.js'
const marker:Overlay={type:'badge',attachment:'sample',text:'14'}
const host=document.createElement('div')
const v=createViewer(host,u,{view:'isometric',acceleration:'auto'})
v.updateOverlays([marker]);v.patchMarkers([{attachment:'sample',text:'15'}]);v.queueOverlays([marker]);v.setAcceleration('svg')
const status:GraphicsStatus=v.graphics()
const retained=createRetainedRenderer(host,{acceleration:'gpu',maxTexture:2048})
retained.commit(p);retained.setVectorInteraction(true);retained.refreshGraphics();retained.destroy();v.destroy()
console.log(status,u.projectionStats())
// @ts-expect-error Unknown acceleration backend.
v.setAcceleration('cuda')
import {createUnitMeshModel,meshCamera,createGeometryPreview} from '../src/index.js'
const model=createUnitMeshModel(apartment('family'))
const mesh=model.mesh({rotation:37,walls:'low'})
const camera=meshCamera(mesh,37,1200,800)
const preview=createGeometryPreview(host,model.document())
preview.render({rotation:42});preview.setBackend('gpu');console.log(camera.clip([1,2,3]),preview.stats());preview.destroy()
// @ts-expect-error Direct GPU preview deliberately does not render floor plans.
preview.render({view:'floor'})
import {createSiteMeshModel,meshScreenPoint,pickSiteMesh,createSiteGeometryPreview} from '../src/index.js'
const campus = site([block('main','L')]);const sm = createSiteMeshModel(campus);const smesh=sm.mesh({building:'main'});const cam=meshCamera(smesh,23,1000,700)
const screen=meshScreenPoint(smesh,cam,[0,0,0],1000,700);console.log(pickSiteMesh(smesh,cam,1000,700,screen[0],screen[1]),sm.project(smesh,cam,1000,700).svg)
const sp=createSiteGeometryPreview(host,campus);sp.render({rotation:32,building:'main'});sp.setBackend('cpu');sp.patchMarkers([{attachment:'sample',text:'15'}]);sp.select();console.log(sp.stats(),sp.exportSVG());const change=sp.updateBuilding('main',{x:42,rotation:30})
const changedIDs:readonly string[]=change.changedAttachments
console.log(changedIDs,sp.document(),sp.stats().markerPass?.mode,sp.stats().graphics?.rangeUploads)
sm.updateBuilding('main',{wings:sm.document().buildings[0].wings})
console.log(sm.mesh().chunks[0].opaque.byteLength)
// @ts-expect-error Identity cannot be edited.
sm.updateBuilding('main',{id:'other'})
// @ts-expect-error Chunk membership is read-only.
sm.mesh().chunks.pop()
sp.destroy()
// @ts-expect-error WebGPU is not implemented.
sp.setBackend('webgpu')

const editor=createGeometryPreview(host,apartment('family'),{initialBackend:'cpu'})
const receipt=editor.edit({action:'move',id:'l0-s0-i0',x:1.80})
editor.select(receipt.target)
const coord:Point|null=editor.point({element:receipt.target})
if(coord)console.log(editor.hit(...coord))
console.log(receipt.changedBytes,editor.document(),editor.stats().lastEdit?.retained.rooms)
editor.destroy()
model.edit({action:'finish',id:'l0-hall',name:'Hall'})
model.edit({action:'levelHeight',id:'l0',height:3.1})
console.log(model.mesh().chunks[0].kind,model.mesh().opaqueCount,u.retention())
console.log(sm.updateRoom('main','w0','f0','r0-0',{name:'Lounge'}).changedWings)
sm.updateFloor('main','w0','f0',{name:'Entrance'})
sm.updateWing('main','w0',{roof:'gabled'})
const unitId='main/w0/floor/f0/apartment/a'
if(sm.openApartment(unitId))sm.editApartment(unitId,{action:'levelHeight',id:'l0',height:3})
// @ts-expect-error Floor identity cannot change.
sm.updateFloor('main','w0','f0',{id:'l2'})
// @ts-expect-error Mesh parts cannot be replaced by a consumer.
model.mesh().chunks.pop()
// @ts-expect-error A height edit requires a numeric value.
model.edit({action:'levelHeight',id:'l0',height:'3'})
const paired=createGeometryPreview(host,apartment('family'))
paired.render({style:'graphite'})
const linked=paired.plan({selection:false,labelPlacement:'clear'})
console.log(u.workStats().visibility?.depthTests,linked.roomLabels[0]?.box,paired.stats().work.plan?.reusedRooms,paired.stats().work.validation.scope,receipt.validation.anchorsChecked)
// @ts-expect-error Only center and clear label placement modes are available.
paired.plan({labelPlacement:'grid'})
paired.destroy()
import {inspectSolid,unionWings,roofNetwork,renderEnvelope,junction,junctions,type RoofRun} from '../src/index.js'
const house=junction(junctions[0])
house.wings[0].roofAxis='y'
const faces=unionWings(house)
const runs:RoofRun[]=roofNetwork(faces)
console.log(runs,inspectSolid(faces).closed,renderEnvelope(house,{view:'plan',palette:'ink'}).svg)
console.log(u.project({view:'floor',collision:'avoid'}).clusters[0]?.anchor)
const automatic=createGeometryPreview(host,apartment('studio'),{initialBackend:'auto'})
automatic.destroy()
// @ts-expect-error Axis must be in the local XY plane.
house.wings[0].roofAxis='z'
// @ts-expect-error Only the three documented exterior projections are available.
renderEnvelope(house,{view:'section'})

import { createWorkspace, createPortfolio, readDXF, writeDXF, transformPlan, type WorkerRequest, type WorkerResponse } from '../src/index.js'
import { registerArchitecture, type ArchitectureElement } from '../src/integrations/element.js'
const exampleBuilding=site([block('one','rectangle')])
const workspace11=createWorkspace(exampleBuilding,{history:4})
workspace11.query().nearestWall([2,1,1])?.point
workspace11.preview(d=>{d.buildings[0].wings[0].model.floors[0].height=3},{expect:0})
const firstVisible=createPortfolio(exampleBuilding).visible([0,0,100,100])[0]
const component:ArchitectureElement=new (registerArchitecture())()
component.model=transformPlan(readDXF(writeDXF(apartment('family'))),{mirror:true})
component.options={view:'floor',dimensions:true}
const request:WorkerRequest={id:firstVisible,document:exampleBuilding,options:{view:'apartment',rotation:25}}
const onResponse=(r:WorkerResponse)=>'svg' in r?r.svg:''
console.log(onResponse,request)
// @ts-expect-error checked positions include elevation
workspace11.query().locate([1,1])
import {createSpatialIndex} from '../src/engine/engine.js'
const position=createSpatialIndex(exampleBuilding).world('one/w0',[1,2,3])
console.log(position)
import {compile,shape,world} from '../src/engine/geometry.js'
const wing11=compile(exampleBuilding).volumes[0]
const roof11=world(wing11,[1,1,wing11.h+shape(wing11.a,1,1)])
console.log(roof11)
import type {SlabOpening,SlabReport} from '../src/engine/engine.js'
const aperture:SlabOpening={id:'light',polygon:[[3,3],[6,3],[6,5],[3,5]]}
exampleBuilding.buildings[0].wings[0].facade=true
exampleBuilding.buildings[0].wings[0].model.floors[1].voids=[aperture]
const slab:SlabReport=createSpatialIndex(exampleBuilding).slab('one/w0/floor/f1')
const frame12=workspace11.scene().project({view:'floor',physical:true}).floorFrame
console.log(slab.netArea,frame12?.toDrawing([1,1]),frame12?.toFloor([20,20]))
// @ts-expect-error a floor coordinate is 2D
frame12?.toFloor([20,20,0])
import {migrateDocument,createInteriorMeshModel,createMeshRenderer,moveCorner,snapPoint,arcPoints,booleanSolid} from '../src/index.js'
import {createInteriorMeshModel as miniInterior} from '../src/engine/engine.js'
const migrated=migrateDocument(site([block('newsite')]))
const doorModel=createInteriorMeshModel(migrated)
const geometry=miniInterior(migrated).mesh({view:'exploded'})
const direct=createMeshRenderer(document.createElement('canvas'))
direct.draw(geometry)
doorModel.replace(migrated)
direct.dispose()
arcPoints([1,1],1,0,180)
moveCorner(u.document(),'l0','l0-hall',1,snapPoint([4,3]))
// @ts-expect-error Unsupported boolean mode
booleanSolid([],[],'merge')
import {tracePlan,calibratePlan,type TraceResult} from '../src/engine/engine.js'
const tracing:TraceResult=tracePlan(new ImageData(50,20),{metresPerPixel:calibratePlan([0,0],[100,0],4)})

import {circleProfile,regionGeometry,wallSurface,evaluateSolid,visibleFragments,rectifyPlan,profileContains,revolutionSurface} from '../src/engine/engine.js'
import type {SolidExpression,Region,TraceOptions} from '../src/engine/engine.js'
const curve14=circleProfile([0,0],4)
const region14:Region={profile:curve14,holes:[circleProfile([0,0],1)]}
const mass14:SolidExpression={kind:'extrude',height:4,region:region14}
const surface14=wallSurface(curve14,0,.7,.5,3)
const isInside14:boolean=profileContains(curve14,[0,1])
const footprint14:number=regionGeometry(region14).netArea
const {normal:normal14}=revolutionSurface({kind:'dome',radius:2,height:1},.4,.4)
const faces14=evaluateSolid({kind:'subtract',operands:[mass14,{kind:'cylinder',radius:1.5,height:7}]}).faces
const faceId14:number=visibleFragments(faces14.map((p,id)=>({p,id}))).fragments[0].id
const options14:TraceOptions={metresPerPixel:.01,adaptive:{contrast:24},strokes:[{points:[[1,2],[4,2]],mode:'ink'}]}
const rect14=rectifyPlan({width:4,height:4,data:new Uint8Array(64)},[[0,0],[3,0],[3,3],[0,3]],4,4)
tracePlan(rect14,options14)
import type {OpenApartmentOptions} from '../src/engine/engine.js'
const open15:OpenApartmentOptions={inherit:false}
const original15=sm.openApartment(unitId,open15)
const rendered15=sm.openApartment(unitId)
const deviceIDs15:string[]|undefined=rendered15?.document().attachments.map(a=>a.siteAttachmentId??a.id)
import {createMarkerChannel,type MarkerChannel} from '../src/index.js'
import {createMarkerChannel as createEngineChannel} from '../src/engine/engine.js'
const channel16:MarkerChannel=createMarkerChannel(campus)
const linked16=createViewer(host,u,{view:'floor',markerChannel:channel16,aggregate:'individual'})
const site16=createSiteGeometryPreview(host,campus,{markerChannel:createEngineChannel(campus)})
const unbind16=channel16.subscribe(['sensor'],rows=>console.log(rows[0]?.text))
channel16.patchMarkers([{attachment:'sensor',text:'20.1 °C',fill:'#156455'}])
console.log(channel16.stats().retained,channel16.get('sensor')?.text)
unbind16();site16.destroy();linked16.destroy();channel16.destroy()
import {defineStyle, type DrawingStyle} from '../src/index.js'
const printStyle:DrawingStyle=defineStyle({name:'print',materials:{roof:'crosshatch'},outlines:{exterior:2}})
v.update({style:printStyle})
u.render({view:'floor',style:'ink',prefix:'level'})
v.update({style:'storybook'})
// @ts-expect-error Only the declarative material vocabulary is accepted.
defineStyle({name:'bad',materials:{roof:'script'}})
import {styles as names18, styleInfo as swatches18} from '../src/engine/engine.js'
import {renderItem as item18} from '../src/index.js'
for(const base of names18) {
 const style18=defineStyle({name:'outline',base,materials:{glass:'lantern',wall:'wash',roof:'seam',metal:'sheet',tile:'joint',path:'block',road:'stripe',wood:'pencil'}})
 const ink18:string=swatches18(style18).ink
 item18('sofa',{style:style18,prefix:'seat'})
}
v.update({style:'watercolor'})
u.render({view:'floor',style:'technical'})
import {parseInput,parseDocument,BellottoError,type InputErrorCode} from '../src/index.js'
const unknownValue:unknown=parseInput('{}')
const opened=createScene(parseDocument('{}',{maxBytes:500000}))
const code:InputErrorCode=new BellottoError('INVALID_DOCUMENT','Bad document').code

import {compileTour, createTourViewer, type TourPlan, type TourViewer} from '../src/tour/tour.js'
const visit:TourPlan = compileTour(u, {eyeHeight:1.55, revision:1})
const tour:TourViewer = createTourViewer(host,visit,{
  lighting:'dusk',quality:'auto', reducedMotion:true, controls:false,
  annotations:[{element:'l0-hall',title:'Hall',photo:{src:'hall.png',alt:'The gallery'}}],
})
const living=visit.stops.find(stop=>stop.roomKind==='living' && stop.available)
if (living?.available) {
  const [x,y,z] = living.eye
  console.log(x,y,z,tour.goTo(living.id))
}
const off=tour.subscribe(event=>console.log(event.mode,event.stop))
const {backend,stats,markers}=tour.getState()
console.log(backend,stats.uploads,markers.map(m=>m.element))
tour.replace(campus,{expectedRevision:1,revision:2})
off()
tour.destroy()
// @ts-expect-error Unsupported lighting.
tour.setLighting('noon')
// @ts-expect-error A camera override requires a world-space target.
compileTour(campus,{overrides:{bad:{eye:[0,1,2]}}})
