import React, { useEffect, useState } from "react";
import { HomePage } from "./components/homepage/HomePage";
import { Workspace } from "./components/Workspace";

type AppRoute = "home" | "workspace";

function getRouteFromHash(): AppRoute {
  return window.location.hash === "#/workspace" ? "workspace" : "home";
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(getRouteFromHash);

  useEffect(() => {
    const onHashChange = () => setRoute(getRouteFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigateTo = (next: AppRoute) => {
    window.location.hash = next === "workspace" ? "#/workspace" : "#/";
    setRoute(next);
    window.scrollTo({ top: 0 });
  };

  if (route === "workspace") {
    return <Workspace onNavigateHome={() => navigateTo("home")} />;
  }

  return <HomePage onLaunchWorkspace={() => navigateTo("workspace")} />;
};

export default App;
