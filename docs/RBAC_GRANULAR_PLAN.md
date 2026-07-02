# CEOClaw — Granular RBAC + Audit: подключение слоя (исполнительный план)

> **Репо:** `~/ceoclaw-dev` · ветка `main` · Next.js 15 + Prisma 6 + Postgres.
> **Режим:** чистый код, без публикаций → коммиты **локально**, без push / деплоя / prod-миграции.
> **Аудитория:** план самодостаточный — исполнитель-агент (GLM 5.2) берёт его без контекста сессии.
> **Факты сверены с кодом 2026-06-26** (точные file:line ниже верифицированы). Перед работой всё равно
> пройди Фазу 0 — строки могли сдвинуться от любой правки.

---

## 0. TL;DR для исполнителя

1. **Не «подключать granular к 222 роутам».** Coarse-auth людей (`authorizeRequest`, 180 роутов) — РАБОТАЕТ, его НЕ трогаем.
2. Granular-слой (`PermissionManager`/`AuditLogger`/Prisma `Role`) — **готов, но без данных**: `Role` пуст, `WorkspaceMembership.roleId` = null, `PermissionGrant` пуст. Воткнуть `canPerform` в роуты как есть → **403 на всё** для не-админов.
3. Поэтому: **Фаза 1 (seed ролей + bridge roleId + кеш) — обязательный предикат** любого granular-чека.
4. **Фаза 2 (пилот)** — granular-чек + осмысленный audit на write-операциях 3 ресурсов (project/task/expense). Не generic-обёртка.
5. Гейты после каждой фазы: `npm run build` (EXIT 0) + `npm run test:run` (≥ baseline). Упало → откат, не двигаться.
6. Решение Саши — на старте Фазы 2 (framing) и Фазы 3 (масштаб). Push/deploy/prod-миграция/снос coarse — **никогда** без Саши.

---

## 0.1 Готовые скелеты (созданы заранее, проверены)

Чтобы стартовать без раскачки, уже написаны и протестированы рабочие заготовки:

- **`prisma/_recon-rbac.ts`** — Фаза 0, read-only диагностика (Role/roleId/grants/workspaces/coarse-распределение). Запуск `npx tsx prisma/_recon-rbac.ts`. *Компилируется; требует живой БД.*
- **`prisma/seed-rbac-roles.ts`** — Фаза 1.1, idempotent seed 5 системных ролей + bridge `roleId`. Экспортирует `SYSTEM_ROLES`, `COARSE_TO_SLUG`, `resolveSlug()` (чистая функция маппинга). Запуск `npm run seed:rbac`. Bridge по `slug` (он `@unique` глобально → workspace-агностичен).
- **`__tests__/prisma/seed-rbac-roles.test.ts`** — unit-тест маппинга (без БД). **Проверен: 5/5 passed.**
- **`package.json`** — добавлен скрипт `"seed:rbac": "tsx prisma/seed-rbac-roles.ts"`.

Осталось дописать исполнителю: кеш `PermissionManager` (§4.2), пилотные правки роутов + RBAC-тесты (§5).

> ⚠ **БД сейчас не поднята локально:** `DATABASE_URL` = плейсхолдер `host:5432` (recon падает на коннекте — это ожидаемо). **Перед Фазой 1 поднять локальный Postgres и прописать реальный `DATABASE_URL`** — иначе ни recon, ни seed не пойдут. Фаза 0 это выявит первым шагом.

---

## 1. Context — два мира авторизации

### 1.1 Coarse-слой (РАБОЧИЙ, во всех роутах) — НЕ ЛОМАЕМ

- `lib/policy/access.ts`:
  - **5 ролей** `PlatformRole = "EXEC" | "PM" | "OPS" | "FINANCE" | "MEMBER"` — **`:3`**.
  - **14 coarse-прав** `PlatformPermission` — **`:5-19`** (VIEW_EXECUTIVE_BRIEFS, SEND_TELEGRAM_DIGESTS, SEND_EMAIL_DIGESTS, RUN_SCHEDULED_DIGESTS, VIEW_CONNECTORS, MANAGE_IMPORTS, VIEW_WORK_REPORTS, CREATE_WORK_REPORTS, REVIEW_WORK_REPORTS, RUN_MEETING_TO_ACTION, RUN_DUE_DATE_SCAN, RUN_AI_ACTIONS, VIEW_TASKS, MANAGE_TASKS).
  - hardcoded карта `rolePermissions` — **`:53-97`**.
  - `hasPermission(role, permission)` — **`:136-138`** *(⚠ исходный план ошибочно указывал `:53-97` — там карта, а не функция)*.
