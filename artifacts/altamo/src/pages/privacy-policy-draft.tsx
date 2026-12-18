import privacyPolicySource from "@/data/privacy-policy-draft.md?raw";
import { LegalDocumentPage } from "@/components/legal-document-page";
import { parseLegalMarkdown } from "@/lib/legal-markdown";

const privacyPolicyDraft = parseLegalMarkdown(privacyPolicySource.slice(privacyPolicySource.indexOf("\n") + 1));

export default function PrivacyPolicyDraft() {
  return (
    <LegalDocumentPage
      title="Политика обработки персональных данных"
      description="Политика обработки персональных данных интернет-магазина ALTAMO."
      blocks={privacyPolicyDraft}
      draftNotice="Предварительная редакция для согласования. Документ не применяется до утверждения и публикации и не является юридической консультацией."
    />
  );
}
