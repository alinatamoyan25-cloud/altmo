import { Heart, ArrowUpRight } from "lucide-react";
import "./_group.css";

const product = {
  title: "Набор бокалов для шампанского",
  manufacturerAndSeries: "BOHEMIA CRYSTAL · FLAMINGO",
  price: "55 000 ₽",
};

function PurchaseActions({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`editorial-actions${compact ? " editorial-actions--compact" : ""}`}>
      <button type="button" className="editorial-add">
        <span>Добавить в корзину</span>
        <ArrowUpRight aria-hidden="true" className="editorial-arrow" />
      </button>
      <button
        type="button"
        aria-label="Добавить в избранное"
        className="editorial-heart"
      >
        <Heart aria-hidden="true" strokeWidth={1.35} />
      </button>
    </div>
  );
}

function WideHeader() {
  return (
    <div className="editorial-product editorial-product--wide">
      <div className="editorial-copy">
        <p className="editorial-kicker">BOHEMIA CRYSTAL <span>·</span> FLAMINGO</p>
        <h1>{product.title}</h1>
        <div className="editorial-stock">
          <span className="editorial-stock-mark" aria-hidden="true" />
          <span>В единственном экземпляре</span>
        </div>
      </div>
      <aside className="editorial-buy">
        <p className="editorial-price-label">Стоимость</p>
        <p className="editorial-price">{product.price}</p>
        <PurchaseActions />
      </aside>
    </div>
  );
}

function PhoneHeader() {
  return (
    <div className="editorial-product editorial-product--phone">
      <p className="editorial-kicker">BOHEMIA CRYSTAL <span>·</span> FLAMINGO</p>
      <h2>{product.title}</h2>
      <div className="editorial-phone-purchase">
        <div className="editorial-phone-price">
          <p className="editorial-price-label">Стоимость</p>
          <p className="editorial-price">{product.price}</p>
        </div>
        <div className="editorial-stock">
          <span className="editorial-stock-mark" aria-hidden="true" />
          <span>В единственном экземпляре</span>
        </div>
      </div>
      <PurchaseActions compact />
    </div>
  );
}

