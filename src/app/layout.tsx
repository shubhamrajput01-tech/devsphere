import type { Metadata } from "next";
import "./globals.css";
import { BackgroundVideo } from "@/components/background-video";
import { TourProvider } from "@/components/onboarding-tour";

export const metadata: Metadata = {
  title: { default: "DevSphere — Code. Practice. Build. Connect.", template: "%s · DevSphere" },
  description:
    "One workspace to write code, practice algorithms, manage projects, and grow your developer career.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <BackgroundVideo />
        <TourProvider>{children}</TourProvider>
      </body>
    </html>
  );
}
