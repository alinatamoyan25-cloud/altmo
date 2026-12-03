import './_group.css';

// Extracted verbatim manifesto content/classes from the real About page.
// Animation wrappers omitted to keep the isolated reference visible.
export function Current() {
  return (
    <div className="altamo-about-extract min-h-screen">
      <section className="py-32 md:py-40 container mx-auto px-6 max-w-4xl">
        <span className="uppercase tracking-[0.35em] text-[10px] text-muted-foreground/60 font-light block mb-12">
          Манифест
        </span>
        <p className="font-serif text-3xl md:text-4xl lg:text-5xl leading-[1.25] text-foreground/90 mb-10">
          ALTAMO родился из убеждения, что предметы{' '}
          <span className="italic">помнят.</span>
        </p>
        <p className="font-light text-lg text-foreground/65 leading-relaxed max-w-2xl mb-8">
          Каждый фарфоровый сервиз хранит в себе голос застолья, которого уже нет.
          Каждый хрустальный бокал — отражение свечи, погасшей столетие назад.
          Мы убеждены: вещи, созданные с любовью и прожившие долгую жизнь,
          несут в себе особое достоинство — то, что нельзя воспроизвести на фабрике.
        </p>
        <p className="font-light text-lg text-foreground/65 leading-relaxed max-w-2xl">
          Мы собираем их. Изучаем их биографии. И передаём людям, которые умеют слушать.
        </p>
      </section>
    </div>
  );
}
