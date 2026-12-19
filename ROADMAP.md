# Catyq roadmap

## Следующий этап. Бюджет от текущих остатков

**Статус — план.** Пользователь может начать учёт в любой день и сразу увидеть, сколько денег доступно сейчас, сколько останется до конца месяца и хватит ли их до следующей зарплаты. Восстанавливать покупки с первого числа для этого не требуется.

Сейчас [расчёт бюджета](backend/crates/domain/src/lib.rs) берёт доходы за месяц, расходы, неоплаченные обязательства и цель пополнения. При старте в середине месяца часть зарплаты уже лежит на счетах, прошедшие платежи остаются в плане, а дневная сумма может упасть до нуля. Остатки и история операций отвечают на разные вопросы. Для прогноза используем остатки, для отчёта о прошлом — записанные операции.

### 1. Начать с сегодняшних сумм

- [ ] В первом запуске и в «Ещё → Счета» дать выбрать дату сверки и ввести фактическую сумму на каждой карте, накопительном счёте и в наличных. Различать известный ноль и неизвестный остаток.
- [ ] Для операций в день сверки уточнять, какие уже входят в указанную сумму. Перед сохранением показывать итог по каждому счёту и расхождение с банком. Для действующего бюджета предложить сверку без удаления истории.
- [ ] Учитывать после сверки только изменения, ещё не вошедшие в остаток. Поздний импорт прошлых операций уточняет отчёт. Он не должен повторно менять подтверждённый баланс.
- [ ] Отмечать неполный месяц в отчётах. Не подставлять вымышленные доходы, расходы и стартовый капитал при пустых полях.

**Проверка.** На карте после покупки на 42,75 ₽ осталось 502 ₽. Сверка на 502 ₽ и последующий импорт этой покупки оставляют на карте 502 ₽. Новая покупка на 100 ₽ уменьшает остаток до 402 ₽.

### 2. Разделить деньги на счетах и резерв

- [ ] Включить накопительный счёт в общую сумму. Отдельно показывать, сколько доступно на карте для оплаты без перевода.
- [ ] Дать задать одну сумму «Оставить в резерве» на весь бюджет. Предлагаемое правило — резерв сохраняется при смене месяца, пока владелец его не изменит. Не прибавлять к нему автоматически месячную цель пополнения.
- [ ] Показывать, какая часть резерва распределена по целям. Одни и те же деньги вычитать один раз. При расхождении резерва и назначений предложить сверить суммы.
- [ ] Перевод между своими счетами меняет остатки счетов. Общая сумма, траты и резерв остаются прежними. Связанные строки из двух выписок учитывать как один перевод.

**Проверка.** Перевод 10 000 ₽ с накопительного счёта на карту увеличивает доступную на карте сумму на 10 000 ₽. Дневной бюджет остаётся прежним.

### 3. Сверить декабрьские платежи и поступления

- [ ] При старте показать прошедшие пункты плана. Для кредита и интернета добавить «Уже оплачено до начала учёта». Убирать их из ожидаемых списаний без создания повторного расхода. Следующий платёж за интернет остаётся 13 января.
- [ ] Для неоплаченной квартплаты разрешить примерную сумму и дату. При частичной оплате оставить в плане разницу. При окончательной оплате заменить оценку фактом и снять остаток обязательства.
- [ ] Поддержать две части зарплаты с ориентировочными датами 4-го и 18-го числа. Задавать суммы отдельно. Перенос одной выплаты из-за праздников не меняет шаблон следующих месяцев.
- [ ] Отдельно учитывать стипендию. Полученную до сверки зарплату отмечать как вошедшую в остаток. Будущее поступление включать только в прогноз. Просроченное неподтверждённое поступление исключать до уточнения.
- [ ] Связывать ручную запись и импорт с одним пунктом плана. При отмене восстанавливать остаток платежа или ожидание дохода.

**Проверка.** При поступлении ожидаемых 8 000 ₽ остатки растут на 8 000 ₽, ожидаемые доходы уменьшаются на ту же сумму. Прогноз на конец месяца сохраняется. Если квартплата составила 5 700 ₽ вместо 6 000 ₽, прогноз увеличивается на 300 ₽.

### 4. Рассчитать три суммы в Rust

Все суммы считать в целых копейках на дату в часовом поясе владельца. Использовать один расчёт для веба и Android, включая предварительный просмотр изменений.