- Auth: `authorizeRequest(request, options)` — `app/api/middleware/auth.ts` **`:98-220`**. Вызов вида `authorizeRequest(req, { permission: "MANAGE_TASKS" })`. Используется в **180 из 222** роутов *(⚠ не 182)*.
- Возврат `authorizeRequest`: либо `NextResponse` (отказ), либо `AuthorizedRequestContext` (`:74-76`) → `{ accessProfile, workspace }`.
  - `accessProfile` (тип `AccessProfile`, `lib/auth/access-profile.ts:10-16`): `{ organizationSlug, userId, name, role, workspaceId }`. Возврат с подмешанным `workspaceId` — `auth.ts:198-201`.
- Роль юзера: `User → Membership(userId).role` (coarse-строка). JWT-callback зовёт `findUserMembership(user.id)` — `lib/auth/auth-options.ts` (функция `:15-30`, вызов `:163`).

### 1.2 Granular-слой (ГОТОВ, но МЁРТВЫЙ) — оживляем

- `lib/permissions.ts` — `PermissionManager`:
  - `canPerform(actorId, action, resourceId?, actorType = 'user')` — **`:44`**.
  - `getResourceType(...)` — **`:217`**, знает: **project, task, expense, risk, user, role, report**.
  - `canUpdate(...)` — **`:255`**, `canDelete(...)` — **`:267`**.
  - `getActorMemberships(...)` — для агентов (`actorType !== 'user'`) возвращает `[]` (`:119-120`) → доступ агента = только `PermissionGrant`.
  - `assignRole(membershipId, roleId)` — **`:205`** (точка инвалидации кеша).
- `lib/audit.ts` — `AuditLogger`:
  - `logSuccess` (`:48`, create `:58`), `logFailure` (`:85`, create `:96`) — **без** `actorId` в input.
  - `logWithActor` (`:124`, create `:139`), `logBulk` (`:217`, createMany `:229`) — **с** `actorId`.
  - Все ошибки **swallow** (`catch → console.error → return null`, не throw) → безопасно для бизнес-логики.
- `prisma/schema.prisma`:
  - `Role` (`:1706-1722`): `slug @unique`, `permissions String[] @default([])`, `workspaceId String @default("executive")`, `isSystem Boolean @default(false)`. Комментарий слагов (`:1709`): `admin | pm | foreman | engineer | viewer | external` (дублируется в `prisma/types-audit-rbac.ts:89-95`).
  - `WorkspaceMembership` (`:1084-1097`): `roleId String?` (nullable) — связь с `Role`.
  - `PermissionGrant` (`:1654-1669`): `agentId, resource, action, scope, expiresAt`.
  - `Audit` (`:1675-1704`): `actorId?, actorType?, actorEmail, action, resourceType, status, errorMessage`.

### 1.3 Главная находка — почему нельзя «просто подключить»

**Granular-слой без данных:**
- `Role.permissions = []` (дефолт в schema), и `Role` физически **не сидится** — `prisma/seed.ts` вызывает только `seed-expense-taxonomy.ts` + `seed-demo.ts`, операций `prisma.role.*` нет.
- `WorkspaceMembership.roleId = null` — `lib/auth/provision-user.ts` создаёт только coarse `Membership.role` (строку), `roleId` не задаёт (`:168` role, `:208/:214` без roleId).
- `PermissionGrant` пуст.

→ Воткнуть `canPerform(...)` как есть: для не-админа `roleId null` → роли пропускаются → гранты пусты → **`canPerform` = false** → **403 на всё приложение**.

