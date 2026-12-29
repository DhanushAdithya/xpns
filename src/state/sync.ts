const APP_NAME = "xpns";
const SYNC_LS_KEY = "xpns_sync_v1";
const PBKDF2_ITERS = 210_000;

export interface SyncConfig {
  serverUrl: string;
  roomId: string;
  syncKeyB64: string;
  dataKeyB64: string;
  authToken: string;
  pairingCode: string;
  version: number;
  lastSyncedAt: number | null;
}

export type SyncStatus =
  | "off"
  | "idle"
  | "syncing"
  | "synced"
  | "error"
  | "offline";

interface PairingPayload {
  v: 1;
  app: string;
  url: string;
  s: string;
  w: string;
  i: string;
}

interface RemoteSnapshot {
  version: number;
  ciphertext: string | null;
  iv: string | null;
  updatedAt: number | null;
}

function bytesToB64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64UrlToBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const buf = new ArrayBuffer(bin.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (!/^https?:\/\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

async function sha256Hex(
  input: string | Uint8Array<ArrayBuffer>,
): Promise<string> {
  const bytes =
    typeof input === "string" ? new TextEncoder().encode(input) : input;
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return bytesToHex(new Uint8Array(hash));
}

async function hmacSha256Hex(
  keyBytes: Uint8Array<ArrayBuffer>,
  message: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(message),
  );
  return bytesToHex(new Uint8Array(sig));
}

async function derivePassphraseKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function deriveDataKeyBytes(
  syncKeyBytes: Uint8Array<ArrayBuffer>,
  passphrase: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const passBytes = new TextEncoder().encode(passphrase);
  const combined = new Uint8Array(
    new ArrayBuffer(syncKeyBytes.length + 1 + passBytes.length),
  );
  combined.set(syncKeyBytes, 0);
  combined[syncKeyBytes.length] = 0x3a;
  combined.set(passBytes, syncKeyBytes.length + 1);
  const hash = await crypto.subtle.digest("SHA-256", combined);
  return new Uint8Array(hash);
}

async function importAesKey(
  rawBytes: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", rawBytes, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function createSyncConfig(
  rawServerUrl: string,
  passphrase: string,
): Promise<SyncConfig> {
  const serverUrl = normalizeServerUrl(rawServerUrl);
  if (!serverUrl) throw new Error("Enter your sync Worker URL");
  if (passphrase.trim().length < 4) {
    throw new Error("Passphrase must be at least 4 characters");
  }

  const syncKeyBytes = crypto.getRandomValues(
    new Uint8Array(new ArrayBuffer(32)),
  );
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const wrapIv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));

  const wrapKey = await derivePassphraseKey(passphrase, salt);
  const wrappedBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: wrapIv },
    wrapKey,
    syncKeyBytes,
  );

  const pairing: PairingPayload = {
    v: 1,
    app: APP_NAME,
    url: serverUrl,
    s: bytesToB64Url(salt),
    w: bytesToB64Url(new Uint8Array(wrappedBuf)),
    i: bytesToB64Url(wrapIv),
  };

  const pairingCode = bytesToB64Url(
    new TextEncoder().encode(JSON.stringify(pairing)),
  );
  const syncKeyHex = bytesToHex(syncKeyBytes);
  const roomId = await sha256Hex(`${APP_NAME}:${syncKeyHex}`);
  const authToken = await hmacSha256Hex(syncKeyBytes, "auth");
  const dataKeyBytes = await deriveDataKeyBytes(syncKeyBytes, passphrase);

  return {
    serverUrl,
    roomId,
    syncKeyB64: bytesToB64Url(syncKeyBytes),
    dataKeyB64: bytesToB64Url(dataKeyBytes),
    authToken,
    pairingCode,
    version: 0,
    lastSyncedAt: null,
  };
}

export async function pairFromCode(
  rawCode: string,
  passphrase: string,
): Promise<SyncConfig> {
  const cleaned = rawCode.trim();
  if (!cleaned) throw new Error("Paste a pairing code");
  if (!passphrase) throw new Error("Enter the passphrase");

  let parsed: PairingPayload;
  try {
    const json = new TextDecoder().decode(b64UrlToBytes(cleaned));
    parsed = JSON.parse(json) as PairingPayload;
  } catch {
    throw new Error("Invalid pairing code");
  }

  if (
    parsed.v !== 1 ||
    parsed.app !== APP_NAME ||
    typeof parsed.url !== "string" ||
    typeof parsed.s !== "string" ||
    typeof parsed.w !== "string" ||
    typeof parsed.i !== "string"
  ) {
    throw new Error(`Pairing code is invalid or not for ${APP_NAME}`);
  }

  const salt = b64UrlToBytes(parsed.s);
  const wrapped = b64UrlToBytes(parsed.w);
  const wrapIv = b64UrlToBytes(parsed.i);
  const wrapKey = await derivePassphraseKey(passphrase, salt);

  let syncKeyBuf: ArrayBuffer;
  try {
    syncKeyBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: wrapIv },
      wrapKey,
      wrapped,
    );
  } catch {
    throw new Error("Incorrect passphrase");
  }

  const syncKeyBytes = new Uint8Array(syncKeyBuf);
  const syncKeyHex = bytesToHex(syncKeyBytes);
  const roomId = await sha256Hex(`${APP_NAME}:${syncKeyHex}`);
  const authToken = await hmacSha256Hex(syncKeyBytes, "auth");
  const dataKeyBytes = await deriveDataKeyBytes(syncKeyBytes, passphrase);

  return {
    serverUrl: normalizeServerUrl(parsed.url),
    roomId,
    syncKeyB64: bytesToB64Url(syncKeyBytes),
    dataKeyB64: bytesToB64Url(dataKeyBytes),
    authToken,
    pairingCode: cleaned,
    version: 0,
    lastSyncedAt: null,
  };
}

