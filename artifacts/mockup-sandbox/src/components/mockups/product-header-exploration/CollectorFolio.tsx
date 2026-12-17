import { useState } from "react";
import { Heart } from "lucide-react";
import "./_group.css";

const product = {
  title: "Набор бокалов для шампанского",
  manufacturerAndSeries: "BOHEMIA CRYSTAL · FLAMINGO",
  price: "55 000 ₽",
};

function FolioHeader({ compact = false }: { compact?: boolean }) {
  const [isFavorite, setIsFavorite] = useState(false);
  const [isAdded, setIsAdded] = useState(false);

  return (
    <article
      className={`w-full bg-background text-foreground ${
        compact ? "max-w-[330px] px-5 py-7" : "max-w-[520px] px-7 py-8"
      }`}
    >
      <div
        className={
          compact
            ? "flex flex-col gap-7"
            : "grid grid-cols-[minmax(0,1fr)_150px] items-start gap-x-5 gap-y-9"
        }
      >
        <h1
          className={`font-serif font-light leading-[0.92] tracking-[-0.035em] ${
            compact ? "max-w-[270px] text-[2.65rem]" : "text-[3.25rem]"
          }`}
        >
          {product.title}
        </h1>

        <p
          className={`font-sans text-[0.62rem] uppercase leading-[1.7] tracking-[0.18em] text-muted-foreground ${
            compact
              ? "max-w-[220px] pl-4"
              : "mt-3 max-w-[130px] pl-4"
          }`}
        >
          {product.manufacturerAndSeries}
        </p>

        <div
          className={`flex items-end justify-between gap-5 ${
            compact ? "mt-1 flex-col items-start gap-6" : "col-span-2 mt-1"
          }`}
        >
          <div className="shrink-0">
            <p className="font-serif text-[2rem] leading-none tracking-[-0.02em]">
              {product.price}
            </p>
            <p className="mt-3 font-sans text-[0.68rem] font-light tracking-[0.07em] text-muted-foreground">
              В единственном экземпляре
            </p>
          </div>

          <div className={`flex w-full gap-3 ${compact ? "" : "max-w-[265px]"}`}>
            <button
              type="button"
              aria-pressed={isAdded}
              onClick={() => setIsAdded((added) => !added)}
              className="min-h-[54px] flex-1 bg-primary px-4 font-sans text-[0.62rem] uppercase tracking-[0.16em] text-primary-foreground transition-opacity hover:opacity-80 focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-accent"
            >
              Добавить в корзину
            </button>
            <button
              type="button"
              aria-label={
                isFavorite ? "Удалить из избранного" : "Добавить в избранное"
              }
              aria-pressed={isFavorite}
              onClick={() => setIsFavorite((favorite) => !favorite)}
              className={`flex h-[54px] w-[54px] shrink-0 items-center justify-center border border-border transition-colors hover:bg-muted focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-accent ${
                isFavorite ? "text-accent" : "text-foreground"
              }`}
            >
              <Heart
                className="h-[19px] w-[19px]"
                strokeWidth={1.35}
                fill={isFavorite ? "currentColor" : "none"}
              />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

export function CollectorFolio() {
  return (
    <main className="min-h-[700px] bg-background px-6 py-7 text-foreground">
      <div className="mx-auto grid max-w-[900px] grid-cols-[minmax(0,520px)_330px] items-start justify-center gap-7 max-[760px]:grid-cols-1 max-[760px]:justify-items-center">
        <section className="w-full max-w-[520px]">
          <p className="mb-4 pl-7 font-sans text-[0.58rem] uppercase tracking-[0.18em] text-muted-foreground">
            Широкий экран
          </p>
          <FolioHeader />
        </section>
        <section className="w-full max-w-[330px]">
          <p className="mb-4 pl-5 font-sans text-[0.58rem] uppercase tracking-[0.18em] text-muted-foreground">
            Узкий экран
          </p>
          <FolioHeader compact />
        </section>
      </div>
    </main>
  );
}
