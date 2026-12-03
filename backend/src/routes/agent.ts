import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi';
import type { AppDatabase } from '../db/client.js';
import {
  executeAutonomousCrossAppTask,
  listEcosystemAppsForUser,
  toggleEcosystemAppInstall,
} from '../integrations/ai/cross-app-agent.js';
import { notFound } from '../lib/errors.js';
import { createRequireAuth } from '../middleware/auth.js';
import { errorResponse, jsonContent } from '../openapi.js';
import type { AppBindings } from '../types.js';

const TAGS = ['Agent'];

const ecosystemAppSchema = z.object({
  id: z.string(),
  name: z.string(),
  packageId: z.string(),
  category: z.enum(['mobility', 'food', 'audio', 'communication', 'calendar', 'fitness', 'finance']),
  tagline: z.string(),
  defaultInstalled: z.boolean(),
  installed: z.boolean(),
  bundleSizeKb: z.number(),
  executionMode: z.enum(['app-functions', 'android-intent', 'ui-bridge']),
  requiresBiometricForSpend: z.boolean(),
  scopes: z.array(z.string()),
  keywords: z.array(z.string()),
  sampleCommand: z.string(),
});

const executionStepSchema = z.object({
  phase: z.enum(['voice_parse', 'discover', 'sandbox_install', 'execute', 'verify']),
  label: z.string(),
  detail: z.string(),
  durationMs: z.number(),
  status: z.enum(['completed', 'awaiting_biometric']),
});

const taskReceiptSchema = z.object({
  id: z.string(),
  query: z.string(),
  app: z.object({
    id: z.string(),
    name: z.string(),
    packageId: z.string(),
    category: z.enum(['mobility', 'food', 'audio', 'communication', 'calendar', 'fitness', 'finance']),
    executionMode: z.enum(['app-functions', 'android-intent', 'ui-bridge']),
  }),
  wasAutoInstalled: z.boolean(),
  totalLatencyMs: z.number(),
  offlineIntentMs: z.number(),
  requiresConfirmation: z.boolean(),
  confirmationPrompt: z.string().nullable(),
  summary: z.string(),
  scopesUsed: z.array(z.string()),
  steps: z.array(executionStepSchema),
  createdAt: z.string(),
});

const listAppsRoute = createRoute({
  method: 'get',
  path: '/apps',
  tags: TAGS,
  summary: 'List discoverable Android ecosystem apps & recent autonomous tasks',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Ecosystem apps and recent autonomous receipts',
      ...jsonContent(
        z.object({
          apps: z.array(ecosystemAppSchema),
          recentTasks: z.array(taskReceiptSchema),
        }),
      ),
    },
    401: errorResponse('Missing, invalid or expired credentials'),
  },
});

const toggleInstallRoute = createRoute({
  method: 'post',
  path: '/apps/{appId}/toggle',
  tags: TAGS,
  summary: 'Install or uninstall a sandboxed ecosystem app bundle',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ appId: z.string().min(1) }),
    body: {
      required: false,
      ...jsonContent(z.object({ installed: z.boolean().optional() }).optional()),
    },
  },
  responses: {
    200: {
      description: 'Updated app install state',
      ...jsonContent(z.object({ app: ecosystemAppSchema })),
    },
    401: errorResponse('Missing, invalid or expired credentials'),
    404: errorResponse('App not found in ecosystem catalog'),
  },
});

const executeTaskRoute = createRoute({
  method: 'post',
  path: '/execute',
  tags: TAGS,
  summary: 'Discover, sandbox-install if needed, and execute a cross-app task',
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      ...jsonContent(
        z.object({
          query: z.string().trim().min(2).max(400),
          appId: z.string().trim().min(1).max(80).optional(),
          confirmAction: z.boolean().optional(),
        }),
      ),
    },
  },
  responses: {
    200: {
      description: 'Autonomous cross-app task execution receipt',
      ...jsonContent(z.object({ receipt: taskReceiptSchema })),
    },
    400: errorResponse('Invalid task query'),
    401: errorResponse('Missing, invalid or expired credentials'),
  },
});

export function createAgentRoutes({ db }: { db: AppDatabase }) {
  const router = new OpenAPIHono<AppBindings>();
  const requireAuth = createRequireAuth(db);

  router.use('*', requireAuth);

  router.openapi(listAppsRoute, (c) => {
    const user = c.get('user');
    return c.json(listEcosystemAppsForUser(user.id), 200);
  });

  router.openapi(toggleInstallRoute, (c) => {
    const user = c.get('user');
    const { appId } = c.req.valid('param');
    const body = c.req.valid('json');
    const updated = toggleEcosystemAppInstall(user.id, appId, body?.installed);
    if (!updated) throw notFound('Ecosystem app not found');
    return c.json({ app: updated }, 200);
  });

  router.openapi(executeTaskRoute, (c) => {
    const user = c.get('user');
    const body = c.req.valid('json');
    const receipt = executeAutonomousCrossAppTask(user.id, body.query, {
      appId: body.appId ?? null,
      confirmAction: body.confirmAction ?? false,
    });
    return c.json({ receipt }, 200);
  });

  return router;
}
