export type PageMeta = {
  path: string;
  title: string;
  description: string;
  image: string;
  noindex?: boolean;
  type?: 'website' | 'product';
};

export const defaultImage = '/og/default.jpg';
export const homeTitle = 'ALTAMO — магазин винтажной посуды и предметов интерьера';
export const homeDescription = 'ALTAMO — винтажная посуда, предметы сервировки и декор для дома.';

const page = (path: string, title: string, description: string, noindex = false): PageMeta => ({
  path, title, description, image: defaultImage, noindex,
});

export const staticPages: PageMeta[] = [
  page('/', homeTitle, homeDescription),
  page('/catalog', 'Каталог винтажной посуды и декора | ALTAMO', 'Каталог ALTAMO: винтажная посуда, предметы сервировки и декор для дома.'),
  page('/about', 'О нас — ALTAMO', 'О проекте ALTAMO: европейский винтаж для дома.'),
  page('/events', 'Мероприятия — ALTAMO', 'Мероприятия ALTAMO.'),
  page('/gift-cards', 'Подарочные карты — ALTAMO', 'Подарочные карты ALTAMO.'),
  page('/contacts', 'Контакты — ALTAMO', 'Как связаться с ALTAMO.'),
  page('/payment-delivery', 'Оплата и доставка — ALTAMO', 'Условия доставки, оплаты и возврата заказов ALTAMO.'),
  page('/offer', 'Публичная оферта — ALTAMO', 'Условия дистанционной розничной купли-продажи товаров ALTAMO.'),
  page('/returns', 'Возврат и обмен — ALTAMO', 'Информация ALTAMO о возврате товаров и порядке обращения.'),
  page('/contacts-requisites', 'Контакты и реквизиты — ALTAMO', 'Контактные данные и реквизиты продавца ALTAMO.'),
  ...['/cart', '/wishlist', '/login', '/owner/inventory', '/payment/success', '/payment/fail',
    '/privacy', '/personal-data-consent', '/photo-request-consent', '/fonts']
    .map(path => page(path, 'ALTAMO', homeDescription, true)),
];
