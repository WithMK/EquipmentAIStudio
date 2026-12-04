import { test, expect } from '@playwright/test';
test('global Hub status survives navigation and can start a stopped Hub', async ({ page }) => {
  test.skip(process.env.VITE_HUB_MODE !== 'live', 'Requires connected build');
  await page.clock.install();
  let state = 'stopped'; let starts = 0;
  await page.route('**/api/studio/hub/status', route => route.fulfill({ json:{state,checkedAt:new Date().toISOString(),lastResponseAt:null,canStart:state==='stopped',message:'test'} }));
  await page.route('**/api/studio/hub/start', route => {
    starts++; state = 'starting';
    return route.fulfill({json:{state,checkedAt:new Date().toISOString(),lastResponseAt:null,canStart:false,message:'test'}});
  });
  await page.goto('inspections');
  await expect(page.getByText('● DatasetHub · 종료됨', {exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Hub 시작',exact:true}).click();
  await expect(page.getByText('● DatasetHub · 시작 중', {exact:true})).toBeVisible();
  expect(starts).toBe(1);
  state = 'running'; await page.clock.fastForward(11000);
  await expect(page.getByText('● DatasetHub · 실행 중', {exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Datasets',exact:true}).click();
  await expect(page.getByText('● DatasetHub · 실행 중', {exact:true})).toBeVisible();
  state = 'unresponsive'; await page.clock.fastForward(11000);
  await expect(page.getByText('● DatasetHub · 응답 없음', {exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Hub 시작',exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('live monitoring distinguishes an unresolved incident from a completed scan and clears rows on outage', async ({page}) => {
  test.skip(process.env.VITE_HUB_MODE !== 'live', 'Requires connected build');
  let available = true;
  await page.route('**/api/hub/status', route => available ? route.fulfill({json:{
    id:'DatasetHub', state:'online', observedAt:'2026-12-04T01:00:00Z', events:[],
    pcs:[{machineId:'M01',pcId:'VISION',target:'Image',state:'error',collectionState:'정상',
      access:'available',connection:'접근 가능',connectionCheckedUtc:'2026-12-04T01:00:00Z',
      incident:'미수집 원본 누락',lastError:'',recovery:'복구 확인 중'}]
  }}) : route.fulfill({status:503,body:'unavailable'}));
  await page.goto('hub');
  await page.getByRole('button',{name:'M01 / VISION'}).click();
  await expect(page.locator('tbody .hub-state')).toHaveText('실패');
  await expect(page.locator('dt').filter({hasText:'수집 결과'}).locator('+ dd')).toHaveText('정상');
  await expect(page.locator('dt').filter({hasText:'진행 중인 장애'}).locator('+ dd')).toHaveText('미수집 원본 누락');
  available = false;
  await page.getByRole('button',{name:'상태 새로고침'}).click();
  await expect(page.getByText(/DatasetHub와 연결할 수 없습니다/)).toBeVisible();
  await expect(page.getByRole('button',{name:'M01 / VISION'})).toHaveCount(0);
});
