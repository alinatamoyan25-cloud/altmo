import React, { useEffect, useRef, useState } from 'react';
import { Layout } from '@/components/layout';
import { useShop } from '@/hooks/use-shop';
import products from '@/data/products';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Link } from 'wouter';
import { Trash2, Plus, Minus, ArrowRight, CreditCard, QrCode } from 'lucide-react';
import { useInventory } from '@/hooks/use-inventory';
import { apiCredentials, apiUrl } from '@/lib/api-url';
import { rememberPendingOrder } from '@/lib/pending-order';
import { calculateDeliveryCost, type DeliveryMethod } from '@/lib/delivery-cost';
import { DeliveryExceptionsNotice } from '@/components/delivery-exceptions-notice';

type RobokassaForm = { action: string; method: "POST"; fields: Record<string, string> };
type PaymentMethod = "card" | "sbp";

const ALLOWED_ROBOKASSA_ACTIONS = new Set([
  "https://auth.robokassa.ru/Merchant/Index.aspx",
  "https://auth.robokassa.ru/Merchant/Payment/DirectPayment",
]);
import { CheckoutPhotoContact, type CheckoutPhotoContactValue } from '@/components/checkout-photo-contact';
import { photoContactErrors, type PhotoContactErrors } from '@/lib/photo-contact';

function submitRobokassaForm(value: unknown) {
  if (
    !value
    || typeof value !== "object"
    || !ALLOWED_ROBOKASSA_ACTIONS.has((value as RobokassaForm).action)
    || (value as RobokassaForm).method !== "POST"
    || !((value as RobokassaForm).fields && typeof (value as RobokassaForm).fields === "object")
  ) {
    throw new Error("Сервер вернул некорректную форму тестовой оплаты.");
  }
  const paymentForm = value as RobokassaForm;
  const form = document.createElement("form");
  form.method = paymentForm.method;
  form.action = paymentForm.action;
  form.hidden = true;
  for (const [name, fieldValue] of Object.entries(paymentForm.fields)) {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name) || typeof fieldValue !== "string") {
      throw new Error("Сервер вернул некорректные параметры тестовой оплаты.");
    }
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = fieldValue;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
}

