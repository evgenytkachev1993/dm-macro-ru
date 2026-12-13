// Расширение VS Code для языка макросов DataMine (.mac).
//  - автодополнение команд из data/commands.json с подстановкой полного шаблона;
//  - hover с описанием команды (на русском);
//  - линтер: длина строки, имя макроса, баланс блоков !START/!END и !EXTRA/if…end.
// Провайдеры регистрируются и по языку 'datamine', и по маске **/*.mac, чтобы
// работать даже если .mac закреплён за другим расширением.

const vscode = require('vscode');
const path = require('path');
const fs = require('fs');

/** Загружает список команд из data/commands.json. */
function loadCommands(context) {
  const file = path.join(context.extensionPath, 'data', 'commands.json');
  try {
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(json.commands) ? json.commands : [];
  } catch (err) {
    console.error('DataMine: не удалось прочитать data/commands.json', err);
    return [];
  }
}

/** Загружает описания функций/ключевых слов языка !EXTRA из data/extra.json. */
function loadExtra(context) {
  const file = path.join(context.extensionPath, 'data', 'extra.json');
  try {
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    const map = new Map();
    for (const [name, info] of Object.entries(json)) {
      map.set(String(name).toLowerCase(), info);
    }
    return map;
  } catch (err) {
    console.error('DataMine: не удалось прочитать data/extra.json', err);
    return new Map();
  }
}

// ???????????????????????????????????????????????????????????????????????????
//  ЛИНТЕР
// ???????????????????????????????????????????????????????????????????????????

// Строки-комментарии (###): их длина не проверяется.
const COMMENT_RE = /^\s*###/;
// Лимит Datamine для имени макроса после !START.
const MAX_MACRO_NAME = 8;
// Ключевые слова выражений !EXTRA. Порядок важен: «else if» должно идти раньше «if»/«else».
const EXTRA_KW_RE = /\b(?:else\s*if|if|else|endif|end)\b/gi;

/**
 * Проверяет баланс if/else/end внутри одного блока !EXTRA.
 * Корректно учитывает несколько ключевых слов в одной строке
 * (в том числе однострочный вид «IF <условие> <действие> END»).
 */
function lintExtraBlock(body, add) {
  const stack = [];
  for (const ln of body) {
    EXTRA_KW_RE.lastIndex = 0;
    let m;
    while ((m = EXTRA_KW_RE.exec(ln.text)) !== null) {
      const kw = m[0].toLowerCase().replace(/\s+/g, '');
      if (kw === 'if') {
        stack.push({ line: ln.line, full: ln.full });
      } else if (kw === 'elseif' || kw === 'else') {
        if (stack.length === 0) {
          add(ln.line, 0, ln.full, 'EXTRA: ' + kw + ' без открытого if.');
        }
      } else {
        // Закрывающее ключевое слово: end или endif.
        if (stack.length === 0) {
          add(ln.line, 0, ln.full, 'EXTRA: end без открытого if.');
        } else {
          stack.pop();
        }
      }
    }
  }
  for (const blk of stack) {
    add(blk.line, 0, blk.full, 'EXTRA: if без соответствующего end до GO.');
  }
}

/**
 * Основная функция линтера. Заполняет коллекцию диагностик.
 */
