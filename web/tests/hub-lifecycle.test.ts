import { describe, it, expect, vi } from 'vitest';
import { createHubLifecycle, type HubHost } from '../server/hubLifecycle';
function host(values: Partial<HubHost> = {}): HubHost { return { health:async()=>false, processRunning:async()=>false, launch:async()=>{}, canLaunch:true, ...values }; }
describe('Hub lifecycle', () => {
  it('reports healthy API and records last response', async () => {
    const service = createHubLifecycle(host({health:async()=>true}));
    expect(await service.status()).toMatchObject({state:'running',canStart:false});
    expect((await service.status()).lastResponseAt).not.toBeNull();
  });
  it('distinguishes stopped and unresponsive, never launches an existing process', async () => {
    const launch = vi.fn();
    const service = createHubLifecycle(host({processRunning:async()=>true,launch}));
    expect(await service.start()).toMatchObject({state:'unresponsive',canStart:false});
    expect(launch).not.toHaveBeenCalled();
    expect(await createHubLifecycle(host()).status()).toMatchObject({state:'stopped',canStart:true});
  });
  it('blocks start if process inspection fails or launch path is unconfigured', async () => {
    expect(await createHubLifecycle(host({processRunning:async()=>{throw new Error('denied');}})).start()).toMatchObject({state:'unknown',canStart:false});
    expect(await createHubLifecycle(host({canLaunch:false})).status()).toMatchObject({state:'stopped',canStart:false});
  });
  it('serializes starts and suppresses new processes during startup', async () => {
    const launch = vi.fn(async()=>{});
    const service = createHubLifecycle(host({launch}));
    const values = await Promise.all([service.start(),service.start(),service.start()]);
    expect(values.every(x=>x.state==='starting')).toBe(true);
    await service.start(); expect(launch).toHaveBeenCalledTimes(1);
  });
  it('allows retry after startup grace period and recovers when API responds', async () => {
    let now = 1000; let healthy = false;
    const service = createHubLifecycle(host({health:async()=>healthy}),()=>now);
    await service.start(); now += 61000;
    expect((await service.status()).state).toBe('stopped');
    healthy = true; expect((await service.status()).state).toBe('running');
    healthy = false; expect((await service.status()).lastResponseAt).not.toBeNull();
  });
  it('reports launch failures without leaving the service stuck starting', async () => {
    const service = createHubLifecycle(host({launch:async()=>{throw new Error('missing');}}));
    await expect(service.start()).rejects.toThrow('missing');
    expect((await service.status()).state).toBe('stopped');
  });
});
