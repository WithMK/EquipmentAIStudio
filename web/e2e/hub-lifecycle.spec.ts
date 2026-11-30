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
