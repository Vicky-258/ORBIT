# ORBIT Frontend Remaining UX Implementation Plan

## Purpose

This document is the implementation handoff for the frontend audit items that remain after the first UX improvement pass.

The goal is to improve information hierarchy, reduce repeated content, and clarify advanced workflows while preserving:

- Existing visual language and design tokens.
- Existing routes and URL state.
- Existing React context and state management.
- Existing API contracts and backend behavior.
- Existing architecture recommendation, comparison, evidence, stress-test, sharing, and export functionality.

The plan is intentionally modular. Each module should be implemented and validated independently before the next module begins.

## Current Baseline

Already implemented:

- Consistent `Recommended` terminology in the active recommendation surfaces.
- Reduced duplicate topology text in Builder Blueprint mode.
- Collapsed repeated Technical Proof calibration details.
- Improved comparison-table wrapping for long architecture names and topology labels.
- Progressive disclosure for long assistant explanations.
- Touch-visible actions for previously hover-only controls.
- Keyboard-accessible conversation selection.
- Dialog semantics for the main drawer and modal surfaces.
- More Blueprint space in desktop split mode.
- Clearer collapsed project-rail icons.

The current frontend build passes with `npm run build`.

## Outstanding Work Summary

| Priority | Module | Main outcome | Status |
| --- | --- | --- | --- |
| P0 | Navigation scope clarification | Make workspace layout controls and result navigation easier to understand | Completed |
| P0 | Canonical recommendation hierarchy | Reduce repeated recommendation content across Chat, Blueprint, and Compare | Completed |
| P1 | Compare information architecture | Establish summary → matrix → deep dive as the comparison flow | Completed |
| P1 | Clarification-card density | Make required decisions faster to scan without removing technical context | Completed |
| P1 | Overlay interaction behavior | Add reliable focus management and background interaction blocking | Completed |
| P1 | Responsive/browser validation | Validate real layouts and interaction states at target viewports | Build & diff verified; live Chrome check optional |
| P2 | Feature registry ownership | Extension-only registry documented; primary UI uses consolidated components | Completed |

---

## Module 1 — Navigation Scope Clarification

### Problem

The application has two navigation layers:

1. Workspace layout controls in the global header: `Split`, `Chat`, and `Sheet`.
2. Result-content tabs in the canvas: `Your Blueprint`, `Compare Plans`, and `Under the Hood`.

These controls are technically different, but users can perceive them as competing navigation systems because both change what is visible in the same workspace.

### Existing boundaries

- Global layout state is managed by `workspaceLayout` in `frontend/src/context/AppContext.jsx`.
- Result tab state is managed by `activeTab` in `frontend/src/context/AppContext.jsx`.
- Global layout controls are rendered in `frontend/src/components/layout/AppHeader.jsx`.
- Result tabs are rendered in `frontend/src/App.jsx`.

### Decision required

Choose one of these approaches before implementation:

#### Recommended: retain both, clarify scope

- Rename `Sheet` to `Results` or `Blueprint workspace`.
- Add a short group label or accessible label such as `Workspace view` to the layout controls.
- Add an accessible label such as `Results section` to the canvas tabs.
- Keep the controls in their current locations.

This is the lowest-risk option because it does not change navigation behavior.

#### Alternative: move layout controls into the canvas

- Keep only Chat/Results navigation in the global header.
- Move Split/Chat/Results layout controls beside the result tabs.

This creates a simpler header but requires more responsive work and may make Chat-only users lose a convenient layout control.

### Implementation steps

1. Add semantic labels to both control groups.
2. Rename `Sheet` only if user testing confirms it is ambiguous.
3. Keep URL state unchanged.
4. Verify the layout buttons do not change `activeTab`.
5. Verify result tabs do not change `workspaceLayout`.

### Acceptance criteria

- A user can explain the difference between `Chat`, `Split`, and `Results` without opening a tooltip.
- Result tabs remain available in both Split and Results views.
- Existing query parameters `view` and `tab` continue to work.
- No extra navigation click is introduced for common workflows.

---

## Module 2 — Canonical Recommendation Hierarchy

### Problem

The same recommendation is shown in several places:

- Chat recommendation card.
- Blueprint hero.
- Compare recommendation strip.
- Comparison table.
- Long assistant explanation.

Each surface is useful, but the repeated title, metrics, and rationale increase visual density and make it unclear which surface is authoritative.

### Recommended information model

#### Blueprint owns the verdict

The Blueprint hero should be the canonical source for:

- Recommended architecture name.
- p95 latency.
- Throughput.
- Estimated cost.
- Constraint outcome.
- Short executive rationale.

#### Chat owns conversation and explanation

The Chat recommendation card should provide:

- A concise verdict.
- The three key metrics.
- One primary action: `Open Blueprint`.
- One secondary action: `Test Traffic Spike`.

Long rationale should remain in the assistant conversation but use progressive disclosure.

#### Compare owns trade-offs

Compare should not repeat the full executive rationale. It should focus on:

