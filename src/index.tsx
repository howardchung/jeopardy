import "./ui.css";
import { createRoot } from "react-dom/client";
import { App } from "./components/App/App";
import { JeopardyHome } from "./components/Home/Home";
import { StatsPage } from "./components/Stats/Stats";
import React from "react";

const urlParams = new URLSearchParams(window.location.search);
const isDebug = window.location.pathname === "/debug";
const statsKey = urlParams.get("key") ?? "";
const gameId = urlParams.get("game");
const isHome = !Boolean(gameId);
const container = document.getElementById("root");
const root = createRoot(container!);
root.render(
  <React.StrictMode>
    {isDebug ? (
      <StatsPage statsKey={statsKey} />
    ) : isHome ? (
      <JeopardyHome />
    ) : (
      <App />
    )}
  </React.StrictMode>,
);
