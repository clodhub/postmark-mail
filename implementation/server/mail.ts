import { checkMessage, copyMessage, fromHeader, isEmailAddress, isPlainObject, type Mail, type MailMessage, type SendResult } from "./message.ts";
import { rawSettings } from "./settings.ts";

export type PostmarkMailSettings = {
  senderName: string;
  fromVariable: string;
  businessVariable: string;
  apiKeyVariable: string;
};

export const DEFAULT_SETTINGS: PostmarkMailSettings = {
  senderName: "Application",
  fromVariable: "EMAIL_FROM",
  businessVariable: "EMAIL_BUSINESS",
  apiKeyVariable: "POSTMARK_SERVER_TOKEN",
};

const LABEL = /^[A-Za-z][A-Za-z0-9 -]{0,63}$/;
const VARIABLE = /^[A-Z][A-Z0-9_]{0,63}$/;
const unrendered = (value: unknown) => typeof value === "string" && /^\{\{[A-Za-z][A-Za-z0-9_.-]*\}\}$/.test(value);

export function settingsFrom(raw: Partial<PostmarkMailSettings>): PostmarkMailSettings {
  if (!isPlainObject(raw)) throw new RangeError("mail settings must be an object");
  const result = { ...DEFAULT_SETTINGS };
  for (const [name, value] of Object.entries(raw)) {
    if (!Object.hasOwn(result, name)) throw new RangeError(`unknown mail setting ${name}`);
    if (value === undefined || unrendered(value)) continue;
    if (typeof value !== "string" || !(name === "senderName" ? LABEL : VARIABLE).test(value)) {
      throw new RangeError(`invalid mail setting ${name}`);
    }
    result[name as keyof PostmarkMailSettings] = value;
  }
  return result;
}

export function installedSettings(): PostmarkMailSettings {
  return settingsFrom(rawSettings);
}

export type CreateOptions = {
  settings?: Partial<PostmarkMailSettings>;
  senderName?: string;
  env?: Record<string, string | undefined>;
  simulate?: boolean;
  fetch?: typeof globalThis.fetch;
};

const failure = (message: string): SendResult => ({ ok: false, code: "PROVIDER_ERROR", message });

export function createMail(options: CreateOptions = {}): Mail {
  if (!isPlainObject(options)) throw new RangeError("mail options must be an object");
  for (const name of Object.keys(options)) {
    if (!["settings", "senderName", "env", "simulate", "fetch"].includes(name)) throw new RangeError(`unknown mail option ${name}`);
  }
  if (options.simulate !== undefined && typeof options.simulate !== "boolean") throw new RangeError("simulate must be boolean");
  if (options.settings !== undefined && !isPlainObject(options.settings)) throw new RangeError("settings must be an object");
  if (options.env !== undefined && !isPlainObject(options.env)) throw new RangeError("env must be an object");
  const settings = settingsFrom({ ...installedSettings(), ...options.settings });
  const senderName = options.senderName === undefined ? settings.senderName : options.senderName;
  if (typeof senderName !== "string" || !senderName.trim() || senderName.length > 200 || /[\u0000-\u001F\u007F]/.test(senderName)) {
    throw new RangeError("invalid senderName");
  }
  const env = options.env ?? process.env;
  const address = (name: string) => {
    const value = typeof env[name] === "string" ? env[name]!.trim() : "";
    return isEmailAddress(value) ? value : "";
  };
  const from = address(settings.fromVariable);
  const business = address(settings.businessVariable);
  const key = typeof env[settings.apiKeyVariable] === "string" ? env[settings.apiKeyVariable]!.trim() : "";
  const request = options.fetch ?? globalThis.fetch;
  const simulated = options.simulate === true;
  const messages: MailMessage[] = [];
  let sequence = 0;
  const redact = (message: string) => key ? message.replaceAll(key, "[redacted]") : message;

  return {
    mode: simulated ? "simulated" : "live",
    from: from ? fromHeader(senderName, from) : "",
    business,
    outbox: () => messages.map(copyMessage),
    async send(input): Promise<SendResult> {
      const checked = checkMessage(input);
      if (!checked.ok) return checked;
      const message = checked.message;
      if (simulated) {
        messages.push(copyMessage(message));
        if (messages.length > 1000) messages.shift();
        return { ok: true, id: `postmark-simulated-${++sequence}` };
      }
      if (!key || !from) {
        return { ok: false, code: "NOT_CONFIGURED", message: `set ${!key ? settings.apiKeyVariable : settings.fromVariable}` };
      }
      if (typeof request !== "function") return failure("fetch is unavailable");
      const body = {
        From: fromHeader(senderName, from),
        To: Array.isArray(message.to) ? message.to.join(",") : message.to,
        Subject: message.subject,
        HtmlBody: message.html,
        ...(message.text !== undefined ? { TextBody: message.text } : {}),
        ...(message.replyTo !== undefined ? { ReplyTo: message.replyTo } : {}),
        ...(message.attachments !== undefined ? {
          Attachments: message.attachments.map(file => ({
            Name: file.filename, Content: file.content, ContentType: file.contentType,
            ...(file.contentId ? { ContentID: `cid:${file.contentId}` } : {}),
          })),
        } : {}),
        MessageStream: "outbound",
        TrackOpens: false,
        TrackLinks: "None",
      };
      try {
        const response = await request("https://api.postmarkapp.com/email", {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(30_000),
          headers: { Accept: "application/json", "Content-Type": "application/json", "X-Postmark-Server-Token": key },
          body: JSON.stringify(body),
        });
        const result: unknown = await response.json();
        if (!isPlainObject(result)) return failure("Postmark returned an invalid response");
        if (!response.ok || result.ErrorCode !== 0) {
          return failure(typeof result.Message === "string" ? redact(result.Message).slice(0, 1000) : `Postmark refused the message (${response.status})`);
        }
        if (typeof result.MessageID !== "string" || !result.MessageID.trim()) return failure("Postmark returned no message identifier");
        return { ok: true, id: result.MessageID };
      } catch {
        return failure("Postmark request failed; delivery is uncertain and was not retried");
      }
    },
  };
}
