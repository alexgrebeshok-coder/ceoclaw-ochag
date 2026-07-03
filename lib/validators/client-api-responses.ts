import { z } from "zod";

import {
  pilotFeedbackSeveritySchema,
  pilotFeedbackStatusSchema,
  pilotFeedbackTargetTypeSchema,
} from "@/lib/validators/pilot-feedback";
import { tenantOnboardingStatusSchema } from "@/lib/validators/tenant-onboarding";
import { workReportSignalPacketPortableSchema } from "@/lib/validators/work-report-signal-packet";

export const apiErrorPayloadSchema = z.object({
  error: z
    .union([
      z.string(),
      z.object({
        message: z.string().optional(),
        code: z.string().optional(),
      }),
    ])
    .optional(),
  success: z.literal(false).optional(),
  message: z.string().optional(),
  code: z.string().optional(),
});

export const aiChatResponseSchema = z.object({
  success: z.boolean().optional(),
  response: z.string().optional(),
  error: z.string().optional(),
  provider: z.string().optional(),
  model: z.string().optional(),
  runId: z.string().optional(),
  status: z.string().optional(),
  facts: z.unknown().optional(),
  confidence: z.unknown().optional(),
  context: z.record(z.string(), z.unknown()).optional(),
});

export const aiContextRefSchema = z.object({
  type: z.enum(["portfolio", "project", "tasks"]),
  pathname: z.string(),
  title: z.string(),
  subtitle: z.string(),
  projectId: z.string().optional(),
});

export const aiRunRecordSchema = z
  .object({
    id: z.string(),
    agentId: z.string().optional(),
    title: z.string().optional(),
    prompt: z.string().optional(),
    status: z.string(),
    createdAt: z.string().optional(),
    updatedAt: z.string().optional(),
    context: aiContextRefSchema.optional(),
    sessionId: z.string().optional(),
    quickActionId: z.string().optional(),
    errorMessage: z.string().nullable().optional(),
    result: z
      .object({
        title: z.string().optional(),
        summary: z.string().optional(),
        highlights: z.array(z.string()).optional(),
        nextSteps: z.array(z.string()).optional(),
        proposal: z.object({}).passthrough().nullable().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const notificationsListSchema = z.object({
  notifications: z.array(
    z
      .object({
        id: z.string(),
        type: z.string(),
        title: z.string(),
        message: z.string(),
        read: z.boolean(),
        createdAt: z.string(),
        entityType: z.string().optional(),
        entityId: z.string().optional(),
      })
      .passthrough()
  ),
  unreadCount: z.number(),
});

const apiTeamMemberSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    role: z.string(),
    capacity: z.number(),
    allocated: z.number().optional(),
    hourlyRate: z.number().nullable().optional(),
    activeTasks: z.number().optional(),
    capacityUsed: z.number().optional(),
  })
  .passthrough();

export const apiTaskSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    status: z.string(),
    priority: z.string(),
    order: z.number(),
    dueDate: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    projectId: z.string(),
  })
  .passthrough();

export const apiRiskSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    probability: z.string(),
    impact: z.string(),
    severity: z.number(),
    status: z.string(),
    projectId: z.string(),
  })
  .passthrough();

export const apiProjectSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    status: z.string(),
    progress: z.number(),
  })
  .passthrough();

export const apiMilestoneSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    date: z.string(),
    status: z.string(),
    projectId: z.string(),
  })
  .passthrough();

export const apiDocumentSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    type: z.string(),
    projectId: z.string(),
  })
  .passthrough();

export const teamListResponseSchema = z.object({
  team: z.array(apiTeamMemberSchema),
});

export const tasksListResponseSchema = z.object({
  tasks: z.array(apiTaskSchema),
});

export const projectsListResponseSchema = z.object({
  projects: z.array(apiProjectSchema),
});

export const risksListResponseSchema = z.object({
  risks: z.array(apiRiskSchema),
});

export const projectDetailResponseSchema = apiProjectSchema
  .extend({
    milestones: z.array(apiMilestoneSchema).optional(),
    documents: z.array(apiDocumentSchema).optional(),
    team: z.array(z.union([z.string(), apiTeamMemberSchema])).optional(),
  })
  .passthrough();

export const idResponseSchema = z.object({ id: z.string() }).passthrough();

export const deletedProjectResponseSchema = z
  .object({ deleted: z.literal(true) })
  .passthrough();

export const taskReorderResponseSchema = z
  .object({
    reordered: z.boolean(),
    count: z.number(),
  })
  .passthrough();

const paginationSchema = z
  .object({
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    totalPages: z.number(),
    hasMore: z.boolean(),
  })
  .passthrough();

export const projectsApiResponseSchema = z.object({
  projects: z.array(
    z
      .object({
        id: z.string(),
        name: z.string(),
        status: z.string(),
        start: z.string(),
        end: z.string(),
        progress: z.number(),
      })
      .passthrough()
  ),
  pagination: paginationSchema.optional(),
});

export const riskListItemSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    projectId: z.string(),
    severity: z.number(),
    status: z.string(),
  })
  .passthrough();

export const risksApiResponseSchema = z.object({
  risks: z.array(riskListItemSchema),
});

const analyticsPlanFactSchema = z
  .object({
    portfolioCpi: z.number(),
    portfolioSpi: z.number(),
    projectsBehindPlan: z.number(),
    projectsOverBudget: z.number(),
    staleFieldReportingProjects: z.number(),
    criticalProjects: z.number(),
  })
  .passthrough();

const analyticsOverviewProjectSchema = z
  .object({
    projectId: z.string(),
    projectName: z.string(),
    totalTasks: z.number(),
    statusBreakdown: z.object({
      todo: z.number(),
      inProgress: z.number(),
      blocked: z.number(),
      done: z.number(),
    }),
    priorityBreakdown: z.object({
      high: z.number(),
      medium: z.number(),
      low: z.number(),
    }),
    progress: z.number(),
    overdueTasks: z.number(),
    healthScore: z.number(),
    status: z.string(),
    planFact: z.object({
      plannedProgress: z.number(),
      actualProgress: z.number(),
      progressVariance: z.number(),
      budgetVariance: z.number(),
      budgetVarianceRatio: z.number(),
      cpi: z.number().nullable(),
      spi: z.number().nullable(),
      warningCount: z.number(),
    }),
  })
  .passthrough();

export const analyticsOverviewResponseSchema = z.object({
  summary: z
    .object({
      totalProjects: z.number(),
      totalTasks: z.number(),
      avgProgress: z.number(),
      totalOverdue: z.number(),
      avgHealthScore: z.number(),
      activeProjects: z.number(),
      completedProjects: z.number(),
      completedTasks: z.number(),
      overdueTasks: z.number(),
      teamSize: z.number(),
      averageHealth: z.number(),
      planFact: analyticsPlanFactSchema,
    })
    .passthrough(),
  projects: z.array(analyticsOverviewProjectSchema),
});

