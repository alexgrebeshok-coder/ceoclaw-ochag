"use client";

import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { HardDrive, Check, X, Loader2 } from "lucide-react";

import { parseApiResponse } from "@/lib/client/parse-api-response";
import {
  yandexDiskInfoResponseSchema,
  yandexStatusResponseSchema,
} from "@/lib/validators/client-api-responses";

interface YandexDiskInfo {
  used_space: number;
  total_space: number;
}

export function YandexIntegration() {
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [diskInfo, setDiskInfo] = useState<YandexDiskInfo | null>(null);

  const fetchDiskInfo = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const response = await fetch("/api/disk/info", { signal });
      if (!response.ok) {
        setDiskInfo(null);
        return;
      }
      const data = await parseApiResponse(response, yandexDiskInfoResponseSchema, {
        errorMessage: "Failed to load disk info.",
        invalidShapeMessage: "Invalid Yandex disk info response.",
      });
      setDiskInfo(data);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }
      console.error("Failed to fetch disk info:", error);
      setDiskInfo(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshStatus = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/auth/yandex/status", { signal });
      if (!response.ok) {
        setConnected(false);
        setDiskInfo(null);
        return;
      }

      const data = await parseApiResponse(response, yandexStatusResponseSchema, {
        errorMessage: "Failed to load Yandex status.",
        invalidShapeMessage: "Invalid Yandex status response.",
      });
      setConnected(Boolean(data.connected));
      if (data.connected) {
        await fetchDiskInfo(signal);
      } else {
        setDiskInfo(null);
        setLoading(false);
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }
      console.error("Failed to load Yandex status:", error);
      setConnected(false);
      setDiskInfo(null);
      setLoading(false);
    }
  }, [fetchDiskInfo]);

  useEffect(() => {
    const controller = new AbortController();
    void refreshStatus(controller.signal);

    const params = new URLSearchParams(window.location.search);
    if (params.get("yandex_connected") === "true") {
      window.history.replaceState({}, "", "/settings");
    }

    return () => controller.abort();
  }, [refreshStatus]);

  const handleConnect = () => {
    window.location.href = "/api/auth/yandex";
  };

  const handleDisconnect = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/auth/yandex/disconnect", { method: "POST" });
      if (!response.ok) {
        throw new Error("Failed to disconnect Yandex Disk");
      }
      setConnected(false);
      setDiskInfo(null);
    } catch (error) {
      console.error("Failed to disconnect Yandex Disk:", error);
    } finally {
      setLoading(false);
    }
  };

  const formatBytes = (bytes: number) => {
    const gb = bytes / (1024 * 1024 * 1024);
    return `${gb.toFixed(2)} ГБ`;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HardDrive className="h-5 w-5 text-yellow-500" />
          Яндекс.Диск
        </CardTitle>
        <CardDescription>
          Подключите Яндекс.Диск для хранения файлов проекта
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {connected ? (
          <>
            <div className="flex items-center gap-2 text-green-600 dark:text-green-400">
              <Check className="h-4 w-4" />
              <span className="font-medium">Подключено</span>
            </div>

            {loading ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Загрузка информации...
              </div>
            ) : diskInfo ? (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Использовано:</span>
                  <span>
                    {formatBytes(diskInfo.used_space)} / {formatBytes(diskInfo.total_space)}
                  </span>
                </div>
                <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                  <div
                    className="bg-blue-500 h-2 rounded-full"
                    style={{
                      width: `${(diskInfo.used_space / diskInfo.total_space) * 100}%`,
                    }}
                  />
                </div>
              </div>
            ) : null}

            <Button variant="outline" onClick={handleDisconnect} className="w-full">
              <X className="h-4 w-4 mr-2" />
              Отключить
            </Button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 text-muted-foreground">
              <X className="h-4 w-4" />
              <span>Не подключено</span>
            </div>

            <Button onClick={handleConnect} className="w-full">
              Подключить Яндекс.Диск
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