**Perf-риск (уточнён):** `canPerform` делает **5+ БД-запросов** на чек, без кеша *(⚠ не 3-5)*:
1. `getActorMemberships()` → `prisma.workspaceMembership.findMany()` (`:57`);
2. `isAdmin()` (`:51`) **повторно** зовёт `getActorMemberships()` → **дублирующий** findMany;
3. `prisma.role.findUnique()` **в цикле** по membership'ам (`:62`) → N запросов;
4. `getDynamicGrants()` → `prisma.permissionGrant.findMany()` (`:73`).

→ На list/GET-эндпоинтах это N+1. Granular в пилоте — **только на write** (по одному чеку на запрос), кеш в Фазе 1.

### 1.4 Framing / вердикт (утверждён автором плана; на подтверждении Саши — старт Фазы 2)

- **Coarse-auth людей — как есть.** Работает, не трогаем.
- **Granular RBAC включаем целенаправленно:**
  - в первую очередь как **продукт-фичу** (AI-PMO): контролируемое делегирование AI-агентам через `PermissionGrant` (`getActorMemberships` для агентов = [] → их доступ = только гранты — слой так и спроектирован);
  - + granular-чек на **ключевых write-операциях людей**, где нужна точность, которой нет у coarse `MANAGE_TASKS`.
- **Audit — осмысленный, точечный:** `AuditLogger.logWithActor({ action: "project:create", actorId })` на write. **НЕ** generic-обёртка `withAudit` (шум `system:api_request` на каждый запрос + лишний БД-write + она брала бы `actorId` из заголовков, которые auth сейчас не выставляет).

Цель: granular-слой становится рабочим и полезным (данные + кеш + точки применения + audit), не ломая существующее.

---

## 2. Маппинг coarse → granular Role (для seed/bridge)

| coarse `Membership.role` | granular `Role.slug` | `permissions[]` |
|---|---|---|
| EXEC | `admin` | `["*"]` |
| PM | `pm` | `["project:*","task:*","report:*","expense:*","risk:*","user:read","role:read"]` |
| OPS | `foreman` | `["project:read","task:*","expense:create","expense:update","risk:create","risk:update"]` |
| FINANCE | `finance` *(НОВЫЙ slug)* | `["project:read","expense:*","report:read"]` |
| MEMBER | `viewer` | `["project:read","task:read","report:read"]` |

**Нюансы маппинга (важно для seed):**
- Granular-слаги из схемы — `admin/pm/foreman/engineer/viewer/external`. Slug'а **`finance` нет** → seed создаёт его как 6-й системный Role. Слаги `engineer` и `external` остаются без coarse-эквивалента (агентские/внешние — не маппятся из coarse, это ок).
- `Role.workspaceId @default("executive")`. Seed создаёт системные роли в workspace `"executive"`. **Фаза 0 должна проверить**, один ли workspace в проекте; если есть другие — bridge `roleId` нужно делать per-workspace (создавать роли в каждом workspace или сделать роли глобальными). Для пилота достаточно `"executive"`.
- Действия в permissions: `read/write/create/update/delete/*` (понимает `PermissionManager.getResourceType` + `hasPermission` внутри granular).

---

## 3. Фаза 0 — Верификация (ПЕРВЫЙ ШАГ, без него не продолжать)

Цель: подтвердить 403-риск и baseline на фактах, а не предположениях.

1. **БД жива?** `cd ~/ceoclaw-dev && grep DATABASE_URL .env` (значение не печатать в чат/лог). Проверить коннект: `npx prisma db pull --print | head` отрабатывает без ошибки коннекта.
2. **Данные granular** — одноразовый скрипт `prisma/_recon-rbac.ts` (после — удалить или оставить gitignored):
   - `prisma.role.count()` (ожид. 0 или мало);
   - `prisma.workspaceMembership.count({ where: { roleId: { not: null } } })` (ожид. ~0);
   - `prisma.permissionGrant.count()` (ожид. 0);
   - `prisma.workspace.count()` / список workspace-id (узнать, один ли `"executive"` — см. нюанс маппинга).
   - Запуск: `npx tsx prisma/_recon-rbac.ts`.
3. **Baseline здоровья** — зафиксировать ЦИФРЫ ДО:
   - `npm run build` → EXIT 0;
   - `npm run test:run` → записать «N passed / M failed» (раннер vitest; 71 тест-файл). *⚠ Число 4246 в исходном плане — ориентир из памяти, НЕ факт. Реальный baseline = что покажет эта команда сейчас.*
