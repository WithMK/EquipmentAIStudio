import { describe, expect, it } from 'vitest';
import { createLiveHubRepository } from '../src/adapters/hub/liveHubRepository';

describe('live DatasetHub adapter', () => {
 it('reads a real PC state without using mock scenarios', async () => {
  const transport = async (input:RequestInfo|URL) => {
   expect(input).toBe('/api/hub/status');
   return new Response(JSON.stringify({id:'DatasetHub',state:'online',observedAt:'2026-11-30T01:00:00Z',lastHeartbeatAt:null,
    pcs:[{machineId:'TRIM001',pcId:'SIDE',target:'Image',state:'error',access:'unavailable',lastError:'공유 경로 접근 거부',recovery:''}],events:[]}),{status:200});
  };
  const snapshot=await createLiveHubRepository(transport as typeof fetch).snapshot('offline');
  expect(snapshot.pcs[0].access).toBe('unavailable');
  expect(snapshot.pcs[0].lastError).toContain('접근 거부');
 });
 it('does not turn API failure into a healthy mock snapshot', async () => {
  const transport=async()=>new Response('unavailable',{status:503});
  await expect(createLiveHubRepository(transport as typeof fetch).snapshot('mixed')).rejects.toThrow('HTTP 503');
 });
});
