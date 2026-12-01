# Hostinger Node.js Web Hosting deployment notes

**Selected target:** Hostinger Node.js Web Hosting (not VPS).

## Portability requirements

- Keep persistent data in MongoDB and uploaded files in Cloudinary.
- Do not rely on local filesystem writes for user uploads or durable application state.
- Do not require Docker, root access, PM2 configuration or a continuously running worker.
- Keep scheduled operations compatible with Hostinger's supported cron facility or an external scheduler. Jobs must be authenticated, idempotent and safe to retry.
- Use Node.js 20.9+ where offered by the hosting plan. Verify the exact selectable runtime in hPanel before deployment.
- Use the supported Next.js deployment method offered by the plan at deployment time. The local Next.js standalone output setting is not, by itself, proof that the hosting platform will run the app.
- Keep a Vercel deployment as the first test environment and maintain separate environment variables for each host.

## Required production checks

1. Confirm Node.js runtime version and Next.js support in hPanel.
2. Configure MongoDB network access for the Hostinger application environment.
3. Configure Cloudinary credentials as server-side environment variables.
4. Set a strong unique AUTH_SECRET.
5. Test health endpoint, login/session lifecycle, uploads and protected downloads.
6. Verify cron support before enabling reminders, scheduled reports or backup triggers.
7. Run a MongoDB backup and restore drill before cutover.

Do not deploy until the app's authentication and authorization, financial integrity, import reconciliation and automated tests pass.
