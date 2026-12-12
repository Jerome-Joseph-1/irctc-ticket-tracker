"use client";

import { useEffect } from "react";
import { toast } from "sonner";

/**
 * The installed app runs from its offline copy, so a deploy reaches it only after a full restart,
 * which iPhone rarely does. Check for a new version whenever the app comes to the front, and offer
 * a reload once it is installed. Never reload by itself: the user may be mid-edit.
 */
export function UpdatePrompt() {
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    const hadController = Boolean(sw.controller);
    const onNewVersion = () => {
      if (!hadController) return; // the first install, not an update
      toast("A new version is ready", { duration: Infinity, action: { label: "Reload", onClick: () => location.reload() } });
    };
    const check = () => {
      if (document.visibilityState === "visible") sw.getRegistration().then((registration) => registration?.update()).catch(() => {});
    };
    sw.addEventListener("controllerchange", onNewVersion);
    document.addEventListener("visibilitychange", check);
    return () => {
      sw.removeEventListener("controllerchange", onNewVersion);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return null;
}