export default function Cart() {
  const { cart, updateQuantity, removeFromCart, clearCart, canIncreaseQuantity, quantityIsAllowed, isCheckingQuantity, isAtLimit, isUnavailable, reducedItems, revalidateCart } = useShop();
  const { soldOutIds, refresh: refreshInventory } = useInventory();
  const isDevCheckoutPreview = import.meta.env.DEV
    && typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('previewCheckout') === '1';
  const [step, setStep] = useState<'cart' | 'checkout' | 'success'>(isDevCheckoutPreview ? 'checkout' : 'cart');
  const [checkoutError, setCheckoutError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [orderId, setOrderId] = useState('');
  const [additionalPhotosRequested, setAdditionalPhotosRequested] = useState(false);
  const [orderContact, setOrderContact] = useState({ phone: '', email: '' });
  const [photoContact, setPhotoContact] = useState<CheckoutPhotoContactValue>({ message: '' });
  const [photoErrors, setPhotoErrors] = useState<PhotoContactErrors>({});
  const [offerAccepted, setOfferAccepted] = useState(false);
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [deliveryWithinMkadConfirmed, setDeliveryWithinMkadConfirmed] = useState(false);
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('mkad');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card');
  const idempotencyKey = useRef<string | null>(null);

  useEffect(() => {
    idempotencyKey.current = null;
  }, [cart]);

  const effectiveCart = cart.length === 0 && isDevCheckoutPreview
    ? [{ id: products.find(p => p.price !== null)?.id ?? '10', quantity: 1 }]
    : cart;

  const cartItems = effectiveCart.map(item => {
    const product = products.find(p => p.id === item.id);
    return { ...item, product };
  }).filter(item => item.product !== undefined) as (typeof cart[0] & { product: typeof products[0] })[];

  const hasUnpricedItems = cartItems.some(item => item.product.price === null);
  const hasUnavailableItems = cartItems.some(item => !quantityIsAllowed(item.id) || soldOutIds.includes(item.id));
  const subtotal = cartItems.reduce((acc, item) => acc + (item.product.price ?? 0) * item.quantity, 0);
  const delivery = calculateDeliveryCost(subtotal, deliveryMethod);
  const total = delivery === null ? null : subtotal + delivery;
  const privacyPolicyVersion = import.meta.env.VITE_PRIVACY_POLICY_VERSION ?? '';
  const offerVersion = import.meta.env.VITE_OFFER_VERSION ?? '';
  const isRealCheckoutEnabled = import.meta.env.PROD
    && import.meta.env.VITE_ORDER_PROCESSING_ENABLED === 'true'
    && import.meta.env.VITE_PII_COLLECTION_ENABLED === 'true'
    && import.meta.env.VITE_RUSSIAN_API_READY === 'true'
    && Boolean(privacyPolicyVersion)
    && Boolean(offerVersion);
  const isRobokassaTestUi = !isRealCheckoutEnabled && import.meta.env.DEV && import.meta.env.VITE_ROBOKASSA_TEST_UI === 'true';
  const isTestReservationMode = !isRealCheckoutEnabled && import.meta.env.DEV && !isRobokassaTestUi;

  const photoContactValue = photoContact.contactMethod
    ? photoContact[photoContact.contactMethod] ?? orderContact[photoContact.contactMethod]
    : '';
  const photoContactPayload = {
    contactMethod: photoContact.contactMethod,
    contactValue: photoContactValue,
    messenger: photoContact.messenger,
    message: photoContact.message,
  };
  const resetPhotoRequest = (requested: boolean) => {
    setAdditionalPhotosRequested(requested);
    setPhotoContact({ message: '' });
    setPhotoErrors({});
  };

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(price);
  };

  const handleCheckout = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isTestReservationMode && !isRobokassaTestUi && !isRealCheckoutEnabled) {
      setCheckoutError('Оформление временно недоступно: онлайн-оплата ещё не подключена.');
      return;
    }
    if (delivery === null) {
      setCheckoutError('Сначала согласуйте стоимость и срок доставки.');
      return;
    }
    if (isRealCheckoutEnabled && additionalPhotosRequested) {
      const errors = photoContactErrors(photoContactPayload);
      setPhotoErrors(errors);
      if (Object.keys(errors).length > 0) {
        setCheckoutError('Заполните, как прислать дополнительные фотографии.');
        document.getElementById('additional-photos-requested')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
    }
    setSubmitting(true);
    setCheckoutError('');
    // The form stays mounted until the data is read below.
    const form = e.currentTarget;
    try {
      if (!idempotencyKey.current && !await revalidateCart()) {
        setStep('cart');
        return;
      }
      idempotencyKey.current ??= crypto.randomUUID();
      if (isRobokassaTestUi) {
        const response = await fetch(apiUrl('/api/storefront/payments/robokassa/test'), {
          method: 'POST',
          credentials: apiCredentials(),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: cartItems.map(item => ({ productId: item.id, quantity: item.quantity })),
            deliveryMethod,
            paymentMethod,
          }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(typeof result.error === 'string' ? result.error : 'Тестовая оплата Robokassa не настроена.');
        }
        submitRobokassaForm(result.paymentForm);
        return;
      }

      if (isRealCheckoutEnabled && (!offerAccepted || !privacyConsent || !privacyPolicyVersion || !offerVersion)) {
        throw new Error('Для оформления нужны отдельное согласие и принятие оферты.');
      }

      const formData = new FormData(form);
      const field = (name: string) => String(formData.get(name) ?? '').trim();
      const response = await fetch(apiUrl('/api/inventory/checkout'), {
        method: 'POST',
        credentials: apiCredentials(),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cartItems.map(item => ({ productId: item.id, quantity: item.quantity })),
          idempotencyKey: idempotencyKey.current,
          additionalPhotosRequested,
          ...(isRealCheckoutEnabled ? {
            ...(additionalPhotosRequested ? { photoContact: photoContactPayload } : {}),
            deliveryMethod,
            fullName: `${field('firstName')} ${field('lastName')}`.trim(),
            email: field('email'),
            phone: field('phone'),
            deliveryCity: field('city'),
            deliveryAddress: field('address'),
            deliveryWithinMkadConfirmed,
            consent: privacyConsent,
            consentPolicyVersion: privacyPolicyVersion,
            offerAccepted,
            offerVersion,
          } : {}),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof result.error === 'string' ? result.error : 'Не удалось подтвердить наличие товара.');
      }
      if (isRealCheckoutEnabled) {
        const paymentResponse = await fetch(apiUrl('/api/storefront/payments/robokassa/create'), {
          method: 'POST',
          credentials: apiCredentials(),
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey.current,
          },
          body: JSON.stringify({ orderId: result.orderId, idempotencyKey: idempotencyKey.current, paymentMethod }),
        });
        const paymentResult = await paymentResponse.json().catch(() => ({}));
        if (!paymentResponse.ok) {
          throw new Error(typeof paymentResult.error === 'string' ? paymentResult.error : 'Не удалось подготовить оплату.');
        }
        rememberPendingOrder(String(result.orderId));
        submitRobokassaForm(paymentResult.paymentForm);
        return;
      }
      setOrderId(typeof result.orderId === 'string' ? result.orderId : '');
      clearCart();
      resetPhotoRequest(false);
      await refreshInventory();
      setStep('success');
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Не удалось оформить заказ.');
      if (isTestReservationMode) {
        await refreshInventory();
        setStep('cart');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (step === 'success') {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-32 text-center max-w-2xl">
          <div className="w-24 h-24 bg-primary text-primary-foreground rounded-full flex items-center justify-center mx-auto mb-8">
            <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
          </div>
          <h1 className="font-serif text-4xl mb-6">Тестовый резерв создан</h1>
          <p className="text-muted-foreground font-light mb-12 text-lg">
            Наличие проверено, товары зарезервированы. Оплата не производилась — онлайн-платёж ещё не подключён.
          </p>
          {orderId && (
            <p data-testid="text-order-reference" className="mb-8 text-sm text-muted-foreground">
              Номер заказа: {orderId.slice(0, 8).toUpperCase()}
            </p>
          )}
          <Link href="/catalog">
            <Button className="rounded-none uppercase tracking-widest text-xs h-14 px-12 bg-primary text-primary-foreground">
              Вернуться в каталог
            </Button>
          </Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="container mx-auto px-4 py-12 max-w-6xl">
        <h1 className="font-serif text-4xl mb-12">{step === 'cart' ? 'Корзина' : 'Оформление заказа'}</h1>

        {cartItems.length === 0 ? (
          <div className="py-24 text-center border-t border-border">
            <p className="text-muted-foreground mb-8 text-lg font-light">Ваша корзина пуста.</p>
            <Link href="/catalog">
              <Button className="rounded-none uppercase tracking-widest text-xs h-12 px-8 bg-primary text-primary-foreground">
                Перейти в каталог
              </Button>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            
            <div className="lg:col-span-8">
              {step === 'cart' ? (
                <div className="space-y-8">
                  {cartItems.some(item => reducedItems.some(line => line.id === item.id)) && (
                    <div role="status" data-testid="notice-cart-reduced" className="border border-border bg-muted/40 px-4 py-3 text-sm leading-relaxed">
                      Наличие изменилось, мы уменьшили количество:
                      {cartItems.filter(item => reducedItems.some(line => line.id === item.id)).map(item => (
                        <span key={item.id} className="block">{item.product.name} — {item.quantity} шт.</span>
                      ))}
                    </div>
                  )}
                  <div className="hidden md:grid grid-cols-12 gap-4 pb-4 border-b border-border text-xs uppercase tracking-widest text-muted-foreground">
                    <div className="col-span-6">Предмет</div>
                    <div className="col-span-3 text-center">Количество</div>
                    <div className="col-span-3 text-right">Сумма</div>
                  </div>
                  {cartItems.map(item => (
                    <div key={item.id} className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center pb-8 border-b border-border">
                      <div className="md:col-span-6 flex gap-6">
                        <Link href={`/product/${item.product.id}`}>
                          <div className="h-24 flex items-center shrink-0 cursor-pointer">
                            {item.product.images[0] && (
                              <img src={item.product.images[0]} alt={item.product.name} className="night-photo block w-auto h-auto max-w-24 max-h-24" />
                            )}
                          </div>
                        </Link>
                        <div className="flex flex-col justify-center">
                          <span className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">{item.product.brand}</span>
                          <Link href={`/product/${item.product.id}`}>
                            <h3 className="font-serif text-lg hover:text-muted-foreground transition-colors cursor-pointer line-clamp-2">{item.product.name}</h3>
                          </Link>
                          {soldOutIds.includes(item.id) ? (
                            <span className="text-xs text-destructive mt-1">Товар уже продан. Удалите его из корзины.</span>
                          ) : isUnavailable(item.id) ? (
                            <span className="text-xs text-destructive mt-1">Нет в доступном наличии. Удалите из корзины.</span>
                          ) : isAtLimit(item.id) ? (
                            <span className="text-xs text-muted-foreground mt-1">Это всё доступное количество.</span>
                          ) : null}
                          <span className="text-sm font-medium mt-2 md:hidden">
                            {item.product.price === null ? 'Цена уточняется' : formatPrice(item.product.price)}
                          </span>
                        </div>
                      </div>
                      
                      <div className="md:col-span-3 flex justify-start md:justify-center items-center">
                        <div className="flex items-center border border-border">
                          <button aria-label="Уменьшить количество" onClick={() => void updateQuantity(item.id, item.quantity - 1)} className="p-2 hover:bg-muted transition-colors">
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-10 text-center text-sm font-medium">{item.quantity}</span>
                          <button
                            aria-label="Увеличить количество"
                            disabled={!canIncreaseQuantity(item.id) || isCheckingQuantity(item.id) || soldOutIds.includes(item.id)}
                            onClick={() => void updateQuantity(item.id, item.quantity + 1)}
                            className="p-2 hover:bg-muted transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <div className="md:col-span-3 flex justify-between md:justify-end items-center">
                        <span className="text-lg font-medium hidden md:block">
                          {item.product.price === null ? 'Цена уточняется' : formatPrice(item.product.price * item.quantity)}
                        </span>
                        <button onClick={() => removeFromCart(item.id)} className="text-muted-foreground hover:text-destructive transition-colors ml-4 p-2">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <form id="checkout-form" onSubmit={handleCheckout} className="space-y-12">
                  {isRealCheckoutEnabled ? (
                    <div className="space-y-6">
                      <h3 className="font-serif text-2xl border-b border-border pb-4">Контактные данные</h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                          <Label htmlFor="firstName" className="text-xs uppercase tracking-widest text-muted-foreground">Имя *</Label>
                          <Input id="firstName" name="firstName" autoComplete="given-name" required className="rounded-none h-12 bg-transparent border-border" />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="lastName" className="text-xs uppercase tracking-widest text-muted-foreground">Фамилия *</Label>
                          <Input id="lastName" name="lastName" autoComplete="family-name" required className="rounded-none h-12 bg-transparent border-border" />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="email" className="text-xs uppercase tracking-widest text-muted-foreground">Email *</Label>
                          <Input id="email" name="email" type="email" autoComplete="email" required onChange={event => setOrderContact(current => ({ ...current, email: event.target.value }))} className="rounded-none h-12 bg-transparent border-border" />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="phone" className="text-xs uppercase tracking-widest text-muted-foreground">Телефон *</Label>
                          <Input id="phone" name="phone" type="tel" autoComplete="tel" required onChange={event => setOrderContact(current => ({ ...current, phone: event.target.value }))} className="rounded-none h-12 bg-transparent border-border" />
                        </div>
                      </div>
                    </div>
                  ) : isRobokassaTestUi ? (
                    <div className="space-y-3 border border-[#a58a57]/40 bg-[#a58a57]/10 p-4 text-sm">
                      <h3 className="font-serif text-xl">Тест Robokassa</h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Используются только товары и сумма из тестовой корзины. Контактные данные не запрашиваются,
                        заказ и резерв не создаются. Платёж должен быть только тестовым.
                      </p>
                    </div>
                  ) : isTestReservationMode ? (
                    <div className="space-y-3 border border-border bg-muted/30 p-4 text-sm">
                      <h3 className="font-serif text-xl">Тестовое резервирование</h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Для этой проверки контактные данные не нужны и не отправляются.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3 border border-border bg-muted/30 p-4 text-sm">
                      <h3 className="font-serif text-xl">Оформление заказа отключено</h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Форма откроется после подтверждения документов и готовности российской инфраструктуры.
                        Сейчас сайт не принимает персональные данные и оплату.
                      </p>
                    </div>
                  )}

                  <div className="space-y-6">
                    <h3 className="font-serif text-2xl border-b border-border pb-4">Способ получения</h3>
                    <fieldset className="space-y-3" data-testid="fieldset-delivery-method">
                      <legend className="sr-only">Выберите способ получения заказа</legend>
                      <label className="flex cursor-pointer items-start gap-3 border border-border p-4 hover:bg-muted/50">
                        <input
                          type="radio"
                          name="deliveryMethod"
                          value="mkad"
                          checked={deliveryMethod === 'mkad'}
                          onChange={() => setDeliveryMethod('mkad')}
                          data-testid="radio-delivery-mkad"
                          className="mt-1 accent-primary"
                        />
                        <span>
                          <span className="block font-medium">Курьер по Москве в пределах МКАД</span>
                          <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                            От 8 000 ₽ за товары — бесплатно; менее 8 000 ₽ — 490 ₽.
                          </span>
                        </span>
                      </label>
                      <label className="flex cursor-pointer items-start gap-3 border border-border p-4 hover:bg-muted/50">
                        <input
                          type="radio"
                          name="deliveryMethod"
                          value="pickup"
                          checked={deliveryMethod === 'pickup'}
                          onChange={() => setDeliveryMethod('pickup')}
                          data-testid="radio-delivery-pickup"
                          className="mt-1 accent-primary"
                        />
                        <span>
                          <span className="block font-medium">Самовывоз — бесплатно</span>
                          <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                            По предварительному звонку. Москва, Садовническая ул., д. 57, стр. 1. Только выдача оплаченных заказов, шоурум не предусмотрен.
                          </span>
                        </span>
                      </label>
                      <label className="flex cursor-pointer items-start gap-3 border border-border p-4 hover:bg-muted/50">
                        <input
                          type="radio"
                          name="deliveryMethod"
                          value="outside_mkad"
                          checked={deliveryMethod === 'outside_mkad'}
                          onChange={() => setDeliveryMethod('outside_mkad')}
                          data-testid="radio-delivery-outside-mkad"
                          className="mt-1 accent-primary"
                        />
                        <span>
                          <span className="block font-medium">Доставка за МКАД</span>
                          <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                            Стоимость и сроки согласуем индивидуально до оплаты.
                          </span>
                        </span>
                      </label>
                      <label className="flex cursor-pointer items-start gap-3 border border-border p-4 hover:bg-muted/50">
                        <input
                          type="radio"
                          name="deliveryMethod"
                          value="russia_cdek"
                          checked={deliveryMethod === 'russia_cdek'}
                          onChange={() => setDeliveryMethod('russia_cdek')}
                          data-testid="radio-delivery-cdek"
                          className="mt-1 accent-primary"
                        />
                        <span>
                          <span className="block font-medium">Доставка по России · СДЭК</span>
                          <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                            По тарифам СДЭК; стоимость и сроки согласуем до оплаты.
                          </span>
                        </span>
                      </label>
                    </fieldset>

                    {deliveryMethod === 'mkad' && (
                      <div className="space-y-6">
                        <div className="space-y-2">
                          <Label htmlFor="city" className="text-xs uppercase tracking-widest text-muted-foreground">Город *</Label>
                          <Input id="city" name="city" required={isRealCheckoutEnabled} defaultValue="Москва" className="rounded-none h-12 bg-transparent border-border" />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="address" className="text-xs uppercase tracking-widest text-muted-foreground">Улица, дом, квартира *</Label>
                          <Input id="address" name="address" autoComplete="street-address" required={isRealCheckoutEnabled} className="rounded-none h-12 bg-transparent border-border" />
                        </div>
                        {!isRealCheckoutEnabled && (
                          <div className="space-y-2">
                            <Label htmlFor="comment" className="text-xs uppercase tracking-widest text-muted-foreground">Комментарий курьеру</Label>
                            <Input id="comment" className="rounded-none h-12 bg-transparent border-border" />
                          </div>
                        )}
                        <DeliveryExceptionsNotice className="text-xs italic leading-relaxed text-muted-foreground" />
                        {isRealCheckoutEnabled && (
                          <label className="flex items-start gap-3 text-xs leading-relaxed text-muted-foreground">
                            <Checkbox
                              checked={deliveryWithinMkadConfirmed}
                              onCheckedChange={(checked) => setDeliveryWithinMkadConfirmed(checked === true)}
                              className="mt-0.5"
                            />
                            <span>Подтверждаю, что адрес находится в пределах МКАД.</span>
                          </label>
                        )}
                      </div>
                    )}

                    {deliveryMethod === 'outside_mkad' || deliveryMethod === 'russia_cdek' ? (
                      <p className="border-l border-border pl-4 text-sm leading-relaxed text-muted-foreground">
                        Сумма доставки пока не рассчитана, поэтому оформить и оплатить этот способ онлайн нельзя. Согласуйте стоимость и срок до оплаты через{" "}
                        <Link href="/contacts" className="underline underline-offset-2 hover:text-foreground">контакты ALTAMO</Link>.
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-6">
                    <h3 className="font-serif text-2xl border-b border-border pb-4">Способ оплаты</h3>
                    <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="fieldset-payment-method">
                      <legend className="sr-only">Выберите способ оплаты</legend>
                      <label
                        data-testid="label-payment-card"
                        className={`flex cursor-pointer items-start gap-3.5 border p-5 night-option transition-colors bg-white ${
                          paymentMethod === 'card'
                            ? 'night-option-selected border-black bg-neutral-50/60'
                            : 'border-border hover:border-foreground/50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          value="card"
                          checked={paymentMethod === 'card'}
                          onChange={() => setPaymentMethod('card')}
                          data-testid="radio-payment-card"
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                            paymentMethod === 'card' ? 'border-black' : 'border-neutral-400'
                          }`}
                        >
                          {paymentMethod === 'card' && <span className="h-2 w-2 rounded-full bg-black" />}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="flex items-center gap-2 font-medium text-sm text-black">
                            <CreditCard className="h-4 w-4 stroke-[1.5] shrink-0 text-black" />
                            <span>Банковская карта</span>
                          </span>
                          <span className="mt-1.5 block text-xs leading-relaxed text-neutral-600">
                            Мир, Visa, Mastercard · прямой переход к вводу данных карты
                          </span>
                        </span>
                      </label>

                      <label
                        data-testid="label-payment-sbp"
                        className={`flex cursor-pointer items-start gap-3.5 border p-5 night-option transition-colors bg-white ${
                          paymentMethod === 'sbp'
                            ? 'night-option-selected border-black bg-neutral-50/60'
                            : 'border-border hover:border-foreground/50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          value="sbp"
                          checked={paymentMethod === 'sbp'}
                          onChange={() => setPaymentMethod('sbp')}
                          data-testid="radio-payment-sbp"
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                            paymentMethod === 'sbp' ? 'border-black' : 'border-neutral-400'
                          }`}
                        >
                          {paymentMethod === 'sbp' && <span className="h-2 w-2 rounded-full bg-black" />}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="flex items-center gap-2 font-medium text-sm text-black">
                            <QrCode className="h-4 w-4 stroke-[1.5] shrink-0 text-black" />
                            <span>СБП</span>
                          </span>
                          <span className="mt-1.5 block text-xs leading-relaxed text-neutral-600">
                            Система быстрых платежей · QR-код или приложение банка
                          </span>
                        </span>
                      </label>
                    </fieldset>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      100% предоплата онлайн. Оплата курьеру и при самовывозе не предусмотрена.
                    </p>
                    {isRobokassaTestUi && (
                      <p className="border border-[#a58a57]/40 bg-[#a58a57]/10 p-4 text-xs leading-relaxed text-foreground">
                        Тестовый платёж без заказа и передачи контактных данных. Если платёжная форма показывает обычный режим, закройте её и сообщите владельцу магазина.
                      </p>
                    )}
                    {isTestReservationMode && (
                      <p className="border border-[#a58a57]/40 bg-[#a58a57]/10 p-4 text-xs leading-relaxed text-foreground">
                        Тестовый режим: Платёжная система ещё не подключена. Подтверждение проверяет наличие и создаёт только резерв — деньги не списываются.
                      </p>
                    )}
                    {!isRobokassaTestUi && !isTestReservationMode && !isRealCheckoutEnabled && (
                      <p className="border border-border bg-muted/40 p-4 text-xs leading-relaxed text-muted-foreground">
                        Оформление станет доступно после подключения онлайн-оплаты.
                      </p>
                    )}
                  </div>
                  {isRealCheckoutEnabled && (
                    <div className="space-y-4 border-t border-border pt-5 text-xs leading-relaxed text-muted-foreground">
                      <label className="flex cursor-pointer items-start gap-3">
                        <Checkbox checked={offerAccepted} onCheckedChange={(checked) => setOfferAccepted(checked === true)} className="mt-0.5" />
                        <span>Принимаю <Link href="/offer" className="underline underline-offset-2">публичную оферту</Link>.</span>
                      </label>
                      <label className="flex cursor-pointer items-start gap-3">
                        <Checkbox checked={privacyConsent} onCheckedChange={(checked) => setPrivacyConsent(checked === true)} className="mt-0.5" />
                        <span>
                          Отдельно соглашаюсь на обработку персональных данных для оформления и исполнения заказа.
                          <Link href="/personal-data-consent" className="ml-1 underline underline-offset-2">Текст согласия</Link>
                          {" · "}
                          <Link href="/privacy" className="underline underline-offset-2">Политика</Link>
                        </span>
                      </label>
                    </div>
                  )}
                  <div className="border-t border-border pt-6 text-xs leading-relaxed text-muted-foreground">
                    {isRealCheckoutEnabled ? (
                      <>
                        Перед оформлением заказа ознакомьтесь с{" "}
                        <Link href="/payment-delivery" className="underline underline-offset-2 hover:text-foreground">условиями оплаты и доставки</Link>.
                      </>
                    ) : (
                      <>
                        До запуска оформления ознакомьтесь с{" "}
                        <Link href="/payment-delivery" className="underline underline-offset-2 hover:text-foreground">условиями оплаты и доставки</Link>.
                      </>
                    )}
                  </div>
                </form>
              )}
            </div>

            <div className="lg:col-span-4">
              <div className={`bg-secondary/50 border border-border p-8 ${
                // The expanded fields make the summary taller than the screen: let it scroll.
                step === 'checkout' && additionalPhotosRequested ? '' : 'sticky top-32'
              }`}>
                <h3 className="font-serif text-2xl mb-6">Ваш заказ</h3>
                
                {step === 'checkout' && (
                  <div className="mb-6 space-y-4 max-h-64 overflow-auto pr-2">
                    {cartItems.map(item => (
                      <div key={item.id} className="flex gap-4 text-sm">
                        <div className="h-12 flex items-center shrink-0">
                          {item.product.images[0] && (
                            <img
                              src={item.product.images[0]}
                              alt={item.product.name}
                              className="night-photo block w-auto h-auto max-w-12 max-h-12"
                            />
                          )}
                        </div>
                        <div>
                          <p className="font-medium line-clamp-1">{item.product.name}</p>
                          <p className="text-muted-foreground">
                            {item.product.price === null ? 'Цена уточняется' : `${item.quantity} × ${formatPrice(item.product.price)}`}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-4 text-sm font-light mb-8 pt-6 border-t border-border">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Стоимость товаров</span>
                    <span>{formatPrice(subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      {deliveryMethod === 'pickup' ? 'Самовывоз' : 'Доставка'}
                    </span>
                    <span className="text-right">
                      {delivery === null
                        ? 'Стоимость согласуется до оплаты'
                        : delivery === 0
                          ? 'Бесплатно'
                          : formatPrice(delivery)}
                    </span>
                  </div>
                  <div className="border-t border-border pt-4 mt-4 flex justify-between font-serif text-2xl text-foreground">
                    <span>К оплате</span>
                    <span>{total === null ? 'После расчёта' : formatPrice(total)}</span>
                  </div>
                </div>

                {step === 'checkout' && (
                  <div className="mb-6 space-y-4 border-t border-border pt-5">
                  <label
                    htmlFor="additional-photos-requested"
                    data-testid="label-additional-photos-request"
                    className="flex cursor-pointer items-start gap-3"
                  >
                    <Checkbox
                      id="additional-photos-requested"
                      checked={additionalPhotosRequested}
                      onCheckedChange={(checked) => resetPhotoRequest(checked === true)}
                      data-testid="checkbox-additional-photos-request"
                      className="mt-0.5"
                    />
                    <span className="space-y-1">
                      <span className="block text-sm font-medium leading-snug">
                        Получить дополнительные фотографии перед {deliveryMethod === 'pickup' ? 'самовывозом' : 'отправкой'}
                      </span>
                      <span className="block text-xs leading-relaxed text-muted-foreground">
                        Мы свяжемся с вами после оформления заказа и направим подробные фотографии приобретённых изделий.
                      </span>
                    </span>
                  </label>
                  {isRealCheckoutEnabled && additionalPhotosRequested && (
                    <CheckoutPhotoContact
                      value={photoContact}
                      contactValue={photoContactValue}
                      errors={photoErrors}
                      onChange={next => { setPhotoContact(next); setPhotoErrors({}); }}
                    />
                  )}
                  </div>
                )}

                {step === 'cart' ? (
                  <Button 
                    className="w-full bg-primary text-primary-foreground hover:bg-primary/90 rounded-none h-14 uppercase tracking-widest text-xs group"
                    disabled={hasUnpricedItems || hasUnavailableItems}
                    onClick={() => void revalidateCart().then(ok => { if (ok) setStep('checkout'); })}
                  >
                    Оформить заказ
                    <ArrowRight className="ml-2 h-4 w-4 group-hover:translate-x-1 transition-transform" />
                  </Button>
                ) : (
                  <Button 
                    form="checkout-form"
                    type="submit"
                    disabled={
                      submitting
                      || hasUnavailableItems
                      || delivery === null
                      || (!isTestReservationMode && !isRobokassaTestUi && !isRealCheckoutEnabled)
                      || (isRealCheckoutEnabled && (
                        !offerAccepted
                        || !privacyConsent
                        || !privacyPolicyVersion
                        || !offerVersion
                        || (deliveryMethod === 'mkad' && !deliveryWithinMkadConfirmed)
                      ))
                    }
                    className="night-primary w-full bg-black text-white hover:bg-black/90 rounded-none h-14 uppercase tracking-widest text-xs"
                  >
                    {submitting
                      ? (isRobokassaTestUi ? 'Готовим тестовую оплату…' : 'Проверяем наличие…')
                      : delivery === null
                        ? 'Сначала согласуйте доставку'
                        : isRobokassaTestUi
                          ? (paymentMethod === 'sbp' ? 'Тестовая оплата · СБП' : 'Тестовая оплата · Карта')
                          : isRealCheckoutEnabled
                            ? (paymentMethod === 'sbp' ? 'Оплатить через СБП' : 'Оплатить картой')
                        : isTestReservationMode
                          ? (paymentMethod === 'sbp' ? 'Проверить и зарезервировать · СБП' : 'Проверить и зарезервировать · Карта')
                          : 'Оплата пока недоступна'}
                  </Button>
                )}
                {checkoutError && (
                  <p role="alert" className="text-sm text-destructive mt-4">{checkoutError}</p>
                )}
                
                {step === 'checkout' && (
                  <Button 
                    variant="ghost" 
                    className="w-full mt-4 rounded-none uppercase tracking-widest text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => setStep('cart')}
                  >
                    Вернуться в корзину
                  </Button>
                )}
              </div>
            </div>

          </div>
        )}
      </div>
    </Layout>
  );
}
