# DataMine Macro (RU)

<img src="https://raw.githubusercontent.com/evgenytkachev1993/dm-macro-ru/main/icon.png" alt="DataMine Macro (RU)" width="128" />

Подсветка синтаксиса, автодополнение и сниппеты для макросов **DataMine Studio RM** (`.mac`) на русском языке.

**Автор:** Ткачёв Е.А., 2026 · **Лицензия:** MIT

---

## Возможности

| Функция | Что делает |
|---|---|
| **Подсветка синтаксиса** | Команды, переменные, поля, строки, числа, комментарии |
| **Автодополнение** | По `!` предлагает 349 команд и подставляет готовый шаблон |
| **Hover** | Краткое описание команды на русском (без синтаксиса) |
| **Линтер** | Проверки: длина строки, имя макроса, баланс блоков |
| **Сниппеты** | Каркасы блоков: `!IF … !ENDIF`, `!DO … !ENDDO` и др. |
| **Автоотступы** | Отступы блоков, закрытие скобок и кавычек |

### Цвета переменных

| Токен | Значение | Цвет |
|---|---|---|
| `@name` | параметр | жёлто-оранжевый `#E5C07B` |
| `$name#` | макро-переменная | сиреневый `#C678DD` |
| `&name(...)` | хэндл файла | бирюзовый `#56B6C2` |
| `*name(...)` | поле | зелёный `#98C379` |

Цвета задаются через `configurationDefaults` и переопределяются в настройках пользователя.

---

## Линтер

Проверки в реальном времени:

| Проверка | Условие |
|---|---|
| Длина строки | > 80 символов (строки-комментарии `###` не проверяются) |
| Имя макроса | после `!START` длиннее 8 символов |
| Баланс `!EXTRA` | `if` без `end` (учитывается и однострочный `IF … END`) |
| Баланс макроса | `!START` без соответствующего `!END` |

Настройки:

```json
{
  "dm-macro-ru.linting.enabled": true,
  "dm-macro-ru.linting.maxLineLength": 80
}
```

### Примеры предупреждений

`!EXTRA`: `if` без `end`:

![Линтер: if без end](https://raw.githubusercontent.com/evgenytkachev1993/dm-macro-ru/main/images/lint-extra.png)

Имя макроса после `!START` длиннее 8 символов:

![Линтер: длинное имя макроса](https://raw.githubusercontent.com/evgenytkachev1993/dm-macro-ru/main/images/lint-macro-name.png)

---

## Скриншоты

Подсветка синтаксиса:

![Подсветка синтаксиса](https://raw.githubusercontent.com/evgenytkachev1993/dm-macro-ru/main/images/screenshot-editor.png)

Автодополнение с шаблонами команд:

![Автодополнение](https://raw.githubusercontent.com/evgenytkachev1993/dm-macro-ru/main/images/screenshot-completion.png)

Всплывающая подсказка (описание на русском):

![Всплывающая подсказка](https://raw.githubusercontent.com/evgenytkachev1993/dm-macro-ru/main/images/screenshot-hover.png)

---

## Установка

**Готовый `.vsix`:**
```
code --install-extension dm-macro-ru-0.6.8.vsix
```

**Сборка из исходников:**
```
npm install -g @vscode/vsce
cd dm-macro-ru
vsce package
```

**Отладка:** откройте папку `dm-macro-ru` в VS Code и нажмите `F5`.

---

## Использование

Наберите `!` — появится список команд. Введите начало имени (например, `!estima`) и нажмите `Tab` или `Enter`: подставится полный шаблон команды, имя команды сохраняется, строки переносятся по 80 символов без разрыва параметров.

Пример автозамены `!ESTIMA`:

```
!ESTIMA &proto(), &in(), &srcparm(), &estparm(), &vmodparm(), &string(),
&model(), &sampout(), *x(), *y(), *z(), *zone1_f(), *zone2_f(), *key(),
@discmeth=1, @xpoints=1, @ypoints=1, @zpoints=1, @xdspace=, ...
```

Шаблон собирается из разделов справки:

- файлы → `&имя()`
- поля → `*имя()`
- параметры → `@имя=значение` (значение по умолчанию)

---

## Список команд

349 команд (43 макро-команды + 306 процессов), собранных автоматически из встроенной справки DataMine (`StudioRM.chm`):

- **Macro Commands** — макро-команды;
- **Processes** (таблицы `COMMAND TABLE_*.htm`) — файловые процессы;
- интерактивные **дизайн-команды исключены** — они не применяются в макросах.

Описания переведены на русский; переводы кэшируются в `_dm_ref/translations_cache.json`.

### Перегенерация

```
"C:\Program Files\7-Zip\7z.exe" x "C:\Program Files\Datamine\StudioRM\Help\StudioRM.chm" -o_dm_ref\studiohelp
python _dm_ref/gen_commands.py
```

---

## Формат `data/commands.json`

```json
{
  "name": "estima",
  "category": "Процесс",
  "description": "Процесс ESTIMA предоставляет выбор методов оценки…",
  "syntax": "&proto(),&in(),&srcparm(),…\n*x(),*y(),*z(),…",
  "insertText": "&proto(),&in(),&srcparm(),…\n*x(),*y(),*z(),…\n$0"
}
```

| Поле | Назначение |
|---|---|
| `name` | имя команды без `!` |
| `category` | `Макро-команда` / `Процесс` |
| `description` | описание на русском |
| `syntax` | шаблон (внутреннее поле) |
| `insertText` | что подставляется при выборе |

---

## Структура проекта

```
dm-macro-ru/
├─ package.json                       манифест и вклады
├─ language-configuration.json        комментарии, скобки, отступы
├─ extension.js                       провайдеры IntelliSense и hover
├─ syntaxes/datamine.tmLanguage.json  грамматика подсветки
├─ snippets/datamine.json             сниппеты
├─ data/commands.json                 список команд
├─ examples/sample.mac                пример для проверки
├─ LICENSE                            лицензия MIT
└─ .editorconfig                      кодировка UTF-8
```

---

## Примечания

- Комментарии: строки, начинающиеся с `###`.
- Все файлы расширения — в UTF-8 (требование VS Code); `.editorconfig` задаёт `charset = utf-8`.

---

## Отказ от ответственности

Это **неофициальное** расширение. Оно **не связано** с компанией **Datamine** и не
выпускается от её имени. Расширение сделано энтузиастом самостоятельно, для личного
удобства, и распространяется **«как есть»** (as is) — без каких-либо гарантий.
Все права на DataMine Studio и её торговые марки принадлежат их владельцам.
