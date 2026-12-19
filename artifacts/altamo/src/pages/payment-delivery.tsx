import { useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { Layout } from "@/components/layout";
import { LegalContent } from "@/lib/legal-markdown";
import { paymentDeliveryTabs } from "@/data/payment-delivery-tabs";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const paymentDeliveryTabStorageKey = "altamo-payment-delivery-tab";

export default function PaymentDelivery() {
  const [activeTab, setActiveTab] = useState(() => {
    const requestedTab = new URLSearchParams(window.location.search).get("tab");
    if (requestedTab === "delivery" || requestedTab === "payment" || requestedTab === "returns") {
      return requestedTab;
    }
    try {
      const savedTab = window.sessionStorage.getItem(paymentDeliveryTabStorageKey);
      if (savedTab === "delivery" || savedTab === "payment" || savedTab === "returns") {
        return savedTab;
      }
    } catch {
      // Ignore storage errors.
    }
    return "delivery";
  });

  const handleTabChange = (nextTab: string) => {
    setActiveTab(nextTab);
    try {
      window.sessionStorage.setItem(paymentDeliveryTabStorageKey, nextTab);
    } catch {
      // Ignore storage errors.
    }
  };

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
        {import.meta.env.VITE_LEGAL_DOCUMENTS_APPROVED !== "true" && (
          <aside
            role="status"
            className="mb-8 border border-[#a58a57]/40 bg-[#a58a57]/10 px-5 py-4 text-sm leading-relaxed text-foreground"
            data-testid="notice-payment-delivery-draft"
          >
            Содержание редакции согласовано. Оформление заказов и онлайн-оплата пока отключены; условия вступят в силу после публикации и фактического подключения оплаты.
          </aside>
        )}

        <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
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

        <nav aria-label="Покупателям" className="mt-12 max-w-sm md:mt-14">
          <h2 className="mb-4 font-sans text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
            Покупателям
          </h2>
          <div className="flex flex-col gap-2.5">
            {[
              { href: "/returns", label: "Условия возврата и обмена" },
              { href: "/offer", label: "Публичная оферта" },
              { href: "/contacts", label: "Контакты и реквизиты" },
              { href: "/privacy", label: "Политика обработки персональных данных" },
              { href: "/personal-data-consent", label: "Согласие на обработку персональных данных" },
            ].map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className="group flex items-center justify-between gap-4 py-1 font-serif text-[15px] leading-snug text-foreground/85 no-underline transition-colors hover:text-foreground"
              >
                <span>{label}</span>
                <ArrowRight
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-foreground"
                  strokeWidth={1.25}
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        </nav>
      </article>
    </Layout>
  );
}
