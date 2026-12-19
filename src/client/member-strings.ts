/** Localized copy for the add-team-member modal (manual form + teamlead role design). */
import type { Translate } from './strings.ts'

export type MemberLang = 'ru' | 'en'

export function detectMemberLang(t: Translate): MemberLang {
  return t('tab.chat') === 'Чат' ? 'ru' : 'en'
}

export interface MemberCopy {
  addMember: string
  modalTitle: string
  modalSub: string
  tabManual: string
  tabTeamlead: string
  close: string
  cancel: string
  create: string
  creating: string
  created: string
  createError: string
  title: string
  titlePlaceholder: string
  description: string
  descriptionPlaceholder: string
  systemPrompt: string
  systemPromptPlaceholder: string
  kind: string
  kindLead: string
  kindExpert: string
  kindReviewer: string
  canReview: string
  canReviewHint: string
  competencies: string
  competenciesPlaceholder: string
  competenciesHint: string
  skills: string
  skillsHint: string
  reviewSkills: string
  reviewSkillsHint: string
  model: string
  provider: string
  modelSelect: string
  fallback: string
  noFallback: string
  accent: string
  modelsLoading: string
  modelsError: string
  validationTitle: string
  validationDesc: string
  validationPrompt: string
  validationSkills: string
  validationModel: string
  designTitle: string
  designHint: string
  designPlaceholder: string
  designSubmit: string
  designing: string
  designError: string
  designTooShort: string
  designProgress: string
  designResult: string
  designApplied: string
  designAppliedNote: string
  designDraftOnly: string
  designDraftOnlyNote: string
  designApplyManual: string
  designApplying: string
  designAppliedManual: string
  designEmpty: string
  designRetry: string
  designNeedsHuman: string
  designFailed: string
  designRunLabel: string
  designProposal: string
  designRoleTitle: string
  designModelLabel: string
  designSkillsLabel: string
  designCompetenciesLabel: string
  designDone: string
  noSkills: string
}

const RU: MemberCopy = {
  addMember: 'Добавить участника',
  modalTitle: 'Новый участник команды',
  modalSub: 'Добавьте архетип вручную или опишите роль — тимлид сам подберёт скилы, модели и компетенции и добавит участника.',
  tabManual: 'Вручную',
  tabTeamlead: 'Через тимлида',
  close: 'Закрыть',
  cancel: 'Отмена',
  create: 'Добавить в команду',
  creating: 'Добавляем…',
  created: 'Участник добавлен в команду',
  createError: 'Не удалось добавить участника: {message}',
  title: 'Название роли',
  titlePlaceholder: 'Например, Data engineer',
  description: 'Краткое описание',
  descriptionPlaceholder: 'Что делает роль и за что отвечает',
  systemPrompt: 'Системный промпт',
  systemPromptPlaceholder: 'Инструкции роли: качество, доказательства, границы…',
  kind: 'Тип роли',
  kindLead: 'Лид',
  kindExpert: 'Эксперт',
  kindReviewer: 'Ревьюер',
  canReview: 'Может проверять других',
  canReviewHint: 'Ревьюер обязан проверять; эксперту можно включить право ревью.',
  competencies: 'Компетенции',
  competenciesPlaceholder: 'По одной на строку или через запятую',
  competenciesHint: '3–7 конкретных компетенций; показываются в карточке роли.',
  skills: 'Скилы роли',
  skillsHint: 'Выберите 1–6 скилов из библиотеки. Карантинные скилы недоступны.',
  reviewSkills: 'Скилы ревью',
  reviewSkillsHint: 'Дополнительные скилы, когда роль проверяет других.',
  model: 'Модель',
  provider: 'Провайдер',
  modelSelect: 'Модель',
  fallback: 'Fallback-модель',
  noFallback: '— нет —',
  accent: 'Акцент',
  modelsLoading: 'Загружаем модели…',
  modelsError: 'Каталог моделей недоступен: {message}. Без него нельзя выбрать модель.',
  validationTitle: 'Укажите название роли.',
  validationDesc: 'Добавьте краткое описание.',
  validationPrompt: 'Заполните системный промпт.',
  validationSkills: 'Выберите хотя бы один скил.',
  validationModel: 'Выберите провайдера и модель.',
  designTitle: 'Опишите роль — тимлид добавит участника',
  designHint: 'Тимлид прогонит задачу через пайплайн (проектирование → независимое ревью → финальный гейт), подберёт скилы, модели и компетенции и сам добавит архетип в команду.',
  designPlaceholder: 'Например: нужен дата-инженер для пайплайнов, витрин и проверки качества данных; должен уметь проектировать схемы и писать идемпотентные ETL…',
  designSubmit: 'Поручить тимлиду',
  designing: 'Тимлид проектирует роль…',
  designError: 'Не удалось запустить задачу: {message}',
  designTooShort: 'Опишите роль подробнее (минимум 10 символов).',
  designProgress: 'Пайплайн: {done}/{total} задач',
  designResult: 'Результат тимлида',
  designApplied: 'Тимлид добавил роль «{title}» в команду',
  designAppliedNote: 'Участник уже в команде. Закройте окно и откройте карточку роли, чтобы при необходимости поправить модель, скилы или промпт.',
  designDraftOnly: 'Тимлид подготовил черновик роли, но не смог применить его автоматически.',
  designDraftOnlyNote: 'Проверьте модели/скилы или добавьте роль вручную по готовому черновику.',
  designApplyManual: 'Добавить роль по черновику',
  designApplying: 'Добавляем…',
  designAppliedManual: 'Роль добавлена по черновику тимлида',
  designEmpty: 'Тимлид не вернул разбираемый черновик роли. Ниже — сырой ответ.',
  designRetry: 'Повторить',
  designNeedsHuman: 'Пайплайн остановился и требует решения: {reason}',
  designFailed: 'Пайплайн завершился ошибкой: {reason}',
  designRunLabel: 'Run: {runId}',
  designProposal: 'Предложение тимлида',
  designRoleTitle: 'Роль',
  designModelLabel: 'Модель',
  designSkillsLabel: 'Скилы',
  designCompetenciesLabel: 'Компетенции',
  designDone: 'Готово',
  noSkills: 'В библиотеке нет доступных скилов.',
}

