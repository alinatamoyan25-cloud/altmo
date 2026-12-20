# Защита рабочих секретов Робокассы на сервере ALTAMO

Цель: полностью исключить прямой и косвенный доступ кода, автоматически обновляемого из Replit, к рабочим паролям Робокассы (`ROBOKASSA_PASSWORD_1`, `ROBOKASSA_PASSWORD_2`, `ROBOKASSA_PASSWORD_3`) и токенам Yandex Lockbox — сохранив полноценное управление сайтом, каталогом, фотографиями, ценами и публикациями через Replit.

**Важно:** существующие ключи не удаляются до полной проверки нового механизма. Рабочие пароли, реальные платежи и сбор ПДн на этом этапе не включаются.

---

## Как устроена трёхконтурная изоляция на ВМ `altamo-api`

1. **`altamo-deploy` (автообновление сайта, каталога, фото и API из `origin/prod-ru`)**:
   - Не входит в группы `altamo`, `altamo-pay` и `sudo`.
   - Запускает неизменяемые скрипты из `/usr/local/libexec/altamo/` (вне `/opt/altamo`).
   - Не может читать `/opt/altamo/.env`, `/etc/altamo/robokassa-live.env`, сокет подписанта и `169.254.169.254`.
   - Имеет право `sudo` ровно на две фиксированные команды без аргументов: `pre-sync-backup.sh` и `reload-altamo-api.sh`.

2. **`altamo` (веб-API `altamo-api.service`)**:
   - Запускает обновляемый код `artifacts/api-server`, но **НЕ загружает `/etc/altamo/robokassa-live.env`** и не имеет доступа на чтение этого файла.
   - Заблокирован от `169.254.169.254` через `altamo-metadata-guard.service` (`iptables`).
   - Для рабочих подписей и проверок Робокассы обращается только к локальному Unix-сокету `/run/altamo-pay/signer.sock`, который никогда не возвращает сами пароли.

3. **`altamo-pay` (неизменяемый локальный подписант `altamo-robokassa-signer.service`)**:
   - Код расположен в `/usr/local/libexec/altamo/robokassa-signer.mjs` (`root:altamo-pay 0750`, вне `/opt/altamo`).
   - Единственный сервис, которому доступен `/etc/altamo/robokassa-live.env` (`root:altamo-pay 0640`).
   - Также заблокирован от `169.254.169.254`; пароли в него синхронизирует только `root`-сервис `altamo-lockbox-sync.service` из неизменяемого `/usr/local/libexec/altamo/sync-lockbox-robokassa.mjs`.

---

## Резервный вариант восстановления (откат)

Перед применением изоляции автоматически сохраняется полная резервная копия конфигурации и дамп БД в `/var/backups/altamo/pre-hardening-<дата>/`.
- При любой ошибке во время установки срабатывает автоматический откат.
- Для ручного отката в любое время достаточно одной команды на ВМ:
  ```bash
  sudo bash /usr/local/libexec/altamo/rollback-hardening.sh
  ```

---

## Разделение прав в Yandex Cloud (минимум прав на бакет)

Для загрузки фотографий из Replit используется отдельный сервисный аккаунт **`altamo-assets-uploader`**:
- Без ролей на каталог.
- Единственная роль: **`storage.editor` исключительно на бакет `altamo-assets-ru-2026`**.
- Старый ключ `ajep8s64d9qcu06fo6ll` не удаляется, пока новый ключ не будет проверен в Replit (`node scripts/sync-assets-to-yc.mjs` и `bash scripts/push-catalog-to-russia.sh`).