4. **Гит:** `git status --short` (зафиксировать dirty), `git rev-parse --short HEAD` (текущий HEAD для отката).

**Критерий перехода:** подтверждено, что granular-данных нет (roleId null, Role пуст) → Фаза 1 обязательна. Build/test зелёные, baseline-числа записаны.

---

## 4. Фаза 1 — Фундамент (чистый код, автономно, аддитивно)

Делает granular рабочим и быстрым. Не трогает coarse-auth и роуты.

### 4.1 Seed системных Role + bridge roleId

- Новый `prisma/seed-rbac-roles.ts` (idempotent, `upsert` by `slug`):
  - создаёт **6 системных Role** (`isSystem: true`, `workspaceId: "executive"`) по таблице §2 (включая новый `finance`);
  - **bridge:** для каждого `WorkspaceMembership` → через `Membership.role` (coarse) определить `Role.slug` по маппингу → `prisma.workspaceMembership.update({ data: { roleId } })`. Пропускать, если `roleId` уже корректен (idempotent).
- Подключить: добавить скрипт `"seed:rbac": "tsx prisma/seed-rbac-roles.ts"` в `package.json` (рядом с существующими `db:seed`/`seed:auth`/`seed:demo`/`seed:production`). Опционально вызвать из `prisma/seed.ts` через `execSync`.
- Тест `__tests__/prisma/seed-rbac-roles.test.ts` (mock prisma по паттерну §6) — маппинг + idempotency (повторный запуск не плодит ролей, не перетирает корректный roleId).

### 4.2 Кеш + устранение дублирования в PermissionManager

Две правки в `lib/permissions.ts` (или вынести в `lib/permissions-cache.ts`, а `PermissionManager` использует обёртку):
1. **TTL-кеш** (in-memory `Map<string,{val,exp}>`, TTL ~60s) поверх `canPerform`/`isAdmin`. Ключ: `${actorType}:${actorId}:${action}:${resourceId ?? ""}`. Инвалидация: в `assignRole` (`:205`) сбрасывать ключи актора + по TTL. Цель — 1 БД-проход на уникальный чек в пределах TTL вместо 5+.
2. **Убрать дублирующий запрос:** `isAdmin()` повторно зовёт `getActorMemberships()`. Внутри `canPerform` получить memberships один раз и переиспользовать (передать в isAdmin-проверку), либо закешировать getActorMemberships по actorId. Это снимает 1 из 5+ запросов даже без TTL-хита.
- Тест `__tests__/lib/permissions-cache.test.ts`: TTL (истечение), hit/miss, invalidate после assignRole.

### 4.3 (опц., НЕ для пилота) generic audit-context

- Пилот (§5) использует `logWithActor({ actorId: accessProfile.userId, ... })` с **явным** actor → этот шаг **не нужен**.
- ⚠ Функции `attachAuditContextToRequest` в `app/api/middleware/auth.ts` **НЕТ** (исходный план ссылался на несуществующее `:158`). Если позже понадобится generic `withAudit` — её придётся **создать** (положить actorId/actorType/workspaceId в request-context внутри `authorizeRequest`), а не «вызвать существующую». Вне объёма пилота.

**Критерий Фазы 1:** `npm run seed:rbac` отрабатывает на локальной БД (6 Role созданы, roleId заполнены); `canPerform(execUserId, "task:create")` = true и `canPerform(memberUserId, "task:create")` = false (быстрая проверка tsx-скриптом); кеш даёт 1 запрос на повтор; `npm run build` EXIT 0; `npm run test:run` ≥ baseline. **Коммит** (локально): `feat(rbac): seed system roles + roleId bridge + permission cache`.

---

## 5. Фаза 2 — Пилот (3 ресурса × write, вручную + тесты)

Цель: рабочий паттерн + замер. Ресурсы: **project, task, expense**.

### 5.1 ТОЧНЫЕ точки вставки (верифицировано 26.06)

