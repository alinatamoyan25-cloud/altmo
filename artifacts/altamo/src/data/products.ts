import servingDishPhoto from '@assets/IMG_6781_1791921534905.jpeg';
import teaServicePhoto from '@assets/IMG_6277_1791921534905.jpeg';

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
    id: '8',
    name: 'Сервировочное блюдо с цветочным декором',
    brand: 'ALTAMO',
    category: 'Посуда',
    subcategory: 'Сервировочные блюда',
    price: 0,
    material: 'Фарфор, позолота',
    color: 'Молочный, разноцветный, золотой',
    collection: 'Винтажная коллекция',
    country: 'Не указана',
    description: 'Фарфоровое сервировочное блюдо с рельефным орнаментом, цветочными мотивами и тонкой золотой каймой.',
    images: [servingDishPhoto],
  },
  {
    id: '9',
    name: 'Чайный набор с цветочным декором',
    brand: 'ALTAMO',
    category: 'Посуда',
    subcategory: 'Чайные сервизы',
    price: 0,
    material: 'Фарфор, позолота',
    color: 'Молочный, разноцветный, золотой',
    collection: 'Винтажная коллекция',
    country: 'Не указана',
    description: 'Винтажный чайный набор из фарфора с цветочным декором, рельефной поверхностью и золотой отделкой.',
    images: [teaServicePhoto],
  },
];

export default products;