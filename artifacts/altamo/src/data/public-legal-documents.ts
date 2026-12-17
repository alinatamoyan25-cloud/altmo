import offerAndTermsSource from "./public-legal-documents.md?raw";
import { extractDocumentPage, parseLegalMarkdown } from "@/lib/legal-markdown";

const page = (marker: string) => parseLegalMarkdown(extractDocumentPage(offerAndTermsSource, marker));

export const publicLegalDocuments = {
  offer: page("# Страница 1. Публичная оферта"),
  payment: page("# Страница 2. Оплата и доставка"),
  returns: page("# Страница 3. Возврат и обмен"),
  contacts: page("# Страница 4. Контакты и реквизиты"),
};
