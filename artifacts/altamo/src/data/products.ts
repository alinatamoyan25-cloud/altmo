import photoMain from '@assets/IMG_0045_1787231367895.jpeg';
import photoOverhead from '@assets/IMG_0066_1787231367895.jpeg';
import photoDetail from '@assets/IMG_0082_1787231367895.jpeg';
import photoPair from '@assets/IMG_0081_1787231367895.jpeg';
import photoBack from '@assets/IMG_0050_1787231367895.jpeg';

export type Product = {
  id: string;
  name: string;
  brand: string;
  category: string;
  subcategory: string;
  price: number;
  material: string;
  color: string;
  collection: string;
  country: string;
  description: string;
  images: string[];
};

const products: Product[] = [
  {
    id: '1',
    name: 'Чайная пара «Цветочный сад»',
    brand: 'ALTAMO',
    category: 'Посуда',
    subcategory: 'Чайные пары',
    price: 0,
    material: 'Фарфор, позолота',
    color: 'Молочный, разноцветный',
    collection: 'Винтажная коллекция',
    country: 'Не указана',
    description: 'Винтажная чайная пара с цветочным декором, рельефным краем и тонкой золотой каймой. Комплект сохранён с естественными следами времени и подойдёт для особенного чаепития или коллекции.',
    images: [photoMain, photoOverhead, photoDetail, photoPair, photoBack],
  },
];

export default products;