import privacyPolicySource from "@/data/privacy-policy-draft.md?raw";
import { LegalDocumentPage } from "@/components/legal-document-page";
import { parseLegalMarkdown } from "@/lib/legal-markdown";

const privacyPolicyDraft = parseLegalMarkdown(privacyPolicySource.slice(privacyPolicySource.indexOf("\n") + 1));

export default function PrivacyPolicyDraft() {
  return (
    <LegalDocumentPage
      title="Политика обработки персональных данных"
      description="Тестовый проект политики обработки персональных данных ALTAMO, ожидающий технического подтверждения."
      blocks={privacyPolicyDraft}
      draftNotice="ТЕСТОВАЯ ВЕРСИЯ — НЕ УТВЕРЖДЕНА. Разделы о хранении, поставщиках, трансграничной передаче, cookie и защите данных требуют проверки фактической технической схемы. Эта страница не подтверждает, что перечисленные меры уже реализованы."
    />
  );
}
