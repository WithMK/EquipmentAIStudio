import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute } from 'node:path';
import type { Plugin, ViteDevServer, PreviewServer } from 'vite';

export type HubState = 'running' | 'starting' | 'stopped' | 'unresponsive' | 'unknown';
export interface HubLifecycleStatus { state: HubState; checkedAt: string; lastResponseAt: string | null; canStart: boolean; message: string }
export interface HubHost {
  health(): Promise<boolean>;
  processRunning(): Promise<boolean>;
  launch(): Promise<void>;
  canLaunch: boolean;
}
export function createHubLifecycle(host: HubHost, now = () => Date.now()) {
  let lastResponseAt: string | null = null;
  let startingUntil = 0;
  let checking: Promise<HubLifecycleStatus> | undefined;
  let launching: Promise<HubLifecycleStatus> | undefined;
  async function inspect(): Promise<HubLifecycleStatus> {
    const healthy = await host.health().catch(() => false);
    const checkedAt = new Date(now()).toISOString();
    if (healthy) { lastResponseAt = checkedAt; startingUntil = 0; return { state:'running', checkedAt, lastResponseAt, canStart:false, message:'Hub API 응답 정상' }; }
    let running: boolean;
    try { running = await host.processRunning(); }
    catch { return { state:'unknown', checkedAt, lastResponseAt, canStart:false, message:'프로세스 상태 확인 실패 · 중복 실행 방지를 위해 시작을 차단했습니다.' }; }
    const state: HubState = now() < startingUntil ? 'starting' : running ? 'unresponsive' : 'stopped';
    return { state, checkedAt, lastResponseAt, canStart:state === 'stopped' && host.canLaunch,
      message: state === 'starting' ? 'Hub 시작 후 API 응답 대기 중' : running ? 'Hub 프로세스 실행 중 · API 응답 없음' : host.canLaunch ? 'Hub 종료됨' : 'Hub 종료됨 · 서버의 HUB_EXE_PATH 설정이 필요합니다.' };
  }
  function status() {
    if (!checking) checking = inspect().finally(() => { checking = undefined; });
    return checking;
  }
  function start() {
    if (launching) return launching;
    launching = (async () => {
      const current = await status();
      if (!current.canStart) return current;
      startingUntil = now() + 60_000;
      try { await host.launch(); }
      catch (error) { startingUntil = 0; throw error; }
      return { ...current, state:'starting' as const, canStart:false, message:'Hub 시작 요청 완료 · API 응답 대기 중' };
    })().finally(() => { launching = undefined; });
    return launching;
  }
  return { status, start };
}
export function windowsHubHost(exe: string): HubHost {
  const supported = process.platform === 'win32';
  return {
    canLaunch: supported && isAbsolute(exe) && basename(exe).toLowerCase() === 'datasethub.desktop.exe',
    async health() {
      const response = await fetch('http://127.0.0.1:5180/api/hub/health', { signal:AbortSignal.timeout(2000) });
      if (!response.ok) return false;
      const body = await response.json();
      return body.service === 'DatasetHub' && body.status === 'ok';
    },
    async processRunning() {
      if (!supported) throw new Error('Windows host required');
      const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        "if (Get-Process -Name 'DatasetHub.Desktop' -ErrorAction SilentlyContinue) { 'RUNNING' } else { 'STOPPED' }"], { timeout:4000, windowsHide:true });
      if (!['RUNNING','STOPPED'].includes(stdout.trim())) throw new Error('Invalid process response');
      return stdout.trim() === 'RUNNING';
    },
    async launch() {
      if (!supported || !isAbsolute(exe) || basename(exe).toLowerCase() !== 'datasethub.desktop.exe') throw new Error('서버의 HUB_EXE_PATH에 DatasetHub.Desktop.exe 절대 경로를 설정하세요.');
      if (!(await stat(exe)).isFile()) throw new Error('Hub EXE 파일을 찾을 수 없습니다.');
      await new Promise<void>((resolve, reject) => {
        const child = spawn(exe, [], { cwd:dirname(exe), detached:true, stdio:'ignore', shell:false });
        child.once('error', reject);
        child.once('spawn', () => { child.unref(); resolve(); });
      });
    },
  };
}
export function hubLifecyclePlugin(exe: string): Plugin {
  const service = createHubLifecycle(windowsHubHost(exe));
  const install = (server: ViteDevServer | PreviewServer) => {
    const timer = setInterval(() => { void service.status(); }, 10_000);
    timer.unref();
    void service.status();
    server.httpServer?.once('close', () => clearInterval(timer));
    server.middlewares.use('/api/studio/hub', async (req, res) => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      try {
        if (req.method === 'GET' && req.url === '/status') { res.end(JSON.stringify(await service.status())); return; }
        if (req.method === 'POST' && req.url === '/start') {
          // Process launch is allowed only from a browser on the server PC, on this Studio origin.
          const remote = req.socket.remoteAddress;
          const local = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
          const origin = req.headers.origin;
          const url = origin ? new URL(origin) : null;
          if (!local || !url || url.host !== req.headers.host || !['localhost','127.0.0.1','[::1]'].includes(url.hostname) || req.headers['x-studio-action'] !== 'start-hub') {
            res.statusCode = 403; res.end(JSON.stringify({ message:'Hub 시작은 서버 PC의 Studio 화면에서만 가능합니다.' })); return;
          }
          res.end(JSON.stringify(await service.start())); return;
        }
        res.statusCode = 404; res.end(JSON.stringify({ message:'Not found' }));
      } catch { res.statusCode = 503; res.end(JSON.stringify({ message:'Hub 실행 상태 확인 또는 시작 실패. 서버의 HUB_EXE_PATH와 실행 권한을 확인하세요.' })); }
    });
  };
  return { name:'studio-hub-lifecycle', configureServer:install, configurePreviewServer:install };
}
