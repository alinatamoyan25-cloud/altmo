import img1 from '@assets/IMG_2835_1786645435715.jpeg';
import img2 from '@assets/IMG_2836_1786645435715.jpeg';
import img3 from '@assets/IMG_2837_1786645435715.jpeg';
import img4 from '@assets/IMG_2838_1786645435715.jpeg';
import img5 from '@assets/IMG_2839_1786645435715.jpeg';
import img6 from '@assets/IMG_2840_1786645435715.jpeg';
import img7 from '@assets/IMG_2841_1786645435715.jpeg';
import img8 from '@assets/IMG_2842_1786645435715.jpeg';

export const productImages: Record<string, string> = {
  '1': img1,
  '2': img2,
  '3': img3,
  '4': img4,
  '5': img5,
  '6': img6,
  '7': img7,
  '8': img8,
};

// Тёмный фон — инвертируем UI-цвета на карточке
export const darkBgProducts = new Set<string>(['1', '4', '5']);
export const noBgProducts   = new Set<string>();
