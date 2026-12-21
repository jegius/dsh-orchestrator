/** Local RU/EN copy for the artifact workspace (tree, tabs, drag & drop, editor open). */
import type { Lang } from './strings.ts'

export interface ArtifactViewerCopy {
  sidebarAria: string
  filesTitle: string
  filesCount: string
  treeAria: string
  treeLoading: string
  treeEmpty: string
  dragHint: string
  sizeTitle: string
  sizeB: string
  sizeKB: string
  sizeMB: string
  tabsAria: string
  closeTab: string
  lastTab: string
  editorAria: string
  breadcrumbAria: string
  dropHint: string
  dropHintSub: string
  openFolder: string
  openFile: string
  openHint: string
  editorChoiceAria: string
  editorVscode: string
  editorIdea: string
  dropOpened: string
  dropEmpty: string
  dropUnknown: string
  retry: string
  renderedHint: string
}

const RU: ArtifactViewerCopy = {
  sidebarAria: 'Файлы и действия артефакта',
  filesTitle: 'Файлы',
  filesCount: 'Файлов: {n}',
  treeAria: 'Дерево файлов артефакта',
  treeLoading: 'Загружаем файлы…',
  treeEmpty: 'В артефакте пока нет файлов.',
  dragHint: 'Перетащите в редактор или во внешний редактор',
  sizeTitle: 'Размер: {n} байт',
  sizeB: 'Б',
  sizeKB: 'КБ',
  sizeMB: 'МБ',
  tabsAria: 'Открытые файлы',
  closeTab: 'Закрыть {file}',
  lastTab: 'Последняя вкладка остаётся открытой',
  editorAria: 'Редактор артефакта',
  breadcrumbAria: 'Путь к активному файлу',
  dropHint: 'Перетащите файл или папку сюда',
  dropHintSub: 'Файл откроется во вкладке, папка — всеми своими файлами.',
  openFolder: 'Открыть папку',
  openFile: 'Открыть файл',
  openHint: '«Папка» открывает весь каталог артефакта, «Файл» — активную вкладку.',
  editorChoiceAria: 'Редактор для открытия',
  editorVscode: 'VS Code',
  editorIdea: 'IDEA',
  dropOpened: 'Открыто файлов из «{folder}»: {count}',
  dropEmpty: 'В папке «{folder}» нет файлов для открытия.',
  dropUnknown: 'Этого файла нет в артефакте.',
  retry: 'Повторить',
  renderedHint: 'Файл показан в просмотрщике: опишите правку в общем комментарии.',
}

const EN: ArtifactViewerCopy = {
  sidebarAria: 'Artifact files and actions',
  filesTitle: 'Files',
  filesCount: 'Files: {n}',
  treeAria: 'Artifact file tree',
  treeLoading: 'Loading files…',
  treeEmpty: 'No files in the artifact yet.',
  dragHint: 'Drag to the editor or an external editor',
  sizeTitle: 'Size: {n} bytes',
  sizeB: 'B',
  sizeKB: 'KB',
  sizeMB: 'MB',
  tabsAria: 'Open files',
  closeTab: 'Close {file}',
  lastTab: 'The last tab stays open',
  editorAria: 'Artifact editor',
  breadcrumbAria: 'Active file path',
  dropHint: 'Drop a file or folder here',
  dropHintSub: 'A file opens in a tab; a folder opens all its files.',
  openFolder: 'Open folder',
  openFile: 'Open file',
  openHint: 'Folder opens the whole artifact directory; File opens the active tab.',
  editorChoiceAria: 'Editor to open in',
  editorVscode: 'VS Code',
  editorIdea: 'IDEA',
  dropOpened: 'Opened files from “{folder}”: {count}',
  dropEmpty: 'No files to open in “{folder}”.',
  dropUnknown: 'That file is not in the artifact.',
  retry: 'Retry',
  renderedHint: 'Rendered file: describe the change in a general comment.',
}

export function artifactViewerCopy(lang: Lang): ArtifactViewerCopy {
  return lang === 'ru' ? RU : EN
}
