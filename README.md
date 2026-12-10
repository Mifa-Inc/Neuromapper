# Neuromapper 🧭🧠

**Neuromapper** is a lightweight, privacy-first single-page application that helps adults explore and map potential **autistic (ASD)** and **ADHD** traits in a calm, non-judgmental environment.

Inspired by the cyberpunk idea of navigating complex networks (*Neuromancer*), Neuromapper turns self-reflection into a gentle cartography exercise: it charts how you process the world without pathologizing it, and helps you prepare a conversation with a professional.

> 🇫🇷 The application itself is in **French** (informal *tu*). Project documentation is in English. More languages are planned.

---

## ✨ Key features

* **🔒 100% client-side and private.** No backend, no tracking, no analytics. Answers and results stay in your browser (`localStorage` only, with a one-click clear button).
* **🧩 Built to resist "TikTok knowledge".** Many people taking such tests already know the diagnostic criteria. Questions describe concrete, dated behaviours rather than labels, and a **response-reliability index** (infrequency items, consistency pairs, response pace) flags answer patterns that make the profile harder to interpret. It never accuses anyone of lying.
* **🗺️ Dimensional profile, not a verdict.** Separate levels for each dimension (social reciprocity, implicit communication, routines, intense interests, sensory processing, attention, time management, restlessness, impulsivity), plus emotional regulation and social camouflage shown apart. A childhood section and a life-impact section are required before any profile is called "marked".
* **🔍 Other explanations, surfaced.** Sleep, mood, anxiety, trauma, hearing, language, thyroid and other common look-alikes are flagged for discussion with a professional, never hidden.
* **👥 Informant questionnaire.** A partner, friend or parent can answer their own version. Their answers come back as a copy-paste code (still no server) and are compared dimension by dimension.
* **📄 PDF for your doctor.** A one-page summary generated locally, written for a clinician.
* **🌿 Low-stimulation mode.** One question per screen, monochrome, no animation, highly legible fonts (Atkinson Hyperlegible, Lexend), WCAG AA contrast, 44 px touch targets.
* **⚡ Zero-build.** Plain HTML, CSS and vanilla JavaScript. Host it anywhere (GitHub Pages, Netlify, a local file).

---

## 🚀 Run it

* **Online:** https://mifa-inc.github.io/Neuromapper/ (once GitHub Pages is enabled).
* **Locally:** open `site/index.html` in a recent browser (Firefox, Chrome, Edge, Safari 16.4+), or serve the folder: `python3 -m http.server -d site`.
* **Tests:** `node --test tests/*.test.js` (scoring engine on synthetic profiles).

---

## ⚠️ Medical disclaimer

> **Please read carefully before using or contributing to this project.**
>
> * **Not a diagnostic tool.** Neuromapper is an educational and self-reflection tool. It does **not** provide a medical, psychiatric or psychological diagnosis.
> * **Not validated.** Its questions are original and its thresholds are provisional: it has not been calibrated on a clinical sample.
> * **Consult a professional.** Only a qualified clinician (psychiatrist, neurologist, clinical psychologist, or in France a *Centre Ressources Autisme*) can assess ASD or ADHD.
> * **Self-advocacy aid.** Results are meant to help you organize your thoughts and talk with a professional.
> * **Need to talk now?** In France, call **3114** (suicide prevention, free, 24/7). Elsewhere, contact your local emergency number.

---

## 🙈 Spoiler warning

The project's author will take the test himself. Questions, infrequency items, consistency pairs and weights are stored **encoded** in `vault/private.dat` and `site/data.js`. This is obfuscation, not encryption. Please don't decode or share them, and if you plan to take the test yourself, don't dig into them first: knowing the questions biases your own results.

---

## 📁 Repository layout

| Path | Content |
|---|---|
| `docs/DESIGN.md` | Architecture and scoring logic (no questions) |
| `docs/RESEARCH.md` | Evidence base and key references |
| `ROADMAP.md` | Milestones and next steps |
| `mockups/` | UI mockups (dummy content) |
| `site/` | The web app; `data.js` is the encoded question bank |
| `tests/` | Scoring tests on synthetic, fictional profiles |
| `vault/private.dat` | Encoded private sources (`python3 tools/vault.py unpack` restores them to the git-ignored `private/`) |
| `tools/` | Encoding scripts |
| `CLAUDE.md`, `.claude/agents/` | Instructions for AI-assisted development |

---

## 🤝 Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md). Contributions touching questions or scoring must respect the spoiler rule and go through review.

## 👤 Author

Created by [Naw31](https://github.com/Naw31), built with Claude.

## 📜 License

To be decided.
