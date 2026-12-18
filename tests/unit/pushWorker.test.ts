import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const origin = "https://veritrack.example";
const script = readFileSync("public/push-sw.js", "utf8");

function worker(deviceId: string | null = "this-device") {
  const handlers = new Map<string, (event: unknown) => void>();
  const showNotification = vi.fn(async () => {});
  const openWindow = vi.fn(async () => {});
  const windows: { url: string; focus: ReturnType<typeof vi.fn> }[] = [];
  runInNewContext(script, {
    URL,
    caches: { match: async () => (deviceId === null ? undefined : new Response(deviceId)) },
    self: {
      location: { origin },
      addEventListener: (name: string, handler: (event: unknown) => void) =>
        handlers.set(name, handler),
      registration: { showNotification },
      clients: { matchAll: async () => windows, openWindow },
    },
  });
  async function emit(type: string, data: object) {
    let promised: Promise<unknown> | undefined;
    handlers.get(type)?.({
      ...data,
      waitUntil: (promise: Promise<unknown>) => {
        promised = promise;
      },
    });
    await promised;
  }
  return { emit, showNotification, openWindow, windows };
}

describe("Web Push worker", () => {
  it("only shows fixed, private text and retains a safe app destination", async () => {
    const { emit, showNotification } = worker();
    const url = "/push-open?band=demo&view=inbox";
    await emit("push", {
      data: {
        json: () => ({
          kind: "payout_recorded",
          body: "100 Euro für Alex",
          title: "Alex",
          url,
          deviceId: "this-device",
        }),
      },
    });
    expect(showNotification).toHaveBeenCalledWith(
      "Veritrack",
      expect.objectContaining({
        body: "In Veritrack wurde eine Auszahlung als bezahlt markiert.",
        data: { url: origin + url },
      }),
    );
  });

  it("suppresses delivery after local logout or replacement with another device binding", async () => {
    for (const local of [null, "new-device"]) {
      const { emit, showNotification } = worker(local);
      await emit("push", {
        data: { json: () => ({ kind: "payout_recorded", deviceId: "old-device" }) },
      });
      expect(showNotification).not.toHaveBeenCalled();
    }
  });

  it("opens only the app inbox if a click destination is untrusted", async () => {
    const { emit, openWindow } = worker();
    const close = vi.fn();
    await emit("notificationclick", {
      notification: { close, data: { url: "https://other.example/push-open" } },
    });
    expect(close).toHaveBeenCalledOnce();
    expect(openWindow).toHaveBeenCalledWith(origin + "/notifications");
  });

  it("focuses an existing window already showing the exact target", async () => {
    const { emit, windows, openWindow } = worker();
    const url = origin + "/push-open?band=demo&view=timer";
    const focus = vi.fn(async () => {});
    windows.push({ url, focus });
    await emit("notificationclick", { notification: { close: vi.fn(), data: { url } } });
    expect(focus).toHaveBeenCalledOnce();
    expect(openWindow).not.toHaveBeenCalled();
  });
});
