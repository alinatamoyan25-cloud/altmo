import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Layout } from "@/components/layout";
import { LegalContent } from "@/lib/legal-markdown";
import { paymentDeliveryTabs } from "@/data/payment-delivery-tabs";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function PaymentDelivery() {
  const [activeTab, setActiveTab] = useState(() => {
    const requestedTab = new URLSearchParams(window.location.search).get("tab");
    return requestedTab === "delivery" || requestedTab === "payment" || requestedTab === "returns"
      ? requestedTab
      : "delivery";
  });

  useEffect(() => {
    document.title = "Оплата и доставка — ALTAMO";
    let metaDescription = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!metaDescription) {
      metaDescription = document.createElement("meta");
      metaDescription.name = "description";
      document.head.append(metaDescription);
    }
    metaDescription.content = "Условия доставки, оплаты и возврата заказов ALTAMO.";
    const selectDeliveryTab = () => setActiveTab("delivery");
    window.addEventListener("altamo:select-delivery-tab", selectDeliveryTab);
    return () => window.removeEventListener("altamo:select-delivery-tab", selectDeliveryTab);
  }, []);

  return (
    <Layout>
      <article className="container mx-auto max-w-4xl px-4 py-12 md:py-20" data-testid="page-payment-delivery">
        <header className="mb-10 border-b border-border pb-8 md:mb-14 md:pb-10">
          <p className="mb-4 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">ALTAMO · Документы</p>
          <h1 className="font-serif text-4xl leading-tight md:text-5xl">Оплата и доставка</h1>
        </header>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="mb-8 h-auto w-full justify-start rounded-none border-b border-border bg-transparent p-0">
            <TabsTrigger value="delivery" className="mr-8 rounded-none bg-transparent px-0 pb-4 pt-0 text-xs font-normal uppercase tracking-widest text-muted-foreground shadow-none data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none">
              Доставка
            </TabsTrigger>
            <TabsTrigger value="payment" className="mr-8 rounded-none bg-transparent px-0 pb-4 pt-0 text-xs font-normal uppercase tracking-widest text-muted-foreground shadow-none data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none">
              Оплата
            </TabsTrigger>
            <TabsTrigger value="returns" className="rounded-none bg-transparent px-0 pb-4 pt-0 text-xs font-normal uppercase tracking-widest text-muted-foreground shadow-none data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none">
              Возврат
            </TabsTrigger>
          </TabsList>

          <TabsContent value="delivery" className="mt-0">
            <LegalContent blocks={paymentDeliveryTabs.delivery} sectionDividers />
          </TabsContent>
          <TabsContent value="payment" className="mt-0">
            <LegalContent blocks={paymentDeliveryTabs.payment} />
          </TabsContent>
          <TabsContent value="returns" className="mt-0">
            <LegalContent blocks={paymentDeliveryTabs.returns} />
          </TabsContent>
        </Tabs>

        <p className="mt-10 border-t border-border pt-6 text-sm text-muted-foreground">
          <Link href="/returns" className="underline underline-offset-4 hover:text-foreground">Условия возврата и обмена</Link>
        </p>
        <nav aria-label="Юридические документы" className="mt-8 flex flex-wrap gap-x-6 gap-y-3 border-t border-border pt-6 text-xs text-muted-foreground">
          <Link href="/offer" className="underline underline-offset-4 hover:text-foreground">Публичная оферта</Link>
          <Link href="/returns" className="underline underline-offset-4 hover:text-foreground">Возврат и обмен</Link>
          <Link href="/contacts" className="underline underline-offset-4 hover:text-foreground">Контакты и реквизиты</Link>
          {import.meta.env.DEV && (
            <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">Проект политики персональных данных</Link>
          )}
        </nav>
      </article>
    </Layout>
  );
}
