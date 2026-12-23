"use client";

import { useEffect, useState, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { WifiOff } from "lucide-react";
import { ToastProvider } from "./toast";

export function Providers({ children }: { children: ReactNode }) {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    queueMicrotask(update);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        {offline && (
          <p role="alert" className="flex items-center justify-center gap-2 bg-warn px-4 py-2 text-sm font-semibold text-bg">
            <WifiOff className="size-4" aria-hidden /> Sem conexão. A votação volta quando a internet voltar.
          </p>
        )}
        {children}
      </ToastProvider>
    </MotionConfig>
  );
}
