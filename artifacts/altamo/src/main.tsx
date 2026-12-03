import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

// Temporary brandbook test: Vite removes this import from production builds.
if (import.meta.env.DEV) {
  void import("./styles/brand-typography-preview.css");
}

createRoot(document.getElementById("root")!).render(<App />);