export const analyticsRecommendationsResponseSchema = z.object({
  recommendations: z.array(
    z
      .object({
        type: z.enum(["budget", "timeline", "delivery", "governance"]),
        priority: z.enum(["critical", "high", "medium", "low"]),
        projectId: z.string(),
        projectName: z.string(),
        title: z.string(),
        description: z.string(),
        action: z.string(),
      })
      .passthrough()
  ),
  summary: z
    .object({
      total: z.number(),
      critical: z.number(),
      high: z.number(),
      medium: z.number(),
      low: z.number(),
    })
    .passthrough(),
});

export const teamPerformanceResponseSchema = z.object({
  summary: z
    .object({
      totalMembers: z.number(),
      totalTasks: z.number(),
      totalCompleted: z.number(),
      totalHoursLogged: z.number(),
      avgPerformanceScore: z.number(),
    })
    .passthrough(),
  members: z.array(
    z
      .object({
        memberId: z.string(),
        memberName: z.string(),
        memberInitials: z.string().nullable().optional(),
        role: z.string().optional(),
        performanceScore: z.number(),
        metrics: z.object({
          totalTasks: z.number(),
          completedTasks: z.number(),
          inProgressTasks: z.number(),
          overdueTasks: z.number(),
          completionRate: z.number(),
        }),
        time: z.object({
          totalHoursLogged: z.number(),
          billableHours: z.number(),
        }),
      })
      .passthrough()
  ),
});

export const calendarEventSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    start: z.string(),
    end: z.string(),
    allDay: z.literal(true),
    color: z.string(),
    status: z.string(),
    kind: z.enum(["task", "milestone"]),
    resource: z.object({
      projectId: z.string(),
      projectName: z.string(),
    }),
  })
  .passthrough();

export const calendarEventsResponseSchema = z.array(calendarEventSchema);

export const boardColumnSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    order: z.number(),
    boardId: z.string(),
  })
  .passthrough();

export const boardSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    projectId: z.string(),
    columns: z.array(boardColumnSchema).optional(),
  })
  .passthrough();

export const boardsListResponseSchema = z.array(boardSchema);

export const aiRunTraceSchema = z
  .object({
    runId: z.string(),
    workflow: z.string(),
    title: z.string(),
    status: z.enum(["queued", "running", "needs_approval", "done", "failed"]),
    agentId: z.string(),
    quickActionId: z.string().nullable(),
    origin: z.object({}).passthrough(),
    model: z.object({
      name: z.string(),
      status: z.string(),
    }),
    source: z
      .object({
        workflowLabel: z.string(),
        purposeLabel: z.string().nullable(),
        entityLabel: z.string().optional(),
        packetId: z.string().nullable().optional(),
      })
      .passthrough(),
    context: z.object({
      type: z.string(),
      title: z.string(),
      pathname: z.string().optional(),
      projectId: z.string().optional(),
      facts: z.object({
        projects: z.number(),
        tasks: z.number(),
        risks: z.number(),
        team: z.number(),
        notifications: z.number(),
      }),
    }),
    proposal: z.object({
      type: z.string().nullable(),
      state: z.string().nullable(),
      title: z.string().nullable(),
      summary: z.string().nullable(),
      itemCount: z.number(),
      previewItems: z.array(z.string()),
      safety: z.object({}).passthrough().nullable(),
    }),
    apply: z.object({}).passthrough().nullable(),
    collaboration: z
      .object({
        mode: z.literal("collaborative"),
        leaderAgentId: z.string(),
        supportAgentIds: z.array(z.string()),
        reason: z.string(),
        consensus: z.array(z.string()),
        steps: z.array(z.object({}).passthrough()),
      })
      .passthrough()
      .nullable(),
    promptPreview: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    steps: z.array(
      z
        .object({
          id: z.string(),
          label: z.string(),
          status: z.string(),
          summary: z.string(),
        })
        .passthrough()
    ),
    failure: z.object({ message: z.string() }).nullable(),
  })
  .passthrough();

export const expenseViewSchema = z
  .object({
    id: z.string(),
    projectId: z.string(),
    categoryId: z.string(),
    title: z.string(),
    amount: z.number(),
    currency: z.string(),
    date: z.string(),
    status: z.string(),
    supplier: z
      .object({
        id: z.string(),
        name: z.string(),
      })
      .nullable()
      .optional(),
    project: z
      .object({
        id: z.string(),
        name: z.string(),
      })
      .optional(),
    category: z
      .object({
        id: z.string(),
        name: z.string(),
        code: z.string(),
        color: z.string().nullable().optional(),
      })
      .optional(),
  })
  .passthrough();

export const expensesResponseSchema = z.object({
  expenses: z.array(expenseViewSchema),
  summary: z.object({
    total: z.number(),
    approved: z.number(),
    pending: z.number(),
    byCategory: z.array(
      z.object({
        categoryId: z.string(),
        name: z.string(),
        amount: z.number(),
        color: z.string().nullable(),
      })
    ),
  }),
});

export const contractsListResponseSchema = z.object({
  contracts: z.array(
    z
      .object({
        id: z.string(),
        number: z.string().optional(),
        title: z.string(),
        amount: z.number(),
        paidAmount: z.number(),
        status: z.string(),
        currency: z.string().optional(),
        endDate: z.string().optional(),
        supplier: z.object({ id: z.string(), name: z.string() }).optional(),
        project: z.object({ id: z.string(), name: z.string() }).optional(),
        projectId: z.string().optional(),
      })
      .passthrough()
  ),
});

const evmMetricsSchema = z
  .object({
    BAC: z.number(),
    PV: z.number(),
    EV: z.number(),
    AC: z.number(),
    CV: z.number(),
    SV: z.number(),
    CPI: z.number().nullable(),
    SPI: z.number().nullable(),
    EAC: z.number(),
    ETC: z.number(),
    VAC: z.number(),
    TCPI: z.number().nullable(),
    TCPI_EAC: z.number().nullable(),
  })
  .passthrough();

export const portfolioEvmResponseSchema = z
  .object({
    referenceDate: z.string(),
    metrics: evmMetricsSchema,
    projects: z.array(
      z
        .object({
          projectId: z.string(),
          projectName: z.string(),
          source: z.string(),
          metrics: evmMetricsSchema,
          summary: z.record(z.string(), z.unknown()),
        })
        .passthrough()
    ),
    summary: z.record(z.string(), z.unknown()),
  })
  .passthrough();

export const projectsFinanceResponseSchema = z.object({
  projects: z.array(
    z
      .object({
        id: z.string(),
        name: z.string(),
        start: z.string(),
        end: z.string(),
        budgetPlan: z.number().nullable(),
        budgetFact: z.number().nullable(),
      })
      .passthrough()
  ),
});

