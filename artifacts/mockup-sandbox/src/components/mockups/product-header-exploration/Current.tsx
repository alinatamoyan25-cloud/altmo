import { Heart } from "lucide-react";
import "./_group.css";

const product = {
  title: "Набор бокалов для шампанского",
  manufacturerAndSeries: "BOHEMIA CRYSTAL · FLAMINGO",
  price: "55 000 ₽",
};

function CurrentHeader({ compact = false }: { compact?: boolean }) {
  return (
    <div className="bg-background p-6 text-foreground">
      <div className={compact ? "max-w-[330px]" : "max-w-[520px]"}>
        <h1 className="mb-3 font-serif text-3xl leading-tight md:text-5xl">
          {product.title}
        </h1>
        <span className="mb-3 block text-[0.68rem] uppercase tracking-[0.1em] text-muted-foreground">
          {product.manufacturerAndSeries}
        </span>
        <div className="mb-4 text-left text-2xl font-medium md:mb-8">
          {product.price}
        </div>
        <p className="mb-2 text-[0.68rem] font-light leading-tight tracking-[0.08em] text-muted-foreground">
          В единственном экземпляре
        </p>
        <div className="flex gap-4">
          <button
            type="button"
            className="h-14 flex-1 bg-primary px-4 text-[0.65rem] uppercase tracking-[0.18em] text-primary-foreground"
          >
            Добавить в корзину
          </button>
          <button
            type="button"
            aria-label="Добавить в избранное"
            className="flex h-14 w-14 items-center justify-center border border-border"
          >
            <Heart className="h-5 w-5" strokeWidth={1.4} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function Current() {
  return (
    <main className="min-h-screen bg-background p-6 text-foreground">
      <div className="mb-4 flex items-center justify-between border-b border-border/70 pb-3 text-[0.62rem] uppercase tracking-[0.16em] text-muted-foreground">
        <span>Текущая композиция</span>
        <span>ALTAMO · GL-003</span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_330px] items-start gap-5">
        <section>
          <p className="mb-2 text-[0.58rem] uppercase tracking-[0.16em] text-muted-foreground">
            Широкий экран
          </p>
          <CurrentHeader />
        </section>
        <section>
          <p className="mb-2 text-[0.58rem] uppercase tracking-[0.16em] text-muted-foreground">
            Узкий экран
          </p>
          <CurrentHeader compact />
        </section>
      </div>
    </main>
  );
}
