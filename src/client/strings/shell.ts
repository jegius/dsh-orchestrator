/**
 * Bilingual copy (RU/EN) — App shell, Jev badge, and tab labels.
 *
 * Split from src/client/strings.ts; key order is preserved by the aggregator.
 */
export const SHELL_EN = {
  // Brand / shell
  'app.eyebrow': 'MISSION CONTROL',
  'app.title': 'Orchestrator',
  'app.subtitle': 'Self-validating multi-agent runs',
  'app.preview': 'Preview · mock data',
  'app.loading': 'Loading orchestrator state…',
  'app.retry': 'Retry',
  'app.loadErrorTitle': 'Could not load orchestrator state',
  'app.loadErrorBody': 'The host did not answer. Check that the plugin is enabled and that the orchestrator host service is running.',
  'app.refresh': 'Refresh',
  'app.refreshing': 'Refreshing…',
  'app.toggleTheme': 'Toggle theme',
  'app.themeToDark': 'Switch to dark theme',
  'app.themeToLight': 'Switch to light theme',
  'app.connection.online': 'Live',
  'app.connection.offline': 'Connection lost',
  'app.connection.connecting': 'Connecting…',
  'app.connection.onlineHint': 'Polling every second while the run is active, every 4 seconds when idle.',
  'app.connection.offlineHint': 'Showing the last known snapshot. Retrying automatically.',
  'app.connection.lostBanner': 'Connection lost — showing the last known snapshot. Retrying every few seconds.',
  'app.connection.updated': 'Updated {time}',
  'app.connection.never': 'Not synced yet',
  'app.syncing': 'Syncing…',
  'app.dismiss': 'Dismiss',

  // Jev
  'jev.connected': 'Jev connected',
  'jev.fallback': 'Jev fallback',
  'jev.unknown': 'Jev unknown',
  'jev.connectedHint': 'Routing decisions come from Jev ({mode}).',
  'jev.fallbackHint': 'Heuristic routing is active. {detail}',
  'jev.unknownHint': 'Jev has not been checked yet.',
  'jev.disabledHint': 'Jev is disabled in settings — routing uses heuristics.',
  'jev.badgeAria': 'Jev routing status: {status}',

  // Tabs
  'tabs.aria': 'Orchestrator sections',
  'tab.board': 'Board',
  'tab.team': 'Team',
  'tab.skills': 'Skills',
  'tab.settings': 'Settings',
} as const

export const SHELL_RU: Record<keyof typeof SHELL_EN, string> = {
  'app.eyebrow': 'ЦЕНТР УПРАВЛЕНИЯ',
  'app.title': 'Orchestrator',
  'app.subtitle': 'Мультиагентные запуски с самопроверкой',
  'app.preview': 'Превью · демо-данные',
  'app.loading': 'Загрузка состояния оркестратора…',
  'app.retry': 'Повторить',
  'app.loadErrorTitle': 'Не удалось загрузить состояние оркестратора',
  'app.loadErrorBody': 'Хост не ответил. Проверьте, что плагин включён и хост-сервис оркестратора запущен.',
  'app.refresh': 'Обновить',
  'app.refreshing': 'Обновление…',
  'app.toggleTheme': 'Переключить тему',
  'app.themeToDark': 'Включить тёмную тему',
  'app.themeToLight': 'Включить светлую тему',
  'app.connection.online': 'Онлайн',
  'app.connection.offline': 'Связь потеряна',
  'app.connection.connecting': 'Подключение…',
  'app.connection.onlineHint': 'Опрос каждую секунду, пока запуск активен, и раз в 4 секунды в покое.',
  'app.connection.offlineHint': 'Показан последний известный снимок. Повторяем попытки автоматически.',
  'app.connection.lostBanner': 'Связь потеряна — показан последний известный снимок. Повторяем попытки каждые несколько секунд.',
  'app.connection.updated': 'Обновлено {time}',
  'app.connection.never': 'Ещё не синхронизировано',
  'app.syncing': 'Синхронизация…',
  'app.dismiss': 'Скрыть',

  'jev.connected': 'Jev подключён',
  'jev.fallback': 'Jev fallback',
  'jev.unknown': 'Jev неизвестен',
  'jev.connectedHint': 'Маршрут выбирает Jev ({mode}).',
  'jev.fallbackHint': 'Активна эвристика. {detail}',
  'jev.unknownHint': 'Jev ещё не проверялся.',
  'jev.disabledHint': 'Jev отключён в настройках — маршрутизация идёт по эвристике.',
  'jev.badgeAria': 'Статус Jev: {status}',

  'tabs.aria': 'Разделы оркестратора',
  'tab.board': 'Доска',
  'tab.team': 'Команда',
  'tab.skills': 'Скилы',
  'tab.settings': 'Настройки',
}
