# Security baseline

## Authentication milestone (implemented in repository; not yet externally tested)

- Passwords are stored as bcrypt hashes (cost 12); plaintext passwords are never persisted.
- Staff sessions use signed HS256 JWTs in HTTP-only, SameSite=Lax cookies; production cookies are Secure.
- Session claims include a database-backed session version. Disabling an account or incrementing its session version invalidates existing sessions when server-side user data is checked.
- Login resolves the user's actual database role; the browser cannot select or elevate a role.
- Login failures use generic responses and a MongoDB-backed per-IP/per-identifier lock window. For multi-region production, place a trusted edge/WAF rate limit in front of the application as an additional control.
- Dashboard middleware verifies the signature before allowing the route; server components must still call getCurrentUser/requirePermission for database status, revocation and authorization.
- Super Admin bootstrap is a one-time CLI script requiring private environment variables and refusing to create another Super Admin once one exists.

## Required before production

1. Generate a unique random AUTH_SECRET (at least 32 characters) and keep it in the hosting secret manager.
2. Use a MongoDB database user restricted to the application database; require TLS and enable provider backups.
3. Configure trusted proxy/IP handling and edge rate limiting for the actual Hostinger/Vercel deployment.
4. Add CSRF/origin checks to every state-changing cookie-authenticated endpoint as APIs are added.
5. Add audit events for employee creation, role/permission changes, financial changes, imports, refunds and template edits.
6. Add MFA for privileged accounts and a password reset process before production use.
7. Never expose MongoDB/Cloudinary credentials to client components.
8. Test session invalidation, account disablement, brute-force lockout, backup restoration and authorization boundaries.

This milestone is not a security certification or production-readiness sign-off.
