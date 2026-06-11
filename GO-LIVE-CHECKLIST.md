# Go-Live Gap Checklist

This repository is still missing several production-readiness items. Use the sections below to track the mandatory work before pointing real users at `fuel-dash`.

## Product & UX
- [ ] Replace the static marketing copy with vetted messaging, pricing, and screenshots; the current hero still references “stakeholders” generically (`src/components/FeaturesShowcase.tsx`).
- [ ] Add a logout path and authenticated header state so users can leave their session without clearing cookies; no control exists today.
- [ ] Provide an onboarding path (self-serve signup or invite flow). The login form (`src/app/login/page.tsx`) only supports pre-seeded accounts.
- [ ] Implement error and loading states across protected routes. The `Protected` wrapper (`src/components/Protected.tsx`) renders nothing while auth is checked, which produces a blank screen on slow networks.
- [ ] Add legal footer links (Privacy, Terms, Imprint) and company metadata required for public sites.

## Auth & Security
- [ ] Move session checks into Next middleware or server components that call Appwrite’s session APIs, so route access is enforced server-side instead of the current client-only guard (`src/components/Protected.tsx`).
- [ ] Document the Appwrite session lifecycle (cookie name, expiration, refresh process) so reviewers understand how server-side validation is guaranteed in production.
- [ ] Configure password reset / session revocation endpoints via Appwrite and surface them in the UI.
- [ ] Keep all sensitive secrets (e.g., `OPENAI_API_KEY`) inside Appwrite Function variables and route OpenAI calls through the `extract-fuel-data` function or another server-side entry point; purge any copies from the Next.js runtime.
- [ ] Add rate limiting or abuse protection for the `/api/insights` endpoint to guard OpenAI usage.

## Data & Infrastructure
- [ ] Provision Appwrite resources in production: database (`NEXT_PUBLIC_DB_ID`), collections (`NEXT_PUBLIC_CARS_ID`, `NEXT_PUBLIC_FUELLOGS_ID`), indexes for the query patterns in `src/lib/compute.ts`, storage bucket, and the `extract-fuel-data` function trigger. Capture the resource IDs and instructions in infra docs.
- [ ] Set required environment variables in both `.env.local` (public identifiers such as endpoint, project ID) and Appwrite (function variables for secrets); missing values currently crash the App Router expansion because `lib/appwrite.ts` calls `.setEndpoint` with `!`.
- [ ] Seed non-sensitive demo data or feature flags so the dashboard renders meaningful content immediately after sign-in instead of showing empty charts.
- [ ] Implement retention/cleanup for uploaded receipt files. Storage permissions default to `Role.users()`; verify they align with privacy expectations.

## Reliability & Observability
- [ ] Add automated testing. There are no unit, integration, or e2e tests; introduce Vitest/Playwright coverage for `src/lib/compute.ts`, charts, and the auth flow.
- [ ] Wire a CI pipeline (GitHub Actions, etc.) for `pnpm lint`, type-checks, tests, and build verification before deploys.
- [ ] Add runtime monitoring (Sentry, Appwrite function logs export) and alerting for failed OCR runs or OpenAI errors.
- [ ] Provide structured logging or metrics for the Appwrite function (`appwrite/functions/extract-fuel-data/src/main.js`), including retries on transient OpenAI failures.

## Compliance & Content
- [ ] Publish a Privacy Policy, Terms of Service, and cookie notice if tracking is added.
- [ ] Document data handling for receipts (storage duration, access rights) to satisfy GDPR/DSGVO requirements.
- [ ] Verify branding assets, favicon, and SEO metadata (title/description, Open Graph) before launch.

## Deployment & Operations
- [ ] Automate deployments for both the Next.js site and Appwrite function; document the branch strategy and rollback plan.
- [ ] Add uptime/health checks and a status page or communication plan for incidents.
- [ ] Establish a support channel (email or ticketing) and document the on-call/escalation process.

Once every unchecked item above is resolved—and validated in a staging environment—the application will be ready to move from private to public access.
