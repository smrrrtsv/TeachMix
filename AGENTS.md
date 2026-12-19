# Worksheet Studio — AGENTS.md

## Project

Educational material builder for teachers and tutors. University coursework with a strict deadline.

Stack: React, TypeScript, Vite, CSS, Dexie/IndexedDB, pdfmake.

Target stack additions: Supabase, MathLive and math rendering.

## Release scope

- Authentication and user profiles.
- Universal block-based editor.
- Worksheets, flashcards, tests and interactive exercises.
- Undo/redo and mathematical formulas.
- Cloud material storage.
- Public library, templates, favorites and search.
- Shareable student activities with scoring.
- High-quality print/PDF output.

Out of scope: presentations, PDF import, mobile layouts, major refactoring.

## Development rules

- Implement only the requested task.
- Inspect relevant files, not the entire repository.
- Reuse existing components and utilities.
- Avoid unrelated refactoring and unnecessary dependencies.
- Preserve working functionality and existing user changes.
- Keep code simple enough for a student to explain during coursework defense.
- Preserve existing saved documents where possible.
- Keep UI text in Russian.
- Do not create fake functionality or nonfunctional controls.
- Never expose secret keys or store passwords manually.
- Enforce Supabase Row Level Security.
- Do not commit or push unless explicitly requested.

## Design

Creative Editorial Studio.

Preserve the pink, navy and pastel blue palette. Use professional typography, intentional spacing, restrained decoration and consistent controls.

Avoid generic AI dashboard aesthetics, excessive gradients and unnecessary animations.

Prioritize desktop and laptop layouts.

## Verification

Run relevant TypeScript, lint and build checks after substantial changes.

Do not claim browser or PDF tests passed unless actually performed.

Fix regressions introduced by the current task.

## Reports

Keep responses concise:
1. Changes.
2. Modified files.
3. Verification results.
4. Remaining issues.

Avoid lengthy explanations and repeated project analysis.