import { createRoot } from "react-dom/client";
import { enforceCanonicalDomain } from "./lib/canonical-redirect";
import "./lib/api-url";
import App from "./App";
import "./index.css";

enforceCanonicalDomain();

// The server adds a trailing slash to page addresses; routes are matched without it.
const { pathname, search, hash } = window.location;
if (pathname.length > 1 && pathname.endsWith("/") && pathname !== import.meta.env.BASE_URL) {
  window.history.replaceState(window.history.state, "", `${pathname.replace(/\/+$/u, "")}${search}${hash}`);
}

createRoot(document.getElementById("root")!).render(<App />);
