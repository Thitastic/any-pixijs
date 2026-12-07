export interface Affine { a:number; b:number; c:number; d:number; tx:number; ty:number }
export interface SamImage { name:string; width:number; height:number; matrix:Affine }
export interface SamObject { objectNum:number; resNum:number; matrix:Affine; color:number[] }
export interface SamLabel { name:string; start:number; end:number }
export interface SamData { animRate:number; mX:number; mY:number; mWidth:number; mHeight:number; images:SamImage[]; frames:SamObject[][]; numFrames:number; labels:SamLabel[] }
export interface AtlasRect { x:number; y:number; w:number; h:number; rotated:boolean; sourceW:number; sourceH:number; spriteW:number; spriteH:number; offsetX:number; offsetY:number }
export type PlistData = Record<string, AtlasRect> & { _metadata: {width?:number; height?:number}; _spriteCount:number };
export function parseSam(buffer:ArrayBuffer):SamData;
export function parsePlist(xml:string):PlistData;
export function matMul(a:Affine,b:Affine):Affine;
