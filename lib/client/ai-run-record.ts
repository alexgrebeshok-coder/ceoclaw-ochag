import type { z } from "zod";

import type { MeetingToActionPacket } from "@/lib/meetings/types";
import type { WorkReportSignalPacket } from "@/lib/work-reports/types";
import { parseApiResponse, parseJsonValue } from "@/lib/client/parse-api-response";
import {
  aiRunRecordSchema,
  meetingToActionPacketResponseSchema,
  type ParsedAIRunRecord,
  workReportSignalPacketResponseSchema,
} from "@/lib/validators/client-api-responses";
import type { AIRunRecord, AIRunStatus, AIContextRef } from "@/lib/ai/types";

type ParsedMeetingToActionPacket = z.infer<typeof meetingToActionPacketResponseSchema>;
type ParsedWorkReportSignalPacket = z.infer<typeof workReportSignalPacketResponseSchema>;

function isAIRunStatus(value: string): value is AIRunStatus {
  return (
    value === "queued" ||
    value === "running" ||
    value === "needs_approval" ||
    value === "done" ||
    value === "failed"
  );
}

function readContextRef(value: unknown): AIContextRef {
  if (!value || typeof value !== "object") {
    return {
      type: "portfolio",
      pathname: "/",
      title: "Portfolio",
      subtitle: "",
    };
  }

  const candidate = value as Record<string, unknown>;
  const type =
    candidate.type === "project" ||
    candidate.type === "portfolio" ||
    candidate.type === "tasks"
      ? candidate.type
      : "portfolio";

  return {
    type,
    pathname: typeof candidate.pathname === "string" ? candidate.pathname : "/",
    title: typeof candidate.title === "string" ? candidate.title : "Portfolio",
    subtitle: typeof candidate.subtitle === "string" ? candidate.subtitle : "",
    ...(typeof candidate.projectId === "string" ? { projectId: candidate.projectId } : {}),
  };
}

export function toAIRunRecord(value: ParsedAIRunRecord): AIRunRecord {
  return {
    id: value.id,
    agentId: typeof value.agentId === "string" ? value.agentId : "",
    title: typeof value.title === "string" ? value.title : "",
    prompt: typeof value.prompt === "string" ? value.prompt : "",
    status: isAIRunStatus(value.status) ? value.status : "failed",
    createdAt: typeof value.createdAt === "string" ? value.createdAt : new Date().toISOString(),
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : new Date().toISOString(),
    context: readContextRef(value.context),
    ...(typeof value.sessionId === "string" ? { sessionId: value.sessionId } : {}),
    ...(typeof value.quickActionId === "string" ? { quickActionId: value.quickActionId } : {}),
    ...(value.result !== undefined ? { result: value.result as AIRunRecord["result"] } : {}),
    ...(typeof value.errorMessage === "string" ? { errorMessage: value.errorMessage } : {}),
  };
}

export async function parseAIRunRecordResponse(
  response: Response,
  options: { invalidShapeMessage?: string; errorMessage?: string } = {}
): Promise<AIRunRecord> {
  const parsed = await parseApiResponse(response, aiRunRecordSchema, options);
  return toAIRunRecord(parsed);
}

export function parseAIRunRecordValue(
  raw: unknown,
  options: { invalidShapeMessage?: string } = {}
): AIRunRecord {
  const parsed = parseJsonValue(raw, aiRunRecordSchema, options);
  return toAIRunRecord(parsed);
}

export function mapMeetingToActionPacket(parsed: ParsedMeetingToActionPacket): MeetingToActionPacket {
  return {
    ...parsed,
    runs: parsed.runs.map((entry) => ({
      ...entry,
      run: toAIRunRecord(entry.run),
    })),
  };
}

export async function parseMeetingToActionPacketResponse(
  response: Response,
  options: { invalidShapeMessage?: string; errorMessage?: string } = {}
): Promise<MeetingToActionPacket> {
  const parsed = await parseApiResponse(response, meetingToActionPacketResponseSchema, options);
  return mapMeetingToActionPacket(parsed);
}

export function mapWorkReportSignalPacket(
  parsed: ParsedWorkReportSignalPacket
): WorkReportSignalPacket {
  return {
    ...parsed,
    runs: parsed.runs.map((entry) => ({
      ...entry,
      run: toAIRunRecord(entry.run),
    })),
  };
}

export async function parseWorkReportSignalPacketResponse(
  response: Response,
  options: { invalidShapeMessage?: string; errorMessage?: string } = {}
): Promise<WorkReportSignalPacket> {
  const parsed = await parseApiResponse(response, workReportSignalPacketResponseSchema, options);
  return mapWorkReportSignalPacket(parsed);
}
