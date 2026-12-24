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

## Запуск на сервере (один сценарий, root)

Выполняет владелица или уполномоченный администратор после восстановления доступа:

```
sudo install -m 700 /opt/altamo/deploy/yandex-cloud/launch.sh /root/ && echo "8982b0b9b38578565fd645ef25d0b0f30bd4670d4715e8fd65f053ec2c30966a  /root/launch.sh" | sudo sha256sum -c && sudo bash /root/launch.sh
```

`launch.sh` сверяет SHA-256 всех вызываемых файлов и по очереди выполняет `finish-setup.sh`
(копия с пробным восстановлением в отдельную базу, Lockbox, вход в почту, аудит), добавляет
недостающие таблицы (`payment-schema.sql`, одной транзакцией), ставит проверенный подписант и
передаёт ему рабочие пароли из текущей версии Lockbox. Заказы, платежи и письма не включаются.

- `sudo bash /root/launch.sh open` — только после отдельного согласия владелицы; спрашивает версии
  документов и слова `ОТКРЫТЬ`, `ВКЛЮЧИТЬ`; при ошибке возвращает закрытое состояние.
- `sudo bash /root/launch.sh close` — прекратить новые заказы и платежи.
- `sudo bash /root/launch.sh rollback` — отменить подготовку (только при закрытом магазине).

## До `open`

- Утвердить оферту, политику и согласие; подать уведомление Роскомнадзора.
- Уточнить в Robokassa порядок второго чека: первый чек — `full_prepayment`, автоматический
  итоговый выключен (`ROBOKASSA_SECOND_RECEIPT_ENABLED=false`).

## Известные ограничения

- Неоплаченный заказ держит товар в резерве, пока владелица не отменит его. Перед отменой проверить
  в кабинете Robokassa, что оплаты нет.
- Письма покупателям выключены: номер заказа показывается на странице после оплаты.
