import { z } from 'zod';

/**
 * Keywords that strict structured-output modes reject or quietly ignore.
 * They are removed here and enforced by Zod once the answer comes back.
 */
const DROPPED_KEYWORDS = new Set([
  // strings
  'minLength',
  'maxLength',
  'pattern',
  'format',
  // numbers
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  // arrays
  'minItems',
  'maxItems',
  'uniqueItems',
  'contains',
  'minContains',
  'maxContains',
  // objects
  'minProperties',
  'maxProperties',
  'propertyNames',
  'patternProperties',
  'unevaluatedProperties',
  'unevaluatedItems',
  // misc
  'default',
  'discriminator',
  '$schema',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalize(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(normalize);
  if (!isRecord(node)) return node;

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    // A literal becomes a one-value enum, which every provider understands.
    if (key === 'const') {
      result.enum = [value];
      continue;
    }
    if (DROPPED_KEYWORDS.has(key)) continue;

    if (key === 'properties' && isRecord(value)) {
      const properties: Record<string, unknown> = {};
      for (const [name, property] of Object.entries(value)) {
        properties[name] = normalize(property);
      }
      result.properties = properties;
      // Strict mode: no extra keys allowed, and every key must be present.
      // (Use `.nullable()` in the Zod schema for fields the model may omit.)
      result.additionalProperties = false;
      result.required = Object.keys(properties);
      continue;
    }

    result[key] = normalize(value);
  }
  return result;
}

/**
 * Converts a Zod schema into the JSON Schema that OpenAI-compatible
 * "structured outputs" expect in strict mode.
 *
 * The result is sent to the model, which is then guaranteed to answer with
 * JSON of that shape. Lengths, ranges and patterns are not sent, because
 * providers disagree on whether they are allowed, but Zod still applies them
 * to the answer afterwards.
 */
export function toStrictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const converted = z.toJSONSchema(schema, {
    io: 'output',
    unrepresentable: 'any',
    reused: 'inline',
  });
  return normalize(converted) as Record<string, unknown>;
}
