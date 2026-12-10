# CLAUDE.md

Instructions for AI assistants working on Neuromapper.

## 🙈 Secrecy rule (highest priority)

The project owner (GitHub: Naw31) **will take the test himself** and has asked never to see its content beforehand.

- Never show him, quote, paraphrase or summarize any question, infrequency ("trap") item, consistency pair, item weight, or exact threshold. This includes item ids paired with their meaning, review reports, and diffs of `private/`.
- Never decode `vault/private.dat` or `site/data.js` into chat output. Decode only to files in the git-ignored `private/` folder, and work there.
- When reporting work on items, give **counts and categories only** ("12 items reworded, 2 infrequency items replaced, threshold X recalibrated").
- What he may see: architecture, dimension names and descriptions, scoring *logic* (`docs/DESIGN.md`), UI with dummy content, code that does not embed items.
- Keep item text out of code, commit messages, PR descriptions, issues and logs. The app loads items from `site/data.js` at runtime.
- The rule lifts only when he explicitly says he has taken the test.

## 🔐 Public repository: no personal data

This repository is public. Never commit anything personal about the owner or anyone else: names, usernames (the owner's GitHub username, Naw31, is the only exception and must stay), hardware specs, IP or MAC addresses, local paths, emails, locations, health information, test answers or results. Use placeholders in examples and fixtures, and keep synthetic test profiles obviously fictional.

## Languages

- **App content** (UI, questions, results, PDF): French, informal *tu*. Doctor's PDF in neutral third person.
- **GitHub material** (README, docs, issues, commits, code comments): English.
- Multilingual support is planned later; keep UI strings in one place to ease i18n.

## Workflow

- Edit questions only in `private/items.json` (after `python3 tools/vault.py unpack`), then run `python3 tools/encode_items.py` and `python3 tools/vault.py pack`. Never commit `private/`.
- Any change to items or scoring goes through the review agents in `.claude/agents/` (`item-devils-advocate`, `item-clarity-reviewer`). Their reports stay in `private/`.
- Work on a branch, never directly on `main`.

## Tech constraints

- Zero-build: plain HTML, CSS, vanilla JS (ES2020+). No framework, no bundler, no CDN at runtime except Google Fonts (optional, with system fallback).
- 100% client-side: no network calls, no analytics, no cookies. `localStorage` only, with a clear button.
- Informant answers travel as a compact copy-paste code. Never add a server.
- Accessibility: WCAG 2.2 AA, touch targets ≥ 44 px, keyboard and screen-reader friendly, low-stimulation mode, French non-breaking spaces applied at render.

## Content principles

- Behavioural, concrete, time-anchored items; no viral vocabulary (masking, hyperfocus, stimming, meltdown, spoons, RSD, dopamine…).
- Reliability is "reliability of the interpretation", never honesty; never mention feigning.
- No diagnostic wording in results. Always point to a professional and show the 3114 crisis line.
- Evidence base: `docs/RESEARCH.md`. Scoring logic: `docs/DESIGN.md`.
