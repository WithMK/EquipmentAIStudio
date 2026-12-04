import { Images } from 'lucide-react';
import type { FeatureModule } from '../../shared/modules/definition';
export const productImagesModule:FeatureModule={id:'product-images',path:'product-images',title:'제품 이미지',subtitle:'제품 폴더 · CSI / Side · 실제 이미지',icon:Images,load:()=>import('./page')};
