import assert from "node:assert/strict";
import test from "node:test";
import { createMail, DEFAULT_SETTINGS, escapeHtml, isEmailAddress, settingsFrom } from "../implementation/server/index.ts";

const env = { EMAIL_FROM: "sender@example.com", EMAIL_BUSINESS: "owner@example.com", POSTMARK_SERVER_TOKEN: "synthetic-token" };
const message = { to: "recipient@example.com", subject: "Example receipt", html: "<p>Example receipt</p>" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const success = () => reply({ ErrorCode: 0, MessageID: "postmark-message-id" });

test("one request maps recipients, bodies, attachments and privacy settings", async () => {
  let requests = 0;
  const mail = createMail({ env, senderName: "Example Application", fetch: async (url, options) => {
    requests++;
    assert.equal(url, "https://api.postmarkapp.com/email");
    assert.equal(options?.method, "POST");
    assert.equal(options?.redirect, "error");
    assert.ok(options?.signal instanceof AbortSignal);
    const headers = new Headers(options.headers);
    assert.equal(headers.get("X-Postmark-Server-Token"), "synthetic-token");
    const body = JSON.parse(String(options.body));
    assert.deepEqual(body, {
      From: "Example Application <sender@example.com>", To: "a@example.com,b@example.com", Subject: "Example receipt",
      HtmlBody: '<p>Example</p><img src="cid:image">', TextBody: "Example", ReplyTo: "reply@example.com",
      Attachments: [{ Name: "example.png", Content: "YWJj", ContentType: "image/png", ContentID: "cid:image" }],
      MessageStream: "outbound", TrackOpens: false, TrackLinks: "None",
    });
    return success();
  } });
  assert.deepEqual(await mail.send({
    ...message, to: ["a@example.com", "b@example.com"], html: '<p>Example</p><img src="cid:image">', text: "Example",
    replyTo: "reply@example.com", attachments: [{ filename: "example.png", content: "YWJj", contentType: "image/png", contentId: "image" }],
  }), { ok: true, id: "postmark-message-id" });
  assert.equal(requests, 1);
  assert.deepEqual(mail.outbox(), []);
});

test("provider refusals, malformed responses and missing identifiers are not successes", async () => {
  for (const body of [null, [], {}, { ErrorCode: 0 }, { ErrorCode: 0, MessageID: "" },
    { ErrorCode: 400, MessageID: "not-sent", Message: "Refused" }, { MessageID: "missing-status" }]) {
    const mail = createMail({ env, fetch: async () => reply(body) });
    const result = await mail.send(message);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "PROVIDER_ERROR");
  }
  const mail = createMail({ env, fetch: async () => reply({ ErrorCode: 0, MessageID: "not-sent" }, 429) });
  assert.equal((await mail.send(message)).ok, false);
});

test("uncertain sends are never retried and transport errors do not reveal credentials", async () => {
  let requests = 0;
  const mail = createMail({ env, fetch: async () => {
    requests++;
    throw new Error("request token synthetic-token failed");
  } });
  const result = await mail.send(message);
  assert.equal(result.ok, false);
  assert.doesNotMatch(JSON.stringify(result), /synthetic-token/);
  assert.equal(requests, 1);
});

test("provider error messages redact the server token", async () => {
  const mail = createMail({ env, fetch: async () => reply({ ErrorCode: 400, Message: "token synthetic-token refused" }, 422) });
  const result = await mail.send(message);
  assert.doesNotMatch(JSON.stringify(result), /synthetic-token/);
  assert.match(JSON.stringify(result), /redacted/);
});

test("invalid messages and missing configuration make no request", async () => {
  let requests = 0;
  const fetch: typeof globalThis.fetch = async () => { requests++; return success(); };
  const mail = createMail({ env: {}, fetch });
  assert.deepEqual((await mail.send({ ...message, to: "" })).ok, false);
  assert.deepEqual(await mail.send(message), { ok: false, code: "NOT_CONFIGURED", message: "set POSTMARK_SERVER_TOKEN" });
  const noSender = createMail({ env: { POSTMARK_SERVER_TOKEN: "synthetic-token" }, fetch });
  assert.deepEqual(await noSender.send(message), { ok: false, code: "NOT_CONFIGURED", message: "set EMAIL_FROM" });
  assert.equal(requests, 0);
});

test("simulated mode is network-free and keeps immutable copies of at most 1000 messages", async () => {
  const mail = createMail({ simulate: true, env: {}, fetch: async () => { throw new Error("network forbidden"); } });
  const input = { ...message, to: ["a@example.com"] };
  assert.equal((await mail.send(input)).ok, true);
  input.to[0] = "changed@example.com";
  assert.deepEqual(mail.outbox()[0].to, ["a@example.com"]);
  const outbox = mail.outbox() as { to: string[] }[];
  outbox[0].to[0] = "another@example.com";
  assert.deepEqual(mail.outbox()[0].to, ["a@example.com"]);
  for (let index = 0; index < 1000; index++) await mail.send(message);
  assert.equal(mail.outbox().length, 1000);
  assert.equal(mail.from, "");
  assert.equal(mail.business, "");
});

test("settings, sender quoting, escaping and addresses follow the mail contract", () => {
  assert.deepEqual(settingsFrom({}), DEFAULT_SETTINGS);
  assert.equal(settingsFrom({ fromVariable: "FROM_ADDRESS" }).fromVariable, "FROM_ADDRESS");
  assert.throws(() => settingsFrom({ senderName: "" }), RangeError);
  assert.throws(() => settingsFrom({ apiKeyVariable: "lower" }), RangeError);
  assert.throws(() => createMail({ senderName: "line\nbreak" }), RangeError);
  assert.equal(createMail({ env, senderName: "Application & Co" }).from, '"Application & Co" <sender@example.com>');
  assert.equal(escapeHtml('<a title="x">&\'</a>'), "&lt;a title=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
  assert.equal(isEmailAddress("hello@example.com"), true);
  assert.equal(isEmailAddress("Name <hello@example.com>"), false);
  assert.equal(createMail({ simulate: true }).mode, "simulated");
  for (const options of [{ extra: true }, { settings: null }, { env: null }, { senderName: null }, { simulate: "false" }]) {
    assert.throws(() => createMail(options as never), RangeError);
  }
});
