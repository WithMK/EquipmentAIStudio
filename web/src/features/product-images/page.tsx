import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { useServices } from '../../shared/services/context';
import type { ImageFile, ImageKind } from '../../shared/domain/productImages';
import { Viewer } from './Viewer';
import './style.css';
function Thumbnail({file,open}:{file:ImageFile;open:()=>void}) {
 const [failed,setFailed]=useState(false);
 return <button aria-label={`이미지 열기 ${file.name}`} className="product-image-tile" onClick={open} title={file.name}>{failed?<span>미리보기 오류</span>:<img src={file.thumbnailUrl} alt={file.name} loading="lazy" onError={()=>setFailed(true)}/>}<span>{file.name}</span></button>;
}
export default function ProductImagesPage() {
 const {productImages}=useServices();
 const [params,setParams]=useSearchParams(),[search,setSearch]=useState(''),[selected,setSelected]=useState<number|null>(null),[revision,setRevision]=useState(0);
 const products=useQuery({queryKey:['image-products',revision],queryFn:({signal})=>productImages.products({signal}),retry:false});
 const product=products.data?.products.find(x=>x.name===params.get('product')) || products.data?.products[0];
 const requested=params.get('kind') as ImageKind|null;
 const kind=product?.kinds.find(x=>x===requested)||product?.kinds[0];
 const page=Math.max(1,Number(params.get('page'))||1);
 const files=useQuery({queryKey:['product-images',product?.name,kind,page,revision],queryFn:({signal})=>productImages.files(product!.name,kind!,page,{signal}),enabled:!!product&&!!kind,retry:false});
 const choose=(name:string,type?:ImageKind,n=1)=>{setSelected(null);setParams({product:name,...(type?{kind:type}:{}),page:String(n)});};
 const items=files.data?.items||[];
 const visible=products.data?.products.filter(x=>x.name.toLowerCase().includes(search.toLowerCase()))||[];
 return <div className="product-image-page"><div className="product-image-controls"><span title={products.data?.root}>이미지 기본 경로: {products.data?.root||'설정된 경로 조회 중'}</span><button disabled={products.isFetching||files.isFetching} onClick={()=>{setSelected(null);setRevision(x=>x+1);}}>목록 새로고침</button></div>
 {products.isError&&<p role="alert">{products.error.message}</p>}
 <div className="product-image-layout"><aside className="product-image-products"><label>제품명 검색<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="예: 10B224"/></label><p>제품 {products.data?.products.length||0}종</p>{products.isPending?<p>제품 폴더 조회 중…</p>:!visible.length?<p>제품 폴더가 없습니다.</p>:visible.map(item=><button key={item.name} aria-pressed={item.name===product?.name} onClick={()=>choose(item.name,item.kinds[0])}><strong>{item.name}</strong><small>{item.kinds.join(' / ')||'CSI/Side 폴더 없음'}</small></button>)}</aside>
 <section className="product-image-results" aria-label="제품 이미지 목록"><div className="product-image-tabs"><h2>{product?.name||'제품 선택'}</h2>{(['CSI','Side'] as const).map(type=><button key={type} disabled={!product?.kinds.includes(type)} aria-pressed={kind===type} onClick={()=>choose(product!.name,type)}>{type}</button>)}<span>{files.data?.total||0}개 이미지</span></div>
 {files.isError?<p role="alert">{files.error.message}</p>:files.isFetching?<p role="status">이미지 목록 조회 중…</p>:!kind?<p>제품 폴더 아래에 CSI 또는 Side 폴더를 추가하세요.</p>:!items.length?<p>이 폴더에 지원하는 이미지가 없습니다. PNG / JPG / TIFF / BMP / WebP 파일을 추가하세요.</p>:<div className="product-image-grid">{items.map((file,index)=><Thumbnail key={`${file.id}:${revision}`} file={file} open={()=>setSelected(index)}/>)}</div>}
 {!!files.data&&<div className="product-image-pagination"><button disabled={page<=1||files.isFetching} onClick={()=>choose(product!.name,kind,page-1)}>이전 페이지</button><span>{page} / {Math.max(1,Math.ceil(files.data.total/files.data.pageSize))} · 페이지당 48개</span><button disabled={page*files.data.pageSize>=files.data.total||files.isFetching} onClick={()=>choose(product!.name,kind,page+1)}>다음 페이지</button></div>}
 </section></div>
 {selected!==null&&items[selected]&&<Viewer file={items[selected]} previous={selected>0?()=>setSelected(selected-1):undefined} next={selected+1<items.length?()=>setSelected(selected+1):undefined} close={()=>setSelected(null)}/>}
 </div>;
}
