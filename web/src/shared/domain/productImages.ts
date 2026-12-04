export type ImageKind = 'CSI' | 'Side';
export interface ImageProduct { name:string; kinds:ImageKind[] }
export interface ImageFile { id:string; name:string; thumbnailUrl:string; previewUrl:string }
export interface ProductImagePage { items:ImageFile[]; total:number; page:number; pageSize:number }

export interface ImageDimensions { width:number; height:number }
