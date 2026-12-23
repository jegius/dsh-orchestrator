/**
 * Orchestrator canvas styles — one injected CSS string.
 *
 * Design language: a dense but calm "mission control" surface. Layered glass
 * panels, hairline borders, a dot grid, high-contrast typography, and semantic
 * status colors that are always paired with an icon and text.
 *
 * Theming: all DSH --dsw-alias-* tokens are consumed with fallbacks so the
 * canvas looks native in the DSH Web GUI (light and body[data-ds-dark-theme])
 * and works standalone in preview (dark fallback via :root[data-theme='dark']).
 *
 * CSS is split into cohesive area modules under ./styles/; the concatenation
 * order below is the cascade order and must not be reordered.
 */
import { BASE_CSS } from './styles/base.ts'
import { HEADER_CSS } from './styles/header.ts'
import { CONTROLS_CSS } from './styles/controls.ts'
import { RUN_BANNER_CSS } from './styles/run-banner.ts'
import { PIPELINE_CSS } from './styles/pipeline.ts'
import { FINAL_GATE_CSS } from './styles/final-gate.ts'
import { BOARD_CSS } from './styles/board.ts'
import { TASK_CARD_CSS } from './styles/task-card.ts'
import { PILLS_CSS } from './styles/pills.ts'
import { INSPECTOR_CSS } from './styles/inspector.ts'
import { INSPECTOR_CONTENT_CSS } from './styles/inspector-content.ts'
import { REVIEW_CSS } from './styles/review.ts'
import { TIMELINE_CSS } from './styles/timeline.ts'
import { EMPTY_CSS } from './styles/empty.ts'
import { PANELS_CSS } from './styles/panels.ts'
import { FORMS_CSS } from './styles/forms.ts'
import { TEAM_CSS } from './styles/team.ts'
import { SKILLS_CSS } from './styles/skills.ts'
import { SETTINGS_CSS } from './styles/settings.ts'
import { OVERLAYS_CSS } from './styles/overlays.ts'
import { RESPONSIVE_CSS } from './styles/responsive.ts'
import { OVERRIDES_CSS } from './styles/overrides.ts'
import { MOTION_CSS } from './styles/motion.ts'
import { SCOUT_CSS } from './styles/scout.ts'
import { ARTIFACT_CSS } from './styles/artifact.ts'
import { CHAT_CSS } from './styles/chat.ts'
import { CHAT_INPUT_CSS } from './styles/chat-input.ts'
import { TOUCH_CSS } from './styles/touch.ts'
import { TRACE_RICH_CSS } from './trace-rich-styles.ts'
import { LOOKUP_CARD_CSS } from './lookup-card-styles.ts'
import { ARTIFACT_PREVIEW_CSS } from './styles/artifact-preview.ts'

export const ORCHESTRATOR_CSS = [
  BASE_CSS,
  HEADER_CSS,
  CONTROLS_CSS,
  RUN_BANNER_CSS,
  PIPELINE_CSS,
  FINAL_GATE_CSS,
  BOARD_CSS,
  TASK_CARD_CSS,
  PILLS_CSS,
  INSPECTOR_CSS,
  INSPECTOR_CONTENT_CSS,
  REVIEW_CSS,
  TIMELINE_CSS,
  EMPTY_CSS,
  PANELS_CSS,
  FORMS_CSS,
  TEAM_CSS,
  SKILLS_CSS,
  SETTINGS_CSS,
  OVERLAYS_CSS,
  RESPONSIVE_CSS,
  OVERRIDES_CSS,
  MOTION_CSS,
  SCOUT_CSS,
  ARTIFACT_CSS,
  CHAT_CSS,
  CHAT_INPUT_CSS,
  TOUCH_CSS,
  TRACE_RICH_CSS,
  LOOKUP_CARD_CSS,
  ARTIFACT_PREVIEW_CSS,
].join('')
