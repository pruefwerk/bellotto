import type {Apartment,Site,Building,Options,UnitOptions} from '../index.js'
export interface ArchitectureElement extends HTMLElement {
 model: Site | Apartment | Building | undefined
 options: Options | UnitOptions
 readonly svg: string
}
export function registerArchitecture(name?:string):{new():ArchitectureElement}