export function loadSyncConfig(): SyncConfig | null {
  try {
    const raw = localStorage.getItem(SYNC_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SyncConfig>;
    if (
      typeof parsed.serverUrl !== "string" ||
      typeof parsed.roomId !== "string" ||
      typeof parsed.syncKeyB64 !== "string" ||
      typeof parsed.dataKeyB64 !== "string" ||
      typeof parsed.authToken !== "string" ||
      typeof parsed.pairingCode !== "string"
    ) {
      return null;
    }
    return {
      serverUrl: parsed.serverUrl,
      roomId: parsed.roomId,
      syncKeyB64: parsed.syncKeyB64,
      dataKeyB64: parsed.dataKeyB64,
      authToken: parsed.authToken,
      pairingCode: parsed.pairingCode,
      version: typeof parsed.version === "number" ? parsed.version : 0,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === "number" ? parsed.lastSyncedAt : null,
    };
  } catch {
    return null;
  }
}

export function saveSyncConfig(cfg: SyncConfig | null): void {
  try {
    if (!cfg) {
      localStorage.removeItem(SYNC_LS_KEY);
    } else {
      localStorage.setItem(SYNC_LS_KEY, JSON.stringify(cfg));
    }
  } catch {}
}

export async function encryptPayload<T>(
  cfg: SyncConfig,
  payload: T,
): Promise<{ ciphertext: string; iv: string }> {
  const key = await importAesKey(b64UrlToBytes(cfg.dataKeyB64));
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const plainBytes = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plainBytes,
  );
  return {
    ciphertext: bytesToB64Url(new Uint8Array(cipherBuf)),
    iv: bytesToB64Url(iv),
  };
}

export async function decryptPayload<T>(
  cfg: SyncConfig,
  ciphertext: string,
  iv: string,
): Promise<T> {
  const key = await importAesKey(b64UrlToBytes(cfg.dataKeyB64));
  const plainBuf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64UrlToBytes(iv) },
    key,
    b64UrlToBytes(ciphertext),
  );
  return JSON.parse(new TextDecoder().decode(plainBuf)) as T;
}

export async function fetchRemoteSnapshot(
  cfg: SyncConfig,
): Promise<RemoteSnapshot> {
  const res = await fetch(`${cfg.serverUrl}/v1/${APP_NAME}/${cfg.roomId}`, {
    method: "GET",
    cache: "no-store",
    headers: { "X-Sync-Auth": cfg.authToken },
  });
  if (!res.ok) {
    throw new Error(`Sync fetch failed (${res.status})`);
  }
  return (await res.json()) as RemoteSnapshot;
}

export async function putRemoteSnapshot(
  cfg: SyncConfig,
  ifVersion: number,
  ciphertext: string,
  iv: string,
): Promise<
  | { ok: true; version: number; updatedAt: number }
  | { ok: false; conflict: RemoteSnapshot }
> {
  const res = await fetch(`${cfg.serverUrl}/v1/${APP_NAME}/${cfg.roomId}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "X-Sync-Auth": cfg.authToken,
    },
    body: JSON.stringify({
      ifVersion,
      ciphertext,
      iv,
      updatedAt: Date.now(),
    }),
  });

  if (res.status === 409) {
    const conflict = (await res.json()) as RemoteSnapshot;
    return { ok: false, conflict };
  }

  if (!res.ok) {
    throw new Error(`Sync push failed (${res.status})`);
  }

  const data = (await res.json()) as { version: number; updatedAt: number };
  return { ok: true, version: data.version, updatedAt: data.updatedAt };
}

export function openSyncSocket(
  cfg: SyncConfig,
  onUpdate: (version: number) => void,
): WebSocket | null {
  try {
    const wsBase = cfg.serverUrl.replace(/^http/i, "ws");
    const url = `${wsBase}/v1/${APP_NAME}/${cfg.roomId}/ws?auth=${encodeURIComponent(cfg.authToken)}`;
    const ws = new WebSocket(url);
    ws.addEventListener("message", (evt) => {
      if (typeof evt.data !== "string") return;
      try {
        const msg = JSON.parse(evt.data) as {
          type?: string;
          version?: number;
        };
        if (
          (msg.type === "update" || msg.type === "hello") &&
          typeof msg.version === "number"
        ) {
          onUpdate(msg.version);
        }
      } catch {}
    });
    return ws;
  } catch {
    return null;
  }
}
