import type { HubRepository } from '../../shared/services/contracts';
import type { HubSnapshot } from '../../shared/domain/management';

function parseSnapshot(value:unknown):HubSnapshot {
 if(!value || typeof value!=='object') throw new Error('DatasetHub 응답 형식이 올바르지 않습니다.');
 const row=value as Record<string,unknown>;
 if(row.id!=='DatasetHub'||row.state!=='online'||typeof row.observedAt!=='string'||!Array.isArray(row.pcs)||!Array.isArray(row.events)) throw new Error('DatasetHub 상태 응답을 해석할 수 없습니다.');
 for(const pc of row.pcs){
  if(!pc||typeof pc.machineId!=='string'||typeof pc.pcId!=='string'||!['Log','Image','Log+Image'].includes(pc.target)||!['success','warning','error','unknown','running','inactive','none'].includes(pc.state)||!['available','unavailable','unknown'].includes(pc.access)) throw new Error('PC 상태 응답 형식이 올바르지 않습니다.');
 }
 return value as HubSnapshot;
}

export function createLiveHubRepository(transport:typeof fetch = fetch):HubRepository {
 return { async snapshot(){
  const response=await transport('/api/hub/status',{headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error(`DatasetHub API 조회 실패 (HTTP ${response.status}). 서버 PC에서 DatasetHub 실행 및 설정을 확인하세요.`);
  return parseSnapshot(await response.json());
 }};
}
