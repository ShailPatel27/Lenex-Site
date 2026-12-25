# Code Insights Website

Companion website for **Code Insights by Lenex**, built for `lenex.dev`.

The site presents Code Insights as an editor-native VS Code extension for understanding Python behavior, side effects, return values, and practical code traps without leaving the workspace.

## Tech Stack

- Vite
- React
- TypeScript
- Plain CSS
- lucide-react icons

## Getting Started

Install dependencies:

```bash
npm install
```

Start the local dev server:

```bash
npm run dev
```

Build for production:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

## Environment Variables

Site-wide URLs live in `.env` so they can be changed in one place:

```env
VITE_SITE_URL=https://lenex.dev
VITE_MARKETPLACE_URL=https://marketplace.visualstudio.com/items?itemName=Lenex.code-insights
```

For local-only overrides, create `.env.local`. It is ignored by Git.

## Assets

Public images live in `public/images`.

Current important assets:

- `lenex-logo-without-name-transparent.png`
- `lenex-full-logo-transparent.png`
- `hover-insight.png`
- `learn-panel.png`
- `figma-workspace-1.png`
- `figma-workspace-2.png`

The site uses real extension and concept visuals rather than generic stock imagery.

## Deployment

This is a static Vite site. It can be deployed to Vercel, Netlify, GitHub Pages, or any static host.

Production output is generated in `dist/` after:

```bash
npm run build
```


## Billing on lenex.dev

The Vite build also creates `dist/billing/index.html`. Serve it directly at `https://lenex.dev/billing/` before any single-page fallback. Keep analytics, injected scripts and session recording off this page. Apply the response headers in `public/_headers` through your host if it does not read this file automatically.

The Code Insights Worker handles `https://lenex.dev/billing/api/*` on the same origin. This requires a Cloudflare-proxied domain and the billing migration. Follow `server/README.md` in the extension project to configure the Worker, Google callback, Razorpay INR and USD plans and webhook. The Worker infers the market from the request country. Pre-release checkout requires explicit acknowledgement of immediate billing and delayed service. The portal displays monthly and yearly prices from the Worker. Checkout requires a verified plan for the chosen period. Previously purchased one-month access expires without renewal. Keep credentials out of Vite and the website repository.

A static preview can render the layout but cannot sign users in. To exercise the built portal with mock requests, run `node scripts/billing-test.cjs "../../Lenex Website/dist"` from the extension directory. Test both a signed-in VS Code link and direct Google login on the configured domain before releasing.

The static site serves a preview while /billing/api/status.json returns {"ready":false}. The billing Worker takes over this path on the same domain when it is configured. The portal checks availability before using a one-time link or displaying sign-in. Never switch the static response to true.
