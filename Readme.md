# 🛡️ 0x AI Slop Inspector & Task Tracker for VS Code

> **One-Click AI Slop scanner, code quality auditor, linter & bug tracker powered by [`aislop`](https://github.com/scanaislop/aislop).**

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![VS Code Extension](https://img.shields.io/badge/VS%20Code-v1.75%2B-indigo.svg)
![Quality Gate](https://img.shields.io/badge/Quality%20Gate-AI%20Slop-purple.svg)

---

## ⚡ Описание / Overview

**0x AI Slop Inspector & Task Tracker** — это расширение для VS Code, которое позволяет в один клик запустить аудит качества кода на наличие "AI Slop" (мусорный или неоптимальный код, сгенерированный ИИ: избыточные комментарии, проглоченные исключения, опасные `as any` приведения типов, TODO-заглушки и мертвый код).

Расширение превращает результат проверки в интерактивный **Bug Tracker прямо в боковой панели VS Code** с возможностью перехода к проблемной строке в 1 клик, автоматического исправления ошибок или генерации готового промпта для AI-помощника.

---

## ✨ Ключевые возможности / Features

- ⚡ **1-Click Сканирование:** Запуск через кнопку в боковой панели Activity Bar, Status Bar или через Command Palette (`Ctrl+Shift+P` -> `0x AI Slop: Сканировать проект`).
- 📊 **Интерактивный Bug Tracker:**
  - Оценка качества кода по шкале **0–100**.
  - Наглядное распределение Ошибок (Errors) и Предупреждений (Warnings).
  - Удобная фильтрация по категориям проблем.
- 📍 **Быстрый переход к коду:** Нажмите «Перейти» на любой карточке ошибки, и редактор откроет файл на нужной строке.
- 🤖 **AI Prompt Generator:** Нажатие «Скопировать AI Промпт» подготавливает форматированный текст с описанием ошибки и фрагментом кода для передачи в AI-ассистент (AGY / Copilot / Cursor / Claude).
- 🪄 **Авто-исправление:** Встроенный запуск `npx aislop --fix` для автоматического устранения выявленных недочетов.
- 🔍 **Интеграция с VS Code Problems:** Все найденные ошибки подсвечиваются прямо в редакторе кода и отображаются во вкладке `Проблемы` (Problems).

---

## 📁 Структура проекта / Project Structure

```
0xAiSlop/
├── .gitignore             # Игнорируемые файлы Git
├── package.json           # Манифест расширения VS Code
├── tsconfig.json          # Конфигурация TypeScript
├── README.md              # Документация проекта
├── media/
│   └── icon.svg           # Иконка расширения для Activity Bar
└── src/
    ├── extension.ts       # Точка входа расширения (активация и команды)
    ├── scanner.ts         # Обвязка для запуска aislop CLI и Diagnostics
    └── sidebarProvider.ts # Webview GUI панель Bug Tracker
```

---

## 🛠️ Сборка и Установка / Build & Installation

### 1. Клонирование репозитория
```bash
git clone https://github.com/T58574/0xBugAiSlopTracker.git
cd 0xBugAiSlopTracker
```

### 2. Установка зависимостей и компиляция
```bash
npm install
npm run compile
```

### 3. Упаковка в `.vsix` пакет
```bash
npm run package
```

### 4. Установка в VS Code
```bash
code --install-extension 0x-ai-slop-inspector-1.0.0.vsix
```
*Или перетащите файл `0x-ai-slop-inspector-1.0.0.vsix` в раздел Расширения (Extensions) в VS Code.*

---

## ⚙️ Конфигурация / Settings

В настройках VS Code (`0xAiSlop`):

| Настройка | Тип | По умолчанию | Описание |
| :--- | :--- | :--- | :--- |
| `0xAiSlop.cliCommand` | `string` | `npx -y aislop@latest` | Команда для вызова CLI утилиты `aislop` |
| `0xAiSlop.autoScanOnSave` | `boolean` | `false` | Автоматически запускать сканирование при сохранении файлов |

---

## 📄 Лицензия / License

MIT License