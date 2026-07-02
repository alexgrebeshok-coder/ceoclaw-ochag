"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AlertTriangle } from "lucide-react";

import { isDemoWorkspacePath } from "@/lib/demo/workspace-paths";
import { parseJsonValue } from "@/lib/client/parse-api-response";
import { isPublicAppPath } from "@/lib/public-paths";
import { healthPayloadSchema } from "@/lib/validators/client-api-responses";

export function DatabaseReadinessBanner() {
  const pathname = usePathname() ?? "/";
  const [show, setShow] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);

  useEffect(() => {
    if (isPublicAppPath(pathname) || isDemoWorkspacePath(pathname)) {
      setShow(false);
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        const raw: unknown = await res.json();
        const body = parseJsonValue(raw, healthPayloadSchema, {
          invalidShapeMessage: "Invalid health check response.",
        });
        if (cancelled) return;

        const dbErr = body.checks?.database?.status === "error";
        if ((res.status >= 400 || body.status === "unhealthy") && dbErr) {
          setShow(true);
          setDetail(body.checks?.database?.message?.trim() || null);
        } else {
          setShow(false);
        }
      } catch {
        if (!cancelled) setShow(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  if (!show) {
    return null;
  }

  return (
    <div
      role="alert"
      className="pointer-events-none fixed inset-x-0 top-0 z-[200] flex justify-center px-3 pt-[env(safe-area-inset-top)] print:hidden"
    >
      <div className="pointer-events-auto mt-2 flex max-w-3xl items-start gap-2 rounded-xl border border-amber-500/60 bg-amber-950/95 px-3 py-2 text-xs text-amber-50 shadow-lg backdrop-blur-sm sm:text-sm">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden />
        <div className="min-w-0 space-y-1">
          <p className="font-medium leading-snug">
            База данных недоступна — данные с сервера не подтягиваются. Интерфейс может быть пустым.
          </p>
          {detail ? (
            <p className="leading-snug text-amber-100/85">{detail}</p>
          ) : null}
          <p className="leading-snug text-amber-100/75">
            Локально: в корне репозитория выполните{" "}
            <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-[11px] sm:text-xs">
              docker compose up -d
            </code>
            , укажите{" "}
            <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-[11px] sm:text-xs">
              DATABASE_URL
            </code>{" "}
            на{" "}
            <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-[11px] sm:text-xs">
              postgresql://ceoclaw:ceoclaw_local_dev@localhost:5432/ceoclaw
            </code>
            , затем{" "}
            <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-[11px] sm:text-xs">
              pnpm exec prisma migrate deploy
            </code>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