| Файл | Метод | authorizeRequest | create/мутация | переменная тела | id |
|---|---|---|---|---|---|
| `app/api/projects/route.ts` | **POST** `:232` | `:233` | `prisma.project.create` `:271` | `parsed` `:250` | новый `project.id` |
| `app/api/projects/[id]/route.ts` | **PUT** `:138`, **DELETE** `:252` | внутри | — | — | `params.id` (`:86/:151/:265`) |
| `app/api/tasks/route.ts` | **POST** `:146` | внутри | `prisma.task.create` `:172` | `parsed` `:160` (есть `projectId`) | новый `task.id` |
| `app/api/tasks/[id]/route.ts` | **PUT** `:109`, **DELETE** `:216` | внутри | — | — | `params.id` (`:37`) |
| `app/api/expenses/route.ts` | **POST** `:100` | внутри | `prisma.expense.create` `:117` | `payload` `:112` | новый `expense.id` |
| `app/api/expenses/[id]/route.ts` | **PATCH** `:61`, **DELETE** `:113` | внутри | — | — | `params.id` (`:29`) |

⚠ **Критично, расходилось с исходным планом:** projects/[id] и tasks/[id] используют **PUT** (не PATCH); expenses/[id] — PATCH. Переменная тела: projects/tasks — **`parsed`**, expenses — **`payload`**. В projects POST **нет входящего projectId** (создаётся новый) — для granular create resourceId не нужен, для audit `projectId = project.id`.

Хелпер ошибок: `jsonError(status, code, message, details?)` — `lib/server/api-utils.ts:48`.
Доступно в каждой точке: `authResult.accessProfile.{ userId, role, workspaceId }`.

### 5.2 Паттерн на каждую write-точку (9 хендлеров: 3 POST + projects/tasks PUT + expenses PATCH + 3 DELETE)

1. Импорт (если нет): `import { PermissionManager } from "@/lib/permissions"; import { AuditLogger } from "@/lib/audit";`
2. **Granular-чек** — после `authorizeRequest`, до БД-мутации:
   ```ts
   const allowed = await PermissionManager.canPerform(
     authResult.accessProfile.userId,
     "project:create",            // "ресурс:действие"; для PUT/PATCH — "project:update", DELETE — "project:delete"
     resourceId,                  // create → undefined; update/delete → params.id
     "user",
   );
   if (!allowed) return jsonError(403, "PERMISSION_DENIED", "Granular RBAC: action not permitted.");
   ```
   Для update/delete можно `PermissionManager.canUpdate(userId, "project", params.id)` / `canDelete(...)` (`:255/:267`).
3. **Audit** — после успешной мутации, перед `return`:
   ```ts
   await AuditLogger.logWithActor({
     action: "project:create",                 // соответствует операции
     resourceType: "project",
     resourceId: project.id,                    // create → созданный id; update/delete → params.id
     projectId: project.id,                     // task/expense → их projectId (task: parsed.projectId)
     workspaceId: authResult.accessProfile.workspaceId,
     actorId: authResult.accessProfile.userId,
     actorType: "user",
     status: "success",
     resultJson: { name: project.name },        // краткая сигнатура изменения (без circular/PII-объёма)
   });
   ```
   Для **DELETE** — audit с `resourceId = params.id` (логировать можно до удаления, id ещё валиден).
4. Не ломать существующий ответ. `logWithActor` сам не бросает; на случай circular в `resultJson` обернуть в `try` без rethrow.

### 5.3 Тесты пилота

Файлы `__tests__/app-api-projects-rbac.test.ts`, `…-tasks-rbac.test.ts`, `…-expenses-rbac.test.ts` (шаблон — `__tests__/app-api-ai-chat-route.test.ts`):
- mock `authorizeRequest` (success-ветка) + `vi.mock("@/lib/permissions")` (canPerform управляемо) + `vi.mock("@/lib/prisma")` + `vi.mock("@/lib/audit")`.
- Сценарии: EXEC → 200 (admin bypass); MEMBER без grant → 403; MEMBER с замоканным grant → 200; `logWithActor` вызван с правильными `action`/`actorId`/`resourceId`.
- Паттерны mock: `vi.hoisted` + `vi.mock("@/lib/prisma")` — `__tests__/lib/orchestration/permission-grants.test.ts:1-122`. Мок сессии — `setGetSessionForTests` (`__tests__/api/auth.test.ts:5`). Конфиг — `vitest.config.ts` (jsdom `:8`, globals `:9`, setup `__tests__/setup.ts` `:10`).

