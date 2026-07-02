import { z } from "zod";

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

export const aiRunRecordSchema = z
  .object({
    id: z.string(),
    status: z.string(),
    prompt: z.string().optional(),
    createdAt: z.string().optional(),
    updatedAt: z.string().optional(),
    errorMessage: z.string().nullable().optional(),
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

export const pilotReviewDeliveryStateSchema = z.object({
  policies: z.array(z.record(z.string(), z.unknown())).optional(),
  history: z.array(z.record(z.string(), z.unknown())).optional(),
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
  projects: z.array(z.record(z.string(), z.unknown())),
});

export const analyticsRecommendationsResponseSchema = z.object({
  recommendations: z.array(
    z
      .object({
        type: z.string(),
        priority: z.string(),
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
        performanceScore: z.number(),
        metrics: z.record(z.string(), z.unknown()),
        time: z.record(z.string(), z.unknown()),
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
    status: z.string(),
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

export const aiSettingsResponseSchema = z.object({
  providers: z.array(aiProviderRegistryEntrySchema).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  usage: z.record(z.string(), z.unknown()).optional(),
});

export const aiChatGetResponseSchema = z.object({
  conversation: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const authRegisterErrorResponseSchema = apiErrorPayloadSchema;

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

export const demoChatResponseSchema = z
  .object({
    success: z.boolean().optional(),
    response: z.string().optional(),
    error: z.string().optional(),
  })
  .passthrough();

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
          provider: z.string(),
          state: z.enum(["closed", "open", "half-open"]),
          failures: z.number().optional(),
          cooldownUntil: z.string().nullable().optional(),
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
        recentAlerts: z.array(z.record(z.string(), z.unknown())).optional(),
        webhook: z
          .object({
            configured: z.boolean(),
            recentDeliveries: z.array(z.record(z.string(), z.unknown())),
          })
          .passthrough()
          .optional(),
        mirror: z
          .object({
            configured: z.object({
              sentry: z.boolean(),
              datadog: z.boolean(),
            }),
            recentDeliveries: z.array(z.record(z.string(), z.unknown())),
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

export type ParsedAIChatResponse = z.infer<typeof aiChatResponseSchema>;
export type ParsedAIRunRecord = z.infer<typeof aiRunRecordSchema>;
