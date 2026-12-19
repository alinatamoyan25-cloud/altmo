import { LegalDocumentPage } from "@/components/legal-document-page";
import { publicLegalDocuments } from "@/data/public-legal-documents";

export function PublicOffer() {
  return (
    <LegalDocumentPage
      title="Публичная оферта"
      description="Условия дистанционной розничной купли-продажи товаров ALTAMO."
      blocks={publicLegalDocuments.offer}
      draftNotice="Проект редакции для согласования. Оферта не применяется до утверждения и размещения актуальной редакции."
    />
  );
}

export function ReturnsAndExchanges() {
  return (
    <LegalDocumentPage
      title="Возврат и обмен"
      description="Информация ALTAMO о возврате товаров и порядке обращения."
      blocks={publicLegalDocuments.returns}
      draftNotice="Проект редакции для согласования. До публикации применяется только действующее законодательство РФ."
    />
  );
}

export function ContactsAndRequisites() {
  return (
    <LegalDocumentPage
      title="Контакты и реквизиты"
      description="Контактные данные и реквизиты продавца ALTAMO."
      blocks={publicLegalDocuments.contacts}
    />
  );
}

export { ContactsAndRequisites as Contacts };
