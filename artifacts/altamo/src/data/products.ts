import photoMain from '@assets/IMG_0037_1787232708569.jpeg';
import photoClose from '@assets/IMG_0045_1787232708569.jpeg';
import photoBack from '@assets/IMG_0050_1787232708569.jpeg';
import photoOverhead from '@assets/IMG_0066_1787232708569.jpeg';
import photoPair from '@assets/IMG_0081_1787232708569.jpeg';
import photoDetail from '@assets/IMG_0082_1787232708569.jpeg';
import trayPhoto from '@assets/IMG_3056_1787236663756.png';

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
    images: [photoMain, photoClose, photoBack, photoOverhead, photoPair, photoDetail],
  },
  {
    id: '2',
    name: 'Овальный поднос с зеркальной поверхностью',
    brand: 'ALTAMO',
    category: 'Декор',
    subcategory: 'Предметы сервировки',
    price: 0,
    material: 'Металл',
    color: 'Серебряный',
    collection: 'Винтажная коллекция',
    country: 'Не указана',
    description: 'Винтажный овальный поднос с рельефным бортиком и зеркальной поверхностью. Выразительный предмет для сервировки, декора или создания натюрмортов.',
    images: [trayPhoto],
  },
];

export default products;