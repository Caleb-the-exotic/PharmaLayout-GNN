import React, { useState } from "react";
import { CapabilitiesSection } from "./CapabilitiesSection";
import { FooterSection } from "./FooterSection";
import { HeroSection } from "./HeroSection";
import { LaunchWorkspaceModal } from "./LaunchWorkspaceModal";
import { Navbar } from "./Navbar";
import { PlatformShowcase } from "./PlatformShowcase";
import { TechnologySection } from "./TechnologySection";
import { WorkflowSection } from "./WorkflowSection";

interface HomePageProps {
  onLaunchWorkspace: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onLaunchWorkspace }) => {
  const [launcherOpen, setLauncherOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#101827] flex flex-col">
      <Navbar onLaunchWorkspace={() => setLauncherOpen(true)} />

      <main className="flex-1">
        <HeroSection onLaunchWorkspace={() => setLauncherOpen(true)} />
        <CapabilitiesSection />
        <PlatformShowcase onLaunchWorkspace={() => setLauncherOpen(true)} />
        <WorkflowSection />
        <TechnologySection />
      </main>

      <FooterSection onLaunchWorkspace={() => setLauncherOpen(true)} />

      <LaunchWorkspaceModal
        open={launcherOpen}
        onClose={() => setLauncherOpen(false)}
        onEnterWorkspace={onLaunchWorkspace}
      />
    </div>
  );
};
