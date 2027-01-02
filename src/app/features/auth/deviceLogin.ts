/**
 * This browser's side of a one-time login. The browser makes its own random
 * key, which the server ties to the student when a one-time login is used.
 */

const KEY = "ka_device_key";
const BINDING = "ka_device_binding";

export interface DeviceDetails {
  type: "web";
  secret: string;
  name: string;
}

/** Kept after a logout, so the student can carry on without a new code. */
export interface DeviceBinding {
  studentRecordId: string;
  bindingId: string;
  name: string;
}

function browserName(): string {
  const ua = navigator.userAgent;
  const browser = ua.includes("Edg")
    ? "Edge"
    : ua.includes("Firefox")
      ? "Firefox"
      : ua.includes("Chrome")
        ? "Chrome"
        : ua.includes("Safari")
          ? "Safari"
          : "Browser";
  const os = ua.includes("Android")
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iPhone/iPad"
      : ua.includes("Windows")
        ? "Windows"
        : ua.includes("Mac")
          ? "macOS"
          : ua.includes("Linux")
            ? "Linux"
            : "unknown system";
  return `${browser} on ${os}`;
}

/** Null when the browser blocks storage: a one-time login could not be kept. */
export function getDeviceDetails(): DeviceDetails | null {
  try {
    let secret = localStorage.getItem(KEY);
    if (!secret) {
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      secret = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(KEY, secret);
    }
    return { type: "web", secret, name: browserName() };
  } catch {
    return null;
  }
}

export function readDeviceBinding(): DeviceBinding | null {
  try {
    const value = JSON.parse(localStorage.getItem(BINDING) || "null");
    return value?.studentRecordId && value?.bindingId ? (value as DeviceBinding) : null;
  } catch {
    return null;
  }
}

export function saveDeviceBinding(binding: DeviceBinding): void {
  try {
    localStorage.setItem(BINDING, JSON.stringify(binding));
  } catch {
    /* storage blocked */
  }
}

export function clearDeviceBinding(): void {
  try {
    localStorage.removeItem(BINDING);
  } catch {
    /* storage blocked */
  }
}
