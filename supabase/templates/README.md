# Supabase Auth email templates

The account mails (sent through Resend, `noreply@mail.blackmarketreader.com`). Supabase does not read
these files: paste each one into Supabase → Authentication → Emails → Templates, with its subject.

| File | Template in Supabase | Subject |
|---|---|---|
| `confirmation.html` | Confirm sign up | Confirm your Blackmarket Reader account |
| `recovery.html` | Reset password | Reset your Blackmarket Reader password |
| `email_change.html` | Change email address | Confirm your new Blackmarket Reader email |
| `magic_link.html` | Magic link | Your Blackmarket Reader login link |

Where the links lead (Authentication → URL Configuration → Redirect URLs must allow them, e.g.
`https://blackmarketreader.com/**`):

- reset password → `/account/password` (new password form, `src/pages/AccountPage.tsx`)
- change email → `/account/email`
- confirm sign up / magic link → the page the visitor came from (`/login?next=...`)

"Expires after one hour" in the texts is Supabase's default email OTP expiry (Authentication →
Providers → Email); change the texts if that setting changes. Keep the layout email-safe: tables,
inline styles, no images or scripts.
