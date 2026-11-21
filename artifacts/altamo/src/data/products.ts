import darkFloralTeaSetPhoto from '@assets/IMG_9057_1795204633081_3x4.jpeg';
import darkFloralTeaPotPhoto from '@assets/IMG_9102_1795205280000_3x4.jpeg';
import ovalPlatterPhoto from '@assets/IMG_9110_1795211865843.jpeg';
import sugarBowlPhoto from '@assets/IMG_9105_1795211865843.jpeg';
import platePhoto from '@assets/IMG_9138_1795211865843.jpeg';
import jugPhoto from '@assets/IMG_9141_1795211865843.jpeg';
import rectangularDishPhoto from '@assets/IMG_9111_1795211865843.jpeg';
import roundDishPhoto from '@assets/IMG_9136_1795211865843.jpeg';
import eggCupPhoto from '@assets/IMG_9143_1795211865843.jpeg';

export type Product = {
  id: string;
  name: string;
  brand: string;
  volume?: string;
  dimensions?: string;
  category: string;
  subcategory: string;
  price: number | null;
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
    brand: 'VILLEROY & BOCH',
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
    name: 'Чайник · Burgenland',
    brand: 'VILLEROY & BOCH',
    volume: '1.1 л',
    category: 'Посуда',
    subcategory: 'Чайники',
    price: 0,
    material: 'Фарфор',
    color: 'Молочный, чёрный',
    collection: 'Винтажная коллекция',
    country: 'Не указана',
    description: 'Винтажный фарфоровый чайник с декором Burgenland.',
    images: [darkFloralTeaPotPhoto],
  },
  {
    id: '12',
    name: 'Рулетница · Burgenland',
    brand: 'VILLEROY & BOCH',
    dimensions: '35 см',
    category: 'Посуда',
    subcategory: 'Рулетницы',
    price: 4700,
    material: 'Фарфор',
    color: 'Молочный, чёрный',
    collection: 'Burgenland',
    country: 'Не указана',
    description: 'Винтажная фарфоровая рулетница с декором Burgenland.',
    images: [ovalPlatterPhoto],
  },
  {
    id: '13',
    name: 'Сахарница · Burgenland',
    brand: 'VILLEROY & BOCH',
    volume: '230 мл',
    category: 'Посуда',
    subcategory: 'Сахарницы',
    price: 4900,
    material: 'Фарфор',
    color: 'Молочный, чёрный',
    collection: 'Burgenland',
    country: 'Не указана',
    description: 'Винтажная фарфоровая сахарница с крышкой и декором Burgenland.',
    images: [sugarBowlPhoto],
  },
  {
    id: '14',
    name: 'Блюдо для масла · Burgenland',
    brand: 'VILLEROY & BOCH',
    dimensions: '16 см',
    category: 'Посуда',
    subcategory: 'Тарелки',
    price: 4500,
    material: 'Фарфор',
    color: 'Молочный, чёрный',
    collection: 'Burgenland',
    country: 'Не указана',
    description: 'Винтажная фарфоровая тарелка с декором Burgenland.',
    images: [platePhoto],
  },
  {
    id: '15',
    name: 'Молочник · Burgenland',
    brand: 'VILLEROY & BOCH',
    volume: '400 мл',
    category: 'Посуда',
    subcategory: 'Кувшины',
    price: 4300,
    material: 'Фарфор',
    color: 'Молочный, чёрный',
    collection: 'Burgenland',
    country: 'Не указана',
    description: 'Винтажный фарфоровый кувшин с декором Burgenland.',
    images: [jugPhoto],
  },
  {
    id: '16',
    name: 'Блюдо · Burgenland',
    brand: 'VILLEROY & BOCH',
    dimensions: '28 см',
    category: 'Посуда',
    subcategory: 'Блюда',
    price: 4800,
    material: 'Фарфор',
    color: 'Молочный, чёрный',
    collection: 'Burgenland',
    country: 'Не указана',
    description: 'Винтажное прямоугольное фарфоровое блюдо с декором Burgenland.',
    images: [rectangularDishPhoto],
  },
  {
    id: '17',
    name: 'Тарелка · Burgenland',
    brand: 'VILLEROY & BOCH',
    dimensions: '19 см',
    category: 'Посуда',
    subcategory: 'Блюда',
    price: 4400,
    material: 'Фарфор',
    color: 'Молочный, чёрный',
    collection: 'Burgenland',
    country: 'Не указана',
    description: 'Винтажное круглое фарфоровое блюдо с декором Burgenland.',
    images: [roundDishPhoto],
  },
  {
    id: '18',
    name: 'Пашотница · Burgenland',
    brand: 'VILLEROY & BOCH',
    dimensions: '5 см',
    category: 'Посуда',
    subcategory: 'Подставки для яиц',
    price: 4000,
    material: 'Фарфор',
    color: 'Молочный, чёрный',
    collection: 'Burgenland',
    country: 'Не указана',
    description: 'Винтажная фарфоровая подставка для яйца на ножке с декором Burgenland.',
    images: [eggCupPhoto],
  },
];

export default products;