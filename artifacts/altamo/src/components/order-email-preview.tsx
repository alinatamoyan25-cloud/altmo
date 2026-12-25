import { useMemo, useState } from "react";
import products from "@/data/products";
import { OrderEmailFrame } from "./order-email-frame";
import {
  createPreviewOrderData,
  ORDER_EMAIL_TEMPLATES,
  orderEmailSubject,
  renderOrderEmailHtml,
  type OrderEmailKind,
  type OrderEmailTheme,
} from "@/lib/order-email-templates";

type PreviewWidth = "desktop" | "mobile";

const templateOrder: OrderEmailKind[] = ["paid", "shipped", "pickup"];

export function OrderEmailPreview() {
  const [selected, setSelected] = useState<OrderEmailKind>("paid");
  const [theme, setTheme] = useState<OrderEmailTheme>("light");
  const [viewport, setViewport] = useState<PreviewWidth>(() =>
    window.matchMedia("(max-width: 639px)").matches ? "mobile" : "desktop",
  );
  const sampleOrder = useMemo(() => {
    const order = createPreviewOrderData(products);
    return {
      ...order,
      lines: order.lines.map(line => ({
        ...line,
        imageUrl: new URL(line.imageUrl, window.location.href).href,
      })),
    };
  }, []);
  const html = useMemo(
    () => renderOrderEmailHtml(
      selected,
      sampleOrder,
      new URL(`${import.meta.env.BASE_URL}email-assets/logo-light.png`, window.location.href).href,
      {
        mode: "preview",
        appearance: selected === "paid" ? theme : "auto",
        darkLogoUrl: new URL(
          `${import.meta.env.BASE_URL}email-assets/${selected === "paid" && theme === "dark" ? "logo-paid-dark.png" : "logo-dark.png"}`,
          window.location.href,
        ).href,
      },
    ),
    [selected, sampleOrder, theme],
  );
  const template = ORDER_EMAIL_TEMPLATES[selected];
  const subject = orderEmailSubject(selected, sampleOrder.orderNumber);

  return (
    <section data-testid="order-email-preview" className="-mx-4 min-w-0 overflow-hidden bg-[#f5f1e8] text-[#27241f] sm:mx-0">
      <div className="flex flex-col gap-5 border-b border-[#d5cdbf] px-5 py-5 sm:px-7 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-[#766e5f]">Коммуникация с покупателем</p>
          <h2 className="font-serif text-3xl leading-none sm:text-4xl">Письма о заказе</h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-[#70695e]">
            Предпросмотр шаблонов ALTAMO на демонстрационном заказе. Письма здесь не отправляются.
          </p>
        </div>
        <div className="inline-flex w-fit items-center gap-2 border border-[#d5cdbf] bg-[#ebe5da] px-3 py-2 text-[10px] uppercase tracking-[0.15em] text-[#6f6759]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#82785f]" />
          Только preview
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="min-w-0 border-b border-[#d5cdbf] p-4 sm:p-5 lg:border-b-0 lg:border-r">
          <p className="mb-3 px-1 text-[10px] uppercase tracking-[0.17em] text-[#817969]">Сценарий письма</p>
          <div className="flex gap-2 overflow-x-auto overflow-y-hidden touch-auto pb-1 lg:flex-col">
            {templateOrder.map((kind, index) => {
              const item = ORDER_EMAIL_TEMPLATES[kind];
              const active = selected === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  data-testid={`button-email-template-${kind}`}
                  aria-pressed={active}
                  onClick={() => setSelected(kind)}
                  className={`group flex min-w-[190px] flex-1 items-center gap-3 border px-3 py-3 text-left transition-colors duration-200 lg:min-w-0 ${
                    active
                      ? "border-[#504532] bg-[#504532] text-[#f3eee5]"
                      : "border-[#d5cdbf] bg-[#f8f5ed] text-[#403b33] hover:border-[#8b806d] hover:bg-[#eee9df]"
                  }`}
                >
                  <span className={`font-mono text-[10px] ${active ? "text-[#d0c5af]" : "text-[#9a907d]"}`}>
                    0{index + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-serif text-lg leading-tight">{item.label}</span>
                    <span className={`mt-1 block truncate text-[10px] tracking-wide ${active ? "text-[#d5cdbf]" : "text-[#817969]"}`}>
                      {item.subject}
                    </span>
                  </span>
                  <span className={`ml-auto text-sm transition-transform ${active ? "translate-x-0 opacity-100" : "-translate-x-1 opacity-0 group-hover:translate-x-0 group-hover:opacity-60"}`}>
                    →
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-5 border-t border-[#d5cdbf] pt-4">
            <p className="mb-2 text-[10px] uppercase tracking-[0.17em] text-[#817969]">Данные для примера</p>
            <p className="font-mono text-xs text-[#504532]">№ {sampleOrder.orderNumber}</p>
            <p className="mt-1 text-xs text-[#817969]">Анна · {sampleOrder.lines.length} позиции</p>
            <p className="mt-1 text-xs text-[#817969]">
              Стоимость товаров: {new Intl.NumberFormat("ru-RU").format(
                sampleOrder.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0),
              )} ₽
            </p>
            <p className="mt-2 text-xs leading-5 text-[#817969]">
              Доставка и оплаченная сумма в макете не заданы. В письме они подставляются из данных оформленного заказа.
            </p>
          </div>
        </aside>

        <div className="min-w-0">
          <div className="mb-4 flex flex-col gap-3 px-4 pt-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:pt-6 lg:px-7 lg:pt-7">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.17em] text-[#817969]">Тема письма</p>
              <p data-testid="text-email-subject" className="mt-1 truncate text-sm text-[#403b33]">{subject}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {selected === "paid" && (
                <div className="flex shrink-0 border border-[#d5cdbf] bg-[#eee9df] p-1" role="group" aria-label="Цветовая тема письма">
                  <button
                    type="button"
                    data-testid="button-email-theme-light"
                    aria-pressed={theme === "light"}
                    onClick={() => setTheme("light")}
                    className={`px-3 py-2 text-[10px] uppercase tracking-[0.13em] transition-colors ${theme === "light" ? "bg-[#504532] text-[#f3eee5]" : "text-[#625b4e] hover:bg-[#e1dacd]"}`}
                  >
                    Светлая
                  </button>
                  <button
                    type="button"
                    data-testid="button-email-theme-dark"
                    aria-pressed={theme === "dark"}
                    onClick={() => setTheme("dark")}
                    className={`px-3 py-2 text-[10px] uppercase tracking-[0.13em] transition-colors ${theme === "dark" ? "bg-[#504532] text-[#f3eee5]" : "text-[#625b4e] hover:bg-[#e1dacd]"}`}
                  >
                    Тёмная
                  </button>
                </div>
              )}
              <div className="flex shrink-0 border border-[#d5cdbf] bg-[#eee9df] p-1" role="group" aria-label="Ширина предпросмотра">
                <button
                  type="button"
                  data-testid="button-email-viewport-desktop"
                  aria-pressed={viewport === "desktop"}
                  onClick={() => setViewport("desktop")}
                  className={`px-3 py-2 text-[10px] uppercase tracking-[0.13em] transition-colors ${viewport === "desktop" ? "bg-[#504532] text-[#f3eee5]" : "text-[#625b4e] hover:bg-[#e1dacd]"}`}
                >
                  Desktop
                </button>
                <button
                  type="button"
                  data-testid="button-email-viewport-mobile"
                  aria-pressed={viewport === "mobile"}
                  onClick={() => setViewport("mobile")}
                  className={`px-3 py-2 text-[10px] uppercase tracking-[0.13em] transition-colors ${viewport === "mobile" ? "bg-[#504532] text-[#f3eee5]" : "text-[#625b4e] hover:bg-[#e1dacd]"}`}
                >
                  Mobile
                </button>
              </div>
            </div>
          </div>

          <div className="min-w-0 overflow-auto">
            <div className={`mx-auto w-full overflow-hidden transition-[width] duration-300 ${viewport === "mobile" ? "sm:max-w-[400px]" : "max-w-[736px]"}`}>
              <div data-testid="email-preview-content" className="relative">
                <div className="flex items-center justify-between border-b border-[#e3ddd2] bg-[#f1ede5] px-3 py-2">
                  <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#8a8274]">
                    {viewport === "desktop" ? "Desktop · письмо до 640 px" : "Mobile"}
                  </span>
                  <span className="font-mono text-[9px] text-[#8a8274]">HTML email</span>
                </div>
                <OrderEmailFrame
                  title={`Предпросмотр письма: ${template.label}`}
                  html={html}
                />
              </div>
            </div>
          </div>
          <p className="mt-3 px-4 pb-4 text-[11px] leading-5 text-[#817969] sm:px-6 lg:px-7">
            Макет использует локальные данные каталога и не отражает реальный заказ или отправку.
          </p>
        </div>
      </div>
    </section>
  );
}

export default OrderEmailPreview;
