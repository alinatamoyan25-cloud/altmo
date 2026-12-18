import privacyPolicySource from "@/data/privacy-policy-draft.md?raw";
import { LegalDocumentPage } from "@/components/legal-document-page";
import { parseLegalMarkdown } from "@/lib/legal-markdown";

const privacyPolicyDraft = parseLegalMarkdown(privacyPolicySource.slice(privacyPolicySource.indexOf("\n") + 1));

export default function PrivacyPolicyDraft() {
  return (
    <LegalDocumentPage
      title="Политика обработки персональных данных"
      description="Проект политики обработки персональных данных ALTAMO для согласования. Не является утверждённой редакцией."
      blocks={privacyPolicyDraft}
      draftNotice="ПРОЕКТ ДЛЯ СОГЛАСОВАНИЯ — НЕ УТВЕРЖДЁН И НЕ ВСТУПИЛ В СИЛУ. Это не юридическое заключение. Перед утверждением необходимо подтвердить перечисленные в документе сведения о поставщиках, сроках хранения, уведомлении Роскомнадзора и фактической инфраструктуре."
    />
  );
}
