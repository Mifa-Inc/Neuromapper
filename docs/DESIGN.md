# Design

> This document describes the architecture and scoring logic. It contains **no questions**: the author can read it without biasing his own results.

## Scope

A structured self-reflection tool for adults, on autistic (ASD) and ADHD traits. Not a validated test and not a diagnosis. It produces a profile per dimension with a reliability index, and points to a professional (GP, psychiatrist, *Centre Ressources Autisme*).

## User journey

1. **Home**: framing, grammatical agreement choice (masculine, feminine, neutral), low-stimulation mode, resume a saved session.
2. **Daily life**: mixed questions, split into 3 sub-parts with an optional pause.
3. **Childhood** (around age 6–12).
4. **Impact on your life.**
5. **Other leads to explore** (mood, sleep, health…).
6. **Results** → optional informant invitation → PDF for the doctor.

About 150 questions, 25–30 minutes. Informal *tu* everywhere, except the doctor's PDF (third person, neutral).

## Dimensions

| Group | Dimension | Block |
|---|---|---|
| ASD | Social reciprocity | Social |
| ASD | Implicit communication | Social |
| ASD | Routines, repetition and predictability | Restricted/repetitive |
| ASD | Intense interests | Restricted/repetitive |
| ASD | Sensory processing | Restricted/repetitive |
| ADHD | Attention and organization | Inattention |
| ADHD | Time management | Inattention |
| ADHD | Restlessness | Hyperactivity/impulsivity |
| ADHD | Impulsivity | Hyperactivity/impulsivity |
| Shown apart | Emotional regulation | Associated, never counted in the ADHD profile |
| Shown apart | Camouflage and social effort | Associated, may also reflect social anxiety |

## Response formats

- Frequency over the last 6 months (5 levels) for behaviours.
- Agreement (4 levels) for stable traits.
- Childhood (Not at all / A little / Clearly / I don't know).
- Impact over recent years (4 levels).
- Yes / No / I don't know for factual items.
- Extra options where relevant: *Not applicable* and *I'd rather not answer* (sensitive items). Both are excluded from calculations, never counted as missing.

## Scoring

- Each answer is normalized to 0–1, reversed if needed, weighted (specific items weigh more than transdiagnostic ones), and the weighted mean is scaled to 0–4.
- Levels per dimension: low / intermediate / marked. Thresholds are provisional and uncalibrated.
- No total score.
- **ASD profile "marked"**: at least one social dimension marked AND at least one restricted/repetitive dimension marked AND impact present AND childhood signs present.
- **ADHD profile "marked"**: at least one ADHD dimension marked AND impact in several contexts AND childhood signs present.
- **"Notable signs"**: the dimensions point that way but one condition is missing. The message says which one.
- No childhood signs: a message invites exploring other explanations.
- Childhood "present" requires at least 4 answered items in the sub-section, a mean above threshold AND at least 2 "Clearly". Too many "I don't know": *childhood not assessable* (missing information, no effect on reliability).
- **Anti false-negative rule (ASD)**: moderate score + high camouflage and exhaustion + some childhood signs → "a moderate score does not rule out autism". If social anxiety is also high, the message adds that both often coexist.

## Response-reliability index

Shown as high / moderate / limited, with each component explained in neutral language:

| Component | Effect |
|---|---|
| Infrequency items endorsed | Strongest weight |
| Inconsistent answer pairs | Moderate weight |
| Generalized maximal answers | Counted **only** when combined with an infrequency item, so genuinely severe profiles are not penalized |
| Answers too fast for the question length | Light weight |
| Informant confirms childhood | Bonus |

Wording is always "reliability of the interpretation", never "honesty". Components are listed in the doctor's PDF; infrequency items are never named.

## Informant

- Two versions: current (partner, friend, colleague) and childhood (parent, sibling).
- Preliminary questions: relationship, how long they've known the person, living together, known before age 12.
- Every item allows "I don't know".
- Answers return through a compact copy-paste code: no server involved.
- Comparison per dimension: convergent / gap (with direction). A gap never lowers reliability by itself: camouflage and limited insight both create gaps.

## Doctor's PDF

One A4 page, generated in the browser: dimension table (self vs informant), childhood, impact, reliability breakdown, other leads, and an explicit "unvalidated, non-diagnostic" notice.

## Privacy and accessibility

- Everything runs in the browser. No data sent, no trackers. Local save and one-click clear.
- Low-stimulation mode: one question per screen, monochrome, no animation.
- Legible fonts (Atkinson Hyperlegible, Lexend), touch targets ≥ 44 px, WCAG AA contrast, French non-breaking spaces applied at render.
- Crisis line (3114 in France) reachable from every screen, highlighted when some answers suggest a hard time.

## Secrecy rule

The author will take the test. Exact questions, infrequency items, pairs and weights live in `vault/private.dat` and `site/items.dat`, both encoded. Do not decode them for him, or show their content, before he has taken the test.