export function EditorialRail() {
  return (
    <main className="editorial-canvas">
      <style>{`
        .editorial-canvas {
          --e-paper: hsl(var(--background));
          --e-ink: hsl(var(--foreground));
          --e-muted: hsl(var(--muted-foreground));
          min-height: 700px;
          box-sizing: border-box;
          padding: 34px 30px 36px;
          color: var(--e-ink);
          background: var(--e-paper);
          font-family: var(--font-sans);
        }
        .editorial-canvas * { box-sizing: border-box; }
        .editorial-topline {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin: 0 0 38px;
          color: var(--e-muted);
          font-size: 9px;
          letter-spacing: .18em;
          line-height: 1;
          text-transform: uppercase;
        }
        .editorial-topline span:last-child { letter-spacing: .14em; }
        .editorial-demos {
          display: grid;
          grid-template-columns: minmax(0, 520px) minmax(0, 330px);
          gap: 28px;
          align-items: start;
        }
        .editorial-demo-label {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          margin: 0 0 19px;
          color: var(--e-muted);
          font-size: 9px;
          letter-spacing: .16em;
          text-transform: uppercase;
        }
        .editorial-demo-label strong {
          color: var(--e-ink);
          font-weight: 400;
          letter-spacing: .08em;
        }
        .editorial-product {
          width: 100%;
          background: hsl(var(--card));
          padding: 31px 28px 29px;
        }
        .editorial-product--wide {
          min-height: 320px;
          display: grid;
          grid-template-columns: minmax(0, 1fr) 172px;
          gap: 25px;
          align-items: start;
          padding: 37px 30px 32px;
        }
        .editorial-copy { min-width: 0; padding-top: 2px; }
        .editorial-kicker {
          margin: 0 0 24px;
          color: var(--e-muted);
          font-size: 9px;
          letter-spacing: .16em;
          line-height: 1.5;
          text-transform: uppercase;
        }
        .editorial-kicker span { padding: 0 4px; color: hsl(var(--accent)); }
        .editorial-product h1,
        .editorial-product h2 {
          margin: 0;
          max-width: 360px;
          font-family: var(--font-serif);
          font-weight: 400;
          letter-spacing: -.025em;
        }
        .editorial-product h1 {
          font-size: 43px;
          line-height: .98;
        }
        .editorial-buy {
          min-height: 245px;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          padding-left: 21px;
        }
        .editorial-price-label {
          margin: 4px 0 8px;
          color: var(--e-muted);
          font-size: 9px;
          letter-spacing: .15em;
          text-transform: uppercase;
        }
        .editorial-price {
          margin: 0;
          font-family: var(--font-serif);
          font-size: 29px;
          font-weight: 500;
          letter-spacing: -.025em;
          white-space: nowrap;
        }
        .editorial-stock {
          display: flex;
          align-items: center;
          gap: 9px;
          margin-top: 35px;
          color: var(--e-muted);
          font-size: 10px;
          letter-spacing: .045em;
          line-height: 1.45;
        }
        .editorial-stock-mark {
          display: inline-block;
          width: 5px;
          height: 5px;
          flex: 0 0 auto;
          border-radius: 50%;
          background: hsl(var(--accent));
        }
        .editorial-actions {
          display: flex;
          width: 100%;
          gap: 8px;
          margin-top: auto;
          padding-top: 27px;
        }
        .editorial-add {
          display: flex;
          height: 46px;
          flex: 1;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          border: 0;
          padding: 0 12px 0 14px;
          color: hsl(var(--primary-foreground));
          background: hsl(var(--primary));
          font-family: var(--font-sans);
          font-size: 9px;
          letter-spacing: .1em;
          text-align: left;
          text-transform: uppercase;
          cursor: pointer;
          transition: opacity 160ms ease, transform 160ms ease;
        }
        .editorial-add:hover { opacity: .84; }
        .editorial-add:active { transform: translateY(1px); }
        .editorial-arrow { width: 13px; height: 13px; flex: 0 0 auto; }
        .editorial-heart {
          display: grid;
          width: 46px;
          height: 46px;
          flex: 0 0 auto;
          place-items: center;
          border: 1px solid hsl(var(--border));
          color: var(--e-ink);
          background: transparent;
          cursor: pointer;
          transition: color 160ms ease, background 160ms ease;
        }
        .editorial-heart:hover {
          color: hsl(var(--accent));
          background: hsl(var(--accent) / .06);
        }
        .editorial-heart svg { width: 17px; height: 17px; }
        .editorial-product--phone {
          min-height: 400px;
          display: flex;
          flex-direction: column;
          padding: 31px 25px 25px;
        }
        .editorial-product--phone .editorial-kicker { margin-bottom: 22px; }
        .editorial-product h2 {
          max-width: 280px;
          font-size: 39px;
          line-height: 1.01;
        }
        .editorial-phone-purchase {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 15px;
          margin-top: 30px;
          padding-top: 21px;
        }
        .editorial-phone-price .editorial-price-label { margin-top: 0; }
        .editorial-phone-price .editorial-price { font-size: 30px; }
        .editorial-phone-purchase .editorial-stock { margin: 0; }
        .editorial-actions--compact { padding-top: 25px; }
        .editorial-actions--compact .editorial-add { height: 48px; }
        .editorial-actions--compact .editorial-heart { width: 48px; height: 48px; }
        @media (max-width: 800px) {
          .editorial-canvas { min-height: 100dvh; padding: 26px 20px 32px; }
          .editorial-topline { margin-bottom: 28px; }
          .editorial-demos { grid-template-columns: 1fr; gap: 25px; }
          .editorial-demo--wide { max-width: 520px; }
          .editorial-demo--phone { width: min(100%, 330px); }
        }
        @media (max-width: 440px) {
          .editorial-canvas { padding: 22px 16px; }
          .editorial-topline { font-size: 8px; }
          .editorial-product--wide { grid-template-columns: minmax(0, 1fr) 145px; gap: 13px; padding: 28px 20px; }
          .editorial-product--wide h1 { font-size: 35px; }
          .editorial-buy { padding-left: 13px; }
          .editorial-price { font-size: 25px; }
          .editorial-buy .editorial-add { font-size: 8px; }
        }
      `}</style>
      <header className="editorial-topline">
        <span>ALTAMO · Объекты с историей</span>
        <span>Предметная карточка / 01</span>
      </header>
      <div className="editorial-demos">
        <section className="editorial-demo editorial-demo--wide" aria-label="Широкий экран">
          <p className="editorial-demo-label"><span>Широкий экран</span><strong>520 px</strong></p>
          <WideHeader />
        </section>
        <section className="editorial-demo editorial-demo--phone" aria-label="Узкий экран">
          <p className="editorial-demo-label"><span>Узкий экран</span><strong>330 px</strong></p>
          <PhoneHeader />
        </section>
      </div>
    </main>
  );
}