**Perf-замер:** `console.time` вокруг `canPerform` до/после кеша на пилоте; подтвердить, что GET/list не утяжелены (granular только на write).

**Критерий Фазы 2:** 9 точек подключены; новые тесты зелёные (EXEC 200 / MEMBER 403 / MEMBER+grant 200 / audit called); `npm run build` EXIT 0; `npm run test:run` ≥ baseline; perf не деградировал; ручной smoke `npm run dev` → создать проект под EXEC (200) и под MEMBER (403). **Коммит:** `feat(rbac): granular checks + audit on project/task/expense write ops (pilot)`.

---

## 6. Фаза 3 — Масштабирование (ТОЛЬКО после одобрения пилота Сашей)

- Сгруппировать оставшиеся write-роуты по ресурсу (task, risk, report, milestone, document, …).
- CRUD-шаблонные — скрипт-трансформ на базе пилотного паттерна с **ручным review каждого**; уникальные — вручную.
- Read/list — granular по решению Саши (риск N+1): либо кешированный batch-чек, либо оставить на coarse.
- Учитывать методы: в проекте мутации часто **PUT**, не PATCH — не хукать вслепую по имени метода.
- Целевое покрытие и таймлайн — отдельным решением.

## 7. Фаза 4 — (БУДУЩЕЕ, не сейчас) Полная миграция coarse → granular

Для полноты. Если Саша захочет единый granular RBAC с кастомными ролями:
- Заменить `authorizeRequest({permission})` на `PermissionManager.canPerform(...)` в 180 роутах (полуавтоматически).
- Перевести `Membership.role` на granular-slug'и или хранить только `roleId`.
- Удалить coarse-карту `lib/policy/access.ts`.
- Крупная отдельная работа с риском регрессий — только после Фазы 3 и отдельного решения.

---

## 8. Что автономно / что требует Саши

- **Автономно (чистый код):** Фаза 0, Фаза 1 (seed + кеш), Фаза 2 (пилот + тесты). Всё аддитивно, build/test зелёные, коммиты локально без push/деплоя.
- **Решение Саши (на старте Фазы 2):** одобрить framing §1.4 «granular для агентов + ключевые write людей; coarse не трогаем; audit точечный». Если иначе (напр. только агенты, без write-чеков людей) — скорректировать точки §5.
- **Решение Саши (на старте Фазы 3):** охват масштабирования.
- **Никогда без Саши:** push, deploy, prod-миграция, удаление coarse-слоя.

## 9. Безопасность

- **Аддитивно:** не трогаем coarse-auth (180 роутов), сессию, prod-данные (seed только на локальной БД).
- **Гейты** после каждой фазы: `npm run build` (EXIT 0) + `npm run test:run` (≥ baseline Фазы 0). Упало → откат коммита, не двигаться.
- **Гит:** коммиты на `main` локально, без push. Изоляция веткой `feat/rbac-pilot` — по желанию Саши (спросить на старте).
- **403-страх:** granular-чек в пилоте включать ТОЛЬКО после Фазы 1 (roleId заполнены). Фаза 1 → обязательный предикат Фазы 2.

## 10. Файлы

**Создать:**
- `prisma/seed-rbac-roles.ts` — 6 системных Role + bridge roleId (idempotent).
- `__tests__/prisma/seed-rbac-roles.test.ts` — тест seed/bridge.
- `lib/permissions-cache.ts` (или inline в `lib/permissions.ts`) — TTL-кеш.
- `__tests__/lib/permissions-cache.test.ts` — тест кеша.
- `__tests__/app-api-projects-rbac.test.ts`, `…-tasks-rbac.test.ts`, `…-expenses-rbac.test.ts`.
- `prisma/_recon-rbac.ts` — Фаза 0, одноразовый (удалить/gitignore после).

