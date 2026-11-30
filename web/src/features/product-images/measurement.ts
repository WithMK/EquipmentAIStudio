export interface Point { x:number; y:number }
export interface Mark { kind:'line'|'rect'; start:Point; end:Point }
export interface Dimensions { width:number; height:number }
export interface Calibration { x:number; y:number }
export function calibration(x:string,y:string):Calibration|undefined {
 const a=Number(x),b=y.trim()?Number(y):a;
 return Number.isFinite(a)&&Number.isFinite(b)&&a>0&&b>0?{x:a,y:b}:undefined;
}
export function imagePoint(client:Point,box:{left:number;top:number;width:number;height:number}):Point {
 return {x:Math.max(0,Math.min(1,(client.x-box.left)/box.width)),y:Math.max(0,Math.min(1,(client.y-box.top)/box.height))};
}
export function measurement(mark:Mark,source:Dimensions,pitch?:Calibration) {
 const dx=Math.abs(mark.end.x-mark.start.x)*source.width,dy=Math.abs(mark.end.y-mark.start.y)*source.height;
 const pixels=mark.kind==='line'?`${Math.hypot(dx,dy).toFixed(2)} px`:`${dx.toFixed(2)} × ${dy.toFixed(2)} px`;
 if(!pitch)return pixels;
 return mark.kind==='line'?`${Math.hypot(dx*pitch.x,dy*pitch.y).toFixed(2)} µm · ${pixels}`:`${(dx*pitch.x).toFixed(2)} × ${(dy*pitch.y).toFixed(2)} µm · ${pixels}`;
}
export function paintMark(context:CanvasRenderingContext2D,mark:Mark,box:{left:number;top:number;width:number;height:number},source:Dimensions,pitch?:Calibration) {
 const x=box.left+mark.start.x*box.width,y=box.top+mark.start.y*box.height,ex=box.left+mark.end.x*box.width,ey=box.top+mark.end.y*box.height;
 context.strokeStyle='#ffcc45';context.lineWidth=2;context.beginPath();
 if(mark.kind==='line'){context.moveTo(x,y);context.lineTo(ex,ey);}else context.rect(Math.min(x,ex),Math.min(y,ey),Math.abs(ex-x),Math.abs(ey-y));
 context.stroke();context.font='13px sans-serif';const label=measurement(mark,source,pitch),tx=Math.min(x,ex),ty=Math.max(16,Math.min(y,ey)-6);
 const width=context.measureText(label).width;context.fillStyle='#000c';context.fillRect(tx-2,ty-14,width+4,18);context.fillStyle='#ffcc45';context.fillText(label,tx,ty);
}
/** Returns the topmost annotation within a fixed screen-pixel tolerance. Rectangle interiors do not count. */
export function hitMark(marks:Mark[],point:Point,rendered:Dimensions,tolerance=8):number {
 const p={x:point.x*rendered.width,y:point.y*rendered.height};
 function distance(a:Point,b:Point) {
  const x=a.x*rendered.width,y=a.y*rendered.height,dx=(b.x-a.x)*rendered.width,dy=(b.y-a.y)*rendered.height;
  const length=dx*dx+dy*dy,t=length?Math.max(0,Math.min(1,((p.x-x)*dx+(p.y-y)*dy)/length)):0;
  return Math.hypot(p.x-x-t*dx,p.y-y-t*dy);
 }
 for(let index=marks.length-1;index>=0;index--) {
  const mark=marks[index];
  if(mark.kind==='line') {if(distance(mark.start,mark.end)<=tolerance)return index;}
  else {
   const a=mark.start,b={x:mark.end.x,y:mark.start.y},c=mark.end,d={x:mark.start.x,y:mark.end.y};
   if(Math.min(distance(a,b),distance(b,c),distance(c,d),distance(d,a))<=tolerance)return index;
  }
 }
 return -1;
}
