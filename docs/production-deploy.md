# Ручной деплой production

Production обновляется вручную через GitHub Actions. Обычный деплой не требует подключения к серверу.

## Запуск

1. Дождитесь успешного запуска workflow **CI** для текущего коммита `release/initial` после push. Убедитесь, что задача `publish-images` тоже завершилась успешно.
2. Откройте **Actions → Ручной деплой production → Run workflow**.
3. Выберите ветку `release/initial`, оставьте поле `ci_run_id` пустым и нажмите **Run workflow**. Workflow выберет успешный CI для коммита, на который ветка указывала в момент запуска. Если такой CI не найден, деплой остановится.
4. Дождитесь результата задачи **Проверить образы и выполнить деплой**. Откройте сайт и проверьте объявления и изображения.

Чтобы явно выбрать предыдущую версию, можно указать числовой ID успешного запуска CI в поле `ci_run_id`. Его можно взять из адреса запуска: `.../actions/runs/123456789`. Это не номер коммита и не номер запуска с символом `#`. Развёртывание старой версии не отменяет миграции базы: заранее проверьте совместимость схемы.

Workflow проверяет выбранный CI и артефакт `deploy-images-<commit>`, затем запускает SSM-документ `GetSosed-DeployProduction`. Артефакты хранятся ограниченное время: для удалённого или истёкшего артефакта потребуется доступный успешный запуск CI с артефактом.

## Яндекс Карты

В кабинете разработчика Яндекса создайте ключ для JavaScript API 2.1 и HTTP
Геокодера. Настройте ограничение по HTTP Referer для `flatfellow.com`
(на время переезда оставьте и `get-sosed.duckdns.org`).
Браузер обращается к Яндексу напрямую, поэтому ограничение по IP сервера EC2
для этих запросов не подходит. Проверьте доступность обоих API для ключа.

В GitHub откройте **Settings → Secrets and variables → Actions → Variables →
New repository variable**. Укажите имя `VITE_YANDEX_API_KEY` и значение ключа.
Ключ используется в браузере и будет виден в собранном JavaScript; он не является
серверным секретом. Ограничьте его использование доменом приложения.

CI передаёт переменную как build argument в Docker-сборку публикуемого клиента.
После добавления или изменения переменной запустите новый CI для
`release/initial` (либо повторите весь запуск CI), затем вручную задеплойте
его образы. Повторный деплой старого образа или изменение `production.env`
не добавляет ключ в уже собранный клиент. Без переменной карта и геокодирование
остаются отключёнными; создание объявления по текстовому адресу доступно.

Для проверки создайте объявление с настоящим городом и адресом, откройте его
и проверьте метку в разделе «Расположение». В инструментах разработчика браузера
проверьте успешный запрос к `geocode-maps.yandex.ru` при публикации и загрузку
`api-maps.yandex.ru` при просмотре карты. Ошибка геокодера сейчас не прерывает
публикацию: объявление может сохраниться без координат. У существующих объявлений
координаты автоматически не заполняются.

## Что происходит на сервере

SSM запускает `/usr/local/lib/get-sosed/deploy-production.sh`. Сценарий скачивает образы клиента и сервера по digest, сохраняет копию базы в `~/get-sosed-production/backups/`, применяет миграции, обновляет контейнеры и проверяет ответ API на локальном адресе.

Копия базы перед деплоем хранится на том же EC2; она не заменяет копию вне сервера. Сценарий не сохраняет загруженные изображения и не восстанавливает базу автоматически. Перед миграциями важно иметь актуальные копии базы и файлов в отдельном месте и понимать совместимость миграций со старой версией приложения. Во время переключения контейнеров сайт может быть недоступен.

Код сценария в репозитории находится в `scripts/deploy-production.sh`, но сервер выполняет установленную копию в `/usr/local/lib/get-sosed/`. Коммит или деплой образов не обновляет эту копию автоматически. Конфигурация Compose и Caddy на сервере также не обновляется автоматически при деплое образов.

## Перед первым деплоем MVP (волна 1)

