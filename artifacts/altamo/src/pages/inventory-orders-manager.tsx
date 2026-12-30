import { useState } from "react";
import { CONTACT_MESSENGERS, CONTACT_METHODS } from "@/lib/contact-preference";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getGetOwnerOrdersQueryKey,
  useGetOwnerOrders,
  useUpdateOwnerOrder,
  type OwnerOrder,
  type OwnerOrderStatus,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiCredentials, apiUrl } from "@/lib/api-url";
import type { Product } from "@/data/products";

type Props = {
  products: Product[];
  onInventoryChanged: () => Promise<void>;
};

import { PHOTO_CONTACT_METHODS, PHOTO_MESSENGERS, type PhotoContact } from "@/lib/photo-contact";
const statusOptions: { value: OwnerOrderStatus; label: string }[] = [
  { value: "awaiting_payment", label: "Ожидает оплаты" },
  { value: "paid", label: "Оплачен" },
  { value: "preparing", label: "В подготовке" },
  { value: "shipped", label: "Отправлен" },
  { value: "ready_for_pickup", label: "Готов к самовывозу" },
  { value: "received", label: "Передан покупателю" },
  { value: "cancelled", label: "Отменён" },
];

const notificationStatuses = new Set<OwnerOrderStatus>(["paid", "shipped", "ready_for_pickup"]);

type OrderDraft = {
  orderStatus: OwnerOrderStatus;
  trackingNumber: string;
};

type RobokassaOwnerResult = {
  paymentStatus?: string;
  providerStatus?: string;
  error?: string;
  statusSaved?: boolean;
  finalReceipt?: FinalReceipt | null;
  statusCheck?: {
    kind: "registered" | "pending" | "failed" | "empty" | "error";
    detail?: string;
  };
};

type FinalReceipt = {
  receiptId: string;
  status: "queued" | "sending" | "submitted" | "registered" | "failed" | "unknown" | "blocked";
  reasonCode: string | null;
  fnNumber: string | null;
  fiscalDocumentNumber: string | null;
  fiscalDocumentAttribute: string | null;
  fiscalDate: string | null;
};

const receiptStatusLabels: Record<FinalReceipt["status"], string> = {
  queued: "ожидает отправки",
  sending: "отправляется",
  submitted: "принят, ожидает регистрации",
  registered: "зарегистрирован",
  failed: "ошибка регистрации",
  unknown: "ответ не получен, идёт сверка",
  blocked: "не формируется автоматически",
};

const receiptReasonLabels: Record<string, string> = {
  ORDER_NOT_HANDED_OVER: "Заказ не отмечен как переданный покупателю.",
  PAYMENT_NOT_CONFIRMED: "Оплата не подтверждена.",
  PAYMENT_RETURNED: "Robokassa сообщает об отмене или возврате платежа.",
  PAYMENT_STATE_UNCONFIRMED: "Robokassa пока не подтвердила состояние платежа.",
  REFUNDED: "По заказу оформлен возврат.",
  REFUND_PRESENT: "Есть возврат или заявка на возврат: оформите чек вручную в кабинете Robokassa.",
  FIRST_RECEIPT_INVALID: "Состав первого чека не прошёл проверку: сверьте в кабинете Robokassa.",
  AMOUNT_MISMATCH: "Суммы заказа и первого чека не совпадают: сверьте в кабинете Robokassa.",
  NO_BUYER_CONTACT: "Нет email или телефона покупателя.",
  PAYMENTS_NOT_LIVE: "Рабочие платежи не подключены.",
  DISABLED: "Итоговые чеки ещё не включены на сервере.",
  NOT_CONFIGURED: "Сервер не настроен для чеков.",
  SIGNER_UNAVAILABLE: "Подписант недоступен. Повторим автоматически.",
  SIGNER_UPDATE_REQUIRED: "Нужно обновить подписант на сервере.",
  PREPARATION_FAILED: "Не удалось подготовить запрос. Повторим автоматически.",
  PROVIDER_REJECTED: "Robokassa отклонила запрос.",
  PROVIDER_FAILED: "Robokassa сообщила об ошибке регистрации.",
  OUTCOME_UNKNOWN: "Запрос мог дойти. Повторно он сам не отправляется.",
  STATUS_UNAVAILABLE: "Статус получить не удалось.",
  NEEDS_MANUAL_CHECK: "Проверьте чек в кабинете Robokassa.",
};

