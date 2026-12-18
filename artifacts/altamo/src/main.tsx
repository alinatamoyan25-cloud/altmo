import { createRoot } from "react-dom/client";
import { enforceCanonicalDomain } from "./lib/canonical-redirect";
import "./lib/api-url";
import App from "./App";
import "./index.css";

enforceCanonicalDomain();

createRoot(document.getElementById("root")!).render(<App />);