function lintDocument(document, diagnosticCollection, knownCommands) {
  const config = vscode.workspace.getConfiguration('dm-macro-ru');
  if (!config.get('linting.enabled', true)) {
    diagnosticCollection.delete(document.uri);
    return;
  }
  const maxLen = config.get('linting.maxLineLength', 80);
  const W = vscode.DiagnosticSeverity.Warning;

  const rawLines = document.getText().split(/\r?\n/);
  const diags = [];
  const add = (line, col, len, msg) => {
    const range = new vscode.Range(line, col, line, col + Math.max(len, 1));
    diags.push(new vscode.Diagnostic(range, msg, W));
  };

  const startStack = [];   // строки с открытым !START
  let extra = null;        // открытый блок !EXTRA: { line, body: [{ line, col, text }] }

  const closeExtra = () => {
    if (!extra) return;
    lintExtraBlock(extra.body, add);
    extra = null;
  };

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const isComment = COMMENT_RE.test(raw);

    // 1. Длина строки (строки-комментарии ### пропускаем).
    if (!isComment && raw.length > maxLen) {
      add(i, 0, raw.length, 'Строка длиннее ' + maxLen + ' символов (' + raw.length + ').');
    }
    if (isComment) continue;

    const trimmed = raw.trim();
    const indent = raw.length - raw.trimStart().length;

    // Сбор тела !EXTRA до строки GO. Внутри блока допустимы строки-маркеры
    // (например «!ex») и выражения — они НЕ закрывают блок. Закрывают только
    // GO, новый !EXTRA или строка с известной командой.
    if (extra) {
      if (trimmed === '') continue;
      if (/^GO\b/i.test(trimmed)) { closeExtra(); continue; }
      const cmd = /^!([A-Za-z0-9_]+)/.exec(trimmed);
      const isKnownCommand = cmd &&
        (knownCommands.has(cmd[1].toLowerCase()) || /^EXTRA$/i.test(cmd[1]));
      if (!isKnownCommand) {
        extra.body.push({ line: i, col: indent, text: trimmed, full: raw.length });
        continue;
      }
      closeExtra();
    }

    if (trimmed === '') continue;

    // 2. Имя макроса после !START.
    const mStart = trimmed.match(/^!START\s+([A-Za-z0-9_]+)/i);
    if (mStart) {
      startStack.push(i);
      const name = mStart[1];
      if (name.length > MAX_MACRO_NAME) {
        const col = raw.indexOf(name);
        add(i, col < 0 ? 0 : col, name.length,
          'Имя макроса «' + name + '» длиннее ' + MAX_MACRO_NAME + ' символов (лимит Datamine).');
      }
    } else if (/^!END\b/i.test(trimmed)) {
      // !ENDIF/!ENDDO/!ENDMAC не совпадут из-за границы слова \b.
      if (startStack.length > 0) startStack.pop();
    }

    // 3. Начало блока !EXTRA.
    if (/^!EXTRA\b/i.test(trimmed)) {
      extra = { line: i, body: [] };
    }
  }

  closeExtra();

  // 4. Незакрытые блоки !START.
  for (const line of startStack) {
    add(line, 0, document.lineAt(line).text.length,
      'Блок !START не закрыт: нет соответствующего !END.');
  }

  diagnosticCollection.set(document.uri, diags);
}