| Показатель | Правило |
|---|---|
| Доступно сейчас | Сумма подтверждённых остатков с последующими операциями минус резерв и оставшиеся обязательства месяца. Будущие доходы сюда не входят. |
| До конца месяца | Доступно сейчас плюс ожидаемые поступления по последнее число включительно. Дневной ориентир делить на оставшиеся дни вместе с сегодняшним и округлять вниз до копейки. |
| Сверх плана | Из прогноза до конца месяца вычесть оставшиеся лимиты категорий. Покупки внутри лимита уже входят в дневной ориентир. |

- [ ] Для неполного месяца предложить установить остатки лимитов на продукты, топливо и другие категории. Показать суммы до подтверждения. Не считать весь месячный лимит уже потраченным.
- [ ] Отдельно построить прогноз по дням до дня перед следующей зарплатой, включая переход через Новый год. Учесть счета следующего месяца, попадающие в интервал. Саму будущую зарплату в него не включать.
- [ ] Проверять остаток на каждый день. Списания проводить перед ожидаемыми поступлениями того же дня. При нехватке показывать первую дату и сумму, даже если итог за месяц положительный. Пока дату зарплаты не задали, показывать только известный горизонт.
- [ ] Если денег на карте мало, а в общем бюджете хватает, предложить перевод между счетами. Различать нехватку на обязательные платежи и превышение желаемых лимитов.

### 5. Показать расчёт в приложении

- [ ] Обновить [API](backend/crates/app/openapi.json), [общие примеры](fixtures/api/), [схемы веба](frontend/app/schema.ts) и [модели Android](android/app/src/main/java/ru/catyq/app/ApiContract.kt). Заменить прежнюю формулу без параллельного режима расчёта.
- [ ] На [главной веба](frontend/app/Today.tsx) и [экране Android](android/app/src/main/java/ru/catyq/app/Screens.kt) вывести дневной ориентир, остаток на карте и дату следующей зарплаты. Подписывать суммы, которые зависят от будущих поступлений.
- [ ] В «Как посчитано» раскрыть счета, резерв, оставшиеся счета к оплате, поступления и лимиты. Каждая строка ведёт к соответствующей настройке или операции.
- [ ] В [плане](frontend/app/Planning.tsx) дать менять дату отдельной выплаты, отмечать уже оплаченные счета и видеть результат до сохранения. Обновить [инструкцию владельца](docs/user-guide.md).

### Контрольный пример и критерии готовности

Вымышленные данные для тестов на 19 декабря 2026 года. На карте 502 ₽, на второй карте 0 ₽, на накопительном счёте 100 500 ₽. Резерв 80 000 ₽. Кредит и интернет оплачены, обе части зарплаты уже поступили. Ожидаются 8 000 ₽ стипендии 23 декабря и примерно 6 000 ₽ квартплаты 30 декабря. На категории оставлено 17 600 ₽.

| Проверка | Ожидаемый результат |
|---|---:|
| Всего на счетах | 101 002 ₽ |
| Доступно сейчас после резерва и квартплаты | 15 002 ₽ |
| До конца декабря с учётом стипендии | 23 002 ₽ |
| На день с 19 по 31 декабря включительно, 13 дней | 1 769,38 ₽ |
| Сверх оставшихся лимитов | 5 402 ₽ |
| До зарплаты 4 января без дополнительных платежей, 16 дней | 1 437,62 ₽ в день |
| При переносе зарплаты на 6 января без дополнительных платежей, 18 дней | 1 277,88 ₽ в день |

- [ ] Зафиксировать пример в тестах [доменной логики](backend/crates/domain/src/lib.rs). Проверить перенос зарплаты, задержку стипендии, новый счёт 2 января, нехватку до поступления и неизвестный баланс.
- [ ] Проверить через API сверку, повторный импорт, отмену и повтор запроса после обрыва связи. Перезапуск приложения сохраняет результат. Закрытые месяцы не пересчитываются без явного открытия.
- [ ] Пройти один сценарий в браузере и на Android. Все суммы совпадают до копейки. После изменения резерва на одном устройстве второе показывает тот же результат после обновления.
- [ ] Прогнать `make check test-db smoke`, `make layout test-expense`, `make android-check` и `make container-check` по [инструкции](docs/testing.md).

---

## Catyq 0.3.0