// Sent by the API only on the Russian server once personal-data handling is approved.
type OrderCustomer = {
  fullName: string;
  phone: string;
  email: string;
  deliveryMethod: string;
  deliveryCity: string;
  deliveryAddress: string;
  totalAmountRub: number;
  paymentStatus: string;
};

type OrderContactPreference = { contactMethod: string; messenger: string | null };
type OrderDeliveryTerms = {
  deliveryCostStatus: string;
  deliveryPaymentStatus: string;
  deliveryCostRub: number | null;
};

const contactLabel = (preference: OrderContactPreference) => {
  const method = CONTACT_METHODS.find(([id]) => id === preference.contactMethod)?.[1] ?? preference.contactMethod;
  const messenger = CONTACT_MESSENGERS.find(([id]) => id === preference.messenger)?.[1];
  return messenger ? `${method} · ${messenger}` : method;
};

const deliveryLabels: Record<string, string> = { mkad: "Курьер по Москве", pickup: "Самовывоз", outside_mkad: "Доставка за МКАД", russia_cdek: "СДЭК" };
const paymentLabels: Record<string, string> = {
  succeeded: "Оплачен",
  pending: "Не оплачен",
  refunded: "Возвращён",
  canceled: "Платёж отменён",
};

function readResponseError(error: unknown): string {
  return error instanceof Error ? error.message : "Не удалось сохранить изменения заказа.";
}

