const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// Deliberately supports only the keywords used by the bundled contract.
// Unknown keywords fail closed, so a future schema change cannot be ignored.
const keywords = new Set(['$schema', '$id', 'title', 'description', 'type', 'const', 'enum', 'required', 'properties', 'additionalProperties', 'items', 'minLength', 'minItems', 'pattern', 'minimum', 'allOf', 'if', 'then']);
export function validateSchema(value, rule, location = '$') {
  const errors = [];
  for (const key of Object.keys(rule)) if (!keywords.has(key)) throw new Error(`Unsupported schema keyword: ${key}`);
  if (rule.type) {
    const types = Array.isArray(rule.type) ? rule.type : [rule.type];
    const matches = types.some(type => type === 'null' ? value === null : type === 'object' ? object(value) : type === 'array' ? Array.isArray(value) : type === 'integer' ? Number.isInteger(value) : typeof value === type);
    if (!matches) return [`${location}: expected ${rule.type}`];
  }
  if ('const' in rule && JSON.stringify(value) !== JSON.stringify(rule.const)) errors.push(`${location}: incorrect constant`);
  if (rule.enum && !rule.enum.some(item => JSON.stringify(value) === JSON.stringify(item))) errors.push(`${location}: unsupported value`);
  if (typeof value === 'string' && rule.minLength !== undefined && [...value].length < rule.minLength) errors.push(`${location}: empty value`);
  if (typeof value === 'string' && rule.pattern !== undefined && !new RegExp(rule.pattern).test(value)) errors.push(`${location}: invalid format`);
  if (Array.isArray(value) && rule.minItems !== undefined && value.length < rule.minItems) errors.push(`${location}: insufficient items`);
  if (typeof value === 'number' && rule.minimum !== undefined && value < rule.minimum) errors.push(`${location}: below minimum`);
  if (object(value)) {
    for (const key of rule.required || []) if (!Object.hasOwn(value, key)) errors.push(`${location}.${key}: required`);
    for (const [key, child] of Object.entries(rule.properties || {})) if (Object.hasOwn(value, key)) errors.push(...validateSchema(value[key], child, `${location}.${key}`));
    for (const key of Object.keys(value)) if (!Object.hasOwn(rule.properties || {}, key)) {
      if (rule.additionalProperties === false) errors.push(`${location}.${key}: unknown field`);
      else if (object(rule.additionalProperties)) errors.push(...validateSchema(value[key], rule.additionalProperties, `${location}.${key}`));
    }
  }
  if (Array.isArray(value) && rule.items) value.forEach((item, index) => errors.push(...validateSchema(item, rule.items, `${location}[${index}]`)));
  for (const child of rule.allOf || []) errors.push(...validateSchema(value, child, location));
  if (rule.if && validateSchema(value, rule.if, location).length === 0 && rule.then) errors.push(...validateSchema(value, rule.then, location));
  return errors;
}