export const evmHistoryResponseSchema = z.object({
  projectId: z.string(),
  snapshots: z.array(
    z
      .object({
        id: z.string(),
        date: z.string(),
        bac: z.number(),
        pv: z.number(),
        ev: z.number(),
        ac: z.number(),
        cpi: z.number().nullable(),
        spi: z.number().nullable(),
        eac: z.number().nullable(),
        tcpi: z.number().nullable(),
      })
      .passthrough()
  ),
});

export const resourcesTeamResponseSchema = z.object({
  team: z.array(apiTeamMemberSchema),
});

export const resourcesEquipmentResponseSchema = z.object({
  equipment: z.array(
    z
      .object({
        id: z.string(),
        name: z.string(),
        status: z.string(),
        type: z.string().optional(),
        location: z.string().nullable().optional(),
        dailyRate: z.number().nullable().optional(),
        hourlyRate: z.number().nullable().optional(),
        project: z
          .object({
            id: z.string(),
            name: z.string(),
          })
          .nullable()
          .optional(),
      })
      .passthrough()
  ),
});

export const resourcesMaterialsResponseSchema = z.object({
  materials: z.array(
    z
      .object({
        id: z.string(),
        name: z.string(),
        category: z.string(),
        currentStock: z.number(),
        minStock: z.number(),
        unit: z.string(),
      })
      .passthrough()
  ),
});

export const oneCExpenseSyncPreviewSchema = z
  .object({
    connectorId: z.string().optional(),
    previewCount: z.number().optional(),
    totalAmount: z.number().optional(),
  })
  .passthrough();

export const yandexStatusResponseSchema = z.object({
  connected: z.boolean(),
  accountEmail: z.string().nullable().optional(),
  accountLabel: z.string().nullable().optional(),
  tokenExpiresAt: z.string().nullable().optional(),
});

export const yandexTokenResponseSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  expires_in: z.number().optional(),
  token_type: z.string().optional(),
});

export const oauthTokenResponseSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  expires_in: z.number().optional(),
  token_type: z.string().optional(),
  scope: z.string().optional(),
});

export const healthPayloadSchema = z.object({
  status: z.string().optional(),
  checks: z
    .object({
      database: z
        .object({
          status: z.string().optional(),
          message: z.string().optional(),
        })
        .passthrough()
        .optional(),
    })
    .passthrough()
    .optional(),
});

export const billingCheckoutResponseSchema = z.object({
  checkoutUrl: z.string().optional(),
  error: z.string().optional(),
  message: z.string().optional(),
});

export const billingPortalResponseSchema = z.object({
  portalUrl: z.string().optional(),
  error: z.string().optional(),
  message: z.string().optional(),
});

export const aiProviderRegistryEntrySchema = z.object({
  apiKeyMasked: z.string().nullable(),
  baseUrl: z.string(),
  defaultModel: z.string(),
  enabled: z.boolean(),
  hasApiKey: z.boolean(),
  id: z.enum(["openrouter", "zai", "openai", "local"]),
  label: z.string(),
  models: z.array(z.string()),
  priority: z.number(),
  source: z.enum(["database", "default", "environment"]),
});

const aiUsagePeriodSchema = z.object({
  costUsd: z.number(),
  outputTokens: z.number(),
  requestCount: z.number(),
});

const aiUserChatSettingsSchema = z.object({
  features: z.object({
    projectAssistant: z.boolean(),
    taskSuggestions: z.boolean(),
    riskAnalysis: z.boolean(),
    budgetForecast: z.boolean(),
  }),
  selectedModel: z.string(),
  selectedProvider: z.enum(["openrouter", "zai", "openai", "local"]),
  updatedAt: z.string().nullable(),
});

const aiWorkspaceUsageSummarySchema = z.object({
  last24Hours: aiUsagePeriodSchema,
  last7Days: aiUsagePeriodSchema,
  providerBreakdown: z.array(
    z.object({
      costUsd: z.number(),
      provider: z.string(),
      requestCount: z.number(),
    })
  ),
});

export const aiSettingsResponseSchema = z.object({
  aiStatus: z.object({
    gatewayAvailable: z.boolean(),
    gatewayKind: z.enum(["local", "missing", "remote"]),
    isProduction: z.boolean(),
    mode: z.enum(["gateway", "mock", "provider", "unavailable"]),
    providerAvailable: z.boolean(),
    unavailableReason: z.string().nullable(),
  }),
  providers: z.array(aiProviderRegistryEntrySchema).optional(),
  settings: aiUserChatSettingsSchema,
  usage: aiWorkspaceUsageSummarySchema,
});

export const aiStoredConversationSchema = z.object({
  conversationId: z.string(),
  projectId: z.string().nullable(),
  title: z.string(),
  updatedAt: z.string(),
  userId: z.string(),
  totals: z.object({
    inputTokens: z.number(),
    outputTokens: z.number(),
    estimatedCostUsd: z.number(),
  }),
  messages: z.array(
    z.object({
      id: z.string(),
      role: z.enum(["assistant", "system", "user"]),
      content: z.string(),
      createdAt: z.string(),
      model: z.string().nullable().optional(),
      provider: z.enum(["openrouter", "zai", "openai", "local"]).nullable().optional(),
      usage: z
        .object({
          inputTokens: z.number(),
          outputTokens: z.number(),
          estimatedCostUsd: z.number(),
        })
        .nullable()
        .optional(),
    })
  ),
});

export const aiStreamTokenEventSchema = z.object({
  type: z.literal("token"),
  content: z.string(),
});

export const aiStreamDoneEventSchema = z.object({
  type: z.literal("done"),
  provider: z.string().optional(),
  model: z.string().optional(),
  response: z.string().optional(),
  usage: z
    .object({
      inputTokens: z.number(),
      outputTokens: z.number(),
      estimatedCostUsd: z.number(),
    })
    .optional(),
  conversation: aiStoredConversationSchema.optional(),
});

export const aiStreamErrorEventSchema = z.object({
  type: z.literal("error"),
  message: z.string(),
});

export const aiSseEventSchema = z.discriminatedUnion("type", [
  aiStreamTokenEventSchema,
  aiStreamDoneEventSchema,
  aiStreamErrorEventSchema,
]);

export const aiChatGetResponseSchema = z.object({
  conversation: aiStoredConversationSchema.nullable().optional(),
});

export const authRegisterErrorResponseSchema = z.object({
  message: z.string().optional(),
  errors: z
    .array(
      z.object({
        code: z.string(),
        message: z.string(),
        path: z.array(z.union([z.string(), z.number()])),
      })
    )
    .optional(),
});

