---
name: ux-flows
description: "Design UX flows before pixels: users and jobs, journeys, information architecture, navigation, interaction patterns, content/microcopy, states and usability validation. Use for UI features, redesigns, forms and multi-step flows."
version: 1.0.0
roles: [system-analyst, solution-architect, frontend-dev, tester]
tags: [ux, flows, journey, information-architecture, usability, navigation, forms, content, microcopy]
source: builtin
trust: curated
---

# UX flows: design the job before the screen

Use this skill to turn a request into a user-centred flow and interaction contract that architecture and frontend can implement and QA can verify. It complements `ui-ux-design` (visual craft), `design-system` (tokens/components) and `accessibility` (inclusive interaction). The host prompt and original request win.

## 1. Users, jobs and context

- Name the primary user(s), their goal/job-to-be-done, context (device, frequency, expertise, urgency, interruptions), current workaround and success signal. Separate must-have jobs from nice-to-have.
- List constraints: existing product patterns, data available at each step, auth/permissions, locales, performance, accessibility, legal/privacy, offline/poor network. State assumptions and open questions instead of hiding them.

## 2. Journey and flow map

- Map the end-to-end journey: entry points → orientation → core action → feedback/confirmation → return/next visit. Include first-run vs returning, empty vs populated, error and recovery paths, interruptions (refresh/back/close), permissions and destructive actions.
- For each step define: user intent, screen/state, primary and secondary actions, required data and where it comes from, validation, success feedback, failure/recovery, and what happens on refresh/back/deep link. Mark the critical path and time-to-value; remove steps that do not earn their place.
- For multi-step flows: progress/step context, save/autosave semantics, ability to go back without losing work, review/confirm step before irreversible actions, and resumability.

## 3. Information architecture and navigation

- Group content by the user's mental model and tasks, not by internal org chart. Use clear, specific labels; avoid jargon and ambiguous icons.
- Define hierarchy and wayfinding: primary navigation, search/filtering, breadcrumbs/back, current-location indication, empty states that teach the next step, deep links and URL/state bookmarks, and responsive collapse (e.g., mobile navigation) without hiding critical actions.
- Make destructive or irreversible actions findable but safe: separate them visually, confirm with consequences stated (or offer undo), never rely on browser confirm as the only design.

## 4. Interaction patterns and states

- Prefer recognition over recall: sensible defaults, suggestions, recent items, inline help, examples. Use progressive disclosure for advanced options; keep the primary path obvious.
- Explicitly design these states for every data view/action: first-run/onboarding, loading (skeleton/spinner with context), empty (explain + primary next action), partial data, error (what happened + retry/next step, keep user input), offline/timeout, disabled (reason), submitting (prevent double submit), success (confirmation/next action), unauthorized/forbidden.
- Feedback and control: immediate pressed/loading indication, optimistic updates only with rollback, undo where practical, autosave status, unsaved-changes warning, keyboard shortcuts that match the product and are discoverable. Prevent errors before showing them (input types, constraints, helpful examples); validate at the right time and associate errors with fields.

## 5. Content and microcopy

- Write the actual interface copy, not lorem ipsum: page/section titles, field labels and hints, helper text, button verbs, empty states, error messages, confirmations, notifications. Use the user's language and the product's tone; be concise and specific; no blame, no vague "Something went wrong" without recovery.
- Ensure the same copy works in every supported locale (e.g., RU/EN): plan for longer labels and pluralisation; keep meaning, tone and placeholders consistent.

## 6. Usability validation

- Turn the critical flows into 3-5 task scenarios with success criteria (completion, time, errors, confusion) and test them with representative users or a heuristic review. Even lightweight validation (5 users or a structured walkthrough with screenshots) beats assumption.
- Check usability heuristics: visibility of system status; match to the real world; user control and freedom (undo/exit); consistency and standards; error prevention; recognition over recall; flexibility and efficiency; aesthetic and minimalist design; help users recognise/recover from errors; help and documentation.
- For runnable apps, QA should walk the real flows in the browser/CLI (headless browser/Playwright or HTTP), not only unit tests; record what was exercised, including keyboard-only and error paths.

## 7. Handoff and evidence

Deliver: user/job summary; flow map (steps and branches); state matrix (view × state × content/action); navigation/IA decisions; copy deck; error/recovery and edge cases; accessibility and i18n notes; open questions; acceptance criteria/test scenarios. Keep it concise and implementable; mark anything unverified. Do not write production code or tests from this skill; hand off to architect/frontend/QA.

## Anti-patterns

- Designing only the happy path; hidden or dead-end errors; losing user input on failure; surprise destructive actions with no undo/confirmation.
- Marketing-style landing flow forced onto a utility task; too many choices up front; mystery-meat navigation or icon-only primary actions.
- Dark patterns: forced signup, hidden costs, pre-checked consent, guilt copy, hard-to-cancel flows, fake urgency.
- Copy that blames the user, exposes raw errors/stack traces, or is untranslated/inconsistent across locales.
- Treating a list of screens as a flow; ignoring refresh/back/deep-link/offline behaviour.

## References

Informed by Nielsen's usability heuristics (https://www.nngroup.com/articles/ten-usability-heuristics/), Vercel Web Interface Guidelines (https://github.com/vercel-labs/web-interface-guidelines), W3C WCAG 2.2 (https://www.w3.org/TR/WCAG22/) and WAI-ARIA Authoring Practices (https://www.w3.org/WAI/ARIA/apg/). Project rules and the host prompt take precedence.