Новые образы сервера не стартуют со старой конфигурацией сервера, а старый
сценарий деплоя проверяет удалённый `GET /api/listings`. Выполните на EC2 строго
в этом порядке, до запуска деплоя образов:

1. Сделайте резервную копию базы и каталога изображений вне сервера.
2. Дополните `production.env` переменными из раздела ниже: `PUBLIC_URL`,
   `SMTP_HOST`, `SMTP_FROM` и остальными по необходимости.
3. Обновите на сервере `compose.production.yaml` и `Caddyfile` из репозитория.
4. Переустановите `scripts/deploy-production.sh` и `scripts/backup.sh` в
   `/usr/local/lib/get-sosed/` и включите cron для `backup.sh` (раздел
   «Резервные копии»).
5. Добавьте `VITE_SUPPORT_EMAIL` в GitHub Variables.
6. Только после этого запускайте деплой образов.

Не выкатывайте серверные изменения волны 1 без клиентских изменений F3:
регистрация требует поле `consent`, а форма клиента начнёт его отправлять
только в F3.

## Если деплой завершился с ошибкой

Откройте шаг **Запустить деплой и дождаться результата** в GitHub Actions и найдите последнюю выполненную операцию. По ID команды из лога можно посмотреть результат в **AWS Systems Manager → Run Command → Command history**.

Не запускайте повторный деплой, пока не ясно, на каком этапе возникла ошибка. Миграции могли уже изменить базу или контейнеры могли обновиться частично; автоматического отката нет. Если ожидание в GitHub прервалось или workflow отменили, отдельно проверьте состояние команды в Systems Manager: отмена workflow не подтверждает остановку команды на сервере.

Токен GHCR хранится в Systems Manager Parameter Store как SecureString. Не копируйте его значение в репозиторий, логи или обращения за помощью.

## Переменные окружения почты и прокси

Подключение почты (SMTP.bz, DNS на Cloudflare) и перенос сайта на
`flatfellow.com` описаны в `docs/smtp-bz-setup.md`.

В `production.env` на сервере обязательны `PUBLIC_URL` (без `/` в конце,
например `https://flatfellow.com`), `SMTP_HOST` и `SMTP_FROM`; без них
(а также без секретов токенов и настроек БД) сервер не стартует. Остальные:
`SUPPORT_EMAIL`, `SMTP_PORT` (587 по умолчанию), `SMTP_SECURE` (`true` для
порта 465), `SMTP_USER`, `SMTP_PASS`. Если `SMTP_SECURE` не `true`, а `SMTP_USER`
задан, сервер требует STARTTLS и не отправляет логин и пароль по открытому
соединению (без STARTTLS отправка завершается ошибкой); без `SMTP_USER`
(например, Mailpit в локальном стенде) шифрование не требуется. `TRUST_PROXY_HOPS=2` (Caddy и nginx)
задан в `compose.production.yaml`. Для клиента добавьте в GitHub Variables
`VITE_SUPPORT_EMAIL`. Проверка живости: `curl http://127.0.0.1:8082/api/health`
должен вернуть `{"status":"ok"}`.

## Резервные копии

`scripts/backup.sh` сохраняет `pg_dump` (формат custom) и архив тома с
изображениями в `~/get-sosed-production/backups/` (`db-<время>.dump`,
`images-<время>.tar.gz`) и удаляет файлы старше `BACKUP_RETENTION_DAYS`
(по умолчанию 14). Маска `db-*.dump` также подходит к копиям
`db-pre-deploy-*` (их создаёт деплой перед миграциями), поэтому они тоже
удаляются по истечении `BACKUP_RETENTION_DAYS`. Установите скрипт на сервер рядом с `compose.production.yaml`
и добавьте в cron пользователя, который запускает docker:

```
0 3 * * * GET_SOSED_PRODUCTION_DIR=/home/ubuntu/get-sosed-production BACKUP_RETENTION_DAYS=14 /usr/local/lib/get-sosed/backup.sh >> /home/ubuntu/get-sosed-production/backups/backup.log 2>&1
```

