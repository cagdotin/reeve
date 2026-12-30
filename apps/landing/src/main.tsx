import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";
import "./index.css";

const rootElement = (): HTMLElement => {
  const element = document.querySelector<HTMLElement>("#root");

  if (element === null) {
    throw new Error(
      'index.html has no #root element. Fix: keep `<div id="root">` in apps/landing/index.html.',
    );
  }

  return element;
};

createRoot(rootElement()).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
