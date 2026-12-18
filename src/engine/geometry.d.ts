import type {Building,Site,Block,Wing,Point,XYZ} from '../index.js'
export {site,block,upgrade,forms,roofs,styles,views} from '../index.js'
export interface ElementGeometry {
 readonly id:string
 readonly kind:string
 readonly parent:string|null
 readonly owner: Pick<Block,'x'|'y'|'rotation'>
 readonly x:number
 readonly y:number
 readonly z:number
 readonly w:number
 readonly d:number
 readonly h:number
 readonly cells?:readonly Point[][]
}
export interface WingGeometry extends ElementGeometry {
 readonly kind:'wing'
 readonly owner:Block
 readonly a:Wing
 readonly model:Building
 readonly links:readonly {id:string;t:{x:number;y:number;rotation:number};at:number;j:number}[]
}
export interface CompiledSite {
 readonly doc:Site
 readonly volumes:readonly WingGeometry[]
 readonly elements:ReadonlyMap<string,ElementGeometry>
 readonly base:ElementGeometry
 get(id:string):ElementGeometry
}
export function compile(input:Building|Site):CompiledSite
export function rotate(x:number,y:number,degrees:number):Point
export function world(e:ElementGeometry,local:XYZ):XYZ
export function bounds(e:ElementGeometry):[number,number,number,number,number,number]
export function shape(w:Wing,x:number,y:number):number
export function check(value:unknown,message:string):asserts value
export function valid(x:unknown):x is string
export function label(x:unknown):x is string
export function color(x:unknown):x is string
export function finite(x:unknown):x is number