export const downloadUrlResponseSchema = z.object({
  downloadUrl: z.string().optional(),
});

export const resourceCalendarLoadsResponseSchema = z.object({
  loads: z
    .array(
      z
        .object({
          date: z.string(),
          resourceId: z.string(),
          resourceName: z.string(),
          resourceType: z.enum(["member", "equipment"]),
          allocatedHours: z.number(),
          capacityHours: z.number(),
          overallocated: z.boolean(),
        })
        .passthrough()
    )
    .optional(),
});

export const demoChatResponseSchema = z.object({
  success: z.boolean(),
  response: z.string().optional(),
  error: z.string().optional(),
  code: z.string().optional(),
});

const budgetAlertPayloadSchema = z.object({
  workspaceId: z.string(),
  severity: z.enum(["warning", "breach"]),
  threshold: z.number(),
  totalUsdToday: z.number(),
  dailyLimitUsd: z.number(),
  utilization: z.number(),
  triggeredBy: z.object({
    provider: z.string(),
    model: z.string(),
    costUsd: z.number(),
    agentId: z.string().optional(),
    runId: z.string().optional(),
  }),
  at: z.string(),
});

const budgetWebhookDeliverySchema = z.object({
  url: z.string(),
  format: z.enum(["slack", "telegram", "teams"]),
  status: z.number(),
  ok: z.boolean(),
  attempts: z.number(),
  error: z.string().optional(),
});

const budgetMirrorDeliverySchema = z.object({
  target: z.enum(["sentry", "datadog"]),
  ok: z.boolean(),
  status: z.number(),
  attempts: z.number(),
  error: z.string().optional(),
  workspaceId: z.string(),
  severity: z.enum(["warning", "breach"]),
});

export const opsSnapshotSchema = z
  .object({
    generatedAt: z.string(),
    workspaceId: z.string(),
    status: z
      .object({
        mode: z.enum(["gateway", "provider", "mock", "unavailable"]),
        gatewayKind: z.enum(["local", "remote", "missing"]).optional(),
        gatewayAvailable: z.boolean().optional(),
        providerAvailable: z.boolean().optional(),
        isProduction: z.boolean().optional(),
        unavailableReason: z.string().nullable().optional(),
      })
      .passthrough(),
    providers: z
      .object({
        available: z.array(z.string()),
        models: z.record(z.string(), z.array(z.string())),
      })
      .passthrough(),
    circuitBreakers: z.array(
      z
        .object({
          name: z.string(),
          state: z.enum(["closed", "open", "half-open"]),
          failures: z.number(),
          lastFailureTime: z.number(),
          totalFailures: z.number(),
          totalSuccesses: z.number(),
          totalRejections: z.number(),
        })
        .passthrough()
    ),
    cost: z
      .object({
        workspaceId: z.string(),
        totalUsdToday: z.number(),
        dailyLimitUsd: z.number(),
        utilization: z.number(),
        remainingUsd: z.number(),
        recordCount: z.number(),
        breachedAt: z.string().nullable(),
        recentAlerts: z.array(budgetAlertPayloadSchema).optional(),
        webhook: z
          .object({
            configured: z.boolean(),
            recentDeliveries: z.array(budgetWebhookDeliverySchema),
          })
          .passthrough()
          .optional(),
        mirror: z
          .object({
            configured: z.object({
              sentry: z.boolean(),
              datadog: z.boolean(),
            }),
            recentDeliveries: z.array(budgetMirrorDeliverySchema),
          })
          .passthrough()
          .optional(),
      })
      .passthrough(),
    bus: z
      .object({
        recentPersistErrors: z.array(
          z
            .object({
              at: z.string(),
              error: z.string(),
              type: z.string(),
              source: z.string(),
              runId: z.string().optional(),
              workspaceId: z.string().optional(),
            })
            .passthrough()
        ),
      })
      .passthrough(),
  })
  .passthrough();

export type ValidatedOpsSnapshot = z.infer<typeof opsSnapshotSchema>;

export const evmSnapshotResponseSchema = z
  .object({
    projectId: z.string(),
    snapshot: z.unknown(),
    metrics: z.unknown(),
    source: z.unknown(),
  })
  .passthrough();

export const onboardingTeamMemberResponseSchema = z
  .object({
    id: z.string(),
    name: z.string(),
  })
  .passthrough();

export const onboardingTaskResponseSchema = z
  .object({
    id: z.string(),
    title: z.string(),
  })
  .passthrough();

export const meetingToActionPacketResponseSchema = z.object({
  packetId: z.string(),
  createdAt: z.string(),
  projectId: z.string(),
  projectName: z.string(),
  title: z.string(),
  participants: z.array(z.string()),
  noteStats: z.object({
    characters: z.number(),
    lines: z.number(),
  }),
  runs: z.array(
    z.object({
      purpose: z.enum(["tasks", "risks", "status"]),
      label: z.string(),
      pollPath: z.string(),
      run: aiRunRecordSchema,
    })
  ),
});

export const workReportSignalPacketResponseSchema = workReportSignalPacketPortableSchema.extend({
  runs: z.array(
    z.object({
      purpose: z.enum(["tasks", "risks", "status"]),
      label: z.string(),
      pollPath: z.string(),
      run: aiRunRecordSchema,
    })
  ),
});

