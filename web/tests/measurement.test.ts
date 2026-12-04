import { describe, expect, it } from 'vitest';
import { calibration, imagePoint, measurement, hitMark, type Mark } from '../src/features/product-images/measurement';
describe('source-pixel measurements',()=>{
 it('uses original dimensions rather than preview or screen pixels',()=>{
  const line:Mark={kind:'line',start:{x:0,y:0},end:{x:.3,y:.4}};
  expect(measurement(line,{width:10000,height:10000})).toBe('5000.00 px');
  expect(measurement(line,{width:10000,height:10000},{x:2,y:3})).toBe('13416.41 µm · 5000.00 px');
 });
 it('reports rectangle widths/heights and handles reversed drawing directions',()=>{
  expect(measurement({kind:'rect',start:{x:.75,y:.75},end:{x:.25,y:.25}},{width:8000,height:4000},{x:2,y:3})).toBe('8000.00 × 6000.00 µm · 4000.00 × 2000.00 px');
 });
 it('maps drawing points through arbitrary pan/zoom and clamps outside the image',()=>{
  expect(imagePoint({x:550,y:320},{left:50,top:20,width:1000,height:600})).toEqual({x:.5,y:.5});
  expect(imagePoint({x:-20,y:1000},{left:50,top:20,width:1000,height:600})).toEqual({x:0,y:1});
 });
 it('requires positive object-space calibration and supports independent X/Y pixel spacing',()=>{
  expect(calibration('7.5','')).toEqual({x:7.5,y:7.5});expect(calibration('7.5','8')).toEqual({x:7.5,y:8});
  for(const pair of [['',''],['0','1'],['-1','1'],['NaN','1'],['2','-1']])expect(calibration(pair[0],pair[1])).toBeUndefined();
 });
});

describe('annotation eraser',()=>{
 const line:Mark={kind:'line',start:{x:.1,y:.2},end:{x:.9,y:.2}};
 const rect:Mark={kind:'rect',start:{x:.25,y:.4},end:{x:.75,y:.8}};
 it('selects line segments with a fixed screen-pixel tolerance at any zoom',()=>{
  expect(hitMark([line],{x:.5,y:.206},{width:1000,height:1000})).toBe(0);
  expect(hitMark([line],{x:.5,y:.206},{width:2000,height:2000})).toBe(-1);
  expect(hitMark([line],{x:.5,y:.203},{width:2000,height:2000})).toBe(0);
  expect(hitMark([line],{x:.99,y:.2},{width:1000,height:1000})).toBe(-1);
 });
 it('erases rectangle borders rather than unrelated clicks inside them',()=>{
  expect(hitMark([line,rect],{x:.5,y:.4},{width:1000,height:1000})).toBe(1);
  expect(hitMark([line,rect],{x:.5,y:.6},{width:1000,height:1000})).toBe(-1);
  expect(hitMark([line,rect],{x:.75,y:.65},{width:1000,height:1000})).toBe(1);
 });
 it('selects the topmost overlapping annotation and handles reversed rectangles',()=>{
  expect(hitMark([line,line],{x:.4,y:.2},{width:1000,height:1000})).toBe(1);
  expect(hitMark([{...rect,start:rect.end,end:rect.start}],{x:.5,y:.4},{width:1000,height:1000})).toBe(0);
  expect(hitMark([],{x:0,y:0},{width:1000,height:1000})).toBe(-1);
 });
});
