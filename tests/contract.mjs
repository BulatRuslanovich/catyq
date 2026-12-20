import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const spec = JSON.parse(
  readFileSync(new URL("../backend/crates/app/openapi.json", import.meta.url)),
);
const ajv = new Ajv({ strict: true });
addFormats(ajv);
const validators = new Map();

// Keep OpenAPI's component pointers intact while compiling only JSON Schemas.
ajv.addKeyword("components");

function validate(schema, body, label) {
  assert.ok(schema, "Missing schema for " + label);
  if (!validators.has(schema)) {
    validators.set(
      schema,
      ajv.compile({ ...schema, components: spec.components }),
    );
  }
  const check = validators.get(schema);
  assert.ok(check(body), label + ": " + ajv.errorsText(check.errors));
}

function operation(method, url) {
  const segments = url.split("?")[0].split("/");
  const template = Object.keys(spec.paths).find((path) => {
    const parts = path.slice(1).split("/");
    return (
      parts.length === segments.length &&
      parts.every((part, i) => part.startsWith("{") || part === segments[i])
    );
  });
  const result = spec.paths[template]?.[method.toLowerCase()];
  assert.ok(result, "Missing operation " + method + " " + url);
  return result;
}

export function checkResponse(method, path, status, value) {
  if (status >= 400)
    assert.equal(value.code, status, "Unexpected API error code");
  const response = operation(method, path).responses[status];
  const component = response?.$ref?.split("/").at(-1);
  const target = component ? spec.components.responses[component] : response;
  validate(
    target?.content?.["application/json"]?.schema,
    value,
    method + " " + path + " " + status,
  );
}

export function checkRequest(method, path, body) {
  validate(
    operation(method, path).requestBody?.content?.["application/json"]?.schema,
    body,
    method + " " + path + " request",
  );
}

export function checkExchange(method, path, body, status, value) {
  if (
    !/^(dashboard|transactions|setup|imports|requests|reconcile|budget|undo|history\/balances)([/?]|$)|^plans\/[^/]+\/(close|reopen)/.test(
      path,
    )
  )
    return;
  if (status < 400 && body && !Buffer.isBuffer(body))
    checkRequest(method, path, body);
  checkResponse(method, path, status, value);
}
