/**
 * A small JSON-Schema subset checker for tool inputs. It understands exactly what
 * our schemas use: object / string / number / integer / boolean / array, enum,
 * minimum / maximum, maxLength, minItems / maxItems, required, additionalProperties: false.
 * Errors are bilingual (French first, then English) so any agent and any person can read them.
 */

export type JsonSchema = {
  type?: 'object' | 'string' | 'number' | 'integer' | 'boolean' | 'array';
  description?: string;
  enum?: readonly (string | number)[];
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  items?: JsonSchema;
  properties?: Record<string, JsonSchema>;
  required?: readonly string[];
  additionalProperties?: boolean;
  default?: unknown;
};

/** Error a tool returns to the agent: `message` is "French. / English." */
export class ToolError extends Error {
  readonly code: string;
  constructor(fr: string, en: string, code = 'invalid_input') {
    super(`${fr} / ${en}`);
    this.name = 'ToolError';
    this.code = code;
  }
}

const typeName = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

function check(value: unknown, schema: JsonSchema, path: string, errors: [string, string][]): void {
  const at = path || 'entrée';
  const atEn = path || 'input';
  switch (schema.type) {
    case 'object': {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        errors.push([`${at} doit être un objet (reçu : ${typeName(value)})`, `${atEn} must be an object (got ${typeName(value)})`]);
        return;
      }
      const obj = value as Record<string, unknown>;
      const props = schema.properties ?? {};
      for (const key of schema.required ?? []) {
        if (obj[key] === undefined) errors.push([`« ${key} » est obligatoire`, `"${key}" is required`]);
      }
      for (const [key, v] of Object.entries(obj)) {
        const sub = props[key];
        if (!sub) {
          if (schema.additionalProperties === false) {
            const known = Object.keys(props).join(', ') || '(aucun)';
            errors.push([`paramètre inconnu « ${key} » (connus : ${known})`, `unknown parameter "${key}" (known: ${known})`]);
          }
          continue;
        }
        if (v === undefined) continue;
        check(v, sub, path ? `${path}.${key}` : key, errors);
      }
      return;
    }
    case 'string':
      if (typeof value !== 'string') {
        errors.push([`${at} doit être un texte (reçu : ${typeName(value)})`, `${atEn} must be a string (got ${typeName(value)})`]);
        return;
      }
      if (schema.maxLength !== undefined && value.length > schema.maxLength)
        errors.push([`${at} : ${schema.maxLength} caractères maximum (reçu : ${value.length})`, `${atEn}: at most ${schema.maxLength} characters (got ${value.length})`]);
      break;
    case 'number':
    case 'integer':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        errors.push([`${at} doit être un nombre (reçu : ${typeName(value)})`, `${atEn} must be a number (got ${typeName(value)})`]);
        return;
      }
      if (schema.type === 'integer' && !Number.isInteger(value)) errors.push([`${at} doit être un entier`, `${atEn} must be an integer`]);
      if (schema.minimum !== undefined && value < schema.minimum)
        errors.push([`${at} doit être ≥ ${schema.minimum} (reçu : ${value})`, `${atEn} must be >= ${schema.minimum} (got ${value})`]);
      if (schema.maximum !== undefined && value > schema.maximum)
        errors.push([`${at} doit être ≤ ${schema.maximum} (reçu : ${value})`, `${atEn} must be <= ${schema.maximum} (got ${value})`]);
      break;
    case 'boolean':
      if (typeof value !== 'boolean') errors.push([`${at} doit être true ou false`, `${atEn} must be true or false`]);
      return;
    case 'array': {
      if (!Array.isArray(value)) {
        errors.push([`${at} doit être une liste (reçu : ${typeName(value)})`, `${atEn} must be an array (got ${typeName(value)})`]);
        return;
      }
      if (schema.minItems !== undefined && value.length < schema.minItems)
        errors.push([`${at} : au moins ${schema.minItems} élément(s)`, `${atEn}: at least ${schema.minItems} item(s)`]);
      if (schema.maxItems !== undefined && value.length > schema.maxItems)
        errors.push([`${at} : au plus ${schema.maxItems} éléments`, `${atEn}: at most ${schema.maxItems} items`]);
      if (schema.items) value.forEach((v, i) => check(v, schema.items!, `${path || 'liste'}[${i}]`, errors));
      return;
    }
  }
  if (schema.enum && !schema.enum.includes(value as string | number)) {
    const list = schema.enum.join(', ');
    errors.push([`${at} : valeur « ${String(value)} » inconnue (possibles : ${list})`, `${atEn}: unknown value "${String(value)}" (allowed: ${list})`]);
  }
}

/** Throw a ToolError listing every problem, or return the input typed as T. */
export function validate<T>(input: unknown, schema: JsonSchema): T {
  const value = input === undefined || input === null ? {} : input;
  const errors: [string, string][] = [];
  check(value, schema, '', errors);
  if (errors.length) {
    throw new ToolError(errors.map((e) => e[0]).join(' ; '), errors.map((e) => e[1]).join('; '));
  }
  return value as T;
}
