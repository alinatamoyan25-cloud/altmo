import './_group.css';
import './_blue-crest.css';

// Isolated placement study: the supplied blue crest beside the extracted About manifesto.
export function BlueCrest() {
  return (
    <main className="altamo-about-extract altamo-about-blue-crest min-h-screen">
      <header className="altamo-crest-header" aria-label="ALTAMO">
        <img
          className="altamo-crest-wordmark"
          src="/__mockup/images/altamo-crest/logo-black.webp"
          alt="ALTAMO"
        />
      </header>

      <section className="altamo-about-blue-section py-32 md:py-40 container mx-auto px-6 max-w-4xl">
        <figure className="altamo-blue-crest-figure">
          <img
            className="altamo-blue-crest-image"
            src="/__mockup/images/altamo-crest/blue-crest.png"
            alt="Синий герб ALTAMO с драпировкой"
          />
        </figure>

        <div className="altamo-about-manifesto">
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
        </div>
      </section>
    </main>
  );
}

export default BlueCrest;
