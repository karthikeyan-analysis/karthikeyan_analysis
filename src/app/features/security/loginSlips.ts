/** Handing new one-time logins to students: copy, print or spreadsheet. */
import type { NewLogin } from "./deviceLoginApi";

export const formatDate = (ms: number) =>
  ms
    ? new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : "";

const useOn = (login: NewLogin) => (login.deviceType === "phone" ? "Phone app" : "Computer browser");

export function loginsAsText(logins: NewLogin[]): string {
  return logins
    .map((l) =>
      [
        l.name,
        `Username: ${l.username}`,
        `Password: ${l.password}`,
        `Use on: ${useOn(l)} (works once${l.expiresAtMs ? `, before ${formatDate(l.expiresAtMs)}` : ""})`,
      ].join("\n"),
    )
    .join("\n\n");
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** False when the browser blocked the print window. */
export function printLoginSlips(logins: NewLogin[], batchName: (id: string) => string): boolean {
  const slips = logins
    .map((l) => {
      const steps =
        l.deviceType === "phone"
          ? "Open the Karthikeyan Analysis app on your own phone and log in with these."
          : `Open ${window.location.origin}/login on your own computer and log in with these.`;
      return `<section>
  <h2>Karthikeyan Analysis — one-time login</h2>
  <p class="name">${escapeHtml(l.name)}</p>
  <p class="sub">${escapeHtml([l.studentId, batchName(l.batchId)].filter(Boolean).join(" · "))}</p>
  <dl><dt>Username</dt><dd>${escapeHtml(l.username)}</dd><dt>Password</dt><dd>${escapeHtml(l.password)}</dd></dl>
  <p>${escapeHtml(steps)}</p>
  <p class="warn">It works only once${l.expiresAtMs ? `, until ${escapeHtml(formatDate(l.expiresAtMs))}` : ""}. After that this ${l.deviceType === "phone" ? "phone" : "computer"} stays logged in. Do not share it: whoever uses it first takes your account.</p>
</section>`;
    })
    .join("");

  const win = window.open("", "_blank", "width=900,height=700");
  if (!win) return false;
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Login slips</title><style>
body{font-family:Arial,sans-serif;margin:12mm;color:#111}
main{display:grid;grid-template-columns:1fr 1fr;gap:6mm}
section{border:1px dashed #555;border-radius:6px;padding:5mm;break-inside:avoid}
h2{font-size:11px;text-transform:uppercase;margin:0 0 3mm;color:#4c1db5}
.name{font-size:16px;font-weight:bold;margin:0}
.sub{font-size:11px;color:#555;margin:1mm 0 3mm}
dl{display:grid;grid-template-columns:auto 1fr;gap:1.5mm 4mm;margin:0 0 3mm}
dt{font-size:12px;color:#555;align-self:center}
dd{margin:0;font:bold 18px Consolas,monospace;letter-spacing:1px}
p{font-size:11px;margin:2mm 0 0}
.warn{font-weight:bold}
</style></head><body><main>${slips}</main></body></html>`);
  win.document.close();
  win.focus();
  win.print();
  return true;
}

function csvCell(value: string): string {
  // A leading = + - @ would be run as a formula by spreadsheet programs.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadLoginsCsv(logins: NewLogin[], batchName: (id: string) => string): void {
  const rows = [
    ["Name", "Student ID", "Batch", "Mobile", "Username", "Password", "Use on", "Valid until"],
    ...logins.map((l) => [
      l.name,
      l.studentId,
      batchName(l.batchId),
      l.mobileNo,
      l.username,
      l.password,
      useOn(l),
      formatDate(l.expiresAtMs) || "No limit",
    ]),
  ];
  // The BOM makes Excel read Tamil names correctly.
  const blob = new Blob(["\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `one-time-logins-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
