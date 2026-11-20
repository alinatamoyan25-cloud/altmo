import darkFloralTeaSetPhoto from '@assets/IMG_9057_1795204633081.jpeg';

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
    id: '10',
    name: 'Чайная пара с чёрным орнаментом',
    brand: 'ALTAMO',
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
];

export default products;