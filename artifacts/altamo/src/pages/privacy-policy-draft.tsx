import { LEGAL_REVISION_LABEL } from "@/data/legal-revision";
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
      revisionDate={LEGAL_REVISION_LABEL}
    />
  );
}
