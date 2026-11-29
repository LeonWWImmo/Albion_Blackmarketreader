import { describe, expect, it, vi } from "vitest";
import { checkNewEmail, checkNewPassword, readLink, requestEmailChange, sendPasswordLink, setNewPassword } from "./accountMail";

describe("checkNewPassword", () => {
  it("wants 8 to 72 characters, typed the same twice", () => {
    expect(checkNewPassword("short", "short")).toMatch(/at least 8/);
    expect(checkNewPassword("a".repeat(73), "a".repeat(73))).toMatch(/at most 72/);
    expect(checkNewPassword("long enough", "long enougH")).toMatch(/not the same/);
    expect(checkNewPassword("long enough", "long enough")).toBeNull();
  });

  it("counts bytes, as Supabase does", () => {
    const umlauts = "ä".repeat(40); // 80 bytes
    expect(checkNewPassword(umlauts, umlauts)).toMatch(/at most 72/);
  });
});

describe("checkNewEmail", () => {
  it("wants a real, different address", () => {
    expect(checkNewEmail("nope", "a@b.ch")).toMatch(/valid/);
    expect(checkNewEmail(" A@B.ch ", "a@b.ch")).toMatch(/already/);
    expect(checkNewEmail("new@mail.com", "a@b.ch")).toBeNull();
  });
});

describe("readLink", () => {
  it("knows a password reset and an email change", () => {
    expect(readLink("#access_token=x&type=recovery", "")).toEqual({ kind: "recovery", token: "x" });
    expect(readLink("", "?code=abc&type=recovery")).toEqual({ kind: "recovery" });
    expect(readLink("#access_token=x&type=email_change", "")).toEqual({ kind: "email" });
  });

  it("passes on Supabase's step message of an email change", () => {
    expect(readLink("#message=Confirmation+link+accepted.+Please+proceed+to+confirm+link+sent+to+the+other+email", "")).toEqual({
      kind: "message",
      text: "Confirmation link accepted. Please proceed to confirm link sent to the other email"
    });
  });

  it("says when a link expired", () => {
    const state = readLink("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired", "");
    expect(state).toEqual({ kind: "error", text: expect.stringMatching(/expired/) });
  });

  it("finds nothing in a plain address", () => {
    expect(readLink("", "")).toEqual({ kind: "none" });
  });
});

const client = (result: { error: unknown }) => {
  const auth = { resetPasswordForEmail: vi.fn(async () => result), updateUser: vi.fn(async () => result) };
  return { auth } as unknown as Parameters<typeof sendPasswordLink>[0] & { auth: typeof auth };
};

describe("account mail calls", () => {
  it("sends the password link back to /account/password", async () => {
    const c = client({ error: null });
    expect(await sendPasswordLink(c, " me@x.ch ", "https://blackmarketreader.com")).toBeNull();
    expect(c.auth.resetPasswordForEmail).toHaveBeenCalledWith("me@x.ch", { redirectTo: "https://blackmarketreader.com/account/password" });
  });

  it("says when mails were asked for too often", async () => {
    expect(await sendPasswordLink(client({ error: { status: 429, message: "x" } }), "me@x.ch", "o")).toMatch(/Too many/);
    expect(await requestEmailChange(client({ error: { message: "email rate limit exceeded" } }), "me@x.ch", "o")).toMatch(/Too many/);
  });

  it("explains Supabase's password errors", async () => {
    expect(await setNewPassword(client({ error: { code: "same_password", message: "x" } }), "p")).toMatch(/did not use before/);
    expect(await setNewPassword(client({ error: { code: "weak_password", message: "x" } }), "p")).toMatch(/too weak/);
    expect(await setNewPassword(client({ error: null }), "p")).toBeNull();
  });

  it("asks for the email change with the link back to /account/email", async () => {
    const c = client({ error: null });
    expect(await requestEmailChange(c, "new@x.ch", "https://blackmarketreader.com")).toBeNull();
    expect(c.auth.updateUser).toHaveBeenCalledWith({ email: "new@x.ch" }, { emailRedirectTo: "https://blackmarketreader.com/account/email" });
    expect(await requestEmailChange(client({ error: { code: "email_exists", message: "x" } }), "a@b.ch", "o")).toMatch(/cannot be used/);
  });
});
