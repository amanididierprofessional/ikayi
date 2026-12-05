import { useEffect, useState } from "react";
import { supabaseAnonKey, supabaseConfigured, supabaseUrl } from "@/lib/supabase";

const OFFLINE_GRACE_MS = 30_000;
const HEALTH_CHECK_INTERVAL_MS = 15_000;

// Keep the last confirmed state and pending offline timer across route changes.
// Shell mounts on each route, so the monitor itself must not restart per page.
let cachedOnline = true;
let monitorStarted = false;
let checking = false;
let offlineTimer: number | undefined;
const listeners = new Set<(online: boolean) => void>();

function publishOnline(next: boolean) {
  if (cachedOnline === next) return;
  cachedOnline = next;
  listeners.forEach((listener) => listener(next));
}

function clearOfflineTimer() {
  if (offlineTimer !== undefined) {
    window.clearTimeout(offlineTimer);
    offlineTimer = undefined;
  }
}

function scheduleOfflineConfirmation() {
  if (offlineTimer !== undefined) return;
  offlineTimer = window.setTimeout(() => {
    offlineTimer = undefined;
    publishOnline(false);
  }, OFFLINE_GRACE_MS);
}

async function checkConnectivity() {
  if (checking) return;
  if (!navigator.onLine || !supabaseConfigured) {
    scheduleOfflineConfirmation();
    return;
  }

  checking = true;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 6_000);
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/health`, {
      method: "GET",
      headers: { apikey: supabaseAnonKey },
      cache: "no-store",
      signal: controller.signal,
    });
    if (response.ok) {
      clearOfflineTimer();
      publishOnline(true);
    } else {
      scheduleOfflineConfirmation();
    }
  } catch {
    scheduleOfflineConfirmation();
  } finally {
    window.clearTimeout(timeout);
    checking = false;
  }
}

function startConnectivityMonitor() {
  if (monitorStarted) return;
  monitorStarted = true;
  void checkConnectivity();
  window.setInterval(() => void checkConnectivity(), HEALTH_CHECK_INTERVAL_MS);
  window.addEventListener("online", () => void checkConnectivity());
  window.addEventListener("offline", scheduleOfflineConfirmation);
}

export function useConnectivity(enabled = true) {
  const [online, setOnline] = useState(cachedOnline);

  useEffect(() => {
    if (!enabled) return;
    listeners.add(setOnline);
    setOnline(cachedOnline);
    startConnectivityMonitor();
    return () => {
      listeners.delete(setOnline);
    };
  }, [enabled]);

  return online;
}
