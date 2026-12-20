import { Link } from "wouter";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";

type PaymentResultProps = { failed?: boolean };

export default function PaymentResult({ failed = false }: PaymentResultProps) {
  const heading = failed ? "Статус оплаты не подтверждён" : "Проверяем оплату";
  const message = failed
    ? "Возврат с платёжной страницы сам по себе не подтверждает ни отказ, ни списание. Пожалуйста, не оплачивайте заказ повторно до проверки статуса — при необходимости свяжитесь с ALTAMO."
    : "Мы проверяем подтверждение оплаты от платёжной системы. Пожалуйста, не повторяйте платёж, пока статус не обновится.";

  return (
    <Layout>
      <main className="container mx-auto max-w-2xl px-4 py-24 text-center md:py-32" data-testid="page-payment-result">
        <p className="mb-4 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">ALTAMO · Оплата</p>
        <h1 className="mb-6 font-serif text-4xl leading-tight md:text-5xl">{heading}</h1>
        <p className="mx-auto mb-10 max-w-xl text-sm leading-relaxed text-muted-foreground">{message}</p>
        <div className="flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/contacts">
            <Button className="h-12 rounded-none bg-primary px-8 text-xs uppercase tracking-widest text-primary-foreground">
              Связаться с ALTAMO
            </Button>
          </Link>
          <Link href="/catalog">
            <Button variant="outline" className="h-12 rounded-none px-8 text-xs uppercase tracking-widest">
              В каталог
            </Button>
          </Link>
        </div>
      </main>
    </Layout>
  );
}
