import { beforeEach, describe, expect, it, vi } from "vitest";

type StoredCredential = {
  id: string;
  workspaceId: string;
  connectorId: string;
  provider: string;
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: Date | null;
  isActive: boolean;
};

const mocks = vi.hoisted(() => {
  const store = new Map<string, StoredCredential>();

  const prisma = {
    connectorCredential: {
      findUnique: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(store.get(where.id) ?? null)
      ),
      findFirst: vi.fn(
        ({
          where,
        }: {
          where: { workspaceId: string; connectorId: string; isActive?: boolean };
        }) =>
          Promise.resolve(
            [...store.values()].find(
              (cred) =>
                cred.workspaceId === where.workspaceId &&
                cred.connectorId === where.connectorId &&
                (where.isActive === undefined || cred.isActive === where.isActive)
            ) ?? null
          )
      ),
      upsert: vi.fn(
        ({
          where,
          create,
          update,
        }: {
          where: { workspaceId_connectorId: { workspaceId: string; connectorId: string } };
          create: Omit<StoredCredential, "id">;
          update: Partial<StoredCredential>;
        }) => {
          const key = `${where.workspaceId_connectorId.workspaceId}:${where.workspaceId_connectorId.connectorId}`;
          const previous = store.get(key);
          const record: StoredCredential = {
            id: previous?.id ?? `cred-${store.size + 1}`,
            workspaceId: create.workspaceId,
            connectorId: create.connectorId,
            provider: create.provider,
            accessToken: update.accessToken ?? create.accessToken,
            refreshToken:
              update.refreshToken === undefined
                ? create.refreshToken ?? null
                : update.refreshToken,
            tokenExpiresAt: update.tokenExpiresAt ?? create.tokenExpiresAt ?? null,
            isActive: update.isActive ?? previous?.isActive ?? true,
          };
          store.set(key, record);
          store.set(record.id, record);
          return Promise.resolve(record);
        }
      ),
      update: vi.fn(
        ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<StoredCredential>;
        }) => {
          const existing = [...store.values()].find((cred) => cred.id === where.id);
          if (!existing) {
            throw new Error("Credential not found");
          }
          const updated = { ...existing, ...data };
          store.set(`${existing.workspaceId}:${existing.connectorId}`, updated);
          store.set(updated.id, updated);
          return Promise.resolve(updated);
        }
      ),
    },
  };

  return { store, prisma };
});

vi.mock("@/lib/db", () => ({
  prisma: mocks.prisma,
}));

import {
  decryptConnectorToken,
  encryptConnectorToken,
  isEncryptedToken,
} from "@/lib/connectors/oauth/token-crypto";
import {
  getValidAccessToken,
  saveCredential,
} from "@/lib/connectors/oauth/oauth-service";

describe("connector token crypto", () => {
  beforeEach(() => {
    process.env.CONNECTOR_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  });

  it("encrypts and decrypts tokens round-trip", () => {
    const encrypted = encryptConnectorToken("ya29.super-secret-token");
    expect(isEncryptedToken(encrypted)).toBe(true);
    expect(encrypted).not.toContain("ya29.super-secret-token");
    expect(decryptConnectorToken(encrypted)).toBe("ya29.super-secret-token");
  });

  it("passes through legacy plaintext tokens", () => {
    expect(decryptConnectorToken("legacy-plaintext-token")).toBe("legacy-plaintext-token");
    expect(isEncryptedToken("legacy-plaintext-token")).toBe(false);
  });
});

describe("oauth-service token storage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.store.clear();
    process.env.CONNECTOR_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  });

  it("stores encrypted access and refresh tokens in the database", async () => {
    const saved = await saveCredential({
      workspaceId: "executive",
      connectorId: "google-calendar",
      provider: "google",
      accessToken: "access-token-123",
      refreshToken: "refresh-token-456",
      expiresIn: 3600,
    });

    expect(saved.accessToken).not.toBe("access-token-123");
    expect(saved.refreshToken).not.toBe("refresh-token-456");
    expect(isEncryptedToken(saved.accessToken)).toBe(true);
    expect(saved.refreshToken && isEncryptedToken(saved.refreshToken)).toBe(true);
  });

  it("returns decrypted access tokens via getValidAccessToken", async () => {
    const saved = await saveCredential({
      workspaceId: "executive",
      connectorId: "google-calendar",
      provider: "google",
      accessToken: "access-token-789",
      expiresIn: 3600,
    });

    await expect(getValidAccessToken(saved.id)).resolves.toBe("access-token-789");
  });
});
