# Подготовка безопасного подключения рабочих паролей Робокассы

Цель: полностью исключить косвенный доступ Replit к рабочим секретам Робокассы (через управление ВМ Yandex Cloud и через автодеплой с правами `root`), сохранив удобное управление сайтом, каталогом, ценами, фотографиями и публикацией через Replit Agent.

**Важно:** существующие ключи не удаляются до полной проверки нового механизма. Рабочие пароли, реальные платежи и сбор ПДн на этом этапе не включаются.

---

## Что изолируется

1. **Автодеплой на ВМ `altamo-api`** (скрипт `deploy/yandex-cloud/harden-live-secrets.sh`):
   - `altamo-sync.service` переводится с `User=root` на отдельного непривилегированного пользователя `altamo-deploy` (не входит в группу `altamo` и не имеет прав `root`).
   - Исполняемые скрипты выносятся в неизменяемый каталог `/usr/local/libexec/altamo/` (`root:root`), вне синхронизируемого из Git каталога `/opt/altamo`.
   - `/opt/altamo/.env` и `/etc/altamo/robokassa-live.env` имеют права `root:altamo 0640` — пользователь `altamo-deploy` не может их читать.
   - Сетевой доступ `altamo-deploy` к метаданным ВМ (`169.254.169.254`, откуда выдаётся токен `altamo-vm-lockbox`) блокируется постоянным сервисом `altamo-metadata-guard.service` (`iptables`).
   - `altamo-deploy` может запускать через `sudo` только 2 фиксированные команды без аргументов: локальный бэкап БД (`pre-sync-backup.sh`) и перезапуск `altamo-api` с проверкой здоровья (`reload-altamo-api.sh`).
   - Автоматическая публикация сайта, каталога, цен и фотографий через `origin/prod-ru` и `altamo-assets-ru-2026` сохраняется полностью.

2. **Права Replit в Yandex Cloud** (разделение ключей):
   - Для загрузки фотографий из Replit нужен только отдельный узкий сервисный аккаунт **`altamo-assets-uploader`** с единственной ролью **`storage.editor` на бакет `altamo-assets-ru-2026`** (без ролей `compute.*`, `lockbox.*`, `iam.*`, `mdb.*`).
   - Старый ключ `ajep8s64d9qcu06fo6ll` (который видит ВМ `altamo-api`) отзывается **только после** проверки загрузки фото и публикации с новым ключом.

---

## Порядок действий (21–22 декабря)

### Шаг 1. Применить изоляцию на российском сервере `altamo-api`
Откройте консоль ВМ `altamo-api` в Yandex Cloud (Serial Console / SSH под вашим аккаунтом) и выполните после синхронизации `prod-ru`:
```bash
sudo bash /opt/altamo/deploy/yandex-cloud/harden-live-secrets.sh
```
Скрипт автоматически проверит, что `altamo-deploy`:
- не может прочитать `/opt/altamo/.env`;
- не может прочитать `/etc/altamo/robokassa-live.env`;
- не может обратиться к `169.254.169.254`;
- успешно выполняет автосинхронизацию с `origin/prod-ru`, а `altamo-api` отвечает `OK`.

### Шаг 2. Создать узкий сервисный аккаунт для загрузки фото из Replit
В консоли Yandex Cloud → **IAM → Сервисные аккаунты**:
1. Создайте сервисный аккаунт `altamo-assets-uploader` (без ролей на каталог!).
2. Откройте **Object Storage → бакет `altamo-assets-ru-2026` → Права доступа** и назначьте `altamo-assets-uploader` роль **`storage.editor`** только на этот бакет.
3. Выпустите авторизованный ключ JSON для `altamo-assets-uploader`.
4. **Не удаляя старый ключ**, замените значение `YANDEX_CLOUD_SERVICE_ACCOUNT_KEY` в Replit Secrets на новый JSON и проверьте:
   - загрузку фото (`node scripts/sync-assets-to-yc.mjs`);
   - публикацию изменений сайта (`bash scripts/push-catalog-to-russia.sh`).

### Шаг 3. Отозвать лишние права у старого ключа (только после успешного Шага 2)
В Yandex Cloud → **IAM → Сервисные аккаунты → `ajep8s64d9qcu06fo6ll`**:
- снимите роли `compute.*` (или удалите старый сервисный аккаунт целиком).

### Шаг 4. Подключение рабочих паролей Робокассы (после активации магазина)
1. В Yandex Lockbox создайте отдельный секрет `altamo-robokassa-live` с ключами `ROBOKASSA_PASSWORD_1` и `ROBOKASSA_PASSWORD_2`.
2. Выдайте роль `lockbox.payloadViewer` **только на этот секрет** сервисному аккаунту ВМ `altamo-vm-lockbox`.
3. На ВМ `altamo-api` запишите ID секрета в защищённый файл `/etc/altamo/lockbox-live.conf` (`root:root 0600`):
   ```bash
   echo 'ALTAMO_LOCKBOX_ROBOKASSA_LIVE_SECRET_ID=<ID_СЕКРЕТА>' | sudo tee /etc/altamo/lockbox-live.conf >/dev/null
   sudo chmod 600 /etc/altamo/lockbox-live.conf
   sudo systemctl start altamo-lockbox-sync.service
   ```
   Синхронизатор запишет рабочие пароли строго в `/etc/altamo/robokassa-live.env` (`root:altamo 0640`), полностью изолированный от автодеплоя и Replit.
