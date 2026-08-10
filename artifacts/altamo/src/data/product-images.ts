import img_4b981 from '@assets/4b981288a3538c2b778516b210d4117c70ff680f_1783679793164.webp';
import img_60474 from '@assets/60474dc4c92fe280abcfb7069a03e2c2fbf109fa_1783679793165.webp';
import img_b1e49 from '@assets/b1e4948aa9a2850cf7cc86852a174a865882b8b8_1783679793165.webp';
import img_2aaf7 from '@assets/2aaf7eb1d49332e10c87a69857b1a41abc4637c4_1783679793164.webp';
import img_893f0 from '@assets/893f0b525654b2dd478b80bfac39d3b5c272e095_1783679793165.webp';
import img_8c27f from '@assets/8c27f3e260a41a3a3362919afe04c61d1e3be61a_1783679793164.webp';
import img_c2145 from '@assets/c2145956eaceb42c17ef9ef93c9c356c89ccd3cc_1783679793166.webp';
import img_0b3ca from '@assets/0b3ca39d60cac12b1062491e19a21497bbea794d_1783679793163.webp';
import img_7adea from '@assets/7adead752b0c6e15c55e21a2b62200b527e06a60_1783679793164.webp';
import img_1572e from '@assets/1572e47c56890da1c05318fecfff17703f691e6b_1783679793165.webp';
import img_542f8 from '@assets/542f8d5773695d21e0e285968025034e41edd21e_1783679793165.webp';
import img_c450b from '@assets/c450b7fc0359456efbc7c62bc671cb759686c134_1783679793166.webp';
import img_8c714 from '@assets/8c71473387efa64f81407be5adda47e845d933e0_1783679793164.webp';
import img_ede56 from '@assets/ede569ecabba6caf47e3f878acb6e21d83f392fd_1783679793166.webp';
import img_4256 from '@assets/4256877d5937407d04d2a0b4a1c1c68dcdfc488e_1783679793165.webp';
import img_52a24 from '@assets/52a243dcc7a329769fe523baaf7b2dd0da7ca86f_1783679793164.webp';
import img_1970 from '@assets/197098aeb793ac905cce6d28a96494917d54816f_1783679793165.webp';
import img_bb246 from '@assets/bb246febba3eef9cb8964a9d2fc8f6bb110fbd15_1783679793165.webp';
import img_vase_gold_ribbed from '@assets/IMG_6820_1786392758673.jpg';
import img_vase_birds_flowers from '@assets/49c5e7ccf7fb49e9a1bd49ae8f67a71b_img_1K_1786392758673.jpg';

export const productImages: Record<string, string> = {
  '1':  img_4b981, // Сервиз Императорский — teacup black bg
  '2':  img_60474, // Графин — blue/white vase black bg
  '3':  img_b1e49, // Подсвечники — cream vase with eyes
  '4':  img_2aaf7, // Чайник — teacup transparent bg
  '5':  img_893f0, // Ваза — blue/white vase transparent
  '6':  img_8c27f, // Декоративное блюдо — plates collection
  '7':  img_c2145, // Бокалы — cream vase transparent
  '8':  img_0b3ca, // Антикварная супница — cutlery set
  '9':  img_7adea, // Икорница — gold fork
  '10': img_1572e, // Тарелки — gold spoon
  '11': img_542f8, // Люстра — gold key horizontal
  '12': img_4b981, // Парные вазы — teacup (second use)
  '13': img_c450b, // Специи — silver knife
  '14': img_8c714, // Статуэтка — ornate key transparent
  '15': img_ede56, // Кофейный сервиз — gold key with pearl
  '16': img_4256,  // Серебряный поднос — key + brooch
  '17': img_bb246, // Часы — keyhole brooch on velvet
  '18': img_60474, // Фруктовница — blue vase (second use)
  '19': img_0b3ca, // Набор серебра — cutlery (second use)
  '20': img_52a24, // Зеркало — keyhole transparent
  '21': img_1970,  // Шкатулка — heraldic crest
  '22': img_2aaf7, // Кувшин — teacup (second use)
  '23': img_893f0, // Бульонница — blue vase transparent (second use)
  '24': img_8c27f, // Подставка — plates (second use)
  '25': img_vase_gold_ribbed,
  '26': img_vase_birds_flowers,
};

// Images that were photographed on black backgrounds
export const darkBgProducts = new Set(['1', '2', '3', '4', '6', '8', '11', '14', '15', '16', '18', '19', '20', '22', '24']);

// Images with transparent/no background — excluded from catalog grid
export const noBgProducts = new Set(['5', '7', '9', '10', '13', '17', '21', '23']);
