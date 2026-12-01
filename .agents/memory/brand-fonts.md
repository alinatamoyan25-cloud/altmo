---
name: ALTAMO Brand Fonts
description: Фирменные шрифты ALTAMO — файлы, иерархия и подключение
---

## Файлы (лежат в `artifacts/altamo/public/fonts/`)
- `CormorantGaramond-Light.ttf` → family: `AltamoCormorant`, weight: 300
- `CormorantGaramond-Medium.ttf` → family: `AltamoCormorant`, weight: 500 (normal + italic)
- `Forum-Regular.ttf` → family: `AltamoForum`, weight: 400

## Типографическая иерархия (брендбук стр. 22)
| Уровень | Шрифт | Начертание | Интерлиньяж |
|---------|-------|------------|-------------|
| X (заголовок) | AltamoCormorant | Light 300 | 85% |
| X/2 (подзаголовок) | AltamoCormorant | Medium 500 italic | 100% |
| X/3 (текст) | AltamoForum | Regular 400 | 110% |
| X/5 (детали) | AltamoForum | Regular 400 | 100% |

## @font-face подключены в `artifacts/altamo/src/index.css`
CSS-семейства: `'AltamoCormorant'` и `'AltamoForum'`
Fallback: `'Cormorant Garamond', serif` / `'Forum', serif`

**Why:** Локальные TTF-файлы загружены пользователем как фирменные для сайта; не заменять их в интерфейсе магазина.

## Электронные письма — отдельное требование

Для всех шаблонов электронных писем пользователь отдельно попросила подключить Google Fonts с кириллицей и латиницей: Cormorant Garamond Light 300 для главных заголовков, Medium 500 для подзаголовков и акцентов, Forum Regular 400 для основного текста и деталей. Предусматривать визуально близкие резервные гарнитуры.

**Why:** Это прямое указание пользователя для почтовых шаблонов, уточняющее прежнее правило о локальных шрифтах сайта.

**How to apply:** Не переносить это исключение на интерфейс магазина; в письмах учитывать, что часть почтовых клиентов не загружает веб-шрифты.
