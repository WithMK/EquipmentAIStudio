import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { ProductImageStore } from '../server/productImages';
import { createProductImageRepository } from '../src/adapters/product-images/repository';
describe('real product image folders',()=>{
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
