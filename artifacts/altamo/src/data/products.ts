import floralTeaSetPhoto from '@assets/IMG_3273_1787340776968.png';
import blueEggBoxPhoto from '@assets/IMG_3275_1787340776968.png';
import secondTeaSetPhoto from '@assets/IMG_3274_1787340776968.png';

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
    id: '3',
    name: 'Чайная пара с цветочным декором',
    brand: 'ALTAMO',
    category: 'Посуда',
    subcategory: 'Чайные пары',
    price: 0,
    material: 'Фарфор, позолота',
    color: 'Молочный, разноцветный',
    collection: 'Винтажная коллекция',
    country: 'Не указана',
    description: 'Винтажная чайная пара с цветочным декором, рельефным краем и тонкой золотой каймой. Предмет с естественными следами времени для особенного чаепития или коллекции.',
    images: [floralTeaSetPhoto],
  },
  {
    id: '4',
    name: 'Синяя шкатулка-яйцо с портретами',
    brand: 'ALTAMO',
    category: 'Декор',
    subcategory: 'Шкатулки',
    price: 0,
    material: 'Эмалированный металл',
    color: 'Синий, золотой',
    collection: 'Винтажная коллекция',
    country: 'Не указана',
    description: 'Декоративная шкатулка в форме яйца с глубоким синим эмалевым покрытием, золотистым орнаментом и портретными медальонами.',
    images: [blueEggBoxPhoto],
  },
  {
    id: '5',
    name: 'Чайная пара с рельефным декором',
    brand: 'ALTAMO',
    category: 'Посуда',
    subcategory: 'Чайные пары',
    price: 0,
    material: 'Фарфор, позолота',
    color: 'Белый, разноцветный',
    collection: 'Винтажная коллекция',
    country: 'Не указана',
    description: 'Винтажная чайная пара с рельефным жемчужным краем, цветочным декором и тонкой золотой каймой. Изящный предмет для сервировки и коллекции.',
    images: [secondTeaSetPhoto],
  },
];

export default products;