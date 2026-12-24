# Включение платежей Robokassa

Секреты вводит только владелица в Yandex Cloud. Не присылать их в чат и не добавлять в Replit.

## Рабочие пароли (Yandex Lockbox)

Новый секрет не нужен: используется тот же, где лежат тестовые пароли.

1. https://console.yandex.cloud/ → нужный каталог → **Lockbox** → имя секрета.
2. **Версии** → **Добавить версию**.
3. Версия должна содержать все ключи сразу: `ROBOKASSA_TEST_PASSWORD_1`, `ROBOKASSA_TEST_PASSWORD_2`,
   `ROBOKASSA_PASSWORD_1`, `ROBOKASSA_PASSWORD_2` (`ROBOKASSA_PASSWORD_3` — только для возвратов через API).
4. **Добавить версию**.

`MerchantLogin` (`altamo`) не является секретом; его задаёт скрипт.

## Кабинет Robokassa (проверить)

- Алгоритм расчёта хеша: SHA256.
- ResultURL: `https://api.altamo.store/api/storefront/payments/robokassa/result`, POST.
- SuccessURL: `https://api.altamo.store/api/storefront/payments/robokassa/return/success`.
- FailURL: `https://api.altamo.store/api/storefront/payments/robokassa/return/fail`.
- Кредит, рассрочка и оплата частями выключены. Код запрашивает только `BankCard` или `SBP`,
  но окончательно это ограничивается настройками магазина.
- СНО: УСН «доходы», без НДС.

## Команды на сервере (root)

`deploy/yandex-cloud/go-live-robokassa.sh`: `prepare`, `on`, `off`. Запускать только копию из `/root`
с проверенной SHA-256, не из `/opt/altamo`.

- `prepare` передаёт рабочие пароли подписанту; платежи остаются выключенными.
- `on` требует разрешения на ПДн и заказы, версии документов, проверенную внешнюю копию базы,
  таблицы платежей и ввод слова `ВКЛЮЧИТЬ`. При ошибке возвращает прежние настройки.
- `off` — откат: новые платежи запрещены, поздние уведомления по уже выставленным счетам принимаются.
  Не переключать при откате `ROBOKASSA_TEST_MODE` обратно в `true`.

## До открытия заказов (скрипт этого не делает)

- Утвердить политику и оферту, подать уведомление Роскомнадзора.
- Отдельно разрешить сбор ПДн и обработку заказов на сервере.
- Включить оформление в сборке витрины: значения `VITE_*` из `cart.tsx` в `/etc/altamo-deploy/build.env`,
  затем новая сборка.
- Решить вопрос второго чека: первый чек формируется как предоплата (`full_prepayment`),
  итоговый при передаче товара выключен (`ROBOKASSA_SECOND_RECEIPT_ENABLED=false`).
  Уточнить порядок в Robokassa.
