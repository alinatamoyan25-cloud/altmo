import consentSource from "@/data/personal-data-consent-draft.md?raw";
import { LegalDocumentPage } from "@/components/legal-document-page";
import { parseLegalMarkdown } from "@/lib/legal-markdown";

const consentDraft = parseLegalMarkdown(consentSource.slice(consentSource.indexOf("\n") + 1));

export default function PersonalDataConsent() {
  return (
    <LegalDocumentPage
      title="Согласие на обработку персональных данных покупателя"
      description="Проект отдельного согласия ALTAMO на обработку данных для оформления заказа."
      blocks={consentDraft}
      draftNotice="Проект для согласования. Он не применяется и не разрешает сбор данных, пока документы и инфраструктура не утверждены."
    />
  );
}