export const briefDeliveryLedgerRecordSchema = z.object({
  id: z.string(),
  channel: z.enum(["telegram", "email"]),
  provider: z.string(),
  mode: z.enum(["manual", "scheduled"]),
  scope: z.enum(["governance", "portfolio", "project", "work_report"]),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  locale: z.string(),
  target: z.string().nullable(),
  headline: z.string(),
  idempotencyKey: z.string(),
  scheduledPolicyId: z.string().nullable(),
  status: z.enum(["pending", "preview", "delivered", "failed"]),
  retryPosture: z.enum(["preview_only", "sealed", "retryable"]),
  attemptCount: z.number(),
  dryRun: z.boolean(),
  providerMessageId: z.string().nullable(),
  contentHash: z.string(),
  lastError: z.string().nullable(),
  firstAttemptAt: z.string().nullable(),
  lastAttemptAt: z.string().nullable(),
  deliveredAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const jsonMetadataValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);

export const derivedSyncCheckpointViewSchema = z.object({
  key: z.string(),
  status: z.enum(["idle", "running", "success", "error"]),
  lastStartedAt: z.string().nullable(),
  lastCompletedAt: z.string().nullable(),
  lastSuccessAt: z.string().nullable(),
  lastError: z.string().nullable(),
  lastResultCount: z.number().nullable(),
  metadata: z.record(z.string(), jsonMetadataValueSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const briefDeliveryScopeSchema = z.enum(["portfolio", "project"]);
export const briefLocaleSchema = z.enum(["ru", "en"]);

export const telegramBriefDeliveryResponseSchema = z.object({
  scope: briefDeliveryScopeSchema,
  locale: briefLocaleSchema,
  chatId: z.string().nullable(),
  headline: z.string(),
  delivered: z.boolean(),
  dryRun: z.boolean(),
  messageText: z.string(),
  messageId: z.number().optional(),
  replayed: z.boolean().optional(),
  ledger: briefDeliveryLedgerRecordSchema.nullable().optional(),
});

export const emailBriefDeliveryResponseSchema = z.object({
  scope: briefDeliveryScopeSchema,
  locale: briefLocaleSchema,
  recipient: z.string().nullable(),
  headline: z.string(),
  delivered: z.boolean(),
  dryRun: z.boolean(),
  subject: z.string(),
  previewText: z.string(),
  bodyText: z.string(),
  messageId: z.string().optional(),
  replayed: z.boolean().optional(),
  ledger: briefDeliveryLedgerRecordSchema.nullable().optional(),
});

export const telegramBriefPolicyRecordSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  scope: briefDeliveryScopeSchema,
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  locale: briefLocaleSchema,
  chatId: z.string().nullable(),
  cadence: z.enum(["daily", "weekdays"]),
  timezone: z.string(),
  deliveryHour: z.number(),
  active: z.boolean(),
  createdByUserId: z.string().nullable(),
  updatedByUserId: z.string().nullable(),
  lastAttemptAt: z.string().nullable(),
  lastDeliveredAt: z.string().nullable(),
  lastMessageId: z.number().nullable(),
  lastError: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const telegramBriefPoliciesListResponseSchema = z.object({
  policies: z.array(telegramBriefPolicyRecordSchema),
});

export const exceptionInboxOwnerViewSchema = z.object({
  id: z.string().nullable(),
  mode: z.enum(["assigned", "suggested", "unassigned"]),
  name: z.string(),
  role: z.string().nullable(),
});

export const exceptionInboxLinkViewSchema = z.object({
  href: z.string(),
  label: z.string(),
});

export const exceptionInboxItemSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  layer: z.enum(["escalation", "reconciliation"]),
  title: z.string(),
  summary: z.string().nullable(),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  urgency: z.enum(["critical", "high", "medium", "low"]),
  status: z.enum(["open", "acknowledged", "resolved"]),
  owner: exceptionInboxOwnerViewSchema,
  sourceLabel: z.string(),
  sourceState: z.string(),
  nextAction: z.string(),
  observedAt: z.string(),
  links: z.array(exceptionInboxLinkViewSchema),
});

export const exceptionInboxSummarySchema = z.object({
  total: z.number(),
  open: z.number(),
  acknowledged: z.number(),
  resolved: z.number(),
  critical: z.number(),
  high: z.number(),
  assigned: z.number(),
  unassigned: z.number(),
  escalations: z.number(),
  reconciliation: z.number(),
});

export const exceptionInboxResultSchema = z.object({
  syncedAt: z.string().nullable(),
  summary: exceptionInboxSummarySchema,
  items: z.array(exceptionInboxItemSchema),
  sync: z.object({
    escalations: derivedSyncCheckpointViewSchema.nullable(),
    reconciliation: derivedSyncCheckpointViewSchema.nullable(),
  }),
});

export const evidenceVerificationStatusSchema = z.enum([
  "reported",
  "observed",
  "verified",
]);

export const evidenceMetadataSchema = z.record(z.string(), jsonMetadataValueSchema);

export const evidenceRecordViewSchema = z.object({
  id: z.string(),
  sourceType: z.string(),
  sourceRef: z.string().nullable(),
  entityType: z.string(),
  entityRef: z.string(),
  projectId: z.string().nullable(),
  title: z.string(),
  summary: z.string().nullable(),
  observedAt: z.string(),
  reportedAt: z.string().nullable(),
  confidence: z.number(),
  verificationStatus: evidenceVerificationStatusSchema,
  metadata: evidenceMetadataSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const evidenceSummarySchema = z.object({
  total: z.number(),
  reported: z.number(),
  observed: z.number(),
  verified: z.number(),
  averageConfidence: z.number().nullable(),
  lastObservedAt: z.string().nullable(),
});

export const evidenceListResultSchema = z.object({
  syncedAt: z.string().nullable(),
  summary: evidenceSummarySchema,
  records: z.array(evidenceRecordViewSchema),
  sync: derivedSyncCheckpointViewSchema.nullable(),
});

export const evidenceAnalysisItemSchema = z.object({
  code: z.string(),
  message: z.string(),
});

export const evidenceFusionSourceViewSchema = z.object({
  recordId: z.string(),
  sourceType: z.string(),
  entityType: z.string(),
  entityRef: z.string(),
  title: z.string(),
  confidence: z.number(),
  verificationStatus: evidenceVerificationStatusSchema,
  observedAt: z.string(),
  matchReasons: z.array(z.string()),
});

export const evidenceAnalysisMatchSchema = z.object({
  confidence: z.number(),
  explanation: z.string(),
  id: z.string(),
  reportId: z.string(),
  sourceCount: z.number(),
  verificationStatus: evidenceVerificationStatusSchema,
});

export const evidenceAnalysisResultSchema = z.object({
  record: evidenceRecordViewSchema,
  baseConfidence: z.number(),
  finalConfidence: z.number(),
  confidenceDelta: z.number(),
  verificationStatus: evidenceVerificationStatusSchema,
  justifications: z.array(evidenceAnalysisItemSchema),
  gaps: z.array(evidenceAnalysisItemSchema),
  anomalies: z.array(evidenceAnalysisItemSchema),
  relatedSources: z.array(evidenceFusionSourceViewSchema),
  fusedFact: evidenceAnalysisMatchSchema.nullable(),
});

export const reconciliationCaseFinanceViewSchema = z.object({
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  reportDate: z.string().nullable(),
  variance: z.number().nullable(),
  variancePercent: z.number().nullable(),
  budgetDeltaStatus: z.string().nullable(),
});

export const reconciliationCaseFieldViewSchema = z.object({
  reportCount: z.number(),
  fusedFactCount: z.number(),
  strongestVerificationStatus: z.union([
    evidenceVerificationStatusSchema,
    z.literal("none"),
  ]),
  latestObservedAt: z.string().nullable(),
});

export const reconciliationCaseTelemetryViewSchema = z.object({
  entityRefs: z.array(z.string()),
  equipmentIds: z.array(z.string()),
  geofenceNames: z.array(z.string()),
  latestObservedAt: z.string().nullable(),
});

export const reconciliationCasefileViewSchema = z.object({
  id: z.string(),
  key: z.string(),
  caseType: z.enum(["project_case", "telemetry_gap"]),
  truthStatus: z.enum(["corroborated", "contradictory", "partial"]),
  resolutionStatus: z.enum(["open", "resolved"]),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  financeProjectId: z.string().nullable(),
  title: z.string(),
  explanation: z.string(),
  reasonCodes: z.array(z.string()),
  evidenceRecordIds: z.array(z.string()),
  fusionFactIds: z.array(z.string()),
  telemetryRefs: z.array(z.string()),
  finance: reconciliationCaseFinanceViewSchema.nullable(),
  field: reconciliationCaseFieldViewSchema.nullable(),
  telemetry: reconciliationCaseTelemetryViewSchema.nullable(),
  lastObservedAt: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const reconciliationCasefileSummarySchema = z.object({
  total: z.number(),
  open: z.number(),
  resolved: z.number(),
  corroborated: z.number(),
  contradictory: z.number(),
  partial: z.number(),
  projectCases: z.number(),
  telemetryGaps: z.number(),
});

export const reconciliationCasefileListResultSchema = z.object({
  syncedAt: z.string().nullable(),
  summary: reconciliationCasefileSummarySchema,
  cases: z.array(reconciliationCasefileViewSchema),
  sync: derivedSyncCheckpointViewSchema.nullable(),
});

export const pilotReviewDeliveryPolicyRecordSchema = z.object({
  active: z.boolean(),
  channel: z.literal("email"),
  createdAt: z.string(),
  createdByUserId: z.string().nullable(),
  deliveryHour: z.number(),
  deliveryWeekday: z.number(),
  id: z.string(),
  lastAttemptAt: z.string().nullable(),
  lastDeliveredAt: z.string().nullable(),
  lastError: z.string().nullable(),
  recipient: z.string().nullable(),
  timezone: z.string(),
  updatedAt: z.string(),
  updatedByUserId: z.string().nullable(),
  workspaceId: z.string(),
});

export const pilotReviewDeliveryPolicyExecutionResultSchema = z.object({
  delivered: z.boolean(),
  dryRun: z.boolean(),
  error: z.string().optional(),
  messageId: z.string().optional(),
  policyId: z.string(),
  reason: z.enum(["delivered", "failed", "inactive", "not_due", "previewed"]),
  skipped: z.boolean(),
});

export const pilotReviewDeliveryPolicyExecutionSummarySchema = z.object({
  checkedPolicies: z.number(),
  deliveredPolicies: z.number(),
  duePolicies: z.number(),
  failedPolicies: z.number(),
  previewPolicies: z.number(),
  results: z.array(pilotReviewDeliveryPolicyExecutionResultSchema),
  skippedPolicies: z.number(),
  timestamp: z.string(),
});

export const pilotReviewDeliveryStateSchema = z.object({
  policies: z.array(pilotReviewDeliveryPolicyRecordSchema),
  history: z.array(briefDeliveryLedgerRecordSchema),
});

export const workReportSignalDeliveryHistoryResponseSchema = z.object({
  history: z.array(briefDeliveryLedgerRecordSchema),
});

export const workReportSignalTelegramDeliveryResponseSchema = z.object({
  reportId: z.string(),
  packetId: z.string(),
  locale: z.enum(["ru", "en"]),
  headline: z.string(),
  delivered: z.boolean(),
  dryRun: z.boolean(),
  chatId: z.string().nullable(),
  messageText: z.string(),
  messageId: z.number().optional(),
  replayed: z.boolean().optional(),
  ledger: briefDeliveryLedgerRecordSchema.nullable().optional(),
});

export const workReportSignalEmailDeliveryResponseSchema = z.object({
  reportId: z.string(),
  packetId: z.string(),
  locale: z.enum(["ru", "en"]),
  headline: z.string(),
  delivered: z.boolean(),
  dryRun: z.boolean(),
  recipient: z.string().nullable(),
  subject: z.string(),
  previewText: z.string(),
  bodyText: z.string(),
  messageId: z.string().optional(),
  replayed: z.boolean().optional(),
  ledger: briefDeliveryLedgerRecordSchema.nullable().optional(),
});

const workReportMemberOptionSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string().nullable().optional(),
  initials: z.string().nullable().optional(),
});

const workReportProjectOptionSchema = z.object({
  id: z.string(),
  name: z.string(),
});

const workReportVolumeSchema = z.object({
  description: z.string(),
  value: z.number().optional(),
  unit: z.string().optional(),
  note: z.string().optional(),
});

const workReportAttachmentSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  url: z.string().optional(),
  mimeType: z.string().optional(),
  size: z.number().optional(),
  type: z.string().optional(),
});

export const workReportViewSchema = z.object({
  id: z.string(),
  reportNumber: z.string(),
  projectId: z.string(),
  project: workReportProjectOptionSchema,
  authorId: z.string(),
  author: workReportMemberOptionSchema,
  reviewerId: z.string().nullable(),
  reviewer: workReportMemberOptionSchema.nullable(),
  section: z.string(),
  reportDate: z.string(),
  workDescription: z.string(),
  volumes: z.array(workReportVolumeSchema),
  personnelCount: z.number().nullable(),
  personnelDetails: z.string().nullable(),
  equipment: z.string().nullable(),
  weather: z.string().nullable(),
  issues: z.string().nullable(),
  nextDayPlan: z.string().nullable(),
  attachments: z.array(workReportAttachmentSchema),
  status: z.enum(["submitted", "approved", "rejected"]),
  reviewComment: z.string().nullable(),
  source: z.string(),
  externalReporterTelegramId: z.string().nullable(),
  externalReporterName: z.string().nullable(),
  submittedAt: z.string(),
  reviewedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const createWorkReportResponseSchema = workReportViewSchema;

const pilotFeedbackOwnerViewSchema = z.object({
  id: z.string().nullable(),
  mode: z.enum(["assigned", "unassigned"]),
  name: z.string(),
  role: z.string().nullable(),
});

const pilotFeedbackLinkViewSchema = z.object({
  href: z.string(),
  label: z.string(),
});

export const pilotFeedbackItemViewSchema = z.object({
  id: z.string(),
  targetType: pilotFeedbackTargetTypeSchema,
  targetId: z.string(),
  targetLabel: z.string(),
  sourceLabel: z.string(),
  sourceHref: z.string().nullable(),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  severity: pilotFeedbackSeveritySchema,
  status: pilotFeedbackStatusSchema,
  summary: z.string(),
  details: z.string().nullable(),
  reporterName: z.string().nullable(),
  resolutionNote: z.string().nullable(),
  owner: pilotFeedbackOwnerViewSchema,
  metadata: z.record(z.string(), jsonMetadataValueSchema),
  openedAt: z.string(),
  resolvedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  links: z.array(pilotFeedbackLinkViewSchema),
});

export const pilotFeedbackListResultSchema = z.object({
  items: z.array(pilotFeedbackItemViewSchema),
  summary: z.object({
    total: z.number(),
    open: z.number(),
    inReview: z.number(),
    resolved: z.number(),
    critical: z.number(),
    high: z.number(),
    assigned: z.number(),
    unassigned: z.number(),
    workflowRuns: z.number(),
    exceptionItems: z.number(),
    reconciliationTargets: z.number(),
  }),
});

const escalationOwnerViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string().nullable(),
});

const escalationMetadataSchema = z.object({
  agentId: z.string().optional(),
  packetId: z.string().optional(),
  packetLabel: z.string().optional(),
  proposalId: z.string().optional(),
  proposalItemCount: z.number().optional(),
  proposalType: z.string().optional(),
  purposeLabel: z.string().optional(),
  tracePath: z.string().optional(),
  runId: z.string().optional(),
});

const escalationRecordViewSchema = z.object({
  id: z.string(),
  sourceType: z.string(),
  sourceRef: z.string().nullable(),
  entityType: z.string(),
  entityRef: z.string(),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  title: z.string(),
  summary: z.string().nullable(),
  purpose: z.string().nullable(),
  urgency: z.enum(["critical", "high", "medium", "low"]),
  queueStatus: z.enum(["open", "acknowledged", "resolved"]),
  sourceStatus: z.enum(["queued", "running", "needs_approval", "failed", "resolved"]),
  owner: escalationOwnerViewSchema.nullable(),
  recommendedOwnerRole: z.string().nullable(),
  firstObservedAt: z.string(),
  lastObservedAt: z.string(),
  acknowledgedAt: z.string().nullable(),
  resolvedAt: z.string().nullable(),
  slaTargetAt: z.string(),
  slaState: z.enum(["on_track", "due_soon", "breached", "resolved"]),
  ageHours: z.number(),
  metadata: escalationMetadataSchema,
});

export const escalationListResultSchema = z.object({
  syncedAt: z.string().nullable(),
  summary: z.object({
    total: z.number(),
    open: z.number(),
    acknowledged: z.number(),
    resolved: z.number(),
    critical: z.number(),
    high: z.number(),
    dueSoon: z.number(),
    breached: z.number(),
    unassigned: z.number(),
  }),
  items: z.array(escalationRecordViewSchema),
  sync: derivedSyncCheckpointViewSchema.nullable(),
});

export const videoFactViewSchema = z.object({
  id: z.string(),
  documentId: z.string(),
  reportId: z.string(),
  reportNumber: z.string().nullable(),
  reportStatus: z.string().nullable(),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  section: z.string().nullable(),
  title: z.string(),
  summary: z.string().nullable(),
  url: z.string().nullable(),
  mimeType: z.string().nullable(),
  size: z.number().nullable(),
  observationType: z.enum([
    "progress_visible",
    "blocked_area",
    "idle_equipment",
    "safety_issue",
  ]),
  capturedAt: z.string(),
  reportedAt: z.string().nullable(),
  confidence: z.number(),
  verificationStatus: z.enum(["observed", "verified"]),
  verificationRule: z.string().nullable(),
});

const importIssueSchema = z.object({
  level: z.enum(["error", "warning"]),
  code: z.string(),
  fileName: z.string(),
  message: z.string(),
  sheetName: z.string().optional(),
  row: z.number().optional(),
  column: z.string().optional(),
});

const recognizedImportFileSchema = z.object({
  name: z.string(),
  kind: z.enum([
    "wbs",
    "budget_plan",
    "risk_register",
    "payment_history",
    "worklog_summary",
    "main_contract",
    "unknown",
  ]),
  format: z.enum(["xlsx", "xls", "csv", "tsv", "text", "pdf", "unknown"]),
  mimeType: z.string().nullable().optional(),
  required: z.boolean(),
  recognizedBy: z.array(z.enum(["filename", "columns", "mime", "format", "unknown"])),
  size: z.number(),
  sheetCount: z.number(),
  rowCount: z.number(),
  columns: z.array(z.string()),
});

const previewTableSchema = <T extends z.ZodTypeAny>(rowSchema: T) =>
  z.object({
    totalRows: z.number(),
    columns: z.array(z.string()),
    sample: z.array(rowSchema),
  });

export const projectImportValidationResultSchema = z.object({
  recognizedFiles: z.array(recognizedImportFileSchema),
  errors: z.array(importIssueSchema),
  warnings: z.array(importIssueSchema),
  summary: z.object({
    totalFiles: z.number(),
    recognizedFiles: z.number(),
    unknownFiles: z.number(),
    requiredMissing: z.array(
      z.enum(["wbs", "budget_plan", "risk_register", "payment_history", "worklog_summary", "main_contract", "unknown"])
    ),
  }),
});

export const projectImportPreviewResultSchema = projectImportValidationResultSchema.extend({
  normalized: z.object({
    wbs: previewTableSchema(
      z.object({
        code: z.string().nullable(),
        title: z.string().nullable(),
        durationDays: z.number().nullable(),
        startDate: z.string().nullable(),
        endDate: z.string().nullable(),
      })
    ).optional(),
    budgetPlan: previewTableSchema(
      z.object({
        item: z.string().nullable(),
        amount: z.number().nullable(),
        period: z.string().nullable(),
        currency: z.string().nullable(),
      })
    ).optional(),
    riskRegister: previewTableSchema(
      z.object({
        title: z.string().nullable(),
        probability: z.number().nullable(),
        impact: z.number().nullable(),
        owner: z.string().nullable(),
        status: z.string().nullable(),
      })
    ).optional(),
    paymentHistory: previewTableSchema(
      z.object({
        paymentDate: z.string().nullable(),
        amount: z.number().nullable(),
        counterparty: z.string().nullable(),
        reference: z.string().nullable(),
      })
    ).optional(),
    worklogSummary: previewTableSchema(
      z.object({
        date: z.string().nullable(),
        person: z.string().nullable(),
        hours: z.number().nullable(),
        description: z.string().nullable(),
      })
    ).optional(),
    mainContract: z
      .object({
        fileName: z.string(),
        format: z.enum(["xlsx", "xls", "csv", "tsv", "text", "pdf", "unknown"]),
        size: z.number(),
        placeholder: z.literal(true),
      })
      .optional(),
  }),
});

export const tenantOnboardingRunbookRecordSchema = z.object({
  baselineTenantLabel: z.string(),
  baselineTenantSlug: z.string(),
  blockerCount: z.number(),
  createdAt: z.string(),
  createdByName: z.string().nullable(),
  createdByRole: z.string().nullable(),
  createdByUserId: z.string().nullable(),
  handoffNotes: z.string().nullable(),
  id: z.string(),
  latestDecisionAt: z.string().nullable(),
  latestDecisionLabel: z.string().nullable(),
  latestDecisionSummary: z.string().nullable(),
  latestDecisionType: z.enum(["cutover_approved", "rollback", "warning_waiver"]).nullable(),
  operatorNotes: z.string().nullable(),
  readinessGeneratedAt: z.string(),
  readinessOutcome: z.enum(["blocked", "guarded", "ready", "ready_with_warnings"]),
  readinessOutcomeLabel: z.string(),
  reviewGeneratedAt: z.string(),
  reviewOutcome: z.enum(["blocked", "guarded", "ready", "ready_with_warnings"]),
  reviewOutcomeLabel: z.string(),
  rollbackPlan: z.string().nullable(),
  rolloutScope: z.string(),
  status: tenantOnboardingStatusSchema,
  statusLabel: z.string(),
  summary: z.string(),
  targetCutoverAt: z.string().nullable(),
  targetTenantLabel: z.string().nullable(),
  targetTenantSlug: z.string().nullable(),
  templateVersion: z.string(),
  updatedAt: z.string(),
  updatedByUserId: z.string().nullable(),
  warningCount: z.number(),
  workspaceId: z.string(),
});

const tenantReadinessLinkViewSchema = z.object({
  href: z.string(),
  label: z.string(),
});

export const cutoverDecisionRecordSchema = z.object({
  id: z.string(),
  decisionType: z.enum(["cutover_approved", "rollback", "warning_waiver"]),
  decisionLabel: z.string(),
  summary: z.string(),
  details: z.string().nullable(),
  tenantSlug: z.string(),
  workspaceId: z.string(),
  warningId: z.string().nullable(),
  warningLabel: z.string().nullable(),
  readinessOutcome: z.enum(["blocked", "guarded", "ready", "ready_with_warnings"]),
  readinessOutcomeLabel: z.string(),
  readinessGeneratedAt: z.string(),
  reviewOutcome: z.enum(["blocked", "guarded", "ready", "ready_with_warnings"]),
  reviewOutcomeLabel: z.string(),
  reviewGeneratedAt: z.string(),
  createdAt: z.string(),
  createdByUserId: z.string().nullable(),
  createdByName: z.string().nullable(),
  createdByRole: z.string().nullable(),
});

export const cutoverDecisionRegisterSchema = z.object({
  entries: z.array(cutoverDecisionRecordSchema),
  latestDecision: cutoverDecisionRecordSchema.nullable(),
  summary: z.object({
    approvals: z.number(),
    latestDecisionAt: z.string().nullable(),
    latestRollbackAt: z.string().nullable(),
    latestWaiverAt: z.string().nullable(),
    rollbacks: z.number(),
    total: z.number(),
    waivers: z.number(),
  }),
});

export const tenantOnboardingOverviewSchema = z.object({
  accessProfile: z.object({
    organizationSlug: z.string(),
    role: z.enum(["EXEC", "PM", "OPS", "FINANCE", "MEMBER"]),
    workspaceId: z.enum(["executive", "delivery", "strategy"]),
  }),
  currentReadiness: z.object({
    generatedAt: z.string(),
    outcome: z.enum(["blocked", "guarded", "ready", "ready_with_warnings"]),
    outcomeLabel: z.string(),
    posture: z.object({
      liveMutationAllowed: z.boolean(),
      stage: z.enum(["open", "observe", "delivery", "controlled"]),
      stageLabel: z.string(),
      tenantSlug: z.string().nullable(),
      writeWorkspaces: z.array(z.string()),
    }),
    summary: z.object({
      blockers: z.number(),
      warnings: z.number(),
    }),
    tenant: z.object({
      label: z.string(),
      slug: z.string(),
      source: z.enum(["access_profile", "default", "pilot_control"]),
    }),
  }),
  currentReview: z.object({
    artifact: z.object({
      fileName: z.string(),
      format: z.literal("markdown"),
    }),
    generatedAt: z.string(),
    outcome: z.enum(["blocked", "guarded", "ready", "ready_with_warnings"]),
    outcomeLabel: z.string(),
    summary: z.object({
      blockedSections: z.number(),
      openExceptions: z.number(),
      openFeedback: z.number(),
      warningSections: z.number(),
    }),
  }),
  generatedAt: z.string(),
  latestDecision: cutoverDecisionRecordSchema.nullable(),
  latestRunbook: tenantOnboardingRunbookRecordSchema.nullable(),
  persistenceAvailable: z.boolean(),
  runbooks: z.array(tenantOnboardingRunbookRecordSchema),
  summary: z.object({
    completed: z.number(),
    draft: z.number(),
    prepared: z.number(),
    scheduled: z.number(),
    total: z.number(),
  }),
  template: z.object({
    intro: z.string(),
    items: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
        links: z.array(tenantReadinessLinkViewSchema),
        state: z.enum(["blocked", "ready", "warning"]),
        summary: z.string(),
        value: z.string(),
      })
    ),
    version: z.string(),
  }),
});

const taskDependencyTaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.string(),
  dueDate: z.string(),
});

const taskDependencyEdgeSchema = z.object({
  id: z.string(),
  type: z.string(),
  isBlocking: z.boolean().optional(),
  isBlockedByCurrentTask: z.boolean().optional(),
  task: taskDependencyTaskSchema,
});

export const taskDependenciesResponseSchema = z.object({
  summary: z
    .object({
      dependencyCount: z.number(),
      dependentCount: z.number(),
      blockingDependencyCount: z.number(),
      downstreamImpactCount: z.number(),
      earliestBlockingDueDate: z.string().nullable(),
    })
    .optional(),
  dependencies: z.array(taskDependencyEdgeSchema),
  dependents: z.array(taskDependencyEdgeSchema),
});

export const projectTasksArrayResponseSchema = z.array(apiTaskSchema);

export const yandexDiskInfoResponseSchema = z.object({
  used_space: z.number(),
  total_space: z.number(),
});

export const timeEntryResponseSchema = z.object({
  id: z.string(),
  startTime: z.string(),
  endTime: z.string().nullable().optional(),
  duration: z.number().nullable().optional(),
  taskId: z.string().optional(),
  description: z.string().nullable().optional(),
  billable: z.boolean().optional(),
});

export type ParsedAIChatResponse = z.infer<typeof aiChatResponseSchema>;
export type ParsedAIRunRecord = z.infer<typeof aiRunRecordSchema>;
export type ParsedTelegramBriefDeliveryResponse = z.infer<
  typeof telegramBriefDeliveryResponseSchema
>;
export type ParsedEmailBriefDeliveryResponse = z.infer<typeof emailBriefDeliveryResponseSchema>;
export type ParsedTelegramBriefPolicyRecord = z.infer<typeof telegramBriefPolicyRecordSchema>;
export type ParsedExceptionInboxResult = z.infer<typeof exceptionInboxResultSchema>;
