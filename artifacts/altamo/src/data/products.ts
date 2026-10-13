import floralTeaSetPhoto from '@assets/IMG_3273_1787340776968.png';
import blueEggBoxPhoto from '@assets/IMG_3275_1787340776968.png';
import secondTeaSetPhoto from '@assets/IMG_3274_1787340776968.png';
import roseTeaSetPhoto from '@assets/IMG_3338_1787454601019.jpeg';
import blueRimTeaSetPhoto from '@assets/IMG_3337_1787454601019.jpeg';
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
  {
    id: '6',
    name: 'Чайная пара с цветочным орнаментом',
    brand: 'ALTAMO',
    category: 'Посуда',
    subcategory: 'Чайные пары',
    price: 0,
    material: 'Фарфор, позолота',
    color: 'Молочный, разноцветный',
    collection: 'Винтажная коллекция',
    country: 'Не указана',
    description: 'Изящная чайная пара с тонким цветочным орнаментом, золотой каймой и классической чашкой на ножке. Подойдёт для неспешных чаепитий и коллекции.',
    images: [roseTeaSetPhoto],
  },
  {
    id: '7',
    name: 'Чайная пара с синим контуром',
    brand: 'ALTAMO',
    category: 'Посуда',
    subcategory: 'Чайные пары',
    price: 0,
    material: 'Фарфор',
    color: 'Молочный, синий, оранжевый',
    collection: 'Винтажная коллекция',
    country: 'Не указана',
    description: 'Винтажная чайная пара с волнистым синим контуром и деликатным декором из полевых цветов. Лёгкий и выразительный предмет для сервировки.',
    images: [blueRimTeaSetPhoto],
  },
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