export function InventoryOrdersManager({ products, onInventoryChanged }: Props) {
  const queryClient = useQueryClient();
  const ordersQuery = useGetOwnerOrders();
  const updateOrder = useUpdateOwnerOrder();
  const [drafts, setDrafts] = useState<Record<string, OrderDraft>>({});
  const [message, setMessage] = useState("");
  const [paymentResults, setPaymentResults] = useState<Record<string, string>>({});
  const [receiptResults, setReceiptResults] = useState<Record<string, string>>({});
  const [paymentBusyOrderId, setPaymentBusyOrderId] = useState("");
  // Actual server flags; null while unknown, so nothing is claimed about mail.
  const { data: emailsOn = null } = useQuery({
    queryKey: ["storefront-readiness-mail"],
    queryFn: async () => {
      const response = await fetch(apiUrl("/api/storefront/readiness"), { cache: "no-store" });
      if (!response.ok) return null;
      const flags = await response.json() as { smtpConfigured?: unknown; orderEmailsEnabled?: unknown };
      if (typeof flags.smtpConfigured !== "boolean" || typeof flags.orderEmailsEnabled !== "boolean") return null;
      return flags.smtpConfigured && flags.orderEmailsEnabled;
    },
  });
  const emailState = emailsOn === null ? "" : emailsOn
    ? "Почтовая отправка по заказам включена."
    : "Почтовая отправка по заказам выключена.";
  const canManageRobokassaPayments = import.meta.env.PROD
    && import.meta.env.VITE_PII_COLLECTION_ENABLED === "true"
    && import.meta.env.VITE_RUSSIAN_API_READY === "true"
    && import.meta.env.VITE_ORDER_PROCESSING_ENABLED === "true";

  const orders = ordersQuery.data?.orders ?? [];
  const draftFor = (order: OwnerOrder): OrderDraft => drafts[order.id] ?? {
    orderStatus: order.orderStatus,
    trackingNumber: order.trackingNumber ?? "",
  };

  const saveOrder = async (order: OwnerOrder) => {
    const draft = draftFor(order);
    setMessage("");
    if (
      draft.orderStatus === "received"
      && order.orderStatus !== "received"
      && !window.confirm(
        "Покупатель фактически получил ВЕСЬ заказ?\n\nДля оплаченного заказа будет сформирован итоговый чек, отменить его нельзя. Если передана только часть или оформлялся возврат (в том числе в кабинете Robokassa), нажмите «Отмена».",
      )
    ) return;
    try {
      await updateOrder.mutateAsync({
        orderId: order.id,
        data: {
          orderStatus: draft.orderStatus,
          trackingNumber: draft.trackingNumber.trim() || null,
        },
      });
      await queryClient.invalidateQueries({ queryKey: getGetOwnerOrdersQueryKey() });

      const inventoryChanged = order.inventoryStatus === "reserved"
        && (draft.orderStatus === "cancelled" || draft.orderStatus === "received");
      if (inventoryChanged) {
        try {
          await onInventoryChanged();
        } catch {
          setMessage("Статус сохранён, но обновить отображение остатков не удалось.");
          return;
        }
      }

      setDrafts((current) => {
        const next = { ...current };
        delete next[order.id];
        return next;
      });
      if (draft.orderStatus === "cancelled" && order.inventoryStatus === "reserved") {
        setMessage("Заказ отменён. Зарезервированные остатки возвращены.");
      } else if (notificationStatuses.has(draft.orderStatus) && order.orderStatus !== draft.orderStatus) {
        setMessage(`Статус сохранён. ${emailState}`.trim());
      } else {
        setMessage("Изменения заказа сохранены.");
      }
    } catch (error) {
      setMessage(readResponseError(error));
    }
  };

  const checkRobokassaPayment = async (order: OwnerOrder) => {
    setPaymentBusyOrderId(order.id);
    try {
      const response = await fetch(
        apiUrl(`/api/storefront/owner/payments/robokassa/${encodeURIComponent(order.id)}/status`),
        { credentials: apiCredentials(), cache: "no-store" },
      );
      const result = await response.json().catch(() => ({})) as RobokassaOwnerResult;
      if (!response.ok) throw new Error(result.error ?? "Не удалось проверить платёж.");
      setPaymentResults((current) => ({
        ...current,
        [order.id]: `Статус: ${result.paymentStatus ?? "неизвестен"}${result.providerStatus ? ` · Robokassa: ${result.providerStatus}` : ""}`,
      }));
    } catch (error) {
      setPaymentResults((current) => ({
        ...current,
        [order.id]: error instanceof Error ? error.message : "Не удалось проверить платёж.",
      }));
    } finally {
      setPaymentBusyOrderId("");
    }
  };

  const finalReceiptAction = async (order: OwnerOrder, action: "create" | "check" | "retry") => {
    const question = action === "create"
      ? "Покупатель получил весь заказ и возвратов не было? Будет сформирован итоговый чек."
      : action === "retry"
        ? "Вы проверили в кабинете Robokassa: итогового чека по этому заказу нет и возвратов не было? Запрос будет отправлен повторно."
        : "";
    if (question && !window.confirm(question)) return;
    setPaymentBusyOrderId(order.id);
    try {
      const response = await fetch(
        apiUrl(`/api/storefront/owner/payments/robokassa/${encodeURIComponent(order.id)}/final-receipt`),
        {
          method: "POST",
          credentials: apiCredentials(),
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, confirmed: Boolean(question) }),
        },
      );
      const result = await response.json().catch(() => ({})) as RobokassaOwnerResult;
      if (!response.ok) throw new Error(result.error ?? "Не удалось выполнить действие с чеком.");
      if (action === "check") {
        const check = result.statusCheck;
        const saved = result.statusSaved === true;
        const message = !check
          ? "Ответ Robokassa не получен; сохранённый статус не понижен."
          : check.kind === "registered"
            ? saved
              ? "Robokassa подтвердила регистрацию; статус и реквизиты сохранены."
              : result.finalReceipt?.status === "registered"
                ? "Чек уже отмечен зарегистрированным; сохранённое подтверждение сохранено."
                : "Получено подтверждение Robokassa, но запись изменилась параллельно; карточка обновляется."
            : check.kind === "pending"
              ? saved
                ? "Robokassa сообщает, что чек ожидает регистрации; карточка обновлена."
                : "Запись изменилась параллельно; карточка обновляется."
              : check.kind === "failed"
                ? saved
                  ? "Robokassa подтвердила ошибку регистрации; карточка обновлена."
                  : "Запись изменилась параллельно; карточка обновляется."
                : check.kind === "empty"
                  ? "Robokassa не вернула статус; чек не отмечен зарегистрированным."
                  : `Статус Robokassa недоступен (${check.detail ?? "неизвестная ошибка"}); сохранённый статус не понижен.`;
        setReceiptResults((current) => ({ ...current, [order.id]: message }));
        void queryClient.invalidateQueries({ queryKey: getGetOwnerOrdersQueryKey() });
      } else {
        setReceiptResults((current) => ({ ...current, [order.id]: "" }));
      }
    } catch (error) {
      setReceiptResults((current) => ({
        ...current,
        [order.id]: error instanceof Error ? error.message : "Не удалось выполнить действие с чеком.",
      }));
    } finally {
      await queryClient.invalidateQueries({ queryKey: getGetOwnerOrdersQueryKey() });
      setPaymentBusyOrderId("");
    }
  };

  const productLabel = (productId: string) => {
    const product = products.find((item) => item.id === productId);
    if (!product) return `Товар ${productId}`;
    return `${product.article ? `${product.article} · ` : ""}${product.name}`;
  };

  if (ordersQuery.isLoading) {
    return <p className="text-sm text-muted-foreground">Загружаем заказы…</p>;
  }

  if (ordersQuery.isError) {
    return (
      <p role="status" data-testid="status-inventory-orders" className="text-sm text-destructive">
        {readResponseError(ordersQuery.error)}
      </p>
    );
  }

  return (
    <section className="min-w-0 space-y-5">
      <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
        Меняйте статус заказа вручную. При отмене зарезервированные товары возвращаются в остатки,
        а для полученного заказа резерв фиксируется как списанный. {emailState}
      </p>

      {orders.length === 0 ? (
        <p className="border-y border-border py-8 text-sm text-muted-foreground">Заказов пока нет.</p>
      ) : (
        <div className="grid min-w-0 gap-y-6">
          {orders.map((order) => {
            const draft = draftFor(order);
            const isSaving = updateOrder.isPending && updateOrder.variables?.orderId === order.id;
            const isChanged = draft.orderStatus !== order.orderStatus
              || draft.trackingNumber !== (order.trackingNumber ?? "");

            return (
              <article
                key={order.id}
                data-testid={`card-inventory-order-${order.id}`}
                className="min-w-0 border border-card-border bg-card p-4 sm:p-5"
              >
                <div className="flex min-w-0 flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="break-words text-base font-medium">Заказ {order.id.slice(0, 8).toUpperCase()}</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      {new Date(order.createdAt).toLocaleString("ru-RU")}
                    </p>
                  </div>
                  <span
                    data-testid={`status-inventory-order-${order.id}`}
                    className="max-w-full self-start whitespace-normal break-words border border-border px-2.5 py-1.5 text-xs leading-4 uppercase tracking-widest text-muted-foreground"
                  >
                    {statusOptions.find((item) => item.value === order.orderStatus)?.label}
                  </span>
                </div>

                <ul className="mt-4 min-w-0 space-y-1 text-sm">
                  {order.items.map((item) => (
                    <li key={item.productId} data-testid={`text-inventory-order-item-${order.id}-${item.productId}`} className="break-words">
                      {productLabel(item.productId)} — {item.quantity} шт.
                    </li>
                  ))}
                </ul>

                {(() => {
                  const customer = (order as OwnerOrder & { customerDetails?: OrderCustomer | null }).customerDetails;
                  return customer ? (
                    <div data-testid={`text-order-customer-${order.id}`} className="mt-4 min-w-0 space-y-1 break-words border-t border-border pt-3 text-sm">
                      <p className="font-medium">{paymentLabels[customer.paymentStatus] ?? customer.paymentStatus} · {customer.totalAmountRub.toLocaleString("ru-RU")} ₽</p>
                      <p className="break-words">{customer.fullName} · {customer.phone && <><a className="break-all underline" href={`tel:${customer.phone}`}>{customer.phone}</a> · </>}<a className="break-all underline" href={`mailto:${customer.email}`}>{customer.email}</a></p>
                      {(() => {
                        const preference = (order as OwnerOrder & { contactPreference?: OrderContactPreference | null }).contactPreference;
                        return preference ? (
                          <p data-testid={`text-order-contact-preference-${order.id}`}>
                            Способ связи: {contactLabel(preference)}
                          </p>
                        ) : null;
                      })()}
                      <p className="break-words text-muted-foreground">
                        {deliveryLabels[customer.deliveryMethod] ?? customer.deliveryMethod}: {customer.deliveryCity}, {customer.deliveryAddress}
                      </p>
                      {(() => {
                        const terms = (order as OwnerOrder & { deliveryTerms?: OrderDeliveryTerms | null }).deliveryTerms;
                        return terms?.deliveryCostStatus === "not_agreed"
                          && terms.deliveryPaymentStatus === "unpaid_separately" ? (
                            <p data-testid={`text-order-delivery-terms-${order.id}`} className="text-muted-foreground">
                              Стоимость доставки не согласована · оплачивается отдельно · не оплачена
                            </p>
                          ) : null;
                      })()}
                    </div>
                  ) : null;
                })()}

                <div
                  data-testid={`text-additional-photos-request-${order.id}`}
                  className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-border pt-3 text-sm"
                >
                  <span className="text-muted-foreground">
                    Дополнительные фотографии перед {(order as OwnerOrder & { customerDetails?: OrderCustomer | null }).customerDetails?.deliveryMethod === "pickup" ? "самовывозом" : "отправкой"}
                  </span>
                  <span className="font-medium">{order.additionalPhotosRequested ? "Да" : "Нет"}</span>
                  {(() => {
                    const request = (order as OwnerOrder & { photoRequest?: PhotoContact | null }).photoRequest;
                    if (!order.additionalPhotosRequested || !request) return null;
                    const channel = [...PHOTO_MESSENGERS, ...PHOTO_CONTACT_METHODS]
                      .find(([id]) => id === (request.messenger ?? request.contactMethod))?.[1];
                    return (
                      <p data-testid={`text-photo-contact-${order.id}`} className="w-full break-words">
                        {channel}: {request.contactValue}
                        {request.message && <span className="block whitespace-pre-line text-muted-foreground">{request.message}</span>}
                      </p>
                    );
                  })()}
                </div>

                {(() => {
                  const { finalReceipt: receipt, customerDetails } = order as OwnerOrder & {
                    finalReceipt?: FinalReceipt | null;
                    customerDetails?: OrderCustomer | null;
                  };
                  const canCreate = !receipt
                    && order.orderStatus === "received"
                    && customerDetails?.paymentStatus === "succeeded";
                  if (!receipt && !canCreate) return null;
                  const busy = paymentBusyOrderId === order.id;
                  return (
                    <div data-testid={`text-final-receipt-${order.id}`} className="mt-4 space-y-2 border-t border-border pt-3 text-sm">
                      {receipt && (
                        <>
                          <p className="font-medium">Итоговый чек № {receipt.receiptId}: {receiptStatusLabels[receipt.status]}</p>
                          {receipt.reasonCode && (
                            <p className="text-muted-foreground">{receiptReasonLabels[receipt.reasonCode] ?? receipt.reasonCode}</p>
                          )}
                          {receipt.status === "registered" && (
                            <p className="text-muted-foreground">
                              ФН {receipt.fnNumber ?? "—"} · ФД {receipt.fiscalDocumentNumber ?? "—"} · ФП {receipt.fiscalDocumentAttribute ?? "—"} · {receipt.fiscalDate ?? ""}
                            </p>
                          )}
                        </>
                      )}
                      {receiptResults[order.id] && (
                        <p role="status" data-testid={`text-receipt-check-${order.id}`} className="text-xs text-muted-foreground">
                          Проверка чека: {receiptResults[order.id]}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-3">
                        {canCreate && (
                          <Button type="button" variant="outline" disabled={busy} className="h-9 rounded-none text-xs"
                            onClick={() => void finalReceiptAction(order, "create")}>
                            Сформировать итоговый чек
                          </Button>
                        )}
                        {receipt && ["submitted", "unknown", "failed"].includes(receipt.status) && (
                          <Button type="button" variant="outline" disabled={busy} className="h-9 rounded-none text-xs"
                            onClick={() => void finalReceiptAction(order, "check")}>
                            Проверить чек
                          </Button>
                        )}
                        {(receipt?.status === "failed" || receipt?.status === "unknown") && (
                          <Button type="button" variant="outline" disabled={busy} className="h-9 rounded-none text-xs"
                            onClick={() => void finalReceiptAction(order, "retry")}>
                            Повторить отправку
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {canManageRobokassaPayments && (
                  <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={paymentBusyOrderId === order.id}
                      onClick={() => void checkRobokassaPayment(order)}
                      className="h-9 rounded-none text-xs"
                    >
                      {paymentBusyOrderId === order.id ? "Проверяем…" : "Проверить платёж"}
                    </Button>
                  </div>
                )}

                {paymentResults[order.id] && (
                  <p role="status" className="mt-2 text-xs text-muted-foreground">Проверка платежа: {paymentResults[order.id]}</p>
                )}

                <div className="mt-5 grid gap-4 border-t border-border pt-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                  <div>
                    <label
                      htmlFor={`order-status-${order.id}`}
                      className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground"
                    >
                      Статус заказа
                    </label>
                    <select
                      id={`order-status-${order.id}`}
                      data-testid={`select-order-status-${order.id}`}
                      value={draft.orderStatus}
                      disabled={order.orderStatus === "cancelled" || isSaving}
                      onChange={(event) => setDrafts((current) => ({
                        ...current,
                        [order.id]: { ...draft, orderStatus: event.target.value as OwnerOrderStatus },
                      }))}
                      className="h-10 w-full rounded-none border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {statusOptions.map((status) => (
                        <option key={status.value} value={status.value}>{status.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor={`order-tracking-${order.id}`}
                      className="mb-2 block text-[10px] uppercase tracking-widest text-muted-foreground"
                    >
                      Трек-номер СДЭК
                    </label>
                    <Input
                      id={`order-tracking-${order.id}`}
                      data-testid={`input-order-tracking-${order.id}`}
                      value={draft.trackingNumber}
                      maxLength={80}
                      disabled={isSaving}
                      onChange={(event) => setDrafts((current) => ({
                        ...current,
                        [order.id]: { ...draft, trackingNumber: event.target.value },
                      }))}
                      placeholder="Номер отправления"
                      className="h-10 rounded-none"
                    />
                  </div>

                  <Button
                    data-testid={`button-save-order-${order.id}`}
                    type="button"
                    disabled={!isChanged || isSaving}
                    onClick={() => void saveOrder(order)}
                    className="h-10 rounded-none"
                  >
                    {isSaving ? "Сохраняем…" : "Сохранить"}
                  </Button>
                  <p className="text-xs leading-5 text-muted-foreground sm:col-span-2">
                    Укажите номер только для отправлений СДЭК. Он будет включён в письмо об отправке, если заполнен.
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {message && <p role="status" data-testid="status-inventory-orders" className="text-sm text-muted-foreground">{message}</p>}
    </section>
  );
}
