import { useState } from "react";
import { Heart } from "lucide-react";
import "./_group.css";

const product = {
  title: "Набор бокалов для шампанского",
  manufacturerAndSeries: "BOHEMIA CRYSTAL · FLAMINGO",
  price: "55 000 ₽",
};

function CatalogueLabel({ compact = false }: { compact?: boolean }) {
  const [saved, setSaved] = useState(false);
  return (
    <article
      className={`flex min-h-[430px] flex-col bg-background px-7 py-8 text-foreground ${
        compact ? "w-[330px] px-6 py-7" : "w-[520px] px-9 py-10"
      }`}
    >
      <header className="mb-auto">
        <p className="font-sans text-[0.62rem] uppercase tracking-[0.2em] text-muted-foreground">
          {product.manufacturerAndSeries}
        </p>
        <h1
          className={`mt-8 max-w-[420px] font-serif font-normal leading-[0.96] tracking-[-0.035em] ${
            compact ? "text-[2.65rem]" : "text-[3.6rem]"
          }`}
        >
          {product.title}
        </h1>
      </header>

      <section className="mt-14" aria-label="Покупка">
        <div className="mb-5 flex items-end justify-between gap-4">
          <p className="font-serif text-[2rem] leading-none">{product.price}</p>
          <p className="pb-1 text-right font-sans text-[0.62rem] font-light tracking-[0.04em] text-muted-foreground">
            В единственном экземпляре
          </p>
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            className="min-h-14 flex-1 bg-primary px-4 font-sans text-[0.65rem] uppercase tracking-[0.18em] text-primary-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            Добавить в корзину
          </button>
          <button
            type="button"
            aria-label={saved ? "Убрать из избранного" : "Добавить в избранное"}
            aria-pressed={saved}
            onClick={() => setSaved((value) => !value)}
            className={`flex h-14 w-14 shrink-0 items-center justify-center border transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
              saved
                ? "border-accent text-accent"
                : "border-border text-foreground hover:border-accent hover:text-accent"
            }`}
          >
            <Heart className="h-5 w-5" strokeWidth={1.35} fill={saved ? "currentColor" : "none"} />
          </button>
        </div>
      </section>
    </article>
  );
}

export function ProvenanceLed() {
  return (
    <main className="min-h-[700px] bg-background px-6 py-8 text-foreground">
      <div className="mx-auto max-w-[900px]">
        <div className="mb-8 flex items-center justify-between text-[0.61rem] uppercase tracking-[0.17em] text-muted-foreground">
          <span>Композиция с акцентом на происхождение</span>
          <span>ALTAMO · GL-003</span>
        </div>
        <div className="flex flex-wrap items-start justify-center gap-x-8 gap-y-10">
          <section>
            <p className="mb-3 font-sans text-[0.58rem] uppercase tracking-[0.17em] text-muted-foreground">
              Широкий экран · 520 px
            </p>
            <CatalogueLabel />
          </section>
          <section>
            <p className="mb-3 font-sans text-[0.58rem] uppercase tracking-[0.17em] text-muted-foreground">
              Узкий экран · 330 px
            </p>
            <CatalogueLabel compact />
          </section>
        </div>
      </div>
    </main>
  );
}
