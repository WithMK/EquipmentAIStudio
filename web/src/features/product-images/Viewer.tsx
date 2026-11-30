import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServices } from '../../shared/services/context';
import type { ImageFile } from '../../shared/domain/productImages';
import { calibration, imagePoint, measurement, paintMark, hitMark, type Mark, type Point } from './measurement';
type Tool='move'|'line'|'rect'|'erase';
export function Viewer({file,previous,next,close}:{file:ImageFile;previous?:()=>void;next?:()=>void;close:()=>void}) {
 const {productImages}=useServices();
 const metadata=useQuery({queryKey:['product-image-dimensions',file.id],queryFn:({signal})=>productImages.metadata(file.id,{signal}),retry:false,staleTime:0});
 const [scale,setScale]=useState(1),[offset,setOffset]=useState({x:0,y:0}),[failed,setFailed]=useState(false),[loaded,setLoaded]=useState(false);
 const [size,setSize]=useState({width:800,height:500}),[natural,setNatural]=useState({width:1,height:1});
 const [tool,setTool]=useState<Tool>('move'),[draft,setDraft]=useState<Mark|null>(null),[marksByImage,setMarks]=useState<Record<string,Mark[]>>({});
 const [historyByImage,setHistory]=useState<Record<string,Mark[][]>>({});
 const [pitches,setPitches]=useState<Record<string,{x:string;y:string}>>({}),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const stage=useRef<HTMLDivElement>(null),plane=useRef<HTMLDivElement>(null),image=useRef<HTMLImageElement>(null),dialog=useRef<HTMLDialogElement>(null);
 const action=useRef<{kind:Exclude<Tool,'erase'>;client:Point;offset:Point;start:Point}|null>(null);
 const marks=marksByImage[file.id]||[],history=historyByImage[file.id]||[],values=pitches[file.id]||{x:'',y:''},pitch=calibration(values.x,values.y),source=metadata.data;
 const fit=Math.min(size.width/natural.width,size.height/natural.height),width=natural.width*fit,height=natural.height*fit;
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;dialog.current?.showModal();return()=>{dialog.current?.close();previous?.focus();};},[]);
 useEffect(()=>{setScale(1);setOffset({x:0,y:0});setFailed(false);setLoaded(false);setDraft(null);setTool('move');setError('');action.current=null;},[file.id]);
 useEffect(()=>{
  const element=stage.current;
  const wheel=(event:WheelEvent)=>{event.preventDefault();const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?element?.clientHeight||500:1);setScale(value=>Math.max(.2,Math.min(10,value*Math.exp(-Math.max(-200,Math.min(200,delta))*.002))));};
  element?.addEventListener('wheel',wheel,{passive:false});
  const observer=new ResizeObserver(entries=>{const rect=entries[0].contentRect;setSize({width:rect.width,height:rect.height});});if(element)observer.observe(element);
  return()=>{element?.removeEventListener('wheel',wheel);observer.disconnect();};
 },[]);
 const point=(client:Point)=>imagePoint(client,plane.current!.getBoundingClientRect());
 function commitMarks(next:Mark[]) {
  setHistory(old=>({...old,[file.id]:[...(old[file.id]||[]),marks].slice(-50)}));
  setMarks(old=>({...old,[file.id]:next}));
 }
 function undo() {
  if(!history.length)return;
  if(!history[history.length-1].length)setTool('move');
  setMarks(old=>({...old,[file.id]:history[history.length-1]}));
  setHistory(old=>({...old,[file.id]:history.slice(0,-1)}));
 }
 function finish(event:React.PointerEvent<HTMLDivElement>) {
  const current=action.current;action.current=null;
  if(current&&current.kind!=='move'&&source){const end=point({x:event.clientX,y:event.clientY});const mark:Mark={kind:current.kind,start:current.start,end};if(Math.hypot((end.x-mark.start.x)*source.width,(end.y-mark.start.y)*source.height)>=1)commitMarks([...marks,mark]);setTool('move');}
  setDraft(null);if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
 }
 async function capture() {
  if(!image.current||!loaded||failed)return;
  setSaving(true);setError('');
  try {
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(size.width));canvas.height=Math.max(1,Math.round(size.height))+58;
   const context=canvas.getContext('2d');if(!context)throw new Error('캡처 기능을 사용할 수 없습니다.');
   context.fillStyle='#141b23';context.fillRect(0,0,canvas.width,canvas.height);
   const box={left:(size.width-width*scale)/2+offset.x,top:(size.height-height*scale)/2+offset.y,width:width*scale,height:height*scale};
   context.save();context.beginPath();context.rect(0,0,size.width,size.height);context.clip();context.drawImage(image.current,box.left,box.top,box.width,box.height);
   if(source)for(const mark of marks)paintMark(context,mark,box,source,pitch);context.restore();
   context.fillStyle='#dde4ec';context.font='13px sans-serif';context.fillText(file.name,10,size.height+21);
   context.fillText(pitch?`Calibration X=${pitch.x}, Y=${pitch.y} um/pixel (source pixels)`:'Pixel measurement only - no physical calibration',10,size.height+44);
   const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('PNG 캡처 실패')),'image/png'));
   const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=file.name.replace(/\.[^.]+$/,'')+'_annotated.png';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  } catch(error){setError(error instanceof Error?error.message:'캡처 실패');}finally{setSaving(false);}
 }
 return <dialog ref={dialog} className="product-image-dialog" onCancel={event=>{event.preventDefault();close();}} onKeyDown={event=>{if((event.target as HTMLElement).tagName==='INPUT')return;if(event.key==='ArrowLeft')previous?.();if(event.key==='ArrowRight')next?.();}} aria-label="이미지 확대">
  <div className="product-viewer-toolbar"><strong title={file.name}>{file.name}</strong><button onClick={()=>setScale(value=>Math.max(.2,value/1.25))}>축소</button><output>{Math.round(scale*100)}%</output><button onClick={()=>setScale(value=>Math.min(10,value*1.25))}>확대</button><button onClick={()=>{setScale(1);setOffset({x:0,y:0});}}>맞춤</button><button disabled={!previous} onClick={previous}>이전</button><button disabled={!next} onClick={next}>다음</button><a href={`/api/product-images/original?id=${encodeURIComponent(file.id)}`} download={file.name}>원본 저장</a><button disabled={!loaded||failed||saving} onClick={()=>void capture()}>{saving?'캡처 중…':'화면 캡처'}</button><button onClick={close} autoFocus>닫기</button></div>
  <div className="product-measure-toolbar"><div>{(['move','line','rect','erase'] as const).map(mode=><button key={mode} aria-pressed={tool===mode} disabled={mode!=='move'&&(!source||!loaded||failed||(mode==='erase'&&!marks.length))} onClick={()=>{setTool(tool===mode?'move':mode);setDraft(null);action.current=null;}}>{mode==='move'?'이동':mode==='line'?'선 측정':mode==='rect'?'사각형 측정':'지우개'}</button>)}<button disabled={!history.length} onClick={undo}>되돌리기</button><button disabled={!marks.length} onClick={()=>{commitMarks([]);setTool('move');}}>주석 지우기</button></div><label>X µm/pixel<input aria-label="X µm/pixel" type="number" min="0.000001" step="any" value={values.x} onChange={event=>setPitches(old=>({...old,[file.id]:{...values,x:event.target.value}}))}/></label><label>Y µm/pixel<input aria-label="Y µm/pixel" placeholder="비우면 X와 동일" type="number" min="0.000001" step="any" value={values.y} onChange={event=>setPitches(old=>({...old,[file.id]:{...values,y:event.target.value}}))}/></label><span>{source?`원본 ${source.width} × ${source.height} px`:metadata.isError?'원본 크기 조회 실패 · 측정 불가':'원본 크기 확인 중…'} · {pitch?'보정값 적용':'px 단위'}</span></div>
  <div className={`product-viewer-stage ${tool==='move'?'can-pan':'can-draw'}`} ref={stage}
   onPointerDown={event=>{if(event.button!==0||!loaded||failed||!plane.current)return;const client={x:event.clientX,y:event.clientY},box=plane.current.getBoundingClientRect();if(tool!=='move'&&(!source||client.x<box.left||client.x>box.right||client.y<box.top||client.y>box.bottom))return;if(tool==='erase') {const index=hitMark(marks,point(client),box);if(index>=0){commitMarks(marks.filter((_,position)=>position!==index));if(marks.length===1)setTool('move');}return;}event.currentTarget.setPointerCapture(event.pointerId);action.current={kind:tool,client,offset,start:point(client)};}}
   onPointerMove={event=>{const current=action.current;if(!current)return;if(current.kind==='move')setOffset({x:current.offset.x+event.clientX-current.client.x,y:current.offset.y+event.clientY-current.client.y});else setDraft({kind:current.kind,start:current.start,end:point({x:event.clientX,y:event.clientY})});}}
   onPointerUp={finish} onPointerCancel={()=>{if(action.current?.kind!=='move')setTool('move');action.current=null;setDraft(null);}} onLostPointerCapture={()=>{if(action.current&&action.current.kind!=='move')setTool('move');action.current=null;setDraft(null);}}>
   {failed?<p role="alert">이미지 미리보기를 읽지 못했습니다. 파일 손상·지원 형식·서버 연결을 확인하세요.</p>:<><div ref={plane} className="product-viewer-plane" style={{width,height,transform:`translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) scale(${scale})`}}><img ref={image} key={file.id} src={file.previewUrl} alt={file.name} draggable={false} onLoad={event=>{setNatural({width:event.currentTarget.naturalWidth,height:event.currentTarget.naturalHeight});setLoaded(true);}} onError={()=>setFailed(true)}/>
   {source&&<svg viewBox={`0 0 ${source.width} ${source.height}`} className="product-measure-overlay" aria-label="측정 주석">{[...marks,...(draft?[draft]:[])].map((mark,index)=>{const x=mark.start.x*source.width,y=mark.start.y*source.height,ex=mark.end.x*source.width,ey=mark.end.y*source.height;return <g key={index}>{mark.kind==='line'?<line x1={x} y1={y} x2={ex} y2={ey} stroke="#ffcc45" strokeWidth="2" vectorEffect="non-scaling-stroke"/>:<rect x={Math.min(x,ex)} y={Math.min(y,ey)} width={Math.abs(ex-x)} height={Math.abs(ey-y)} fill="none" stroke="#ffcc45" strokeWidth="2" vectorEffect="non-scaling-stroke"/>}<text x={Math.min(x,ex)} y={Math.max(15*source.width/(width*scale),Math.min(y,ey)-6*source.width/(width*scale))} fontSize={13*source.width/(width*scale)} fill="#ffcc45" stroke="#141b23" strokeWidth={3*source.width/(width*scale)} paintOrder="stroke">{measurement(mark,source,pitch)}</text></g>;})}</svg>}
   </div>{!loaded&&<p className="product-viewer-loading" role="status">이미지 변환·로딩 중…</p>}</>}
  </div><div className="product-viewer-note">{error&&<span role="alert">{error} · </span>}측정은 1회 후 이동 모드 · 지우개: 선/사각형 테두리 클릭 · 휠: 확대·축소 · 측정 {marks.length}개 · 보정값은 제품 면의 실제 µm/pixel · 캡처는 현재 화면의 미리보기 PNG</div>
 </dialog>;
}
