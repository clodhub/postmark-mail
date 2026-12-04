# Postmark mail

## Purpose and facilities

Server-only transactional email implementing `com.clodhub/mail` 1.1.0. Messages are checked before sending. Simulated mode sends nothing and keeps copies of the latest 1,000 messages.

## User inputs

`senderName` defaults to `Application`. `fromVariable`, `businessVariable` and `apiKeyVariable` default to `EMAIL_FROM`, `EMAIL_BUSINESS` and `POSTMARK_SERVER_TOKEN`. `apiKey` is a secret reference, not a token value.

## Artefacts and dependencies

`implementation/server/` installs beneath the selected component slot. Message validation is bundled from the exact Apache-2.0 source recorded in `SOURCE.md`. No Postmark client library is bundled.

## Provided interfaces

`interfaces/mail.json` defines the existing mail class's `createMail`, `send`, `outbox`, `escapeHtml` and `isEmailAddress` operations.

## Required interfaces

None.

## Integration

Import the declared server entry module. Create a client with `createMail`, then send application-authored message bodies. Escape user text before inserting it into email markup. Inline attachments map their content identifiers to Postmark's `cid:` form.

Each live send makes one request to `https://api.postmarkapp.com/email`, with redirects refused and a 30-second timeout. Both a successful response and a successful provider status are required. Provider failure or uncertain delivery returns `PROVIDER_ERROR`, without an automatic retry. The application decides whether another send is appropriate.

Open and link tracking are disabled in each request. The transactional stream is `outbound`. Provider-specific size or account limits return provider errors; messages are never silently truncated.

## Visual definition and connected examples

`visual/definition.json` declares the mail port; `visual/examples/connected.json` connects an example application.

## Infrastructure

The owner supplies a Postmark server token and confirmed sender signature or verified domain. This package creates no account and changes no provider configuration.

## Verification

`node --test tests/mail.test.ts` uses simulated provider responses. It sends no email. The shared mail-class check, package checks and recipe substitution remain required before publication. No real-provider test has run.

## Scenarios and presentation

An application sends a receipt, confirmation or owner notice. A local trial keeps the same messages in its simulated outbox.

## Updates and removal

Owned code is replaced on update. The outbox is process memory, not durable storage. Provider-held data is not migrated or deleted.