function activate(context) {
  const commands = loadCommands(context);
  const byName = new Map();
  for (const c of commands) {
    byName.set(String(c.name).toLowerCase(), c);
  }
  const extraByName = loadExtra(context);

  // Тела заготовок по кириллическим словам (кириллица не работает в wordPattern,
  // поэтому используется собственный completion-провайдер).
  const SNIPPET_TRIGGERS = [
    { word: 'промод', key: 'Мастерпромод', detail: 'Мастерпромод' },
    { word: 'верасити', key: 'Верасити', detail: 'Верасити' },
  ];
  const snippetBodies = {};
  try {
    const sp = path.join(context.extensionPath, 'snippets', 'datamine.json');
    const sj = JSON.parse(fs.readFileSync(sp, 'utf8'));
    for (const t of SNIPPET_TRIGGERS) {
      if (sj[t.key] && Array.isArray(sj[t.key].body)) {
        snippetBodies[t.word] = sj[t.key].body.join('\n');
      }
    }
  } catch (e) {
    console.error('DataMine: не удалось прочитать snippets/datamine.json', e);
  }

  // Работаем и по языку, и по расширению файла.
  const selector = [{ language: 'datamine' }, { pattern: '**/*.mac' }];

  // --- Автодополнение с подстановкой шаблона/синтаксиса ---
  const completionProvider = vscode.languages.registerCompletionItemProvider(
    selector,
    {
      provideCompletionItems(document, position) {
        const line = document.lineAt(position.line).text;
        const before = line.substring(0, position.character);
        const m = before.match(/(!?[A-Za-z0-9_-]*)$/);
        const prefix = m ? m[1] : '';
        const startChar = position.character - prefix.length;
        const range = new vscode.Range(
          new vscode.Position(position.line, startChar),
          new vscode.Position(position.line, position.character)
        );

        return commands.map((c) => {
          const label = '!' + c.name;
          const item = new vscode.CompletionItem(label, vscode.CompletionItemKind.Keyword);
          item.detail = c.category ? 'DataMine · ' + c.category : 'DataMine';

          const md = new vscode.MarkdownString();
          if (c.description) {
            md.appendMarkdown(c.description);
          }
          item.documentation = md;

          item.range = range;
          item.filterText = label;
          item.insertText = c.insertText
            ? new vscode.SnippetString(c.insertText)
            : label;
          return item;
        });
      },
    },
    '!', '@'
  );

  // --- Hover ---
  const hoverProvider = vscode.languages.registerHoverProvider(
    selector,
    {
      provideHover(document, position) {
        const range = document.getWordRangeAtPosition(
          position,
          /!?[A-Za-z][A-Za-z0-9_-]*/
        );
        if (!range) {
          return undefined;
        }
        const raw = document.getText(range);

        // Команды начинаются с «!» — показываем описание команды.
        if (raw.startsWith('!')) {
          const c = byName.get(raw.slice(1).toLowerCase());
          if (!c) {
            return undefined;
          }
          const md = new vscode.MarkdownString();
          md.appendMarkdown('**!' + c.name + '**');
          if (c.description) {
            md.appendMarkdown('\n\n' + c.description);
          }
          if (c.category) {
            md.appendMarkdown('\n\n_' + c.category + '_');
          }
          return new vscode.Hover(md, range);
        }

        // Без «!» — это выражения языка !EXTRA (функции, ключевые слова, процедуры).
        const ex = extraByName.get(raw.toLowerCase());
        if (!ex) {
          return undefined;
        }
        const md = new vscode.MarkdownString();
        md.appendMarkdown('**' + raw + '** — _EXTRA_');
        if (ex.desc) {
          md.appendMarkdown('\n\n' + ex.desc);
        }
        return new vscode.Hover(md, range);
      },
    }
  );

  // --- Заготовки по кириллическим словам: «промод» и «верасити» ---
  const snippetProvider = vscode.languages.registerCompletionItemProvider(
    selector,
    {
      provideCompletionItems(document, position) {
        const before = document.lineAt(position.line).text.substring(0, position.character);
        for (const t of SNIPPET_TRIGGERS) {
          const body = snippetBodies[t.word];
          if (!body) {
            continue;
          }
          const m = before.match(new RegExp('(!?\\s*' + t.word + ')$', 'i'));
          if (!m) {
            continue;
          }
          const start = position.character - m[1].length;
          const item = new vscode.CompletionItem(t.word, vscode.CompletionItemKind.Snippet);
          item.detail = t.detail;
          item.documentation = new vscode.MarkdownString('Вставить заготовку «' + t.detail + '»');
          item.filterText = t.word;
          item.range = new vscode.Range(position.line, start, position.line, position.character);
          item.insertText = new vscode.SnippetString(body);
          return [item];
        }
        return undefined;
      },
    },
    '!', 'п', 'р', 'о', 'м', 'д', 'в', 'е', 'а', 'с', 'и', 'т'
  );

  // --- Линтер ---
  const diagnosticCollection = vscode.languages.createDiagnosticCollection('dm-macro-ru');
  const knownCommands = new Set(commands.map((c) => String(c.name).toLowerCase()));
  const runLint = (doc) => {
    if (doc && doc.uri &&
        (doc.languageId === 'datamine' || doc.fileName.toLowerCase().endsWith('.mac'))) {
      lintDocument(doc, diagnosticCollection, knownCommands);
    }
  };

  if (vscode.window.activeTextEditor) {
    runLint(vscode.window.activeTextEditor.document);
  }

  let lintTimer;
  context.subscriptions.push(
    diagnosticCollection,
    vscode.workspace.onDidOpenTextDocument(runLint),
    vscode.workspace.onDidSaveTextDocument(runLint),
    vscode.workspace.onDidChangeTextDocument((e) => {
      clearTimeout(lintTimer);
      lintTimer = setTimeout(() => runLint(e.document), 400);
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => diagnosticCollection.delete(doc.uri))
  );

  context.subscriptions.push(completionProvider, hoverProvider, promodProvider);
}

function deactivate() {}

module.exports = { activate, deactivate };
