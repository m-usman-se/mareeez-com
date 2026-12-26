# Mareeez email operations

Resend hosts the published content. See Super Admin → Email templates for the private editor links and event mapping. The catalog is static and does not check live provider status.

## Activation

1. Verify a domain you control in the same Resend workspace. Check DNS, DKIM, SPF and DMARC. Confirm the sending key belongs to that workspace.
2. Set RESEND_API_KEY, EMAIL_FROM (Mareeez <hello@your-domain>), HTTPS CLIENT_URL and SUPER_ADMIN_EMAIL on the backend only. Set MAIL_APPROVED_DOMAIN to the exact verified sender domain last. Remove that setting to pause. Skipped events are not replayed.
3. With an authorized test account, trigger onboarding, check the Resend delivery event, then check inbox rendering, links and replies. Delivery is best effort. Provider acceptance does not confirm inbox delivery. Review failures in Resend. No patient data or temporary passwords in email.

## Sending rules

Account creation, password changes, staff permission changes, subscription end date changes and recovery failures have server hooks. Recovery failure requests use one idempotency key per UTC date. Only issue a receipt after a confirmed software payment. Never use patient billing records. Authentication requires a server-issued, expiring one-time URL. No password reset request endpoint or renewal scheduler is enabled by this change.

Use Resend Broadcasts for opt-in campaigns only. Check the unsubscribe link, sender identity, business address and suppression list before release. Do not import patients or unsolicited leads. The outreach draft is for permission-based introductions only. No scheduled campaigns. Review copy and links after domain changes.
