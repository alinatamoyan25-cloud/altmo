import { LEGAL_REVISION_LABEL } from "@/data/legal-revision";
import consentSource from "@/data/personal-data-consent-draft.md?raw";
import { LegalDocumentPage } from "@/components/legal-document-page";
import { parseLegalMarkdown } from "@/lib/legal-markdown";

const consentDraft = parseLegalMarkdown(consentSource.slice(consentSource.indexOf("\n") + 1));

export default function PersonalDataConsent() {
  return (
    <LegalDocumentPage
      title="Согласие на обработку персональных данных покупателя"
      description="Отдельное согласие ALTAMO на обработку персональных данных покупателя при оформлении заказа."
      blocks={consentDraft}
      revisionDate={LEGAL_REVISION_LABEL}
      draftNotice="Содержание редакции подготовлено под российскую серверную инфраструктуру (api.altamo.store). Согласие вступит в силу после утверждения и публикации."
    />
  );
}
