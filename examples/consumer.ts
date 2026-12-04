import { createMail, escapeHtml } from "../implementation/server/index.ts";

const mail = createMail({ simulate: true, senderName: "Example Application", env: {} });
await mail.send({ to: "recipient@example.com", subject: "Example receipt", html: `<p>${escapeHtml("Example item")}</p>` });
console.log(mail.outbox());