- Candidate ranking.
- Metric differences.
- Feasibility.
- Cost/latency/complexity trade-offs.

### Implementation steps

1. Identify shared recommendation fields already normalized in `frontend/src/api/normalizer.js` and `AppContext`.
2. Create a presentational shared summary component only if the current components cannot reuse the same rendering logic cleanly.
3. Keep the Chat card compact and remove repeated prose from the card itself.
4. Keep the Blueprint hero unchanged as the full verdict surface.
5. Remove or shorten duplicate descriptive text in the Compare recommended strip.
6. Use consistent labels: `Recommended`, `SLA met`, `SLA breached`, and `Best under stress`.
7. Preserve copy/export content and make sure the canonical summary still contains all required values.

### Acceptance criteria

- Recommendation title and metrics are identical across all surfaces.
- Blueprint is the only surface containing the full executive rationale by default.
- Chat remains useful without opening Blueprint.
- Compare can be scanned without reading the same rationale twice.
- Copy Blueprint and export artifacts retain the complete recommendation data.

### Regression risks

- Selected architecture and recommended architecture may differ after inspection.
- Stress-test results can update metrics independently.
- Shared blueprint loading may initialize the response asynchronously.

Validate all three cases explicitly.

---

## Module 3 — Compare Information Architecture

### Problem

The Compare screen currently presents:

1. Workload context.
2. Recommended summary.
3. Alternative candidate cards.
4. Interactive candidate inspector.
5. Detailed comparison tabs.
6. Stress-test content.

The same candidates and metrics appear in multiple formats, making the screen long and difficult to scan.

### Target structure

```text
Compare Plans
├── Compact workload context
├── Candidate comparison matrix
│   ├── Recommended candidate highlighted
│   ├── Alternatives visible beside it
│   └── Key metrics only
├── Selected candidate detail
│   ├── Data path
│   ├── Queue behavior
│   └── Select / Ask in Chat actions
└── Advanced evidence tabs
    ├── Deep Dive
    ├── Bottlenecks
    ├── SLA & Boundaries
    └── Assumptions
```

### Decision required

Decide whether the candidate cards above the matrix are necessary.

#### Recommended decision

Keep one compact recommended row and remove the separate alternative cards from the default view. The matrix already compares all candidates.

Alternative candidates can remain available in the candidate selector and deep-dive tabs.

### Implementation steps

1. Keep the workload context strip.
2. Keep a compact recommended row with `Recommended`, title, and key metrics.
3. Replace the alternative candidate card section with either:
   - the existing comparison table directly, or
   - a compact candidate selector above the table.
4. Keep the selected-candidate inspector below the matrix.
5. Keep advanced evidence tabs below the inspector.
6. Ensure selecting a candidate updates:
   - The inspector.
   - The selected architecture in context.
   - Blueprint content when the user switches tabs.
7. Preserve `Ask in Chat` and `Select Architecture` actions.

### Acceptance criteria

- All candidates are visible in one comparison surface without scrolling through repeated cards.
- The recommended candidate is visually obvious.
- Candidate detail remains one interaction away.
- Selecting a candidate does not trigger a new backend workflow.
- Table remains horizontally usable on narrow screens.

---

## Module 4 — Clarification-Card Density

### Problem

The clarification card contains:

- Question.
- Long description.
- Option description.
- Architectural impact.
- Recommended badge.
- Suggested next investigations.

This is valuable, but the actual decision can be harder to find than the explanation.

### Target hierarchy

1. Required/optional status.
2. Question.
3. Option labels.
4. Recommended option.
5. Short impact summary.
6. Detailed explanation on demand.

### Implementation steps

1. Keep the question and option labels always visible.
2. Limit option descriptions to one concise sentence in the default state.
3. Move long `architectural_impact` text behind a small `Technical impact` disclosure when it exceeds one line.
4. Keep the recommended badge visible.
5. Keep custom free-text input available directly below the options.
6. Place suggested investigations in a collapsed `Explore further` section when a required clarification is active.
7. Do not hide the primary answer options behind another click.

### Acceptance criteria

- The user can answer the required question without reading the full technical explanation.
- Recommended choices remain obvious.
- Technical impact remains accessible in one additional interaction.
- Suggested investigations never compete with the required answer.
- Keyboard navigation works for options, disclosure, and free-text input.

---

## Module 5 — Overlay Interaction Behavior

### Problem

The drawer and modals now have dialog semantics, but semantic labeling alone does not provide a complete modal interaction model.

Remaining behavior to implement:

- Focus moves into the overlay when opened.
- Focus is trapped inside the overlay while open.
- Escape closes the active overlay.
- Focus returns to the triggering control after close.
- Background content is not interactive while the overlay is open.

### Affected surfaces

- Workload Drawer.
- Implementation Prompt Modal.
- Stress Simulator Modal.
- Feature Manager Modal.

### Implementation steps

