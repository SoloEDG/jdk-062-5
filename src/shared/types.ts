export type Vec3 = { x:number; y:number; z:number };
export type Frame = { id:number; kind:'circle'|'square'|'triangle'; center:Vec3; radius:number; turn:number };
export type Surface = { vertices:Vec3[]; triangles:[number,number,number][]; neck:number; area:number; state:'joined'|'separate'; tick:number };
export type View = { yaw:number; pitch:number; zoom:number; wire:boolean };
export type Sculpture = { frames:Frame[]; surface:Surface; view:View; tension:number; amplitude:number; notice:string };
export type Work = { id:number; date:string; title:string; frames:Frame[]; surface:Surface; view:View };
