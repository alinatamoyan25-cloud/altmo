import darkFloralTeaSetPhoto from '@assets/IMG_9057_1795204633081_3x4.jpeg';
import darkFloralTeaPotPhoto from '@assets/IMG_9102_1795205280000_3x4.jpeg';

export type Product = {
  id: string;
  name: string;
  brand: string;
  volume?: string;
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
    id: '10',
    name: 'Чайная пара · Burgenland',
    brand: 'Villeroy & Boch',
    volume: '250 мл',
    category: 'Посуда',
    subcategory: 'Чайные пары',
    price: 0,
    material: 'Фарфор',
    color: 'Молочный, чёрный',
    collection: 'Винтажная коллекция',
    country: 'Не указана',
    description: 'Винтажная фарфоровая чайная пара с контрастным чёрным цветочным орнаментом и пейзажным медальоном.',
    images: [darkFloralTeaSetPhoto],
  },
  {
    id: '11',
    name: 'Чайник с чёрным орнаментом',
    brand: 'ALTAMO',
    category: 'Посуда',
    subcategory: 'Чайники',
    price: 0,
    material: 'Фарфор',
    color: 'Молочный, чёрный',
    collection: 'Винтажная коллекция',
    country: 'Не указана',
    description: 'Винтажный фарфоровый чайник с контрастным чёрным цветочным орнаментом и пейзажным декором.',
    images: [darkFloralTeaPotPhoto],
  },
];

export default products;