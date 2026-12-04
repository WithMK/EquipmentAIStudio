import type { ProductImageRepository } from '../../shared/services/contracts';
export function createProductImageRepository(transport:typeof fetch = fetch):ProductImageRepository {
  async function get<T>(path:string, signal?:AbortSignal):Promise<T> {
    const response = await transport(`/api/product-images/${path}`, {signal,cache:'no-store'});
    if (!response.ok) { const body = await response.json().catch(()=>({})); throw new Error(body.message || '이미지 폴더를 조회할 수 없습니다.'); }
    return response.json();
  }
  return { metadata:(id,options)=>get(`metadata?id=${encodeURIComponent(id)}`,options?.signal), products:options=>get('products',options?.signal),
    files:(product,kind,page,options)=>get(`files?${new URLSearchParams({product,kind,page:String(page)})}`,options?.signal) };
}
