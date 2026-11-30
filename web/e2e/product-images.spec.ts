import { test, expect } from '@playwright/test';
test('product folders, CSI/Side thumbnails, viewer and empty category',async({page})=>{
 const image='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="#38755b"/></svg>');
 await page.route('**/api/product-images/products',route=>route.fulfill({json:{root:'D:/test/Data/Image',products:[{name:'10B224',kinds:['CSI','Side']},{name:'OnlySide',kinds:['Side']}]}}));
 await page.route('**/api/product-images/files?*',route=>{const kind=new URL(route.request().url()).searchParams.get('kind');return route.fulfill({json:{items:kind==='CSI'?[{id:'a',name:'csi001.tif',thumbnailUrl:image,previewUrl:image},{id:'b',name:'csi002.tif',thumbnailUrl:image,previewUrl:image}]:[],total:kind==='CSI'?2:0,page:1,pageSize:48}});});
 await page.goto('product-images');await expect(page.getByRole('heading',{name:'제품 이미지',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'이미지 열기 csi001.tif',exact:true}).click();const viewer=page.getByRole('dialog',{name:'이미지 확대'});await expect(viewer).toBeVisible();
 await viewer.getByRole('button',{name:'확대',exact:true}).click();await expect(viewer.locator('output')).toHaveText('125%');
 await viewer.getByRole('button',{name:'다음',exact:true}).click();await expect(viewer.getByRole('img')).toHaveAttribute('alt','csi002.tif');
 await page.keyboard.press('Escape');await expect(viewer).toHaveCount(0);
 await page.getByRole('button',{name:'Side',exact:true}).click();await expect(page.getByText(/이 폴더에 지원하는 이미지가 없습니다/)).toBeVisible();
 await page.getByLabel('제품명 검색').fill('Only');await page.getByRole('button',{name:'OnlySide Side',exact:true}).click();await expect(page.getByRole('button',{name:'CSI',exact:true})).toBeDisabled();
 await page.reload();await expect(page.getByRole('heading',{name:'OnlySide',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
