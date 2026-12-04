# Postmark mail instructions

## For the agent

Select the Postmark provider for the existing mail slot. Server support only.
Use `createMail({ simulate: true })` for trials. Never send test email without approved credentials and recipients.

## For the developer

Supply a Postmark server token in `POSTMARK_SERVER_TOKEN`, a confirmed sender address in `EMAIL_FROM` and the application's reply or owner address in `EMAIL_BUSINESS`.
The variable names are configurable. The `apiKey` setting holds a secret reference, never a token value.

Switching from Resend requires Postmark credentials and sender verification; another provider's token cannot be reused.
Check the result of every send. A connection failure can leave delivery uncertain; this component does not retry.

## Checks

Run `node --test tests/mail.test.ts` and `node examples/consumer.ts`.
The example is simulated. Shared-class, archive and application-substitution checks are required before publication.