**Править:**
- `lib/permissions.ts` — кеш + устранение дублирующего getActorMemberships (§4.2).
- `app/api/projects/route.ts` (POST `:232`), `app/api/projects/[id]/route.ts` (PUT `:138`, DELETE `:252`).
- `app/api/tasks/route.ts` (POST `:146`), `app/api/tasks/[id]/route.ts` (PUT `:109`, DELETE `:216`).
- `app/api/expenses/route.ts` (POST `:100`), `app/api/expenses/[id]/route.ts` (PATCH `:61`, DELETE `:113`).
- `package.json` — добавить `seed:rbac` (+ опц. `prisma/seed.ts`).

**Не трогать:** `lib/policy/access.ts` (coarse), `app/api/middleware/auth.ts` (granular-context — вне пилота), остальные 173 coarse-роута, prod-миграции.

## 11. Верификация (end-to-end)

1. **Фаза 0:** `npx tsx prisma/_recon-rbac.ts` → roleId null, Role пуст, workspace-список; `npm run build && npm run test:run` → baseline-числа записаны.
2. **Фаза 1:** `npm run seed:rbac` → «6 roles upserted, N memberships bridged»; tsx-проверка `canPerform(execUserId,'task:create')` = true, `canPerform(memberUserId,'task:create')` = false; кеш-тест → hit после повтора; `npm run test:run` ≥ baseline.
3. **Фаза 2:** новые RBAC-тесты зелёные (EXEC 200 / MEMBER 403 / MEMBER+grant 200 / audit called); `npm run build` EXIT 0; ручной smoke `npm run dev` → создать проект под EXEC (200) и под MEMBER (403) в UI/через curl.
4. **Финал:** `git log --oneline` — 2 коммита (fund + pilot) локально на `main`; `git status` чист; память `dev-roadmap-2026-06` обновлена: «C1 RBAC Фазы 0–2 done».

---

## 12. Wiring (02.07.2026, ветка `auto/rbac-wiring-0207`)

**Сделано:**
- `lib/server/rbac-guard.ts` — `requireGranularPermission()` (единый guard после coarse-auth).
- `lib/server/rbac-route-map.ts` — карта 12 write-handler'ов (project/task/expense/risk).
- Пилотные 9 точек переведены на guard; добавлены risks POST/PUT/DELETE.
- Тесты: `__tests__/lib/rbac-guard.test.ts`, `rbac-route-map.test.ts`, `app-api-risks-rbac.test.ts`.

**5 системных ролей seed:** admin, pm, foreman, finance, viewer (coarse EXEC/PM/OPS/FINANCE/MEMBER → bridge roleId).

**Не в scope:** read/list granular, work-reports, orchestration — Фаза 3 по решению Саши.


| # | Исходный план | Реальность (исправлено) |
|---|---|---|
| 1 | `hasPermission()` на `:53-97` | функция `:136-138`; `:53-97` — карта `rolePermissions` |
| 2 | `attachAuditContextToRequest` (auth.ts:158) | **не существует**; шаг 1.3 переформулирован (создавать при необходимости, вне пилота) |
| 3 | 182 роута с `authorizeRequest` | **180** из 222 |
| 4 | canPerform 3-5 запросов | **5+**; `isAdmin()` дублирует `getActorMemberships()`, `role.findUnique` в цикле → добавлена правка §4.2 |
| 5 | create: projects `~:324`, tasks `~:199`, expenses `~:140` | **:271 / :172 / :117** |
| 6 | `[id]`: PATCH/DELETE везде | projects/tasks — **PUT**+DELETE; expenses — PATCH+DELETE |
| 7 | переменная `payload` везде | projects/tasks — **`parsed`**; expenses — `payload` |
| 8 | `payload.projectId` в projects POST | нет входящего; projectId = новый `project.id` |
| 9 | baseline 4246 passed | ориентир из памяти; реальный — замерить в Фазе 0 (71 тест-файл) |
| 10 | seed для Role | `seed.ts` его **не содержит** (только taxonomy+demo) — подтверждает нужду в `seed-rbac-roles.ts` |
| 11 | FINANCE → «finance (новый slug)» | подтверждено: granular slugs без `finance`; seed создаёт 6-й Role; `engineer`/`external` без coarse-маппинга |
| 12 | workspace неявно | `Role.workspaceId @default("executive")`; Фаза 0 проверяет multi-workspace |
