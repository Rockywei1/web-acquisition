import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

const IGNORED_PROPS = new Set(["then", "toJSON", "valueOf", "toString", "inspect"]);

export function createTrackedEnv(seed = {}) {
  const seen = new Set();
  const accessed = [];
  const missing = new Set();
  const proxyCache = new WeakMap();

  function record(op, propPath, present, value) {
    const valueType = value === null ? "null" : typeof value;
    const key = `${op}:${propPath}`;
    if (!seen.has(key)) {
      seen.add(key);
      accessed.push({ op, path: propPath, present, type: valueType });
    }
    if (!present) {
      missing.add(propPath);
    }
  }

  function wrap(target, prefix) {
    if (target === null || (typeof target !== "object" && typeof target !== "function")) {
      return target;
    }
    if (proxyCache.has(target)) {
      return proxyCache.get(target);
    }
    const proxy = new Proxy(target, {
      get(obj, prop, receiver) {
        if (typeof prop === "symbol") {
          return Reflect.get(obj, prop, receiver);
        }
        if (prop === "then" && !(prop in obj)) {
          return undefined;
        }
        const fullPath = prefix ? `${prefix}.${prop}` : prop;
        const present = prop in obj;
        const val = Reflect.get(obj, prop, receiver);
        if (!IGNORED_PROPS.has(prop)) {
          record("get", fullPath, present, val);
        }
        if (!present) {
          return undefined;
        }
        return wrap(val, fullPath);
      },
      set(obj, prop, value, receiver) {
        if (typeof prop !== "symbol") {
          const fullPath = prefix ? `${prefix}.${prop}` : prop;
          record("set", fullPath, true, value);
        }
        return Reflect.set(obj, prop, value, receiver);
      },
      has(obj, prop) {
        const present = Reflect.has(obj, prop);
        if (typeof prop !== "symbol" && !IGNORED_PROPS.has(prop)) {
          const fullPath = prefix ? `${prefix}.${prop}` : prop;
          record("has", fullPath, present, obj[prop]);
        }
        return present;
      },
      apply(fn, thisArg, argList) {
        record("apply", prefix, true, fn);
        return Reflect.apply(fn, thisArg, argList);
      },
      construct(fn, argList, newTarget) {
        record("construct", prefix, true, fn);
        return Reflect.construct(fn, argList, newTarget);
      }
    });
    proxyCache.set(target, proxy);
    return proxy;
  }

  const baseNavigator = {
    userAgent: seed.userAgent ?? "Mozilla/5.0",
    language: seed.locale ?? "en-US",
    languages: [seed.locale ?? "en-US"],
    ...(seed.navigator ?? {})
  };
  const baseLocation = {
    href: seed.origin ?? "https://example.com/",
    origin: seed.origin ?? "https://example.com",
    protocol: "https:",
    host: new URL(seed.origin ?? "https://example.com").host,
    hostname: new URL(seed.origin ?? "https://example.com").hostname,
    pathname: "/",
    search: "",
    hash: "",
    ...(seed.location ?? {})
  };
  const baseDocument = {
    cookie: seed.cookie ?? "",
    referrer: seed.referrer ?? "",
    ...(seed.document ?? {})
  };
  const baseWindow = {
    navigator: baseNavigator,
    location: baseLocation,
    document: baseDocument,
    crypto: globalThis.crypto ?? crypto.webcrypto,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    atob: globalThis.atob,
    btoa: globalThis.btoa,
    setTimeout,
    clearTimeout,
    Math,
    Date,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Uint8Array,
    ArrayBuffer,
    DataView,
    ...(seed.window ?? {})
  };

  const trackedWindow = wrap(baseWindow, "window");
  baseWindow.window = trackedWindow;
  baseWindow.self = trackedWindow;
  baseWindow.globalThis = trackedWindow;

  const sandbox = {
    window: trackedWindow,
    self: trackedWindow,
    globalThis: trackedWindow,
    navigator: wrap(baseNavigator, "navigator"),
    location: wrap(baseLocation, "location"),
    document: wrap(baseDocument, "document"),
    crypto: wrap(baseWindow.crypto, "crypto"),
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    atob: globalThis.atob,
    btoa: globalThis.btoa,
    console
  };

  return {
    sandbox,
    getAccessReport() {
      return {
        missing: Array.from(missing),
        accessed
      };
    }
  };
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  const [, , bundlePath, seedJsonPath] = process.argv;
  if (!bundlePath) {
    process.stderr.write("Usage: node env_proxy_tracer.mjs <bundle.js> [seed.json]\n");
    process.exit(1);
  }
  const seed = seedJsonPath ? JSON.parse(fs.readFileSync(path.resolve(seedJsonPath), "utf8")) : {};
  const code = fs.readFileSync(path.resolve(bundlePath), "utf8");
  const { sandbox, getAccessReport } = createTrackedEnv(seed);
  let runtimeError = null;
  try {
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox, { timeout: 5000 });
  } catch (err) {
    runtimeError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  }
  process.stdout.write(`${JSON.stringify({ ...getAccessReport(), runtimeError }, null, 2)}\n`);
}