Копии на том же EC2 не защищают от потери сервера: периодически копируйте
каталог `backups/` во внешнее хранилище. Восстановление базы:
`docker compose --env-file production.env -f compose.production.yaml exec -T db sh -c 'pg_restore --clean --if-exists -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < db-<время>.dump`.

## Назначение администратора

Роль Admin выдаётся только SQL-запросом (email хранится в нижнем регистре):

```
docker compose --env-file production.env -f compose.production.yaml exec db \
  sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
UPDATE "Users" SET "roleId" = (SELECT id FROM "Roles" WHERE name='Admin') WHERE email = lower('admin@example.com');
```

Роль читается из БД на каждый запрос, перелогин не нужен.

Запрос должен обновить одну строку, а `roleId` после него не должен быть `NULL`.
На свежей базе без сидов таблица `Roles` пустая (миграции её не заполняют), и
подзапрос вернёт `NULL`. Проверка и заполнение справочников:

```
SELECT id, name FROM "Roles";   -- ожидается Admin и User
docker compose --env-file production.env -f compose.production.yaml run --rm migrate \
  ./node_modules/.bin/sequelize db:seed --seed 20240822073001-Roles.js
docker compose --env-file production.env -f compose.production.yaml run --rm migrate \
  ./node_modules/.bin/sequelize db:seed --seed 20240827092605-Tags.js
```

Сиды ролей и тегов запускайте только на пустых таблицах: повторный запуск
добавит дубликаты или упадёт на уникальности.

## Заголовки безопасности и CSP

Страницу приложения отдаёт nginx клиентского контейнера (и Express при
`npm start` с собранным клиентом без nginx). Заголовки задаются в
`client/nginx-security-headers.conf` (подключается в `location /`,
`= /verify-email`, `= /reset-password` с `include`, так как nginx не наследует
`add_header` во вложенные `location`) и в `server/src/configs/csp.ts`
(только для `dist/*.html` и SPA-fallback). `/api/`, `/ws`, `/images/` получают
заголовки от `helmet` в Express без CSP.

Referrer-Policy задаётся отдельными snippet-ами, чтобы в каждом `location`
был ровно один заголовок: `client/nginx-referrer-policy.conf`
(`strict-origin-when-cross-origin`, для `location /`) и
`client/nginx-referrer-policy-none.conf` (`no-referrer`, для
`= /verify-email` и `= /reset-password`, где в query лежит одноразовый токен).
Express делает то же для SPA-fallback этих путей. Журналы: nginx пишет access
log в формате `redacted` (без Referer, `token=` в URL заменяется на
`[REDACTED]`), Express (`morgan`) заменяет `token=` в URL и referrer.

WebSocket: `PUBLIC_URL` сравнивается с `Origin` точно, поэтому приложение нужно
открывать ровно по origin из `PUBLIC_URL` (в dev compose это
`http://localhost:8082`; `http://127.0.0.1:8082` получит 403 на `/ws`).

CSP сейчас работает в режиме `Content-Security-Policy-Report-Only`: нарушения
видны в консоли браузера, но ничего не блокируется. Политика хранится в
`csp.ts`, копия строки в snippet; тест `server/tests/csp.test.js` падает, если
они разошлись.

Переключение на боевой режим после проверки `visual-qa` (карта на странице
объявления и поиска, создание объявления с геокодером, чат по WebSocket, нет
CSP-нарушений в консоли) делается одним коммитом в двух местах:

1. `server/src/configs/csp.ts`: `CSP_REPORT_ONLY = false`.
2. `client/nginx-security-headers.conf`: имя заголовка
   `Content-Security-Policy-Report-Only` заменить на `Content-Security-Policy`.

Если на карте нужны новые источники, добавьте их только в `csp.ts` и перенесите
строку в snippet (тест покажет ожидаемое значение). Проверка после деплоя:
`curl -I https://<host>/`, `/assets/<файл>`, `/verify-email`, `/listings/1`
(должны быть HSTS, `nosniff`, `X-Frame-Options`, `Referrer-Policy`, COOP и CSP).
