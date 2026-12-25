import { LEGAL_REVISION_LABEL } from "@/data/legal-revision";
import { LegalDocumentPage } from "@/components/legal-document-page";
import { publicLegalDocuments } from "@/data/public-legal-documents";

export function PublicOffer() {
  return (
    <LegalDocumentPage
      title="Публичная оферта"
      description="Условия дистанционной розничной купли-продажи товаров ALTAMO."
      blocks={publicLegalDocuments.offer}
      revisionDate={LEGAL_REVISION_LABEL}
      draftNotice="Содержание редакции согласовано. Оферта вступит в силу с даты публикации."
    />
  );
}

export function ReturnsAndExchanges() {
  return (
    <LegalDocumentPage
      title="Возврат и обмен"
      description="Информация ALTAMO о возврате товаров и порядке обращения."
      blocks={publicLegalDocuments.returns}
      draftNotice="Содержание редакции согласовано. Условия вступят в силу с даты публикации; права покупателя определяются законодательством РФ."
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