1. Add a shared `useDialogFocus` hook or a small shared dialog utility.
2. Pass a ref to the overlay container.
3. On open, focus the close button or first meaningful control.
4. On Tab/Shift+Tab, cycle focusable elements within the overlay.
5. On Escape, close only the topmost active overlay.
6. Restore focus to the trigger element on close.
7. Add `inert` to the application shell where browser support allows it, with a safe fallback if needed.
8. Prevent multiple overlays from opening simultaneously unless explicitly supported.

### Acceptance criteria

- Keyboard users cannot tab into the page behind an open overlay.
- Escape closes the overlay consistently.
- Focus returns to the originating button.
- Screen readers receive the dialog name and role.
- Mouse backdrop close continues to work.

### Regression risks

- Lazy-loaded overlays may mount after the trigger loses focus.
- Nested dialogs or async loading states can interfere with focus restoration.
- Existing Escape handling in `App.jsx` must not close the wrong surface.

---

## Module 6 — Feature Registry Ownership

### Problem

The feature registry defines older modules such as:

- Workload Input.
- Investigation Trace.
- Architecture Comparison.
- Recommendation View.
- Evidence Disclosure.
- Model Registry.
- Cost Sensitivity.

The current primary application directly renders newer consolidated components. This creates overlapping implementation paths and unclear ownership.

### Decision required

Choose one ownership model:

#### Recommended: extension-only registry

- Keep the registry for optional/internal extensions.
- Do not expose duplicate versions of primary workflow screens to normal users.
- Map extension features into explicit secondary tools or admin surfaces.
- Mark legacy modules as deprecated or compatibility-only.

#### Alternative: registry as primary composition system

- Rebuild the current application shell around the registry.
- Remove direct rendering of duplicate components.

This is a larger refactor and should not be combined with a visual UX pass.

### Investigation steps before code changes

1. Confirm whether Feature Manager is user-facing, internal, or experimental.
2. Search for runtime calls to `setIsFeatureManagerOpen`.
3. Identify whether feature state changes affect normal results.
4. Confirm whether any deployment or test relies on the registry components.
5. Document the selected ownership model in the repository.

### Acceptance criteria

- Each user-facing feature has one canonical implementation.
- Legacy modules are either removed from user navigation or clearly labeled as extensions.
- Feature toggles do not silently disable required workflow functionality.
- Existing tests and dynamic registration behavior remain valid.

---

## Module 7 — Browser and Responsive Validation

### Problem

The code and supplied desktop screenshots cover the primary visual states, but a complete audit requires real interaction and viewport testing.

### Required viewport matrix

| Viewport | Purpose |
| --- | --- |
| 1440×900 | Primary desktop workspace |
| 1280×800 | Dense desktop behavior |
| 1024×768 | Split-view breakpoint behavior |
| 768×1024 | Tablet layout |
| 390×844 | Mobile chat and drawer behavior |
| 360×800 | Narrow mobile overflow behavior |

### Required workflow states

- Welcome screen.
- New prompt submission.
- Clarification question.
- Selected clarification option.
- Loading workflow.
- Generated recommendation.
- Split workspace.
- Blueprint tab.
- Compare tab.
- Technical Proof tab.
- Stress Simulator modal.
- Workload Drawer.
- Export modal.
- Error state.
- Empty state.
- Light theme.
- Auth-required state if enabled.

### Validation checklist

- No horizontal overflow except intentional comparison-table scrolling.
- Composer remains usable when content is long.
- Fixed overlays do not cover primary actions unexpectedly.
- Header controls remain reachable at narrow widths.
- Long candidate names wrap without breaking layout.
- Tooltips are not the only way to understand a required control.
- Focus indicators are visible.
- Reduced-motion mode remains respected.
- Contrast remains acceptable in dark and light themes.

### Current limitation

This environment does not currently expose the browser sub-agent or local browser automation required to perform this validation automatically. Use supplied screenshots, a local Playwright setup, or manual browser testing before marking this module complete.

---

## Recommended Implementation Order

1. Navigation scope clarification.
2. Canonical recommendation hierarchy.
3. Compare information architecture.
4. Clarification-card density.
5. Overlay focus behavior.
6. Feature registry ownership decision.
7. Browser/responsive validation.

Do not start the feature-registry refactor before the ownership decision is recorded.

## Review Strategy

After each module:

1. Review the changed screen against the screenshots and this plan.
2. Run `npm run build` from `frontend/`.
3. Run `git diff --check`.
4. Test the affected workflow manually.
5. Verify URL state and local snapshot behavior.
6. Verify dark/light theme behavior.
7. Record any changed assumptions in this document.

## Final Definition of Done

The remaining audit work is complete when:

- The primary recommendation has one clear canonical presentation.
- Compare can be scanned without repeated candidate cards and tables competing for attention.
- Required clarification decisions are faster to answer than their technical explanations.
- Every overlay has predictable keyboard focus behavior.
- Feature registry ownership is documented and unambiguous.
- Desktop, tablet, and mobile workflows have been manually or automatically validated.
- No business logic, API contract, route, or state-persistence behavior has changed unintentionally.
