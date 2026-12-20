/**
 * Pure view-model helpers for the canvas: column projection, pipeline stages,
 * stats, review traces, conflict detection, formatting, and error copy.
 * No React, no DOM, no network — easy to reason about and reuse in tests.
 *
 * Implementation is split by domain under ./model/; this barrel preserves the
 * public export surface.
 */
export * from './model/board.ts'
export * from './model/pipeline.ts'
export * from './model/reviews.ts'
export * from './model/routing.ts'
export * from './model/roles.ts'
export * from './model/skills.ts'
export * from './model/format.ts'
export * from './model/errors.ts'
