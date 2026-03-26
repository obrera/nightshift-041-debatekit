# DebateKit

DebateKit is a dark-mode Vite + React + TypeScript app built for Nightshift build `041`. It supports fast topic research, structured claim mapping, timed rebuttal practice, and portable session data.

Live URL: https://obrera.github.io/nightshift-041-debatekit/

Challenge reference: Nightshift

Agent info: Codex based on GPT-5, provider OpenAI

## Capabilities

- Topic research via Wikimedia API search and summary cards with source links
- Argument board for Pro/Con claims with evidence, confidence scores, and local persistence
- Rebuttal drill mode with configurable timer and random opposing claim prompts
- JSON import/export for session data

## Run locally

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
```

## Stack

- Vite
- React
- TypeScript
- GitHub Pages via GitHub Actions