Catyq 0.3.0 targets one owner, one SQLite file and a local web address. The current scope starts with a fresh budget. [Installation](docs/installation.md) and [operations](docs/operations.md) cover Docker, optional HTTPS and Windows.

## Implemented and checked locally

| Task | Result |
|---|---|
| 1. Storage | [SQLite schema](backend/crates/app/schema.sql) and one connection. The application opens the database and creates the tables at startup. |
| 2. Disposable tests | [The runner](tests/run.py) creates a temporary database and credentials per scenario. Repeated runs passed without private documents. |
| 3. Shared checks | [Make targets](Makefile) and [CI](.github/workflows/checks.yml) cover the server, web, Compose and Android. See [test commands](docs/testing.md). |
| 4. Expense contract | [OpenAPI](backend/crates/app/openapi.json) and [shared examples](fixtures/api/) cover dashboard revisions, receipts and retries. Browser and API tests passed with lost responses and concurrent edits. |
| 5. Rust | [Startup](backend/crates/app/src/startup.rs), authentication, persistence, transactions and dashboard handlers are separate. One transaction writes the change, history and receipt. |
| 6. Web | [Strict TypeScript](frontend/tsconfig.json), [schemas](frontend/app/schema.ts), [queries](frontend/app/queries.ts), expense and import forms, and five tab components. All six Playwright cases passed. |
| 7. Android | [Model](android/app/src/main/java/ru/catyq/app/Model.kt) delegates API, protected storage, sessions and repositories. Typed dashboard, transaction, import and plan data drive the main screens. Editing retains the full JSON record. |
| 8. Local launch | [One launcher](catyq.sh), independent [frontend](frontend/Dockerfile) and [backend](backend/Dockerfile) builds, one published loopback port, optional Caddy. Fresh start, password reset and restart preserved the expense, total and closed month. |
| 9. Release tooling | [One version](backend/Cargo.toml), [packaging](deploy/package.py) and [tag workflow](.github/workflows/release.yml). Verified version agreement, a clean launch from the extracted source ZIP and an Android APK upgrade with a disposable signing key. See [release checks](docs/releases.md). |

## Scenario results

The IDs follow the [historical acceptance report](docs/acceptance.md). Results below describe the current local checks.

| Scenarios | Evidence and result | Remaining |
|---|---|---|
| I01–I07 | [Synthetic imports](tests/advanced.mjs) and [HTTP tests](tests/smoke.mjs) passed for both PDF formats, CSV, totals, overlap, duplicates and undo. XLSX and reader limits passed. | Repeat private-document comparisons only with owner-supplied files. |
| B01–B06, E01–E04, G01–G02 | [Rust domain tests](backend/crates/domain/src/lib.rs) and HTTP checks passed for spending, funding, planning, loan and goal calculations. | Repeat the complete monthly workflow on a device. |
| M01–M06 | Rust event tests and [browser checks](tests/responsive.mjs) passed, including 210 width, style and tab combinations. | Check appearance and accessibility on hardware. |
| S01–S02 | Login, revocation, conflict handling and SQLite restart passed. The storage scope covers local persistence. | Verify mobile and web sign-in on a shared external host. |
| A01–A04 | [Instrumentation](android/app/src/androidTest/java/ru/catyq/app/WorkflowTest.kt) passed on an API 37 emulator with a simulated server. Covered privacy, CSV sharing, saved state and expense retry. | Physical device checks below. |
| A05 | Individual plan and payment operations have API coverage. | Full scenario pending. |

## Performance

`make benchmark-release` used SQLite and local HTTPS with 2 CPUs and 3,880 MiB total. The backend received 1.2 CPUs and 3,328 MiB. On 20,000 entries, the first dashboard after import took 336 ms. After three warm-ups, 50 reads including JSON parsing gave a p95 of 57 ms against a 1,000 ms target. The 1,000-row PDF preview took 193 ms against a 30 s target. Backend peak memory was 291 MiB. The import write held the connection for 705 ms and the first dashboard read for 105 ms, excluding queue time.

## Remaining field checks

- [ ] Run the checks and release workflow on hosted runners, including a clean Windows x64 extraction and login.
- [ ] Verify the actual release certificate and APK upgrade. The emulator test used a temporary key for versions 0.2.0 and 0.3.0.
- [ ] On a physical phone, share a bank PDF, unlock the next day, terminate the process during a write and verify notifications.
- [ ] Complete A05 by recreating the month and recording the payment. Check totals from Android and the browser over external HTTPS.
