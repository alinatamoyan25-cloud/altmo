import React, { useState } from 'react';
import { Layout } from '@/components/layout';
import { Button } from '@/components/ui/button';

const denominations = [10000, 25000, 50000, 100000];
const giftCardSalesPaused = true; // Temporary pause. See docs/gift-cards-temporary-pause.md.

export default function GiftCards() {
  const [selected, setSelected] = useState(denominations[1]);

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(price);
  };

  return (
    <Layout>
      <div className="container mx-auto px-4 py-12 max-w-5xl">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-16 items-center">
          <div className="aspect-[4/3] bg-secondary p-8 flex items-center justify-center border border-border/50">
             <div className="w-full max-w-sm night-gift-card aspect-[1.6/1] bg-primary relative p-6 flex flex-col justify-between text-primary-foreground shadow-2xl shadow-primary/20">
                <div className="font-serif text-2xl tracking-widest">ALTAMO</div>
                <div className="flex justify-between items-end">
                  <div className="text-sm uppercase tracking-widest opacity-80">Gift Card</div>
                   {!giftCardSalesPaused && (
                     <div className="font-medium text-xl">{formatPrice(selected)}</div>
                   )}
                </div>
             </div>
          </div>

          <div>
            <h1 className="font-serif text-4xl mb-6">Подарочная карта ALTAMO</h1>
            <div className="text-foreground/80 font-light leading-relaxed mb-10 space-y-4">
              <p>Подарить возможность выбора — особое проявление внимания.</p>
              <p>
                Совсем скоро вы сможете преподнести подарочную карту ALTAMO, предоставив её обладателю возможность самостоятельно выбрать предмет с историей.
              </p>
              <p>Скоро в продаже.</p>
            </div>

            {!giftCardSalesPaused && (
              <>
                <div className="mb-8">
                  <span className="text-xs uppercase tracking-widest text-muted-foreground mb-4 block">Номинал</span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {denominations.map(val => (
                      <Button
                        key={val}
                        variant={selected === val ? 'default' : 'outline'}
                        onClick={() => setSelected(val)}
                        className={`rounded-none h-14 font-medium ${selected === val ? 'bg-primary text-primary-foreground' : 'border-border'}`}
                      >
                        {formatPrice(val)}
                      </Button>
                    ))}
                  </div>
                </div>

                <Button className="w-full bg-primary text-primary-foreground hover:bg-primary/90 rounded-none uppercase tracking-widest text-xs h-14">
                  В корзину — {formatPrice(selected)}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
