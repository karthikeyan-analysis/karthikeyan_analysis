import "webrtc-adapter";
import { createRoot } from "react-dom/client";
import App from "./app/App.tsx";
import "./styles/index.css";

// After a new deploy, an open admin tab may ask for a page chunk that no longer
// exists. Reload once to pick up the new version. Never done during exams.
window.addEventListener("vite:preloadError", () => {
  if (!navigator.onLine || !location.pathname.startsWith("/admin")) return;
  const last = Number(sessionStorage.getItem("chunk_reload_at") || 0);
  if (Date.now() - last < 30_000) return;
  sessionStorage.setItem("chunk_reload_at", String(Date.now()));
  location.reload();
});

createRoot(document.getElementById("root")!).render(<App />);
