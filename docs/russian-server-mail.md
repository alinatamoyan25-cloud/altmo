# Почта и проверки российского сервера

Выполняется только на российском сервере и только после согласованной публикации в `prod-ru`.

Копии базы с пробным восстановлением, защитные заголовки, обновления ОС, почта и проверка
безопасности объединены в `deploy/yandex-cloud/finish-setup.sh`. Запускать только проверенную
по SHA-256 копию из `/root`: папка `/opt/altamo` доступна на запись пользователю автообновления.

```
sudo install -m 700 /opt/altamo/deploy/yandex-cloud/finish-setup.sh /root/ && echo "<SHA-256>  /root/finish-setup.sh" | sudo sha256sum -c && sudo bash /root/finish-setup.sh
```

1. Пароль ящика: `sudo bash /opt/altamo/deploy/yandex-cloud/set-smtp-password.sh`
2. TLS и вход: `sudo node --env-file=/opt/altamo/.env /opt/altamo/artifacts/api-server/smtp-check.mjs`
3. Синтетическое письмо на info@altamo.store: та же команда с `--send`. Проверить в заголовках `dkim=pass`, `spf=pass`, `dmarc=pass`.
4. Подпись Robokassa: в `https://api.altamo.store/api/storefront/readiness` должно быть `"robokassaHashAlgorithm":"SHA256"`. SHA256 должен быть выбран и в кабинете Robokassa.
5. Версии: `git -C /opt/altamo rev-parse HEAD` и `pnpm --dir /opt/altamo why body-parser`.
6. Периметр: порт 8080 не должен открываться из интернета; перед API только один прокси (Nginx).

## Очередь писем

- Выключена, пока `ALTAMO_ORDER_EMAILS_ENABLED` не равно `true` и не открыты флаги персональных данных и заказов.
- Для включения обязательна дата `ALTAMO_ORDER_EMAILS_SINCE`: более ранние уведомления не отправляются.
- Состояния строки `order_email_notifications`: `prepared` (ждёт), `sent` (принято SMTP), `failed` (не подтверждено).
- `failed` автоматически не повторяется. Перед возвратом в `prepared` убедиться по журналу API и ящику, что письмо не ушло.
- Перед включением: в письмах о заказе пока нет фотографий товаров.
