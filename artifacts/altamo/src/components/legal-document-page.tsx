import { useEffect } from "react";
import { Link } from "wouter";
import { Layout } from "@/components/layout";
import { LegalContent, type LegalBlock } from "@/lib/legal-markdown";

type LegalDocumentPageProps = {
  title: string;
  description: string;
  blocks: LegalBlock[];
  draftNotice?: string;
  /** Show only for an edition the owner approved on that very date. */
  revisionDate?: string;
};

export function LegalDocumentPage({
  title,
  description,
  blocks,
  draftNotice,
  revisionDate,
}: LegalDocumentPageProps) {
  const visibleDraftNotice = import.meta.env.VITE_LEGAL_DOCUMENTS_APPROVED === "true"
    ? undefined
    : draftNotice;
  useEffect(() => {
    document.title = `${title} — ALTAMO`;
    let metaDescription = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!metaDescription) {
      metaDescription = document.createElement("meta");
      metaDescription.name = "description";
      document.head.append(metaDescription);
    }
    metaDescription.content = description;
  }, [description, title]);

  return (
    <Layout>
      <article className="container mx-auto max-w-4xl px-4 py-12 md:py-20" data-testid="page-legal-document">
        <header className="mb-10 border-b border-border pb-8 md:mb-14 md:pb-10">
          <p className="mb-4 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">ALTAMO · Документы</p>
          <h1 className="font-serif text-4xl leading-tight md:text-5xl">{title}</h1>
          {revisionDate && (
            <p className="mt-4 text-xs text-muted-foreground" data-testid="text-legal-revision">Редакция от {revisionDate}</p>
          )}
        </header>
        {visibleDraftNotice && (
          <aside
            role="status"
            data-testid="notice-legal-draft"
            className="mb-10 border border-[#a58a57]/40 bg-[#a58a57]/10 px-5 py-4 text-sm leading-relaxed text-foreground"
          >
            {visibleDraftNotice}
          </aside>
        )}
        <LegalContent blocks={blocks} />
        <nav aria-label="Юридические документы" className="mt-16 flex flex-wrap gap-x-6 gap-y-3 border-t border-border pt-6 text-xs text-muted-foreground">
          <Link href="/offer" className="underline underline-offset-4 hover:text-foreground">Публичная оферта</Link>
          <Link href="/payment-delivery" className="underline underline-offset-4 hover:text-foreground">Оплата и доставка</Link>
          <Link href="/returns" className="underline underline-offset-4 hover:text-foreground">Возврат и обмен</Link>
          <Link href="/contacts" className="underline underline-offset-4 hover:text-foreground">Контакты и реквизиты</Link>
          <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">Политика обработки персональных данных</Link>
          <Link href="/personal-data-consent" className="underline underline-offset-4 hover:text-foreground">Согласие на обработку персональных данных</Link>
        </nav>
      </article>
    </Layout>
  );
}
