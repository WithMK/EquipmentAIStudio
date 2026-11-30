import { useEffect, useRef, useState } from 'react';
import type { ImageFile } from '../../shared/domain/productImages';
export function Viewer({file,previous,next,close}:{file:ImageFile;previous?:()=>void;next?:()=>void;close:()=>void}) {
 const [scale,setScale]=useState(1),[failed,setFailed]=useState(false),[loaded,setLoaded]=useState(false);
 const stage=useRef<HTMLDivElement>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;dialog.current?.showModal();return()=>{dialog.current?.close();previous?.focus();};},[]);
 useEffect(()=>{setScale(1);setFailed(false);setLoaded(false);},[file.id]);
 useEffect(()=>{
  const element=stage.current;
  const wheel=(event:WheelEvent)=>{
   event.preventDefault();
   const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?element?.clientHeight||500:1);
   setScale(value=>Math.max(.2,Math.min(10,value*Math.exp(-Math.max(-200,Math.min(200,delta))*.002))));
  };
  element?.addEventListener('wheel',wheel,{passive:false});
  return()=>element?.removeEventListener('wheel',wheel);
 },[]);
 return <dialog ref={dialog} className="product-image-dialog" onCancel={e=>{e.preventDefault();close();}} onKeyDown={e=>{if(e.key==='ArrowLeft')previous?.();if(e.key==='ArrowRight')next?.();}} aria-label="이미지 확대">
  <div className="product-viewer-toolbar"><strong title={file.name}>{file.name}</strong><button onClick={()=>setScale(x=>Math.max(.2,x/1.25))}>축소</button><output>{Math.round(scale*100)}%</output><button onClick={()=>setScale(x=>Math.min(10,x*1.25))}>확대</button><button onClick={()=>setScale(1)}>맞춤</button><button disabled={!previous} onClick={previous}>이전</button><button disabled={!next} onClick={next}>다음</button><button onClick={close} autoFocus>닫기</button></div>
  <div className="product-viewer-stage" ref={stage}>
   {failed?<p role="alert">이미지 미리보기를 읽지 못했습니다. 파일 손상·지원 형식·서버 연결을 확인하세요.</p>:<><img key={file.id} src={file.previewUrl} alt={file.name} draggable={false} style={{transform:`scale(${scale})`}} onLoad={()=>setLoaded(true)} onError={()=>setFailed(true)}/>{!loaded&&<p className="product-viewer-loading" role="status">이미지 변환·로딩 중…</p>}</>}
  </div><p className="product-viewer-note">마우스 휠: 확대·축소 · ← / →: 이전·다음 · Esc: 닫기 · 최대 4096px 변환 미리보기 (원본 보존)</p>
 </dialog>;
}
