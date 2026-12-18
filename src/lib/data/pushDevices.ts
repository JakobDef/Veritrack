"use client";

import {
  deleteDoc,
  doc,
  getDocFromServer,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";
import type { NoticeKind } from "@/lib/notifications";

const LOCAL_KEY = "veritrack:push-device";
const WORKER_PATH = "/push-sw.js";
const STATE_CACHE = "veritrack-push-state-v1";
const DEVICE_MARKER = "/__veritrack/push-device";

async function clearDeviceMarker() {
  if ("caches" in globalThis) await (await caches.open(STATE_CACHE)).delete(DEVICE_MARKER);
}

export const webPushKey = process.env.NEXT_PUBLIC_WEB_PUSH_KEY;
type Association = { uid: string; deviceId: string };

export function supportsPush() {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window &&
    "caches" in window
  );
}

function readAssociation(): Association | null {
  try {
    const value = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "null");
    return typeof value?.uid === "string" && typeof value?.deviceId === "string" ? value : null;
  } catch {
    return null;
  }
}

function deviceRef({ uid, deviceId }: Association) {
  return doc(db, "users", uid, "pushDevices", deviceId);
}

async function subscription() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  const worker = registration?.active ?? registration?.waiting ?? registration?.installing;
  if (!worker || new URL(worker.scriptURL).pathname !== WORKER_PATH) return null;
  return registration?.pushManager.getSubscription() ?? null;
}

function assertAccount(uid: string) {
  if (auth.currentUser?.uid !== uid) throw new Error("Deine Anmeldung hat sich geändert.");
}

export async function reconcilePushAccount(uid: string | null) {
  const local = readAssociation();
  if (local?.uid === uid) return;
  await clearDeviceMarker();
  if (!supportsPush() || !local) return;
  const sub = await subscription();
  if ((auth.currentUser?.uid ?? null) !== uid || readAssociation()?.deviceId !== local.deviceId)
    return;
  await sub?.unsubscribe();
  if (readAssociation()?.deviceId === local.deviceId) localStorage.removeItem(LOCAL_KEY);
}

export async function inspectPushDevice(uid: string) {
  assertAccount(uid);
  const local = readAssociation();
  if (!local) return null;
  if (local.uid !== uid) {
    await reconcilePushAccount(uid);
    return null;
  }
  const sub = await subscription();
  assertAccount(uid);
  if (
    !sub ||
    (sub.expirationTime !== null && sub.expirationTime <= Date.now()) ||
    Notification.permission !== "granted"
  ) {
    await deactivatePushDevice(uid);
    return null;
  }
  const [snapshot, marker] = await Promise.all([
    getDocFromServer(deviceRef(local)),
    (await caches.open(STATE_CACHE)).match(DEVICE_MARKER),
  ]);
  const data = snapshot.data();
  return data?.enabled === true &&
    data.endpoint === sub.endpoint &&
    (await marker?.text()) === local.deviceId
    ? (data.kinds as NoticeKind[])
    : null;
}

function keyBytes(key: string) {
  const base64 = key.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")), (char) =>
    char.charCodeAt(0),
  );
}

export async function enablePushDevice(uid: string, kinds: NoticeKind[]) {
  assertAccount(uid);
  if (!webPushKey || !supportsPush())
    throw new Error("Push ist in diesem Browser nicht verfügbar.");
  // Ask immediately in the click handler. Home Screen web apps require a user gesture.
  if ((await Notification.requestPermission()) !== "granted")
    throw new Error("Der Browser hat keine Push-Berechtigung erteilt.");
  assertAccount(uid);
  await navigator.serviceWorker.register(WORKER_PATH, { scope: "/" });
  const registration = await navigator.serviceWorker.ready;
  assertAccount(uid);
  const local = readAssociation();
  let sub = await registration.pushManager.getSubscription();
  if (
    sub &&
    (local?.uid !== uid || (sub.expirationTime !== null && sub.expirationTime <= Date.now()))
  ) {
    await sub.unsubscribe();
    sub = null;
  }
  assertAccount(uid);
  sub ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(webPushKey),
  });
  const { keys } = sub.toJSON();
  if (!keys?.p256dh || !keys.auth)
    throw new Error("Der Browser hat keinen gültigen Push-Schlüssel geliefert.");

  assertAccount(uid);
  const device = local?.uid === uid ? local : { uid, deviceId: crypto.randomUUID() };
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(device));
    await setDoc(deviceRef(device), {
      endpoint: sub.endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      kinds,
      createdAt: serverTimestamp(),
      enabled: true,
    });
    const cache = await caches.open(STATE_CACHE);
    assertAccount(uid);
    if (readAssociation()?.deviceId !== device.deviceId) {
      throw new Error("Die Push-Aktivierung wurde unterbrochen.");
    }
    await cache.put(DEVICE_MARKER, new Response(device.deviceId));
  } catch (error) {
    await sub.unsubscribe().catch(() => {});
    throw error;
  }
}

export async function savePushKinds(uid: string, kinds: NoticeKind[]) {
  assertAccount(uid);
  const local = readAssociation();
  if (local?.uid !== uid) throw new Error("Aktiviere Push zuerst auf diesem Gerät.");
  await updateDoc(deviceRef(local), { kinds });
}

export async function deactivatePushDevice(uid: string) {
  if (auth.currentUser?.uid !== uid) return;
  const local = readAssociation();
  if (local?.uid === uid) localStorage.removeItem(LOCAL_KEY);
  // Stop local delivery even if Firestore or the push provider is offline.
  await clearDeviceMarker();
  if (local?.uid !== uid || auth.currentUser?.uid !== uid) return;

  const forget = deleteDoc(deviceRef(local));
  const unsubscribe = supportsPush()
    ? subscription().then(async (sub) => {
        if (readAssociation()) return;
        if (sub) await sub.unsubscribe();
      })
    : Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.allSettled([forget, unsubscribe]),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 1_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function releasePushDeviceOnLogout(uid: string) {
  await deactivatePushDevice(uid).catch(() => {});
}
