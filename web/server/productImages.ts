import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { readdir, realpath, stat, readFile, open } from 'node:fs/promises';
import { resolve, relative, isAbsolute, extname, sep, basename } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import * as bmp from 'bmp-ts';
import type { Plugin, ViteDevServer, PreviewServer } from 'vite';
import type { ImageKind, ImageProduct, ProductImagePage } from '../src/shared/domain/productImages.ts';
const formats = new Set(['.png','.jpg','.jpeg','.tif','.tiff','.bmp','.webp']);
export function decodeBmp(input:Buffer) {
  if(input.length<54 || input.toString('ascii',0,2)!=='BM' || input.readUInt32LE(14)<40) throw new Error('지원하지 않거나 손상된 BMP 헤더입니다.');
  const width=input.readInt32LE(18),height=Math.abs(input.readInt32LE(22));
  if(width<=0 || height<=0 || width*height>128_000_000) throw new Error('BMP 크기가 잘못되었거나 128MP 제한을 초과합니다.');
  const decoded=bmp.decode(input);
  const data=Buffer.alloc(width*height*3);
  // bmp-ts returns ABGR. Ignore the unused alpha byte in industrial grayscale/color BMPs.
  for(let pixel=0;pixel<width*height;pixel++) {
    data[pixel*3]=decoded.data[pixel*4+3];
    data[pixel*3+1]=decoded.data[pixel*4+2];
    data[pixel*3+2]=decoded.data[pixel*4+1];
  }
  return {data,width,height};
}
sharp.cache({memory:32,files:0,items:32});
sharp.concurrency(1);
export class ProductImageStore {
  private cache = new Map<string,Buffer>();
  private pending = new Map<string,Promise<Buffer>>();
  private workers = 0;
  private waiters: (()=>void)[] = [];
  constructor(readonly root:string) {}
  private async inside(parts:string[]) {
    const root = await realpath(this.root);
    const path = await realpath(resolve(root,...parts));
    const rel = relative(root,path);
    if (!rel || rel.startsWith('..'+sep) || rel === '..' || isAbsolute(rel)) throw new Error('허용되지 않은 이미지 경로입니다.');
    return path;
  }
  async products():Promise<{root:string;products:ImageProduct[]}> {
    const entries = await readdir(this.root,{withFileTypes:true});
    const products:ImageProduct[]=[];
    for (const entry of entries.filter(x=>x.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name))) {
      try {
        const folder = await this.inside([entry.name]);
        const children = await readdir(folder,{withFileTypes:true});
        products.push({name:entry.name,kinds:(['CSI','Side'] as const).filter(kind=>children.some(x=>x.isDirectory()&&x.name.toLowerCase()===kind.toLowerCase()))});
      } catch { products.push({name:entry.name,kinds:[]}); }
    }
    return {root:this.root,products};
  }
  async files(product:string,kind:ImageKind,page:number):Promise<ProductImagePage> {
    if (!product || product === '.' || product === '..' || /[\\/]/.test(product) || !['CSI','Side'].includes(kind) || !Number.isSafeInteger(page) || page<1) throw new Error('제품/검사 종류/페이지를 확인하세요.');
    const productFolder = await this.inside([product]);
    const children = await readdir(productFolder,{withFileTypes:true});
    const category = children.find(x=>x.isDirectory()&&x.name.toLowerCase()===kind.toLowerCase());
    if (!category) return {items:[],total:0,page,pageSize:48};
    const folder = await this.inside([product,category.name]);
    const names = (await readdir(folder,{withFileTypes:true})).filter(x=>x.isFile()&&formats.has(extname(x.name).toLowerCase())).map(x=>x.name).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
    return {items:names.slice((page-1)*48,page*48).map(name=>{
      const id=Buffer.from(JSON.stringify([product,category.name,name])).toString('base64url');
      return {id,name,thumbnailUrl:`/api/product-images/preview?id=${id}&size=thumb`,previewUrl:`/api/product-images/preview?id=${id}&size=large`};
    }),total:names.length,page,pageSize:48};
  }
  async file(id:string) {
    if(id.length>4096) throw new Error('잘못된 이미지 식별자입니다.');
    const parts:unknown=JSON.parse(Buffer.from(id,'base64url').toString());
    if (!Array.isArray(parts)||parts.length!==3||parts.some(x=>typeof x!=='string'||!x||x==='.'||x==='..'||/[\\/]/.test(x))||!['csi','side'].includes(parts[1].toLowerCase())||!formats.has(extname(parts[2]).toLowerCase())) throw new Error('잘못된 이미지 식별자입니다.');
    const path=await this.inside(parts),info=await stat(path);
    if(!info.isFile()) throw new Error('이미지 파일이 없습니다.');
    return {path,info};
  }
  async metadata(id:string) {
    const {path}=await this.file(id);
    let width:number,height:number;
    if(extname(path).toLowerCase()==='.bmp') {
      const file=await open(path,'r');
      try {
        const header=Buffer.alloc(54);const {bytesRead}=await file.read(header,0,54,0);
        if(bytesRead<54||header.toString('ascii',0,2)!=='BM'||header.readUInt32LE(14)<40)throw new Error('BMP 헤더를 읽을 수 없습니다.');
        width=header.readInt32LE(18);height=Math.abs(header.readInt32LE(22));
      } finally {await file.close();}
    } else {
      const data=await sharp(path,{limitInputPixels:128_000_000,page:0}).metadata();
      width=data.width!;height=data.height!;
      if([5,6,7,8].includes(data.orientation||0))[width,height]=[height,width];
    }
    if(!width||!height||width<0||height<0||width*height>128_000_000)throw new Error('원본 이미지 크기가 잘못되었거나 제한을 초과합니다.');
    return {width,height};
  }
  async preview(id:string,size:string):Promise<Buffer> {
    if (!['thumb','large'].includes(size)) throw new Error('잘못된 미리보기 요청입니다.');
    const {path,info}=await this.file(id);
    const key=createHash('sha256').update(`${path}|${info.size}|${info.mtimeMs}|${size}`).digest('hex');
    if(this.cache.has(key)) return this.cache.get(key)!;
    const existing=this.pending.get(key);if(existing)return existing;
    if(this.pending.size>=64)throw new Error('미리보기 처리 중입니다. 잠시 후 다시 시도하세요.');
    const work=this.convert(path,size).then(data=>{
      this.cache.set(key,data);
      while(this.cache.size>96 || [...this.cache.values()].reduce((sum,item)=>sum+item.length,0)>64*1024*1024)this.cache.delete(this.cache.keys().next().value!);
      return data;
    }).finally(()=>{this.pending.delete(key);});
    this.pending.set(key,work);return work;
  }
  private async convert(path:string,size:string) {
    if(this.workers>=2)await new Promise<void>(resolve=>this.waiters.push(resolve));
    else this.workers++;
    try {
      let image;
      if(extname(path).toLowerCase()==='.bmp') {
        if((await stat(path)).size>512*1024*1024)throw new Error('BMP 파일이 512MB 제한을 초과합니다.');
        const decoded=decodeBmp(await readFile(path));
        image=sharp(decoded.data,{raw:{width:decoded.width,height:decoded.height,channels:3},limitInputPixels:128_000_000});
      } else image=sharp(path,{limitInputPixels:128_000_000,page:0});
      return await image.rotate()
        .resize({width:size==='thumb'?280:4096,height:size==='thumb'?180:4096,fit:'inside',withoutEnlargement:true})
        .flatten({background:'#ffffff'}).jpeg({quality:size==='thumb'?78:92}).toBuffer();
    } finally { const next=this.waiters.shift();if(next)next();else this.workers--; }
  }
}
export function productImagesPlugin(root:string):Plugin {
  const store=new ProductImageStore(root);
  const install=(server:ViteDevServer|PreviewServer)=>{server.middlewares.use('/api/product-images',async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if(req.method!=='GET'){res.statusCode=405;res.end();return;}
    try {
      const url=new URL(req.url||'/','http://localhost');
      if(url.pathname==='/original') {
        const {path,info}=await store.file(url.searchParams.get('id')||'');
        const name=encodeURIComponent(basename(path)).replace(/[!'()*]/g,char=>'%'+char.charCodeAt(0).toString(16));
        res.setHeader('Content-Type','application/octet-stream');
        res.setHeader('Content-Disposition',`attachment; filename*=UTF-8''${name}`);
        res.setHeader('Content-Length',info.size);
        await pipeline(createReadStream(path),res);return;
      }
      if(url.pathname==='/metadata') {
        res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(await store.metadata(url.searchParams.get('id')||'')));return;
      }
      if(url.pathname==='/preview') {
        const data=await store.preview(url.searchParams.get('id')||'',url.searchParams.get('size')||'thumb');
        res.setHeader('Content-Type','image/jpeg');res.end(data);return;
      }
      res.setHeader('Content-Type','application/json; charset=utf-8');
      if(url.pathname==='/products'){res.end(JSON.stringify(await store.products()));return;}
      if(url.pathname==='/files'){res.end(JSON.stringify(await store.files(url.searchParams.get('product')||'',url.searchParams.get('kind') as ImageKind,Number(url.searchParams.get('page')||1))));return;}
      res.statusCode=404;res.end(JSON.stringify({message:'Not found'}));
    } catch(error) {
      if(res.headersSent){res.destroy();return;}
      res.removeHeader('Content-Length');res.removeHeader('Content-Disposition');
      res.statusCode=400;res.setHeader('Content-Type','application/json; charset=utf-8');
      res.end(JSON.stringify({message:`이미지 조회 실패: ${error instanceof Error ? error.message : '폴더 또는 파일을 확인하세요.'}`}));
    }
  });
  };
  return {name:'studio-product-images',configureServer:install,configurePreviewServer:install};
}