const EN: MemberCopy = {
  addMember: 'Add member',
  modalTitle: 'New team member',
  modalSub: 'Add an archetype manually or describe the role — the teamlead will pick skills, models and competencies and add the member.',
  tabManual: 'Manual',
  tabTeamlead: 'Via teamlead',
  close: 'Close',
  cancel: 'Cancel',
  create: 'Add to team',
  creating: 'Adding…',
  created: 'Team member added',
  createError: 'Could not add the member: {message}',
  title: 'Role title',
  titlePlaceholder: 'e.g. Data engineer',
  description: 'Short description',
  descriptionPlaceholder: 'What the role does and owns',
  systemPrompt: 'System prompt',
  systemPromptPlaceholder: 'Role instructions: quality bar, evidence, boundaries…',
  kind: 'Role kind',
  kindLead: 'Lead',
  kindExpert: 'Expert',
  kindReviewer: 'Reviewer',
  canReview: 'Can review others',
  canReviewHint: 'A reviewer must review; an expert can be granted review rights.',
  competencies: 'Competencies',
  competenciesPlaceholder: 'One per line or comma-separated',
  competenciesHint: '3–7 concrete competencies; shown on the role card.',
  skills: 'Role skills',
  skillsHint: 'Pick 1–6 skills from the library. Quarantined skills are not available.',
  reviewSkills: 'Review skills',
  reviewSkillsHint: 'Extra skills when the role reviews others.',
  model: 'Model',
  provider: 'Provider',
  modelSelect: 'Model',
  fallback: 'Fallback model',
  noFallback: '— none —',
  accent: 'Accent',
  modelsLoading: 'Loading models…',
  modelsError: 'Model catalogue is unavailable: {message}. A model cannot be selected without it.',
  validationTitle: 'Enter a role title.',
  validationDesc: 'Add a short description.',
  validationPrompt: 'Fill in the system prompt.',
  validationSkills: 'Pick at least one skill.',
  validationModel: 'Pick a provider and model.',
  designTitle: 'Describe the role — the teamlead adds the member',
  designHint: 'The teamlead runs the task through the pipeline (design → independent review → final gate), selects skills, models and competencies and adds the archetype to the team.',
  designPlaceholder: 'e.g. need a data engineer for pipelines, marts and data-quality checks; must design schemas and write idempotent ETL…',
  designSubmit: 'Assign to teamlead',
  designing: 'Teamlead is designing the role…',
  designError: 'Could not start the task: {message}',
  designTooShort: 'Describe the role in more detail (at least 10 characters).',
  designProgress: 'Pipeline: {done}/{total} tasks',
  designResult: 'Teamlead result',
  designApplied: 'Teamlead added the role “{title}” to the team',
  designAppliedNote: 'The member is in the team. Close this dialog and open the role card to adjust the model, skills or prompt if needed.',
  designDraftOnly: 'The teamlead prepared a role draft but could not apply it automatically.',
  designDraftOnlyNote: 'Check models/skills or add the role manually from the prepared draft.',
  designApplyManual: 'Add role from draft',
  designApplying: 'Adding…',
  designAppliedManual: 'Role added from the teamlead draft',
  designEmpty: 'The teamlead did not return a parseable role draft. Raw answer below.',
  designRetry: 'Retry',
  designNeedsHuman: 'Pipeline stopped and needs a decision: {reason}',
  designFailed: 'Pipeline failed: {reason}',
  designRunLabel: 'Run: {runId}',
  designProposal: 'Teamlead proposal',
  designRoleTitle: 'Role',
  designModelLabel: 'Model',
  designSkillsLabel: 'Skills',
  designCompetenciesLabel: 'Competencies',
  designDone: 'Done',
  noSkills: 'No selectable skills in the library.',
}

export function memberCopy(lang: MemberLang): MemberCopy {
  return lang === 'en' ? EN : RU
}
