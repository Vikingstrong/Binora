# Техническое подключение дизайн-системы

Визуальные правила находятся в [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md). Этот документ описывает устройство кода.

| Файл или каталог | Назначение |
| --- | --- |
| `apps/web/components.json` | Radix Nova, neutral, CSS variables, Lucide и aliases |
| `apps/web/src/app/globals.css` | Light/Dark токены, Tailwind mapping и типографические utilities |
| `apps/web/src/app/layout.tsx` | Onest, ThemeProvider и MotionProvider |
| `apps/web/src/components/theme-provider.tsx` | Системная тема и сохранение выбора через next-themes |
| `apps/web/src/components/theme-switcher.tsx` | Готовое меню выбора темы; пока не вставлено на страницы |
| `apps/web/src/components/ui` | Локальные shadcn-компоненты |
| `apps/web/src/components/motion-provider.tsx` | Настройки Motion и reduced motion |

## Компоненты

Установлены Button, Input, Textarea, Select, Dialog, Dropdown Menu, Badge, Card, Tabs, Skeleton, Sheet, Label, Separator. Sonner не установлен.

```tsx
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

<Button>Открыть 3D</Button>
<Button variant="outline">Оставить заявку</Button>
<Button disabled aria-busy="true">Сохраняем…</Button>
<Badge variant="available">Доступна</Badge>
<Badge variant="reserved">Забронирована</Badge>
<Badge variant="sold">Продана</Badge>
```

`Button` сохраняет `asChild`, стандартные HTML props, size и variant. Default — основной CTA; дополнительного prop loading нет. У `Badge` добавлены available/reserved/sold. Для будущего Header импортируется `ThemeSwitcher` из `@/components/theme-switcher`. Для переключения из других клиентских компонентов доступен `useTheme` из next-themes; серверные компоненты не читают browser storage.

Продуктовые компоненты недвижимости по мере появления размещаются в `src/components/property`; оболочка — в `src/components/layout`. Базовые компоненты не содержат бизнес-правил ролей и лимитов.

## Поддержка

Из корня репозитория:

```bash
pnpm --filter web exec shadcn add <component>
pnpm --filter web exec tsc --noEmit
pnpm --filter web lint
pnpm --filter web build
```

После добавления компонентов сверяем их локальные классы с темой: hover primary не должен ослаблять контраст, focus должен быть видимым, поля и основные кнопки должны сохранять принятые размеры. Не перезаписываем настроенные компоненты CLI без просмотра изменений.
