import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { ProductImageStore, decodeBmp } from '../server/productImages';
import { createProductImageRepository } from '../src/adapters/product-images/repository';
function bmpFixture(bits:8|24|32,topDown=false) {
 const width=2,height=2,paletteBytes=bits===8?1024:0,stride=Math.ceil(width*bits/32)*4,offset=54+paletteBytes;
 const bytes=Buffer.alloc(offset+stride*height);bytes.write('BM');bytes.writeUInt32LE(bytes.length,2);bytes.writeUInt32LE(offset,10);bytes.writeUInt32LE(40,14);bytes.writeInt32LE(width,18);bytes.writeInt32LE(topDown?-height:height,22);bytes.writeUInt16LE(1,26);bytes.writeUInt16LE(bits,28);bytes.writeUInt32LE(stride*height,34);
 if(bits===8){bytes.writeUInt32LE(256,46);for(let i=0;i<256;i++){bytes[54+i*4]=i;bytes[55+i*4]=i;bytes[56+i*4]=i;}}
 const colors=[[255,0,0],[0,255,0],[0,0,255],[255,255,255]],gray=[10,240,240,10];
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const index=y*width+x,position=offset+(topDown?y:height-1-y)*stride+x*(bits/8);
  if(bits===8)bytes[position]=gray[index];else {const rgb=colors[index];bytes[position]=rgb[2];bytes[position+1]=rgb[1];bytes[position+2]=rgb[0];}
 }
 return bytes;
}
describe('real product image folders',()=>{
 it('decodes grayscale and color BMPs with correct channels/orientation and serves previews without rewriting sources',async()=>{
  const root=await mkdtemp(join(tmpdir(),'studio-bmp-'));
  try {
   await mkdir(join(root,'10B224','Side'),{recursive:true});
   for(const bits of [8,24,32] as const){
    const bytes=bmpFixture(bits);const name=`image${bits}.BMP`;await writeFile(join(root,'10B224','Side',name),bytes);
    const decoded=decodeBmp(bytes);expect([...decoded.data.subarray(0,6)]).toEqual(bits===8?[10,10,10,240,240,240]:[255,0,0,0,255,0]);
    const store=new ProductImageStore(root),file=(await store.files('10B224','Side',1)).items.find(x=>x.name===name)!;
    expect(await store.metadata(file.id)).toEqual({width:2,height:2});
    expect(await readFile((await store.file(file.id)).path)).toEqual(bytes);
    for(const size of ['thumb','large']){const preview=await store.preview(file.id,size);expect(await sharp(preview).metadata()).toMatchObject({format:'jpeg',width:2,height:2});}
    expect(await readFile(join(root,'10B224','Side',name))).toEqual(bytes);
   }
   expect([...decodeBmp(bmpFixture(24,true)).data.subarray(0,3)]).toEqual([255,0,0]);
   expect(()=>decodeBmp(Buffer.from('broken'))).toThrow();const oversized=bmpFixture(24);oversized.writeInt32LE(128_000_001,18);expect(()=>decodeBmp(oversized)).toThrow('128MP');
  } finally {await rm(root,{recursive:true,force:true});}
 });
 it('scans and pages folders, converts PNG/TIFF, rejects traversal and refreshes changed files',async()=>{
  const root=await mkdtemp(join(tmpdir(),'studio-images-'));
  try {
   await mkdir(join(root,'10B224','CSI'),{recursive:true});await mkdir(join(root,'10B224','Side'));await mkdir(join(root,'Other','side'),{recursive:true});
   const png=await sharp({create:{width:100,height:60,channels:3,background:'#904020'}}).png().toBuffer();
   await writeFile(join(root,'10B224','Side','sample.png'),png);await sharp(png).tiff().toFile(join(root,'10B224','CSI','sample.tif'));
   for(let i=0;i<50;i++)await writeFile(join(root,'Other','side',`image${i}.png`),png);
   await writeFile(join(root,'10B224','Side','ignored.txt'),'not an image');
   const store=new ProductImageStore(root);
   expect((await store.products()).products).toEqual([{name:'10B224',kinds:['CSI','Side']},{name:'Other',kinds:['Side']}]);
   const page=await store.files('Other','Side',1);expect(page.total).toBe(50);expect(page.items).toHaveLength(48);expect((await store.files('Other','Side',2)).items).toHaveLength(2);
   const side=(await store.files('10B224','Side',1)).items[0];expect((await sharp(await store.preview(side.id,'thumb')).metadata()).format).toBe('jpeg');
   const csi=(await store.files('10B224','CSI',1)).items[0];expect((await sharp(await store.preview(csi.id,'large')).metadata()).width).toBe(100);
   await writeFile(join(root,'10B224','Side','sample.png'),await sharp(png).resize(80,40).png().toBuffer());expect((await sharp(await store.preview(side.id,'large')).metadata()).width).toBe(80);
   await expect(store.files('../outside','Side',1)).rejects.toThrow();
   await expect(store.preview(Buffer.from(JSON.stringify(['..','CSI','secret.png'])).toString('base64url'),'thumb')).rejects.toThrow();
   await expect(store.preview(csi.id,'invalid')).rejects.toThrow();expect((await store.files('Other','CSI',1)).items).toEqual([]);
  } finally {await rm(root,{recursive:true,force:true});}
 });
 it('preserves source dimensions across resized previews and EXIF orientation',async()=>{
  const root=await mkdtemp(join(tmpdir(),'studio-dimensions-'));
  try {
   await mkdir(join(root,'P','CSI'),{recursive:true});
   await sharp({create:{width:5000,height:20,channels:3,background:'#123456'}}).png().toFile(join(root,'P','CSI','wide.png'));
   await sharp({create:{width:20,height:10,channels:3,background:'#654321'}}).jpeg().withMetadata({orientation:6}).toFile(join(root,'P','CSI','rotated.jpg'));
   const store=new ProductImageStore(root),files=(await store.files('P','CSI',1)).items;
   const wide=files.find(x=>x.name==='wide.png')!,rotated=files.find(x=>x.name==='rotated.jpg')!;
   expect(await store.metadata(wide.id)).toEqual({width:5000,height:20});expect((await sharp(await store.preview(wide.id,'large')).metadata()).width).toBe(4096);
   expect(await store.metadata(rotated.id)).toEqual({width:10,height:20});expect((await sharp(await store.preview(rotated.id,'large')).metadata()).width).toBe(10);
   const escape=Buffer.from(JSON.stringify(['..','CSI','secret.png'])).toString('base64url');await expect(store.file(escape)).rejects.toThrow();await expect(store.metadata(escape)).rejects.toThrow();
  }finally{await rm(root,{recursive:true,force:true});}
 });
 it('reports missing roots and corrupt images without substituting mock data',async()=>{
  await expect(new ProductImageStore(join(tmpdir(),'missing-studio-image-root')).products()).rejects.toThrow();
  const root=await mkdtemp(join(tmpdir(),'studio-corrupt-'));
  try {await mkdir(join(root,'P','Side'),{recursive:true});await writeFile(join(root,'P','Side','broken.png'),'broken');const store=new ProductImageStore(root);const file=(await store.files('P','Side',1)).items[0];await expect(store.preview(file.id,'thumb')).rejects.toThrow();}
  finally {await rm(root,{recursive:true,force:true});}
 });
 it('forwards server errors through the independent API adapter',async()=>{
  const repository=createProductImageRepository(async()=>new Response(JSON.stringify({message:'folder missing'}),{status:400}));await expect(repository.products()).rejects.toThrow('folder missing');
 });
});
