import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServices } from '../shared/services/context';
interface LifecycleStatus { state:'running'|'starting'|'stopped'|'unresponsive'|'unknown'; checkedAt:string; lastResponseAt:string|null; canStart:boolean; message:string }
const labels = { running:'실행 중', starting:'시작 중', stopped:'종료됨', unresponsive:'응답 없음', unknown:'확인 불가' };
async function readStatus(): Promise<LifecycleStatus> {
  const response = await fetch('/api/studio/hub/status', { cache:'no-store', signal:AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('Studio 서버의 Hub 감시 기능에 연결할 수 없습니다.');
  return response.json();
}
export function HubConnection() {
  const { hubMode } = useServices();
  const client = useQueryClient();
  const query = useQuery({ queryKey:['hub-lifecycle'], queryFn:readStatus, enabled:hubMode === 'live', refetchInterval:10000, refetchIntervalInBackground:true, retry:false });
  const start = useMutation({ mutationFn:async () => {
    const response = await fetch('/api/studio/hub/start', { method:'POST', headers:{'X-Studio-Action':'start-hub'}, signal:AbortSignal.timeout(10000) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.message || 'Hub 시작 실패');
    return body as LifecycleStatus;
  }, onSuccess:status => { client.setQueryData(['hub-lifecycle'], status); }, onSettled:() => { void client.invalidateQueries({queryKey:['hub-lifecycle']}); } });
  if (hubMode !== 'live') return null;
  const data = query.isError ? undefined : query.data;
  return <div className="hub-connection" role="status" title={data ? `${data.message} · 확인 ${new Date(data.checkedAt).toLocaleTimeString()} · 마지막 응답 ${data.lastResponseAt ? new Date(data.lastResponseAt).toLocaleTimeString() : '없음'}` : query.error?.message}>
    <span className={data?.state === 'running' ? 'ok-text' : 'ng-text'}>● DatasetHub · {data ? labels[data.state] : query.isPending ? '확인 중' : '감시 연결 실패'}</span>
    {data?.canStart && <button type="button" disabled={start.isPending} onClick={() => start.mutate()}>{start.isPending ? '시작 요청 중…' : 'Hub 시작'}</button>}
    {start.isError && <span role="alert">{start.error.message}</span>}
  </div>;
}
