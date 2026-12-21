import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Shell } from "@/components/ikayi/Shell";
import { CreditBook } from "@/components/ikayi/CreditBook";
import { isNativePlatform } from "@/lib/app-mode";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Ikayi Yange" },
      {
        name: "description",
        content: "Ikayi Yange: andika kandi ukurikirane amadeni n'ubwishyu, ku buntu.",
      },
    ],
  }),
  component: RootEntry,
});

/**
 * The installed native app opens the credit book. Every ordinary browser visit opens the marketing website.
 */
function RootEntry() {
  const navigate = useNavigate();
  const [showApp, setShowApp] = useState(() => isNativePlatform());

  useEffect(() => {
    if (isNativePlatform()) {
      setShowApp(true);
      return;
    }
    setShowApp(false);
    navigate({ to: "/welcome", replace: true });
  }, [navigate]);


  if (!showApp) return null;

  if (import.meta.env["VITE_NATIVE"] === "1") return <CreditBook kind="customer" />;

  return (
    <Shell>
      <CreditBook kind="customer" />
    </Shell>
  );
}
