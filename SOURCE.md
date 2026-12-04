# Source

The Postmark transport, settings, example and provider tests are original Level N code.
Request and response mapping follows [Postmark's email documentation](https://postmarkapp.com/developer/api/email-api), read on 1 December 2026.

`implementation/server/message.ts` is imported unchanged from `clodhub/resend-mail`, commit `d99ef89bd323d1353b87cd5c9ba0c14bab46f77a`, at the same path. Its supplied licence and notice are retained under `notices/resend-mail/`.
No Postmark client library is bundled. Provider checks use simulated responses and send no email.
