import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CheckCircle2, Loader2, Smartphone, WifiOff } from "lucide-react";
import { cn } from "../ui/utils";
import { buildMonitorQrPayload } from "../../features/monitoring/monitorApi";
import type { MonitorLink, MonitorSession } from "../../features/monitoring/monitorTypes";

/**
 * Shown before the test starts. The student opens the KA Learning app on their
 * phone, taps the test, and scans this QR code. The test can begin only once
 * the phone's camera is verified live ("alive").
 */
export default function MobileMonitorPanel({
  link,
  session,
  required,
  error,
}: {
  link: MonitorLink;
  session: MonitorSession | null;
  required: boolean;
  error: string | null;
}) {
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const token = session?.pairToken;
  const testId = session?.testId;

  useEffect(() => {
    if (!token || !testId) {
      setQrUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(buildMonitorQrPayload(testId, token), {
      width: 220,
      margin: 1,
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (!cancelled) setQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token, testId]);

  const verified = link === "alive";
  const showQr = !verified && Boolean(qrUrl);

  return (
    <div
      className={cn(
        "rounded-2xl border p-4 sm:p-5",
        verified ? "border-emerald-300 bg-emerald-50" : "border-indigo-200 bg-indigo-50/60",
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "mt-0.5 rounded-xl p-2",
            verified ? "bg-emerald-600 text-white" : "bg-indigo-600 text-white",
          )}
        >
          {verified ? <CheckCircle2 className="h-5 w-5" /> : <Smartphone className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-slate-900">
            {verified
              ? "Phone camera verified"
              : required
                ? "Phone monitoring is required for this test"
                : "Phone monitoring (optional)"}
          </div>

          {verified ? (
            <p className="mt-1 text-sm text-emerald-800">
              Your phone camera is live and linked to this test. Keep the KA Learning app
              open with the camera ON until the test ends.
            </p>
          ) : (
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-slate-700">
              <li>Open the KA Learning app on your phone and log in.</li>
              <li>
                Go to <b>CBT Test</b>, open this test and tap <b>Proceed to Test</b>.
              </li>
              <li>Scan the QR code below with the app. Keep the phone propped up so your face and desk are visible.</li>
            </ol>
          )}

          {showQr && (
            <div className="mt-3 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
              <img
                src={qrUrl!}
                alt="Pairing QR code"
                className="h-44 w-44 rounded-xl border border-slate-200 bg-white p-2"
                draggable={false}
              />
              <div className="text-sm">
                {link === "connecting" ? (
                  <span className="flex items-center gap-2 text-indigo-800">
                    <Loader2 className="h-4 w-4 animate-spin" /> Phone connected — verifying camera…
                  </span>
                ) : link === "lost" ? (
                  <span className="flex items-center gap-2 text-amber-800">
                    <WifiOff className="h-4 w-4" /> Phone disconnected. Reopen the app and scan again.
                  </span>
                ) : (
                  <span className="flex items-center gap-2 text-slate-600">
                    <Loader2 className="h-4 w-4 animate-spin" /> Waiting for your phone to scan…
                  </span>
                )}
                <p className="mt-2 max-w-xs text-xs text-slate-500">
                  This code is for you only. Do not share it.
                </p>
              </div>
            </div>
          )}

          {!showQr && !verified && link !== "disabled" && (
            <p className="mt-3 flex items-center gap-2 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin" /> Preparing pairing code…
            </p>
          )}

          {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
        </div>
      </div>
    </div>
  );
}
