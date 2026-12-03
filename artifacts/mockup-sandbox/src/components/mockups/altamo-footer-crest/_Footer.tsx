import './_group.css';

// Actual footer markup from layout.tsx. Navigation is inert in this mockup.
export function Footer({ crest = false }: { crest?: boolean }) {
  return (
    <div className="altamo-footer-study" onClick={event => {
      if ((event.target as HTMLElement).closest('a')) event.preventDefault();
    }}>
      <footer className="bg-[#1a1a1a] text-[#F3EEE5] py-20">
        <div className="container mx-auto px-4 grid grid-cols-1 md:grid-cols-12 gap-12 lg:gap-8">
          <div className={`col-span-1 md:col-span-12 lg:col-span-5 flex flex-col items-start${crest ? ' footer-blue-brand' : ''}`}>
            {crest ? (
              <img src="/__mockup/images/altamo-crest/blue-crest.png" alt="Синий герб ALTAMO" className="footer-blue-crest" />
            ) : (
              <img src="/__mockup/images/altamo-crest/logo-white.webp" alt="ALTAMO" className="h-24 object-contain mb-8" style={{ mixBlendMode: 'screen' }} />
            )}
            <p className="text-[#F3EEE5]/60 max-w-sm leading-relaxed font-light text-sm">
              Коллекция винтажной посуды и декора. Мы находим редкие предметы с историей для вашего дома.
            </p>
          </div>
          <div className="col-span-1 md:col-span-4 lg:col-span-2">
            <h4 className="font-sans text-xs uppercase tracking-widest mb-8 text-[#F3EEE5]/50">Навигация</h4>
            <ul className="space-y-4 text-sm font-light">
              <li><a href="/catalog" className="hover:opacity-60 transition-opacity">Каталог</a></li>
              <li><a href="/events" className="hover:opacity-60 transition-opacity">Мероприятия</a></li>
              <li><a href="/gift-cards" className="hover:opacity-60 transition-opacity">Подарочные карты</a></li>
            </ul>
          </div>
          <div className="col-span-1 md:col-span-4 lg:col-span-2">
            <h4 className="font-sans text-xs uppercase tracking-widest mb-8 text-[#F3EEE5]/50">Информация</h4>
            <ul className="space-y-4 text-sm font-light">
              <li><a href="/about" className="hover:opacity-60 transition-opacity">О нас</a></li>
              <li><a href="/payment-delivery" className="hover:opacity-60 transition-opacity">Оплата и доставка</a></li>
              <li><a href="/contacts" className="hover:opacity-60 transition-opacity">Контакты</a></li>
              <li><a href="/login" className="hover:opacity-60 transition-opacity">Личный кабинет</a></li>
            </ul>
          </div>
          <div className="col-span-1 md:col-span-4 lg:col-span-3">
            <h4 className="font-sans text-xs uppercase tracking-widest mb-8 text-[#F3EEE5]/50">Рассылка</h4>
            <p className="text-sm font-light text-[#F3EEE5]/60 mb-4">
              Узнавайте первыми о новых редких поступлениях.
            </p>
            <div className="flex border-b border-[#F3EEE5]/20 pb-2">
              <input type="email" aria-label="Ваш Email" placeholder="Ваш Email" className="bg-transparent border-none outline-none w-full text-sm font-light placeholder:text-[#F3EEE5]/30 text-[#F3EEE5]" />
              <button type="button" title="Только макет — подписка не отправляется" className="uppercase tracking-widest text-[10px] font-medium hover:opacity-60 transition-opacity">Подписаться</button>
            </div>
          </div>
        </div>
        <div className="container mx-auto px-4 mt-20 pt-8 border-t border-[#F3EEE5]/10 text-center text-xs tracking-widest uppercase text-[#F3EEE5]/40">
          © {new Date().getFullYear()} ALTAMO Moscow. Все права защищены.
        </div>
      </footer>
    </div>
  );
}
