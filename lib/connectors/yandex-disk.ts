/**
 * Server-side Yandex Disk credential access for API routes.
 */

import {
  getActiveCredential,
  getValidAccessToken,
  revokeCredential,
} from "@/lib/connectors/oauth/oauth-service";
import { YANDEX_DISK_CONNECTOR_ID } from "@/lib/connectors/yandex-oauth";

export async function getYandexDiskCredential(workspaceId: string) {
  return getActiveCredential(workspaceId, YANDEX_DISK_CONNECTOR_ID);
}

export async function getYandexDiskAccessToken(workspaceId: string): Promise<string | null> {
  const credential = await getYandexDiskCredential(workspaceId);
  if (!credential) return null;

  try {
    return await getValidAccessToken(credential.id);
  } catch {
    return null;
  }
}

export async function disconnectYandexDisk(workspaceId: string): Promise<boolean> {
  const credential = await getYandexDiskCredential(workspaceId);
  if (!credential) return false;

  await revokeCredential(credential.id);
  return true;
}
