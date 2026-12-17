import source from "./payment-delivery-tabs.md?raw";
import { extractDocumentPage, parseLegalMarkdown } from "@/lib/legal-markdown";

const page = (marker: string) => parseLegalMarkdown(extractDocumentPage(source, marker));

export const paymentDeliveryTabs = {
  delivery: page("# Страница 1. Доставка"),
  payment: page("# Страница 2. Оплата"),
  returns: page("# Страница 3. Возврат"),
};
