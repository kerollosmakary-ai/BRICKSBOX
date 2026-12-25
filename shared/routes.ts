import { z } from 'zod';
import { generateAudioRequestSchema, audioGenerations } from './schema';

export const errorSchemas = {
  validation: z.object({
    message: z.string(),
    field: z.string().optional(),
  }),
  internal: z.object({
    message: z.string(),
  }),
};

export const api = {
  audio: {
    generate: {
      method: 'POST' as const,
      path: '/api/audio/generate' as const,
      input: generateAudioRequestSchema,
      responses: {
        201: z.custom<typeof audioGenerations.$inferSelect>(),
        400: errorSchemas.validation,
        500: errorSchemas.internal,
      },
    },
    generateStream: {
      method: 'POST' as const,
      path: '/api/audio/generate-stream' as const,
      input: generateAudioRequestSchema,
    },
    preview: {
      method: 'POST' as const,
      path: '/api/audio/preview' as const,
      input: z.object({ voiceName: z.string() }),
    },
    list: {
      method: 'GET' as const,
      path: '/api/audio/history' as const,
      responses: {
        200: z.array(z.custom<typeof audioGenerations.$inferSelect>()),
      },
    },
    uploadVoice: {
      method: 'POST' as const,
      path: '/api/audio/upload-voice' as const,
      responses: {
        200: z.object({ speakerWavId: z.string() }),
        400: errorSchemas.validation,
        500: errorSchemas.internal,
      },
    },
    delete: {
      method: 'DELETE' as const,
      path: '/api/audio/:id' as const,
      responses: {
        200: z.custom<typeof audioGenerations.$inferSelect>(),
        404: errorSchemas.internal,
        500: errorSchemas.internal,
      },
    },
    deleteSelected: {
      method: 'DELETE' as const,
      path: '/api/audio/bulk' as const,
      input: z.object({ ids: z.array(z.number()) }),
      responses: {
        200: z.object({ deleted: z.number() }),
        400: errorSchemas.validation,
        500: errorSchemas.internal,
      },
    },
    deleteAll: {
      method: 'DELETE' as const,
      path: '/api/audio' as const,
      responses: {
        200: z.object({ deleted: z.number() }),
        500: errorSchemas.internal,
      },
    },
    download: {
      method: 'GET' as const,
      path: '/api/audio/:id/download' as const,
    },
  },
};

export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}
