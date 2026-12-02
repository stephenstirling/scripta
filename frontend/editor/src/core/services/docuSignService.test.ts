import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const put = vi.fn();
const post = vi.fn();

vi.mock("@app/services/apiClient", () => ({
  default: {
    get: (...args: unknown[]) => get(...args),
    put: (...args: unknown[]) => put(...args),
    post: (...args: unknown[]) => post(...args),
  },
}));

const { docuSignService } = await import("@app/services/docuSignService");

const APP_HEADER = { "X-Requested-With": "XMLHttpRequest" };

/** The options object (last argument) of a mocked axios call. */
function optionsOf(mock: ReturnType<typeof vi.fn>): {
  headers?: Record<string, string>;
  suppressErrorToast?: boolean;
} {
  const args = mock.mock.calls.at(-1) ?? [];
  return args[args.length - 1];
}

describe("docuSignService request marking", () => {
  beforeEach(() => {
    get.mockReset().mockResolvedValue({ data: {} });
    put.mockReset().mockResolvedValue({ data: {} });
    post.mockReset().mockResolvedValue({ data: {} });
  });

  it("marks configure as coming from the app", async () => {
    await docuSignService.configure("key", "demo");

    expect(put).toHaveBeenCalledWith(
      "/api/v1/docusign/config",
      { integrationKey: "key", environment: "demo" },
      expect.anything(),
    );
    expect(optionsOf(put).headers).toEqual(APP_HEADER);
    expect(optionsOf(put).suppressErrorToast).toBe(true);
  });

  it("marks disconnect as coming from the app", async () => {
    await docuSignService.disconnect();

    expect(post).toHaveBeenCalledWith(
      "/api/v1/docusign/disconnect",
      null,
      expect.anything(),
    );
    expect(optionsOf(post).headers).toEqual(APP_HEADER);
  });

  it("marks send as coming from the app and posts the form", async () => {
    await docuSignService.send({
      file: new File([new Uint8Array([37, 80, 68, 70])], "doc.pdf", {
        type: "application/pdf",
      }),
      subject: "Please sign",
      message: "",
      signers: [{ name: "Ada", email: "ada@example.com" }],
      sequential: false,
      signaturePage: 0,
    });

    const [url, body] = post.mock.calls[0];
    expect(url).toBe("/api/v1/docusign/send");
    expect(body).toBeInstanceOf(FormData);
    expect(optionsOf(post).headers).toEqual(APP_HEADER);
  });

  it("does not add the header to calls that only read", async () => {
    await docuSignService.status();
    await docuSignService.connect();
    await docuSignService.envelopes();
    await docuSignService.envelopeStatus("abc");

    for (const call of get.mock.calls) {
      expect(call[call.length - 1].headers).toBeUndefined();
    }
  });
});
