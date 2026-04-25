# CEOClaw

Private product repository for the CEOClaw dashboard and its web application surfaces.

## What stays here

| Surface | Purpose |
| --- | --- |
| `app/` | Next.js dashboard application |
| `components/`, `hooks/`, `contexts/` | Product UI and client state |
| `lib/` | Dashboard domain logic and integrations |
| `packages/engine` | Embedded engine package used by the dashboard |
| `prisma/` | CEOClaw product schema and seed flows |

## What moved out

- Public Pyrfor runtime work now lives in [`alexgrebeshok-coder/pyrfor`](https://github.com/alexgrebeshok-coder/pyrfor).
- Separate FreeClaude and Ochag packages are no longer kept in this private repo mirror.
- Pyrfor IDE and standalone daemon surfaces were removed from this repository so it remains dashboard-focused.

## Quick start

```bash
git clone https://github.com/alexgrebeshok-coder/ceoclaw.git
cd ceoclaw
npm install
npm run dev
```

## Repository role

This repository is now the private CEOClaw dashboard home. It is no longer the mirrored all-products mono-repo.
