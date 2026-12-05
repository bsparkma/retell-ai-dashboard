"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/core.cjs
var require_core = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/core.cjs"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.globalConfig = exports2.$ZodEncodeError = exports2.$ZodAsyncError = exports2.$brand = exports2.NEVER = void 0;
    exports2.$constructor = $constructor;
    exports2.config = config;
    exports2.NEVER = Object.freeze({
      status: "aborted"
    });
    function $constructor(name, initializer, params) {
      function init(inst, def) {
        var _a;
        Object.defineProperty(inst, "_zod", {
          value: inst._zod ?? {},
          enumerable: false
        });
        (_a = inst._zod).traits ?? (_a.traits = /* @__PURE__ */ new Set());
        inst._zod.traits.add(name);
        initializer(inst, def);
        for (const k in _.prototype) {
          if (!(k in inst))
            Object.defineProperty(inst, k, { value: _.prototype[k].bind(inst) });
        }
        inst._zod.constr = _;
        inst._zod.def = def;
      }
      const Parent = params?.Parent ?? Object;
      class Definition extends Parent {
      }
      Object.defineProperty(Definition, "name", { value: name });
      function _(def) {
        var _a;
        const inst = params?.Parent ? new Definition() : this;
        init(inst, def);
        (_a = inst._zod).deferred ?? (_a.deferred = []);
        for (const fn of inst._zod.deferred) {
          fn();
        }
        return inst;
      }
      Object.defineProperty(_, "init", { value: init });
      Object.defineProperty(_, Symbol.hasInstance, {
        value: (inst) => {
          if (params?.Parent && inst instanceof params.Parent)
            return true;
          return inst?._zod?.traits?.has(name);
        }
      });
      Object.defineProperty(_, "name", { value: name });
      return _;
    }
    exports2.$brand = Symbol("zod_brand");
    var $ZodAsyncError = class extends Error {
      constructor() {
        super(`Encountered Promise during synchronous parse. Use .parseAsync() instead.`);
      }
    };
    exports2.$ZodAsyncError = $ZodAsyncError;
    var $ZodEncodeError = class extends Error {
      constructor(name) {
        super(`Encountered unidirectional transform during encode: ${name}`);
        this.name = "ZodEncodeError";
      }
    };
    exports2.$ZodEncodeError = $ZodEncodeError;
    exports2.globalConfig = {};
    function config(newConfig) {
      if (newConfig)
        Object.assign(exports2.globalConfig, newConfig);
      return exports2.globalConfig;
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/util.cjs
var require_util = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/util.cjs"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.Class = exports2.BIGINT_FORMAT_RANGES = exports2.NUMBER_FORMAT_RANGES = exports2.primitiveTypes = exports2.propertyKeyTypes = exports2.getParsedType = exports2.allowsEval = exports2.captureStackTrace = void 0;
    exports2.assertEqual = assertEqual;
    exports2.assertNotEqual = assertNotEqual;
    exports2.assertIs = assertIs;
    exports2.assertNever = assertNever;
    exports2.assert = assert;
    exports2.getEnumValues = getEnumValues;
    exports2.joinValues = joinValues;
    exports2.jsonStringifyReplacer = jsonStringifyReplacer;
    exports2.cached = cached;
    exports2.nullish = nullish;
    exports2.cleanRegex = cleanRegex;
    exports2.floatSafeRemainder = floatSafeRemainder;
    exports2.defineLazy = defineLazy;
    exports2.objectClone = objectClone;
    exports2.assignProp = assignProp;
    exports2.mergeDefs = mergeDefs;
    exports2.cloneDef = cloneDef;
    exports2.getElementAtPath = getElementAtPath;
    exports2.promiseAllObject = promiseAllObject;
    exports2.randomString = randomString;
    exports2.esc = esc3;
    exports2.isObject = isObject;
    exports2.isPlainObject = isPlainObject;
    exports2.shallowClone = shallowClone;
    exports2.numKeys = numKeys;
    exports2.escapeRegex = escapeRegex;
    exports2.clone = clone;
    exports2.normalizeParams = normalizeParams;
    exports2.createTransparentProxy = createTransparentProxy;
    exports2.stringifyPrimitive = stringifyPrimitive;
    exports2.optionalKeys = optionalKeys;
    exports2.pick = pick;
    exports2.omit = omit;
    exports2.extend = extend;
    exports2.safeExtend = safeExtend;
    exports2.merge = merge;
    exports2.partial = partial;
    exports2.required = required;
    exports2.aborted = aborted;
    exports2.prefixIssues = prefixIssues;
    exports2.unwrapMessage = unwrapMessage;
    exports2.finalizeIssue = finalizeIssue;
    exports2.getSizableOrigin = getSizableOrigin;
    exports2.getLengthableOrigin = getLengthableOrigin;
    exports2.issue = issue;
    exports2.cleanEnum = cleanEnum;
    exports2.base64ToUint8Array = base64ToUint8Array;
    exports2.uint8ArrayToBase64 = uint8ArrayToBase64;
    exports2.base64urlToUint8Array = base64urlToUint8Array;
    exports2.uint8ArrayToBase64url = uint8ArrayToBase64url;
    exports2.hexToUint8Array = hexToUint8Array;
    exports2.uint8ArrayToHex = uint8ArrayToHex;
    function assertEqual(val) {
      return val;
    }
    function assertNotEqual(val) {
      return val;
    }
    function assertIs(_arg) {
    }
    function assertNever(_x) {
      throw new Error();
    }
    function assert(_) {
    }
    function getEnumValues(entries) {
      const numericValues = Object.values(entries).filter((v) => typeof v === "number");
      const values = Object.entries(entries).filter(([k, _]) => numericValues.indexOf(+k) === -1).map(([_, v]) => v);
      return values;
    }
    function joinValues(array, separator = "|") {
      return array.map((val) => stringifyPrimitive(val)).join(separator);
    }
    function jsonStringifyReplacer(_, value) {
      if (typeof value === "bigint")
        return value.toString();
      return value;
    }
    function cached(getter) {
      const set = false;
      return {
        get value() {
          if (!set) {
            const value = getter();
            Object.defineProperty(this, "value", { value });
            return value;
          }
          throw new Error("cached value already set");
        }
      };
    }
    function nullish(input) {
      return input === null || input === void 0;
    }
    function cleanRegex(source) {
      const start = source.startsWith("^") ? 1 : 0;
      const end = source.endsWith("$") ? source.length - 1 : source.length;
      return source.slice(start, end);
    }
    function floatSafeRemainder(val, step) {
      const valDecCount = (val.toString().split(".")[1] || "").length;
      const stepString = step.toString();
      let stepDecCount = (stepString.split(".")[1] || "").length;
      if (stepDecCount === 0 && /\d?e-\d?/.test(stepString)) {
        const match = stepString.match(/\d?e-(\d?)/);
        if (match?.[1]) {
          stepDecCount = Number.parseInt(match[1]);
        }
      }
      const decCount = valDecCount > stepDecCount ? valDecCount : stepDecCount;
      const valInt = Number.parseInt(val.toFixed(decCount).replace(".", ""));
      const stepInt = Number.parseInt(step.toFixed(decCount).replace(".", ""));
      return valInt % stepInt / 10 ** decCount;
    }
    var EVALUATING = Symbol("evaluating");
    function defineLazy(object, key, getter) {
      let value = void 0;
      Object.defineProperty(object, key, {
        get() {
          if (value === EVALUATING) {
            return void 0;
          }
          if (value === void 0) {
            value = EVALUATING;
            value = getter();
          }
          return value;
        },
        set(v) {
          Object.defineProperty(object, key, {
            value: v
            // configurable: true,
          });
        },
        configurable: true
      });
    }
    function objectClone(obj) {
      return Object.create(Object.getPrototypeOf(obj), Object.getOwnPropertyDescriptors(obj));
    }
    function assignProp(target, prop, value) {
      Object.defineProperty(target, prop, {
        value,
        writable: true,
        enumerable: true,
        configurable: true
      });
    }
    function mergeDefs(...defs) {
      const mergedDescriptors = {};
      for (const def of defs) {
        const descriptors = Object.getOwnPropertyDescriptors(def);
        Object.assign(mergedDescriptors, descriptors);
      }
      return Object.defineProperties({}, mergedDescriptors);
    }
    function cloneDef(schema) {
      return mergeDefs(schema._zod.def);
    }
    function getElementAtPath(obj, path) {
      if (!path)
        return obj;
      return path.reduce((acc, key) => acc?.[key], obj);
    }
    function promiseAllObject(promisesObj) {
      const keys = Object.keys(promisesObj);
      const promises = keys.map((key) => promisesObj[key]);
      return Promise.all(promises).then((results) => {
        const resolvedObj = {};
        for (let i = 0; i < keys.length; i++) {
          resolvedObj[keys[i]] = results[i];
        }
        return resolvedObj;
      });
    }
    function randomString(length = 10) {
      const chars = "abcdefghijklmnopqrstuvwxyz";
      let str2 = "";
      for (let i = 0; i < length; i++) {
        str2 += chars[Math.floor(Math.random() * chars.length)];
      }
      return str2;
    }
    function esc3(str2) {
      return JSON.stringify(str2);
    }
    exports2.captureStackTrace = "captureStackTrace" in Error ? Error.captureStackTrace : (..._args) => {
    };
    function isObject(data) {
      return typeof data === "object" && data !== null && !Array.isArray(data);
    }
    exports2.allowsEval = cached(() => {
      if (typeof navigator !== "undefined" && navigator?.userAgent?.includes("Cloudflare")) {
        return false;
      }
      try {
        const F = Function;
        new F("");
        return true;
      } catch (_) {
        return false;
      }
    });
    function isPlainObject(o) {
      if (isObject(o) === false)
        return false;
      const ctor = o.constructor;
      if (ctor === void 0)
        return true;
      const prot = ctor.prototype;
      if (isObject(prot) === false)
        return false;
      if (Object.prototype.hasOwnProperty.call(prot, "isPrototypeOf") === false) {
        return false;
      }
      return true;
    }
    function shallowClone(o) {
      if (isPlainObject(o))
        return { ...o };
      if (Array.isArray(o))
        return [...o];
      return o;
    }
    function numKeys(data) {
      let keyCount = 0;
      for (const key in data) {
        if (Object.prototype.hasOwnProperty.call(data, key)) {
          keyCount++;
        }
      }
      return keyCount;
    }
    var getParsedType = (data) => {
      const t = typeof data;
      switch (t) {
        case "undefined":
          return "undefined";
        case "string":
          return "string";
        case "number":
          return Number.isNaN(data) ? "nan" : "number";
        case "boolean":
          return "boolean";
        case "function":
          return "function";
        case "bigint":
          return "bigint";
        case "symbol":
          return "symbol";
        case "object":
          if (Array.isArray(data)) {
            return "array";
          }
          if (data === null) {
            return "null";
          }
          if (data.then && typeof data.then === "function" && data.catch && typeof data.catch === "function") {
            return "promise";
          }
          if (typeof Map !== "undefined" && data instanceof Map) {
            return "map";
          }
          if (typeof Set !== "undefined" && data instanceof Set) {
            return "set";
          }
          if (typeof Date !== "undefined" && data instanceof Date) {
            return "date";
          }
          if (typeof File !== "undefined" && data instanceof File) {
            return "file";
          }
          return "object";
        default:
          throw new Error(`Unknown data type: ${t}`);
      }
    };
    exports2.getParsedType = getParsedType;
    exports2.propertyKeyTypes = /* @__PURE__ */ new Set(["string", "number", "symbol"]);
    exports2.primitiveTypes = /* @__PURE__ */ new Set(["string", "number", "bigint", "boolean", "symbol", "undefined"]);
    function escapeRegex(str2) {
      return str2.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
    function clone(inst, def, params) {
      const cl = new inst._zod.constr(def ?? inst._zod.def);
      if (!def || params?.parent)
        cl._zod.parent = inst;
      return cl;
    }
    function normalizeParams(_params) {
      const params = _params;
      if (!params)
        return {};
      if (typeof params === "string")
        return { error: () => params };
      if (params?.message !== void 0) {
        if (params?.error !== void 0)
          throw new Error("Cannot specify both `message` and `error` params");
        params.error = params.message;
      }
      delete params.message;
      if (typeof params.error === "string")
        return { ...params, error: () => params.error };
      return params;
    }
    function createTransparentProxy(getter) {
      let target;
      return new Proxy({}, {
        get(_, prop, receiver) {
          target ?? (target = getter());
          return Reflect.get(target, prop, receiver);
        },
        set(_, prop, value, receiver) {
          target ?? (target = getter());
          return Reflect.set(target, prop, value, receiver);
        },
        has(_, prop) {
          target ?? (target = getter());
          return Reflect.has(target, prop);
        },
        deleteProperty(_, prop) {
          target ?? (target = getter());
          return Reflect.deleteProperty(target, prop);
        },
        ownKeys(_) {
          target ?? (target = getter());
          return Reflect.ownKeys(target);
        },
        getOwnPropertyDescriptor(_, prop) {
          target ?? (target = getter());
          return Reflect.getOwnPropertyDescriptor(target, prop);
        },
        defineProperty(_, prop, descriptor) {
          target ?? (target = getter());
          return Reflect.defineProperty(target, prop, descriptor);
        }
      });
    }
    function stringifyPrimitive(value) {
      if (typeof value === "bigint")
        return value.toString() + "n";
      if (typeof value === "string")
        return `"${value}"`;
      return `${value}`;
    }
    function optionalKeys(shape) {
      return Object.keys(shape).filter((k) => {
        return shape[k]._zod.optin === "optional" && shape[k]._zod.optout === "optional";
      });
    }
    exports2.NUMBER_FORMAT_RANGES = {
      safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
      int32: [-2147483648, 2147483647],
      uint32: [0, 4294967295],
      float32: [-34028234663852886e22, 34028234663852886e22],
      float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
    };
    exports2.BIGINT_FORMAT_RANGES = {
      int64: [/* @__PURE__ */ BigInt("-9223372036854775808"), /* @__PURE__ */ BigInt("9223372036854775807")],
      uint64: [/* @__PURE__ */ BigInt(0), /* @__PURE__ */ BigInt("18446744073709551615")]
    };
    function pick(schema, mask) {
      const currDef = schema._zod.def;
      const def = mergeDefs(schema._zod.def, {
        get shape() {
          const newShape = {};
          for (const key in mask) {
            if (!(key in currDef.shape)) {
              throw new Error(`Unrecognized key: "${key}"`);
            }
            if (!mask[key])
              continue;
            newShape[key] = currDef.shape[key];
          }
          assignProp(this, "shape", newShape);
          return newShape;
        },
        checks: []
      });
      return clone(schema, def);
    }
    function omit(schema, mask) {
      const currDef = schema._zod.def;
      const def = mergeDefs(schema._zod.def, {
        get shape() {
          const newShape = { ...schema._zod.def.shape };
          for (const key in mask) {
            if (!(key in currDef.shape)) {
              throw new Error(`Unrecognized key: "${key}"`);
            }
            if (!mask[key])
              continue;
            delete newShape[key];
          }
          assignProp(this, "shape", newShape);
          return newShape;
        },
        checks: []
      });
      return clone(schema, def);
    }
    function extend(schema, shape) {
      if (!isPlainObject(shape)) {
        throw new Error("Invalid input to extend: expected a plain object");
      }
      const checks = schema._zod.def.checks;
      const hasChecks = checks && checks.length > 0;
      if (hasChecks) {
        throw new Error("Object schemas containing refinements cannot be extended. Use `.safeExtend()` instead.");
      }
      const def = mergeDefs(schema._zod.def, {
        get shape() {
          const _shape = { ...schema._zod.def.shape, ...shape };
          assignProp(this, "shape", _shape);
          return _shape;
        },
        checks: []
      });
      return clone(schema, def);
    }
    function safeExtend(schema, shape) {
      if (!isPlainObject(shape)) {
        throw new Error("Invalid input to safeExtend: expected a plain object");
      }
      const def = {
        ...schema._zod.def,
        get shape() {
          const _shape = { ...schema._zod.def.shape, ...shape };
          assignProp(this, "shape", _shape);
          return _shape;
        },
        checks: schema._zod.def.checks
      };
      return clone(schema, def);
    }
    function merge(a, b) {
      const def = mergeDefs(a._zod.def, {
        get shape() {
          const _shape = { ...a._zod.def.shape, ...b._zod.def.shape };
          assignProp(this, "shape", _shape);
          return _shape;
        },
        get catchall() {
          return b._zod.def.catchall;
        },
        checks: []
        // delete existing checks
      });
      return clone(a, def);
    }
    function partial(Class2, schema, mask) {
      const def = mergeDefs(schema._zod.def, {
        get shape() {
          const oldShape = schema._zod.def.shape;
          const shape = { ...oldShape };
          if (mask) {
            for (const key in mask) {
              if (!(key in oldShape)) {
                throw new Error(`Unrecognized key: "${key}"`);
              }
              if (!mask[key])
                continue;
              shape[key] = Class2 ? new Class2({
                type: "optional",
                innerType: oldShape[key]
              }) : oldShape[key];
            }
          } else {
            for (const key in oldShape) {
              shape[key] = Class2 ? new Class2({
                type: "optional",
                innerType: oldShape[key]
              }) : oldShape[key];
            }
          }
          assignProp(this, "shape", shape);
          return shape;
        },
        checks: []
      });
      return clone(schema, def);
    }
    function required(Class2, schema, mask) {
      const def = mergeDefs(schema._zod.def, {
        get shape() {
          const oldShape = schema._zod.def.shape;
          const shape = { ...oldShape };
          if (mask) {
            for (const key in mask) {
              if (!(key in shape)) {
                throw new Error(`Unrecognized key: "${key}"`);
              }
              if (!mask[key])
                continue;
              shape[key] = new Class2({
                type: "nonoptional",
                innerType: oldShape[key]
              });
            }
          } else {
            for (const key in oldShape) {
              shape[key] = new Class2({
                type: "nonoptional",
                innerType: oldShape[key]
              });
            }
          }
          assignProp(this, "shape", shape);
          return shape;
        },
        checks: []
      });
      return clone(schema, def);
    }
    function aborted(x, startIndex = 0) {
      if (x.aborted === true)
        return true;
      for (let i = startIndex; i < x.issues.length; i++) {
        if (x.issues[i]?.continue !== true) {
          return true;
        }
      }
      return false;
    }
    function prefixIssues(path, issues) {
      return issues.map((iss) => {
        var _a;
        (_a = iss).path ?? (_a.path = []);
        iss.path.unshift(path);
        return iss;
      });
    }
    function unwrapMessage(message) {
      return typeof message === "string" ? message : message?.message;
    }
    function finalizeIssue(iss, ctx, config) {
      const full = { ...iss, path: iss.path ?? [] };
      if (!iss.message) {
        const message = unwrapMessage(iss.inst?._zod.def?.error?.(iss)) ?? unwrapMessage(ctx?.error?.(iss)) ?? unwrapMessage(config.customError?.(iss)) ?? unwrapMessage(config.localeError?.(iss)) ?? "Invalid input";
        full.message = message;
      }
      delete full.inst;
      delete full.continue;
      if (!ctx?.reportInput) {
        delete full.input;
      }
      return full;
    }
    function getSizableOrigin(input) {
      if (input instanceof Set)
        return "set";
      if (input instanceof Map)
        return "map";
      if (input instanceof File)
        return "file";
      return "unknown";
    }
    function getLengthableOrigin(input) {
      if (Array.isArray(input))
        return "array";
      if (typeof input === "string")
        return "string";
      return "unknown";
    }
    function issue(...args) {
      const [iss, input, inst] = args;
      if (typeof iss === "string") {
        return {
          message: iss,
          code: "custom",
          input,
          inst
        };
      }
      return { ...iss };
    }
    function cleanEnum(obj) {
      return Object.entries(obj).filter(([k, _]) => {
        return Number.isNaN(Number.parseInt(k, 10));
      }).map((el) => el[1]);
    }
    function base64ToUint8Array(base64) {
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      return bytes;
    }
    function uint8ArrayToBase64(bytes) {
      let binaryString = "";
      for (let i = 0; i < bytes.length; i++) {
        binaryString += String.fromCharCode(bytes[i]);
      }
      return btoa(binaryString);
    }
    function base64urlToUint8Array(base64url) {
      const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
      const padding = "=".repeat((4 - base64.length % 4) % 4);
      return base64ToUint8Array(base64 + padding);
    }
    function uint8ArrayToBase64url(bytes) {
      return uint8ArrayToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
    }
    function hexToUint8Array(hex) {
      const cleanHex = hex.replace(/^0x/, "");
      if (cleanHex.length % 2 !== 0) {
        throw new Error("Invalid hex string length");
      }
      const bytes = new Uint8Array(cleanHex.length / 2);
      for (let i = 0; i < cleanHex.length; i += 2) {
        bytes[i / 2] = Number.parseInt(cleanHex.slice(i, i + 2), 16);
      }
      return bytes;
    }
    function uint8ArrayToHex(bytes) {
      return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    var Class = class {
      constructor(..._args) {
      }
    };
    exports2.Class = Class;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/errors.cjs
var require_errors = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/errors.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.$ZodRealError = exports2.$ZodError = void 0;
    exports2.flattenError = flattenError;
    exports2.formatError = formatError;
    exports2.treeifyError = treeifyError;
    exports2.toDotPath = toDotPath;
    exports2.prettifyError = prettifyError;
    var core_js_1 = require_core();
    var util = __importStar(require_util());
    var initializer = (inst, def) => {
      inst.name = "$ZodError";
      Object.defineProperty(inst, "_zod", {
        value: inst._zod,
        enumerable: false
      });
      Object.defineProperty(inst, "issues", {
        value: def,
        enumerable: false
      });
      inst.message = JSON.stringify(def, util.jsonStringifyReplacer, 2);
      Object.defineProperty(inst, "toString", {
        value: () => inst.message,
        enumerable: false
      });
    };
    exports2.$ZodError = (0, core_js_1.$constructor)("$ZodError", initializer);
    exports2.$ZodRealError = (0, core_js_1.$constructor)("$ZodError", initializer, { Parent: Error });
    function flattenError(error, mapper = (issue) => issue.message) {
      const fieldErrors = {};
      const formErrors = [];
      for (const sub of error.issues) {
        if (sub.path.length > 0) {
          fieldErrors[sub.path[0]] = fieldErrors[sub.path[0]] || [];
          fieldErrors[sub.path[0]].push(mapper(sub));
        } else {
          formErrors.push(mapper(sub));
        }
      }
      return { formErrors, fieldErrors };
    }
    function formatError(error, mapper = (issue) => issue.message) {
      const fieldErrors = { _errors: [] };
      const processError = (error2) => {
        for (const issue of error2.issues) {
          if (issue.code === "invalid_union" && issue.errors.length) {
            issue.errors.map((issues) => processError({ issues }));
          } else if (issue.code === "invalid_key") {
            processError({ issues: issue.issues });
          } else if (issue.code === "invalid_element") {
            processError({ issues: issue.issues });
          } else if (issue.path.length === 0) {
            fieldErrors._errors.push(mapper(issue));
          } else {
            let curr = fieldErrors;
            let i = 0;
            while (i < issue.path.length) {
              const el = issue.path[i];
              const terminal = i === issue.path.length - 1;
              if (!terminal) {
                curr[el] = curr[el] || { _errors: [] };
              } else {
                curr[el] = curr[el] || { _errors: [] };
                curr[el]._errors.push(mapper(issue));
              }
              curr = curr[el];
              i++;
            }
          }
        }
      };
      processError(error);
      return fieldErrors;
    }
    function treeifyError(error, mapper = (issue) => issue.message) {
      const result = { errors: [] };
      const processError = (error2, path = []) => {
        var _a, _b;
        for (const issue of error2.issues) {
          if (issue.code === "invalid_union" && issue.errors.length) {
            issue.errors.map((issues) => processError({ issues }, issue.path));
          } else if (issue.code === "invalid_key") {
            processError({ issues: issue.issues }, issue.path);
          } else if (issue.code === "invalid_element") {
            processError({ issues: issue.issues }, issue.path);
          } else {
            const fullpath = [...path, ...issue.path];
            if (fullpath.length === 0) {
              result.errors.push(mapper(issue));
              continue;
            }
            let curr = result;
            let i = 0;
            while (i < fullpath.length) {
              const el = fullpath[i];
              const terminal = i === fullpath.length - 1;
              if (typeof el === "string") {
                curr.properties ?? (curr.properties = {});
                (_a = curr.properties)[el] ?? (_a[el] = { errors: [] });
                curr = curr.properties[el];
              } else {
                curr.items ?? (curr.items = []);
                (_b = curr.items)[el] ?? (_b[el] = { errors: [] });
                curr = curr.items[el];
              }
              if (terminal) {
                curr.errors.push(mapper(issue));
              }
              i++;
            }
          }
        }
      };
      processError(error);
      return result;
    }
    function toDotPath(_path) {
      const segs = [];
      const path = _path.map((seg) => typeof seg === "object" ? seg.key : seg);
      for (const seg of path) {
        if (typeof seg === "number")
          segs.push(`[${seg}]`);
        else if (typeof seg === "symbol")
          segs.push(`[${JSON.stringify(String(seg))}]`);
        else if (/[^\w$]/.test(seg))
          segs.push(`[${JSON.stringify(seg)}]`);
        else {
          if (segs.length)
            segs.push(".");
          segs.push(seg);
        }
      }
      return segs.join("");
    }
    function prettifyError(error) {
      const lines2 = [];
      const issues = [...error.issues].sort((a, b) => (a.path ?? []).length - (b.path ?? []).length);
      for (const issue of issues) {
        lines2.push(`\u2716 ${issue.message}`);
        if (issue.path?.length)
          lines2.push(`  \u2192 at ${toDotPath(issue.path)}`);
      }
      return lines2.join("\n");
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/parse.cjs
var require_parse = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/parse.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.safeDecodeAsync = exports2._safeDecodeAsync = exports2.safeEncodeAsync = exports2._safeEncodeAsync = exports2.safeDecode = exports2._safeDecode = exports2.safeEncode = exports2._safeEncode = exports2.decodeAsync = exports2._decodeAsync = exports2.encodeAsync = exports2._encodeAsync = exports2.decode = exports2._decode = exports2.encode = exports2._encode = exports2.safeParseAsync = exports2._safeParseAsync = exports2.safeParse = exports2._safeParse = exports2.parseAsync = exports2._parseAsync = exports2.parse = exports2._parse = void 0;
    var core = __importStar(require_core());
    var errors = __importStar(require_errors());
    var util = __importStar(require_util());
    var _parse = (_Err) => (schema, value, _ctx, _params) => {
      const ctx = _ctx ? Object.assign(_ctx, { async: false }) : { async: false };
      const result = schema._zod.run({ value, issues: [] }, ctx);
      if (result instanceof Promise) {
        throw new core.$ZodAsyncError();
      }
      if (result.issues.length) {
        const e = new (_params?.Err ?? _Err)(result.issues.map((iss) => util.finalizeIssue(iss, ctx, core.config())));
        util.captureStackTrace(e, _params?.callee);
        throw e;
      }
      return result.value;
    };
    exports2._parse = _parse;
    exports2.parse = (0, exports2._parse)(errors.$ZodRealError);
    var _parseAsync = (_Err) => async (schema, value, _ctx, params) => {
      const ctx = _ctx ? Object.assign(_ctx, { async: true }) : { async: true };
      let result = schema._zod.run({ value, issues: [] }, ctx);
      if (result instanceof Promise)
        result = await result;
      if (result.issues.length) {
        const e = new (params?.Err ?? _Err)(result.issues.map((iss) => util.finalizeIssue(iss, ctx, core.config())));
        util.captureStackTrace(e, params?.callee);
        throw e;
      }
      return result.value;
    };
    exports2._parseAsync = _parseAsync;
    exports2.parseAsync = (0, exports2._parseAsync)(errors.$ZodRealError);
    var _safeParse = (_Err) => (schema, value, _ctx) => {
      const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
      const result = schema._zod.run({ value, issues: [] }, ctx);
      if (result instanceof Promise) {
        throw new core.$ZodAsyncError();
      }
      return result.issues.length ? {
        success: false,
        error: new (_Err ?? errors.$ZodError)(result.issues.map((iss) => util.finalizeIssue(iss, ctx, core.config())))
      } : { success: true, data: result.value };
    };
    exports2._safeParse = _safeParse;
    exports2.safeParse = (0, exports2._safeParse)(errors.$ZodRealError);
    var _safeParseAsync = (_Err) => async (schema, value, _ctx) => {
      const ctx = _ctx ? Object.assign(_ctx, { async: true }) : { async: true };
      let result = schema._zod.run({ value, issues: [] }, ctx);
      if (result instanceof Promise)
        result = await result;
      return result.issues.length ? {
        success: false,
        error: new _Err(result.issues.map((iss) => util.finalizeIssue(iss, ctx, core.config())))
      } : { success: true, data: result.value };
    };
    exports2._safeParseAsync = _safeParseAsync;
    exports2.safeParseAsync = (0, exports2._safeParseAsync)(errors.$ZodRealError);
    var _encode = (_Err) => (schema, value, _ctx) => {
      const ctx = _ctx ? Object.assign(_ctx, { direction: "backward" }) : { direction: "backward" };
      return (0, exports2._parse)(_Err)(schema, value, ctx);
    };
    exports2._encode = _encode;
    exports2.encode = (0, exports2._encode)(errors.$ZodRealError);
    var _decode = (_Err) => (schema, value, _ctx) => {
      return (0, exports2._parse)(_Err)(schema, value, _ctx);
    };
    exports2._decode = _decode;
    exports2.decode = (0, exports2._decode)(errors.$ZodRealError);
    var _encodeAsync = (_Err) => async (schema, value, _ctx) => {
      const ctx = _ctx ? Object.assign(_ctx, { direction: "backward" }) : { direction: "backward" };
      return (0, exports2._parseAsync)(_Err)(schema, value, ctx);
    };
    exports2._encodeAsync = _encodeAsync;
    exports2.encodeAsync = (0, exports2._encodeAsync)(errors.$ZodRealError);
    var _decodeAsync = (_Err) => async (schema, value, _ctx) => {
      return (0, exports2._parseAsync)(_Err)(schema, value, _ctx);
    };
    exports2._decodeAsync = _decodeAsync;
    exports2.decodeAsync = (0, exports2._decodeAsync)(errors.$ZodRealError);
    var _safeEncode = (_Err) => (schema, value, _ctx) => {
      const ctx = _ctx ? Object.assign(_ctx, { direction: "backward" }) : { direction: "backward" };
      return (0, exports2._safeParse)(_Err)(schema, value, ctx);
    };
    exports2._safeEncode = _safeEncode;
    exports2.safeEncode = (0, exports2._safeEncode)(errors.$ZodRealError);
    var _safeDecode = (_Err) => (schema, value, _ctx) => {
      return (0, exports2._safeParse)(_Err)(schema, value, _ctx);
    };
    exports2._safeDecode = _safeDecode;
    exports2.safeDecode = (0, exports2._safeDecode)(errors.$ZodRealError);
    var _safeEncodeAsync = (_Err) => async (schema, value, _ctx) => {
      const ctx = _ctx ? Object.assign(_ctx, { direction: "backward" }) : { direction: "backward" };
      return (0, exports2._safeParseAsync)(_Err)(schema, value, ctx);
    };
    exports2._safeEncodeAsync = _safeEncodeAsync;
    exports2.safeEncodeAsync = (0, exports2._safeEncodeAsync)(errors.$ZodRealError);
    var _safeDecodeAsync = (_Err) => async (schema, value, _ctx) => {
      return (0, exports2._safeParseAsync)(_Err)(schema, value, _ctx);
    };
    exports2._safeDecodeAsync = _safeDecodeAsync;
    exports2.safeDecodeAsync = (0, exports2._safeDecodeAsync)(errors.$ZodRealError);
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/regexes.cjs
var require_regexes = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/regexes.cjs"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.sha384_base64 = exports2.sha384_hex = exports2.sha256_base64url = exports2.sha256_base64 = exports2.sha256_hex = exports2.sha1_base64url = exports2.sha1_base64 = exports2.sha1_hex = exports2.md5_base64url = exports2.md5_base64 = exports2.md5_hex = exports2.hex = exports2.uppercase = exports2.lowercase = exports2.undefined = exports2.null = exports2.boolean = exports2.number = exports2.integer = exports2.bigint = exports2.string = exports2.date = exports2.e164 = exports2.domain = exports2.hostname = exports2.base64url = exports2.base64 = exports2.cidrv6 = exports2.cidrv4 = exports2.ipv6 = exports2.ipv4 = exports2.browserEmail = exports2.idnEmail = exports2.unicodeEmail = exports2.rfc5322Email = exports2.html5Email = exports2.email = exports2.uuid7 = exports2.uuid6 = exports2.uuid4 = exports2.uuid = exports2.guid = exports2.extendedDuration = exports2.duration = exports2.nanoid = exports2.ksuid = exports2.xid = exports2.ulid = exports2.cuid2 = exports2.cuid = void 0;
    exports2.sha512_base64url = exports2.sha512_base64 = exports2.sha512_hex = exports2.sha384_base64url = void 0;
    exports2.emoji = emoji;
    exports2.time = time;
    exports2.datetime = datetime;
    exports2.cuid = /^[cC][^\s-]{8,}$/;
    exports2.cuid2 = /^[0-9a-z]+$/;
    exports2.ulid = /^[0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{26}$/;
    exports2.xid = /^[0-9a-vA-V]{20}$/;
    exports2.ksuid = /^[A-Za-z0-9]{27}$/;
    exports2.nanoid = /^[a-zA-Z0-9_-]{21}$/;
    exports2.duration = /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/;
    exports2.extendedDuration = /^[-+]?P(?!$)(?:(?:[-+]?\d+Y)|(?:[-+]?\d+[.,]\d+Y$))?(?:(?:[-+]?\d+M)|(?:[-+]?\d+[.,]\d+M$))?(?:(?:[-+]?\d+W)|(?:[-+]?\d+[.,]\d+W$))?(?:(?:[-+]?\d+D)|(?:[-+]?\d+[.,]\d+D$))?(?:T(?=[\d+-])(?:(?:[-+]?\d+H)|(?:[-+]?\d+[.,]\d+H$))?(?:(?:[-+]?\d+M)|(?:[-+]?\d+[.,]\d+M$))?(?:[-+]?\d+(?:[.,]\d+)?S)?)??$/;
    exports2.guid = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
    var uuid = (version) => {
      if (!version)
        return /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
      return new RegExp(`^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-${version}[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$`);
    };
    exports2.uuid = uuid;
    exports2.uuid4 = (0, exports2.uuid)(4);
    exports2.uuid6 = (0, exports2.uuid)(6);
    exports2.uuid7 = (0, exports2.uuid)(7);
    exports2.email = /^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-\.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;
    exports2.html5Email = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
    exports2.rfc5322Email = /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;
    exports2.unicodeEmail = /^[^\s@"]{1,64}@[^\s@]{1,255}$/u;
    exports2.idnEmail = exports2.unicodeEmail;
    exports2.browserEmail = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
    var _emoji = `^(\\p{Extended_Pictographic}|\\p{Emoji_Component})+$`;
    function emoji() {
      return new RegExp(_emoji, "u");
    }
    exports2.ipv4 = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
    exports2.ipv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/;
    exports2.cidrv4 = /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/;
    exports2.cidrv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|::|([0-9a-fA-F]{1,4})?::([0-9a-fA-F]{1,4}:?){0,6})\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
    exports2.base64 = /^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$/;
    exports2.base64url = /^[A-Za-z0-9_-]*$/;
    exports2.hostname = /^(?=.{1,253}\.?$)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[-0-9a-zA-Z]{0,61}[0-9a-zA-Z])?)*\.?$/;
    exports2.domain = /^([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;
    exports2.e164 = /^\+(?:[0-9]){6,14}[0-9]$/;
    var dateSource = `(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))`;
    exports2.date = new RegExp(`^${dateSource}$`);
    function timeSource(args) {
      const hhmm = `(?:[01]\\d|2[0-3]):[0-5]\\d`;
      const regex = typeof args.precision === "number" ? args.precision === -1 ? `${hhmm}` : args.precision === 0 ? `${hhmm}:[0-5]\\d` : `${hhmm}:[0-5]\\d\\.\\d{${args.precision}}` : `${hhmm}(?::[0-5]\\d(?:\\.\\d+)?)?`;
      return regex;
    }
    function time(args) {
      return new RegExp(`^${timeSource(args)}$`);
    }
    function datetime(args) {
      const time2 = timeSource({ precision: args.precision });
      const opts = ["Z"];
      if (args.local)
        opts.push("");
      if (args.offset)
        opts.push(`([+-](?:[01]\\d|2[0-3]):[0-5]\\d)`);
      const timeRegex = `${time2}(?:${opts.join("|")})`;
      return new RegExp(`^${dateSource}T(?:${timeRegex})$`);
    }
    var string = (params) => {
      const regex = params ? `[\\s\\S]{${params?.minimum ?? 0},${params?.maximum ?? ""}}` : `[\\s\\S]*`;
      return new RegExp(`^${regex}$`);
    };
    exports2.string = string;
    exports2.bigint = /^-?\d+n?$/;
    exports2.integer = /^-?\d+$/;
    exports2.number = /^-?\d+(?:\.\d+)?/;
    exports2.boolean = /^(?:true|false)$/i;
    var _null = /^null$/i;
    exports2.null = _null;
    var _undefined = /^undefined$/i;
    exports2.undefined = _undefined;
    exports2.lowercase = /^[^A-Z]*$/;
    exports2.uppercase = /^[^a-z]*$/;
    exports2.hex = /^[0-9a-fA-F]*$/;
    function fixedBase64(bodyLength, padding) {
      return new RegExp(`^[A-Za-z0-9+/]{${bodyLength}}${padding}$`);
    }
    function fixedBase64url(length) {
      return new RegExp(`^[A-Za-z0-9_-]{${length}}$`);
    }
    exports2.md5_hex = /^[0-9a-fA-F]{32}$/;
    exports2.md5_base64 = fixedBase64(22, "==");
    exports2.md5_base64url = fixedBase64url(22);
    exports2.sha1_hex = /^[0-9a-fA-F]{40}$/;
    exports2.sha1_base64 = fixedBase64(27, "=");
    exports2.sha1_base64url = fixedBase64url(27);
    exports2.sha256_hex = /^[0-9a-fA-F]{64}$/;
    exports2.sha256_base64 = fixedBase64(43, "=");
    exports2.sha256_base64url = fixedBase64url(43);
    exports2.sha384_hex = /^[0-9a-fA-F]{96}$/;
    exports2.sha384_base64 = fixedBase64(64, "");
    exports2.sha384_base64url = fixedBase64url(64);
    exports2.sha512_hex = /^[0-9a-fA-F]{128}$/;
    exports2.sha512_base64 = fixedBase64(86, "==");
    exports2.sha512_base64url = fixedBase64url(86);
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/checks.cjs
var require_checks = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/checks.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.$ZodCheckOverwrite = exports2.$ZodCheckMimeType = exports2.$ZodCheckProperty = exports2.$ZodCheckEndsWith = exports2.$ZodCheckStartsWith = exports2.$ZodCheckIncludes = exports2.$ZodCheckUpperCase = exports2.$ZodCheckLowerCase = exports2.$ZodCheckRegex = exports2.$ZodCheckStringFormat = exports2.$ZodCheckLengthEquals = exports2.$ZodCheckMinLength = exports2.$ZodCheckMaxLength = exports2.$ZodCheckSizeEquals = exports2.$ZodCheckMinSize = exports2.$ZodCheckMaxSize = exports2.$ZodCheckBigIntFormat = exports2.$ZodCheckNumberFormat = exports2.$ZodCheckMultipleOf = exports2.$ZodCheckGreaterThan = exports2.$ZodCheckLessThan = exports2.$ZodCheck = void 0;
    var core = __importStar(require_core());
    var regexes = __importStar(require_regexes());
    var util = __importStar(require_util());
    exports2.$ZodCheck = core.$constructor("$ZodCheck", (inst, def) => {
      var _a;
      inst._zod ?? (inst._zod = {});
      inst._zod.def = def;
      (_a = inst._zod).onattach ?? (_a.onattach = []);
    });
    var numericOriginMap = {
      number: "number",
      bigint: "bigint",
      object: "date"
    };
    exports2.$ZodCheckLessThan = core.$constructor("$ZodCheckLessThan", (inst, def) => {
      exports2.$ZodCheck.init(inst, def);
      const origin = numericOriginMap[typeof def.value];
      inst._zod.onattach.push((inst2) => {
        const bag = inst2._zod.bag;
        const curr = (def.inclusive ? bag.maximum : bag.exclusiveMaximum) ?? Number.POSITIVE_INFINITY;
        if (def.value < curr) {
          if (def.inclusive)
            bag.maximum = def.value;
          else
            bag.exclusiveMaximum = def.value;
        }
      });
      inst._zod.check = (payload) => {
        if (def.inclusive ? payload.value <= def.value : payload.value < def.value) {
          return;
        }
        payload.issues.push({
          origin,
          code: "too_big",
          maximum: def.value,
          input: payload.value,
          inclusive: def.inclusive,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCheckGreaterThan = core.$constructor("$ZodCheckGreaterThan", (inst, def) => {
      exports2.$ZodCheck.init(inst, def);
      const origin = numericOriginMap[typeof def.value];
      inst._zod.onattach.push((inst2) => {
        const bag = inst2._zod.bag;
        const curr = (def.inclusive ? bag.minimum : bag.exclusiveMinimum) ?? Number.NEGATIVE_INFINITY;
        if (def.value > curr) {
          if (def.inclusive)
            bag.minimum = def.value;
          else
            bag.exclusiveMinimum = def.value;
        }
      });
      inst._zod.check = (payload) => {
        if (def.inclusive ? payload.value >= def.value : payload.value > def.value) {
          return;
        }
        payload.issues.push({
          origin,
          code: "too_small",
          minimum: def.value,
          input: payload.value,
          inclusive: def.inclusive,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCheckMultipleOf = /* @__PURE__ */ core.$constructor("$ZodCheckMultipleOf", (inst, def) => {
      exports2.$ZodCheck.init(inst, def);
      inst._zod.onattach.push((inst2) => {
        var _a;
        (_a = inst2._zod.bag).multipleOf ?? (_a.multipleOf = def.value);
      });
      inst._zod.check = (payload) => {
        if (typeof payload.value !== typeof def.value)
          throw new Error("Cannot mix number and bigint in multiple_of check.");
        const isMultiple = typeof payload.value === "bigint" ? payload.value % def.value === BigInt(0) : util.floatSafeRemainder(payload.value, def.value) === 0;
        if (isMultiple)
          return;
        payload.issues.push({
          origin: typeof payload.value,
          code: "not_multiple_of",
          divisor: def.value,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCheckNumberFormat = core.$constructor("$ZodCheckNumberFormat", (inst, def) => {
      exports2.$ZodCheck.init(inst, def);
      def.format = def.format || "float64";
      const isInt = def.format?.includes("int");
      const origin = isInt ? "int" : "number";
      const [minimum, maximum] = util.NUMBER_FORMAT_RANGES[def.format];
      inst._zod.onattach.push((inst2) => {
        const bag = inst2._zod.bag;
        bag.format = def.format;
        bag.minimum = minimum;
        bag.maximum = maximum;
        if (isInt)
          bag.pattern = regexes.integer;
      });
      inst._zod.check = (payload) => {
        const input = payload.value;
        if (isInt) {
          if (!Number.isInteger(input)) {
            payload.issues.push({
              expected: origin,
              format: def.format,
              code: "invalid_type",
              continue: false,
              input,
              inst
            });
            return;
          }
          if (!Number.isSafeInteger(input)) {
            if (input > 0) {
              payload.issues.push({
                input,
                code: "too_big",
                maximum: Number.MAX_SAFE_INTEGER,
                note: "Integers must be within the safe integer range.",
                inst,
                origin,
                continue: !def.abort
              });
            } else {
              payload.issues.push({
                input,
                code: "too_small",
                minimum: Number.MIN_SAFE_INTEGER,
                note: "Integers must be within the safe integer range.",
                inst,
                origin,
                continue: !def.abort
              });
            }
            return;
          }
        }
        if (input < minimum) {
          payload.issues.push({
            origin: "number",
            input,
            code: "too_small",
            minimum,
            inclusive: true,
            inst,
            continue: !def.abort
          });
        }
        if (input > maximum) {
          payload.issues.push({
            origin: "number",
            input,
            code: "too_big",
            maximum,
            inst
          });
        }
      };
    });
    exports2.$ZodCheckBigIntFormat = core.$constructor("$ZodCheckBigIntFormat", (inst, def) => {
      exports2.$ZodCheck.init(inst, def);
      const [minimum, maximum] = util.BIGINT_FORMAT_RANGES[def.format];
      inst._zod.onattach.push((inst2) => {
        const bag = inst2._zod.bag;
        bag.format = def.format;
        bag.minimum = minimum;
        bag.maximum = maximum;
      });
      inst._zod.check = (payload) => {
        const input = payload.value;
        if (input < minimum) {
          payload.issues.push({
            origin: "bigint",
            input,
            code: "too_small",
            minimum,
            inclusive: true,
            inst,
            continue: !def.abort
          });
        }
        if (input > maximum) {
          payload.issues.push({
            origin: "bigint",
            input,
            code: "too_big",
            maximum,
            inst
          });
        }
      };
    });
    exports2.$ZodCheckMaxSize = core.$constructor("$ZodCheckMaxSize", (inst, def) => {
      var _a;
      exports2.$ZodCheck.init(inst, def);
      (_a = inst._zod.def).when ?? (_a.when = (payload) => {
        const val = payload.value;
        return !util.nullish(val) && val.size !== void 0;
      });
      inst._zod.onattach.push((inst2) => {
        const curr = inst2._zod.bag.maximum ?? Number.POSITIVE_INFINITY;
        if (def.maximum < curr)
          inst2._zod.bag.maximum = def.maximum;
      });
      inst._zod.check = (payload) => {
        const input = payload.value;
        const size = input.size;
        if (size <= def.maximum)
          return;
        payload.issues.push({
          origin: util.getSizableOrigin(input),
          code: "too_big",
          maximum: def.maximum,
          inclusive: true,
          input,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCheckMinSize = core.$constructor("$ZodCheckMinSize", (inst, def) => {
      var _a;
      exports2.$ZodCheck.init(inst, def);
      (_a = inst._zod.def).when ?? (_a.when = (payload) => {
        const val = payload.value;
        return !util.nullish(val) && val.size !== void 0;
      });
      inst._zod.onattach.push((inst2) => {
        const curr = inst2._zod.bag.minimum ?? Number.NEGATIVE_INFINITY;
        if (def.minimum > curr)
          inst2._zod.bag.minimum = def.minimum;
      });
      inst._zod.check = (payload) => {
        const input = payload.value;
        const size = input.size;
        if (size >= def.minimum)
          return;
        payload.issues.push({
          origin: util.getSizableOrigin(input),
          code: "too_small",
          minimum: def.minimum,
          inclusive: true,
          input,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCheckSizeEquals = core.$constructor("$ZodCheckSizeEquals", (inst, def) => {
      var _a;
      exports2.$ZodCheck.init(inst, def);
      (_a = inst._zod.def).when ?? (_a.when = (payload) => {
        const val = payload.value;
        return !util.nullish(val) && val.size !== void 0;
      });
      inst._zod.onattach.push((inst2) => {
        const bag = inst2._zod.bag;
        bag.minimum = def.size;
        bag.maximum = def.size;
        bag.size = def.size;
      });
      inst._zod.check = (payload) => {
        const input = payload.value;
        const size = input.size;
        if (size === def.size)
          return;
        const tooBig = size > def.size;
        payload.issues.push({
          origin: util.getSizableOrigin(input),
          ...tooBig ? { code: "too_big", maximum: def.size } : { code: "too_small", minimum: def.size },
          inclusive: true,
          exact: true,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCheckMaxLength = core.$constructor("$ZodCheckMaxLength", (inst, def) => {
      var _a;
      exports2.$ZodCheck.init(inst, def);
      (_a = inst._zod.def).when ?? (_a.when = (payload) => {
        const val = payload.value;
        return !util.nullish(val) && val.length !== void 0;
      });
      inst._zod.onattach.push((inst2) => {
        const curr = inst2._zod.bag.maximum ?? Number.POSITIVE_INFINITY;
        if (def.maximum < curr)
          inst2._zod.bag.maximum = def.maximum;
      });
      inst._zod.check = (payload) => {
        const input = payload.value;
        const length = input.length;
        if (length <= def.maximum)
          return;
        const origin = util.getLengthableOrigin(input);
        payload.issues.push({
          origin,
          code: "too_big",
          maximum: def.maximum,
          inclusive: true,
          input,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCheckMinLength = core.$constructor("$ZodCheckMinLength", (inst, def) => {
      var _a;
      exports2.$ZodCheck.init(inst, def);
      (_a = inst._zod.def).when ?? (_a.when = (payload) => {
        const val = payload.value;
        return !util.nullish(val) && val.length !== void 0;
      });
      inst._zod.onattach.push((inst2) => {
        const curr = inst2._zod.bag.minimum ?? Number.NEGATIVE_INFINITY;
        if (def.minimum > curr)
          inst2._zod.bag.minimum = def.minimum;
      });
      inst._zod.check = (payload) => {
        const input = payload.value;
        const length = input.length;
        if (length >= def.minimum)
          return;
        const origin = util.getLengthableOrigin(input);
        payload.issues.push({
          origin,
          code: "too_small",
          minimum: def.minimum,
          inclusive: true,
          input,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCheckLengthEquals = core.$constructor("$ZodCheckLengthEquals", (inst, def) => {
      var _a;
      exports2.$ZodCheck.init(inst, def);
      (_a = inst._zod.def).when ?? (_a.when = (payload) => {
        const val = payload.value;
        return !util.nullish(val) && val.length !== void 0;
      });
      inst._zod.onattach.push((inst2) => {
        const bag = inst2._zod.bag;
        bag.minimum = def.length;
        bag.maximum = def.length;
        bag.length = def.length;
      });
      inst._zod.check = (payload) => {
        const input = payload.value;
        const length = input.length;
        if (length === def.length)
          return;
        const origin = util.getLengthableOrigin(input);
        const tooBig = length > def.length;
        payload.issues.push({
          origin,
          ...tooBig ? { code: "too_big", maximum: def.length } : { code: "too_small", minimum: def.length },
          inclusive: true,
          exact: true,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCheckStringFormat = core.$constructor("$ZodCheckStringFormat", (inst, def) => {
      var _a, _b;
      exports2.$ZodCheck.init(inst, def);
      inst._zod.onattach.push((inst2) => {
        const bag = inst2._zod.bag;
        bag.format = def.format;
        if (def.pattern) {
          bag.patterns ?? (bag.patterns = /* @__PURE__ */ new Set());
          bag.patterns.add(def.pattern);
        }
      });
      if (def.pattern)
        (_a = inst._zod).check ?? (_a.check = (payload) => {
          def.pattern.lastIndex = 0;
          if (def.pattern.test(payload.value))
            return;
          payload.issues.push({
            origin: "string",
            code: "invalid_format",
            format: def.format,
            input: payload.value,
            ...def.pattern ? { pattern: def.pattern.toString() } : {},
            inst,
            continue: !def.abort
          });
        });
      else
        (_b = inst._zod).check ?? (_b.check = () => {
        });
    });
    exports2.$ZodCheckRegex = core.$constructor("$ZodCheckRegex", (inst, def) => {
      exports2.$ZodCheckStringFormat.init(inst, def);
      inst._zod.check = (payload) => {
        def.pattern.lastIndex = 0;
        if (def.pattern.test(payload.value))
          return;
        payload.issues.push({
          origin: "string",
          code: "invalid_format",
          format: "regex",
          input: payload.value,
          pattern: def.pattern.toString(),
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCheckLowerCase = core.$constructor("$ZodCheckLowerCase", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.lowercase);
      exports2.$ZodCheckStringFormat.init(inst, def);
    });
    exports2.$ZodCheckUpperCase = core.$constructor("$ZodCheckUpperCase", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.uppercase);
      exports2.$ZodCheckStringFormat.init(inst, def);
    });
    exports2.$ZodCheckIncludes = core.$constructor("$ZodCheckIncludes", (inst, def) => {
      exports2.$ZodCheck.init(inst, def);
      const escapedRegex = util.escapeRegex(def.includes);
      const pattern = new RegExp(typeof def.position === "number" ? `^.{${def.position}}${escapedRegex}` : escapedRegex);
      def.pattern = pattern;
      inst._zod.onattach.push((inst2) => {
        const bag = inst2._zod.bag;
        bag.patterns ?? (bag.patterns = /* @__PURE__ */ new Set());
        bag.patterns.add(pattern);
      });
      inst._zod.check = (payload) => {
        if (payload.value.includes(def.includes, def.position))
          return;
        payload.issues.push({
          origin: "string",
          code: "invalid_format",
          format: "includes",
          includes: def.includes,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCheckStartsWith = core.$constructor("$ZodCheckStartsWith", (inst, def) => {
      exports2.$ZodCheck.init(inst, def);
      const pattern = new RegExp(`^${util.escapeRegex(def.prefix)}.*`);
      def.pattern ?? (def.pattern = pattern);
      inst._zod.onattach.push((inst2) => {
        const bag = inst2._zod.bag;
        bag.patterns ?? (bag.patterns = /* @__PURE__ */ new Set());
        bag.patterns.add(pattern);
      });
      inst._zod.check = (payload) => {
        if (payload.value.startsWith(def.prefix))
          return;
        payload.issues.push({
          origin: "string",
          code: "invalid_format",
          format: "starts_with",
          prefix: def.prefix,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCheckEndsWith = core.$constructor("$ZodCheckEndsWith", (inst, def) => {
      exports2.$ZodCheck.init(inst, def);
      const pattern = new RegExp(`.*${util.escapeRegex(def.suffix)}$`);
      def.pattern ?? (def.pattern = pattern);
      inst._zod.onattach.push((inst2) => {
        const bag = inst2._zod.bag;
        bag.patterns ?? (bag.patterns = /* @__PURE__ */ new Set());
        bag.patterns.add(pattern);
      });
      inst._zod.check = (payload) => {
        if (payload.value.endsWith(def.suffix))
          return;
        payload.issues.push({
          origin: "string",
          code: "invalid_format",
          format: "ends_with",
          suffix: def.suffix,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      };
    });
    function handleCheckPropertyResult(result, payload, property) {
      if (result.issues.length) {
        payload.issues.push(...util.prefixIssues(property, result.issues));
      }
    }
    exports2.$ZodCheckProperty = core.$constructor("$ZodCheckProperty", (inst, def) => {
      exports2.$ZodCheck.init(inst, def);
      inst._zod.check = (payload) => {
        const result = def.schema._zod.run({
          value: payload.value[def.property],
          issues: []
        }, {});
        if (result instanceof Promise) {
          return result.then((result2) => handleCheckPropertyResult(result2, payload, def.property));
        }
        handleCheckPropertyResult(result, payload, def.property);
        return;
      };
    });
    exports2.$ZodCheckMimeType = core.$constructor("$ZodCheckMimeType", (inst, def) => {
      exports2.$ZodCheck.init(inst, def);
      const mimeSet = new Set(def.mime);
      inst._zod.onattach.push((inst2) => {
        inst2._zod.bag.mime = def.mime;
      });
      inst._zod.check = (payload) => {
        if (mimeSet.has(payload.value.type))
          return;
        payload.issues.push({
          code: "invalid_value",
          values: def.mime,
          input: payload.value.type,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCheckOverwrite = core.$constructor("$ZodCheckOverwrite", (inst, def) => {
      exports2.$ZodCheck.init(inst, def);
      inst._zod.check = (payload) => {
        payload.value = def.tx(payload.value);
      };
    });
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/doc.cjs
var require_doc = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/doc.cjs"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.Doc = void 0;
    var Doc = class {
      constructor(args = []) {
        this.content = [];
        this.indent = 0;
        if (this)
          this.args = args;
      }
      indented(fn) {
        this.indent += 1;
        fn(this);
        this.indent -= 1;
      }
      write(arg) {
        if (typeof arg === "function") {
          arg(this, { execution: "sync" });
          arg(this, { execution: "async" });
          return;
        }
        const content = arg;
        const lines2 = content.split("\n").filter((x) => x);
        const minIndent = Math.min(...lines2.map((x) => x.length - x.trimStart().length));
        const dedented = lines2.map((x) => x.slice(minIndent)).map((x) => " ".repeat(this.indent * 2) + x);
        for (const line2 of dedented) {
          this.content.push(line2);
        }
      }
      compile() {
        const F = Function;
        const args = this?.args;
        const content = this?.content ?? [``];
        const lines2 = [...content.map((x) => `  ${x}`)];
        return new F(...args, lines2.join("\n"));
      }
    };
    exports2.Doc = Doc;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/versions.cjs
var require_versions = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/versions.cjs"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.version = void 0;
    exports2.version = {
      major: 4,
      minor: 1,
      patch: 12
    };
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/schemas.cjs
var require_schemas = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/schemas.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.$ZodMap = exports2.$ZodRecord = exports2.$ZodTuple = exports2.$ZodIntersection = exports2.$ZodDiscriminatedUnion = exports2.$ZodUnion = exports2.$ZodObjectJIT = exports2.$ZodObject = exports2.$ZodArray = exports2.$ZodDate = exports2.$ZodVoid = exports2.$ZodNever = exports2.$ZodUnknown = exports2.$ZodAny = exports2.$ZodNull = exports2.$ZodUndefined = exports2.$ZodSymbol = exports2.$ZodBigIntFormat = exports2.$ZodBigInt = exports2.$ZodBoolean = exports2.$ZodNumberFormat = exports2.$ZodNumber = exports2.$ZodCustomStringFormat = exports2.$ZodJWT = exports2.$ZodE164 = exports2.$ZodBase64URL = exports2.$ZodBase64 = exports2.$ZodCIDRv6 = exports2.$ZodCIDRv4 = exports2.$ZodIPv6 = exports2.$ZodIPv4 = exports2.$ZodISODuration = exports2.$ZodISOTime = exports2.$ZodISODate = exports2.$ZodISODateTime = exports2.$ZodKSUID = exports2.$ZodXID = exports2.$ZodULID = exports2.$ZodCUID2 = exports2.$ZodCUID = exports2.$ZodNanoID = exports2.$ZodEmoji = exports2.$ZodURL = exports2.$ZodEmail = exports2.$ZodUUID = exports2.$ZodGUID = exports2.$ZodStringFormat = exports2.$ZodString = exports2.clone = exports2.$ZodType = void 0;
    exports2.$ZodCustom = exports2.$ZodLazy = exports2.$ZodPromise = exports2.$ZodFunction = exports2.$ZodTemplateLiteral = exports2.$ZodReadonly = exports2.$ZodCodec = exports2.$ZodPipe = exports2.$ZodNaN = exports2.$ZodCatch = exports2.$ZodSuccess = exports2.$ZodNonOptional = exports2.$ZodPrefault = exports2.$ZodDefault = exports2.$ZodNullable = exports2.$ZodOptional = exports2.$ZodTransform = exports2.$ZodFile = exports2.$ZodLiteral = exports2.$ZodEnum = exports2.$ZodSet = void 0;
    exports2.isValidBase64 = isValidBase64;
    exports2.isValidBase64URL = isValidBase64URL;
    exports2.isValidJWT = isValidJWT;
    var checks = __importStar(require_checks());
    var core = __importStar(require_core());
    var doc_js_1 = require_doc();
    var parse_js_1 = require_parse();
    var regexes = __importStar(require_regexes());
    var util = __importStar(require_util());
    var versions_js_1 = require_versions();
    exports2.$ZodType = core.$constructor("$ZodType", (inst, def) => {
      var _a;
      inst ?? (inst = {});
      inst._zod.def = def;
      inst._zod.bag = inst._zod.bag || {};
      inst._zod.version = versions_js_1.version;
      const checks2 = [...inst._zod.def.checks ?? []];
      if (inst._zod.traits.has("$ZodCheck")) {
        checks2.unshift(inst);
      }
      for (const ch of checks2) {
        for (const fn of ch._zod.onattach) {
          fn(inst);
        }
      }
      if (checks2.length === 0) {
        (_a = inst._zod).deferred ?? (_a.deferred = []);
        inst._zod.deferred?.push(() => {
          inst._zod.run = inst._zod.parse;
        });
      } else {
        const runChecks = (payload, checks3, ctx) => {
          let isAborted = util.aborted(payload);
          let asyncResult;
          for (const ch of checks3) {
            if (ch._zod.def.when) {
              const shouldRun = ch._zod.def.when(payload);
              if (!shouldRun)
                continue;
            } else if (isAborted) {
              continue;
            }
            const currLen = payload.issues.length;
            const _ = ch._zod.check(payload);
            if (_ instanceof Promise && ctx?.async === false) {
              throw new core.$ZodAsyncError();
            }
            if (asyncResult || _ instanceof Promise) {
              asyncResult = (asyncResult ?? Promise.resolve()).then(async () => {
                await _;
                const nextLen = payload.issues.length;
                if (nextLen === currLen)
                  return;
                if (!isAborted)
                  isAborted = util.aborted(payload, currLen);
              });
            } else {
              const nextLen = payload.issues.length;
              if (nextLen === currLen)
                continue;
              if (!isAborted)
                isAborted = util.aborted(payload, currLen);
            }
          }
          if (asyncResult) {
            return asyncResult.then(() => {
              return payload;
            });
          }
          return payload;
        };
        const handleCanaryResult = (canary, payload, ctx) => {
          if (util.aborted(canary)) {
            canary.aborted = true;
            return canary;
          }
          const checkResult = runChecks(payload, checks2, ctx);
          if (checkResult instanceof Promise) {
            if (ctx.async === false)
              throw new core.$ZodAsyncError();
            return checkResult.then((checkResult2) => inst._zod.parse(checkResult2, ctx));
          }
          return inst._zod.parse(checkResult, ctx);
        };
        inst._zod.run = (payload, ctx) => {
          if (ctx.skipChecks) {
            return inst._zod.parse(payload, ctx);
          }
          if (ctx.direction === "backward") {
            const canary = inst._zod.parse({ value: payload.value, issues: [] }, { ...ctx, skipChecks: true });
            if (canary instanceof Promise) {
              return canary.then((canary2) => {
                return handleCanaryResult(canary2, payload, ctx);
              });
            }
            return handleCanaryResult(canary, payload, ctx);
          }
          const result = inst._zod.parse(payload, ctx);
          if (result instanceof Promise) {
            if (ctx.async === false)
              throw new core.$ZodAsyncError();
            return result.then((result2) => runChecks(result2, checks2, ctx));
          }
          return runChecks(result, checks2, ctx);
        };
      }
      inst["~standard"] = {
        validate: (value) => {
          try {
            const r = (0, parse_js_1.safeParse)(inst, value);
            return r.success ? { value: r.data } : { issues: r.error?.issues };
          } catch (_) {
            return (0, parse_js_1.safeParseAsync)(inst, value).then((r) => r.success ? { value: r.data } : { issues: r.error?.issues });
          }
        },
        vendor: "zod",
        version: 1
      };
    });
    var util_js_1 = require_util();
    Object.defineProperty(exports2, "clone", { enumerable: true, get: function() {
      return util_js_1.clone;
    } });
    exports2.$ZodString = core.$constructor("$ZodString", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.pattern = [...inst?._zod.bag?.patterns ?? []].pop() ?? regexes.string(inst._zod.bag);
      inst._zod.parse = (payload, _) => {
        if (def.coerce)
          try {
            payload.value = String(payload.value);
          } catch (_2) {
          }
        if (typeof payload.value === "string")
          return payload;
        payload.issues.push({
          expected: "string",
          code: "invalid_type",
          input: payload.value,
          inst
        });
        return payload;
      };
    });
    exports2.$ZodStringFormat = core.$constructor("$ZodStringFormat", (inst, def) => {
      checks.$ZodCheckStringFormat.init(inst, def);
      exports2.$ZodString.init(inst, def);
    });
    exports2.$ZodGUID = core.$constructor("$ZodGUID", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.guid);
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodUUID = core.$constructor("$ZodUUID", (inst, def) => {
      if (def.version) {
        const versionMap = {
          v1: 1,
          v2: 2,
          v3: 3,
          v4: 4,
          v5: 5,
          v6: 6,
          v7: 7,
          v8: 8
        };
        const v = versionMap[def.version];
        if (v === void 0)
          throw new Error(`Invalid UUID version: "${def.version}"`);
        def.pattern ?? (def.pattern = regexes.uuid(v));
      } else
        def.pattern ?? (def.pattern = regexes.uuid());
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodEmail = core.$constructor("$ZodEmail", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.email);
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodURL = core.$constructor("$ZodURL", (inst, def) => {
      exports2.$ZodStringFormat.init(inst, def);
      inst._zod.check = (payload) => {
        try {
          const trimmed = payload.value.trim();
          const url = new URL(trimmed);
          if (def.hostname) {
            def.hostname.lastIndex = 0;
            if (!def.hostname.test(url.hostname)) {
              payload.issues.push({
                code: "invalid_format",
                format: "url",
                note: "Invalid hostname",
                pattern: regexes.hostname.source,
                input: payload.value,
                inst,
                continue: !def.abort
              });
            }
          }
          if (def.protocol) {
            def.protocol.lastIndex = 0;
            if (!def.protocol.test(url.protocol.endsWith(":") ? url.protocol.slice(0, -1) : url.protocol)) {
              payload.issues.push({
                code: "invalid_format",
                format: "url",
                note: "Invalid protocol",
                pattern: def.protocol.source,
                input: payload.value,
                inst,
                continue: !def.abort
              });
            }
          }
          if (def.normalize) {
            payload.value = url.href;
          } else {
            payload.value = trimmed;
          }
          return;
        } catch (_) {
          payload.issues.push({
            code: "invalid_format",
            format: "url",
            input: payload.value,
            inst,
            continue: !def.abort
          });
        }
      };
    });
    exports2.$ZodEmoji = core.$constructor("$ZodEmoji", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.emoji());
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodNanoID = core.$constructor("$ZodNanoID", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.nanoid);
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodCUID = core.$constructor("$ZodCUID", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.cuid);
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodCUID2 = core.$constructor("$ZodCUID2", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.cuid2);
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodULID = core.$constructor("$ZodULID", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.ulid);
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodXID = core.$constructor("$ZodXID", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.xid);
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodKSUID = core.$constructor("$ZodKSUID", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.ksuid);
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodISODateTime = core.$constructor("$ZodISODateTime", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.datetime(def));
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodISODate = core.$constructor("$ZodISODate", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.date);
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodISOTime = core.$constructor("$ZodISOTime", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.time(def));
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodISODuration = core.$constructor("$ZodISODuration", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.duration);
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodIPv4 = core.$constructor("$ZodIPv4", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.ipv4);
      exports2.$ZodStringFormat.init(inst, def);
      inst._zod.onattach.push((inst2) => {
        const bag = inst2._zod.bag;
        bag.format = `ipv4`;
      });
    });
    exports2.$ZodIPv6 = core.$constructor("$ZodIPv6", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.ipv6);
      exports2.$ZodStringFormat.init(inst, def);
      inst._zod.onattach.push((inst2) => {
        const bag = inst2._zod.bag;
        bag.format = `ipv6`;
      });
      inst._zod.check = (payload) => {
        try {
          new URL(`http://[${payload.value}]`);
        } catch {
          payload.issues.push({
            code: "invalid_format",
            format: "ipv6",
            input: payload.value,
            inst,
            continue: !def.abort
          });
        }
      };
    });
    exports2.$ZodCIDRv4 = core.$constructor("$ZodCIDRv4", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.cidrv4);
      exports2.$ZodStringFormat.init(inst, def);
    });
    exports2.$ZodCIDRv6 = core.$constructor("$ZodCIDRv6", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.cidrv6);
      exports2.$ZodStringFormat.init(inst, def);
      inst._zod.check = (payload) => {
        const parts = payload.value.split("/");
        try {
          if (parts.length !== 2)
            throw new Error();
          const [address, prefix] = parts;
          if (!prefix)
            throw new Error();
          const prefixNum = Number(prefix);
          if (`${prefixNum}` !== prefix)
            throw new Error();
          if (prefixNum < 0 || prefixNum > 128)
            throw new Error();
          new URL(`http://[${address}]`);
        } catch {
          payload.issues.push({
            code: "invalid_format",
            format: "cidrv6",
            input: payload.value,
            inst,
            continue: !def.abort
          });
        }
      };
    });
    function isValidBase64(data) {
      if (data === "")
        return true;
      if (data.length % 4 !== 0)
        return false;
      try {
        atob(data);
        return true;
      } catch {
        return false;
      }
    }
    exports2.$ZodBase64 = core.$constructor("$ZodBase64", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.base64);
      exports2.$ZodStringFormat.init(inst, def);
      inst._zod.onattach.push((inst2) => {
        inst2._zod.bag.contentEncoding = "base64";
      });
      inst._zod.check = (payload) => {
        if (isValidBase64(payload.value))
          return;
        payload.issues.push({
          code: "invalid_format",
          format: "base64",
          input: payload.value,
          inst,
          continue: !def.abort
        });
      };
    });
    function isValidBase64URL(data) {
      if (!regexes.base64url.test(data))
        return false;
      const base64 = data.replace(/[-_]/g, (c) => c === "-" ? "+" : "/");
      const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
      return isValidBase64(padded);
    }
    exports2.$ZodBase64URL = core.$constructor("$ZodBase64URL", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.base64url);
      exports2.$ZodStringFormat.init(inst, def);
      inst._zod.onattach.push((inst2) => {
        inst2._zod.bag.contentEncoding = "base64url";
      });
      inst._zod.check = (payload) => {
        if (isValidBase64URL(payload.value))
          return;
        payload.issues.push({
          code: "invalid_format",
          format: "base64url",
          input: payload.value,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodE164 = core.$constructor("$ZodE164", (inst, def) => {
      def.pattern ?? (def.pattern = regexes.e164);
      exports2.$ZodStringFormat.init(inst, def);
    });
    function isValidJWT(token, algorithm = null) {
      try {
        const tokensParts = token.split(".");
        if (tokensParts.length !== 3)
          return false;
        const [header] = tokensParts;
        if (!header)
          return false;
        const parsedHeader = JSON.parse(atob(header));
        if ("typ" in parsedHeader && parsedHeader?.typ !== "JWT")
          return false;
        if (!parsedHeader.alg)
          return false;
        if (algorithm && (!("alg" in parsedHeader) || parsedHeader.alg !== algorithm))
          return false;
        return true;
      } catch {
        return false;
      }
    }
    exports2.$ZodJWT = core.$constructor("$ZodJWT", (inst, def) => {
      exports2.$ZodStringFormat.init(inst, def);
      inst._zod.check = (payload) => {
        if (isValidJWT(payload.value, def.alg))
          return;
        payload.issues.push({
          code: "invalid_format",
          format: "jwt",
          input: payload.value,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodCustomStringFormat = core.$constructor("$ZodCustomStringFormat", (inst, def) => {
      exports2.$ZodStringFormat.init(inst, def);
      inst._zod.check = (payload) => {
        if (def.fn(payload.value))
          return;
        payload.issues.push({
          code: "invalid_format",
          format: def.format,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      };
    });
    exports2.$ZodNumber = core.$constructor("$ZodNumber", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.pattern = inst._zod.bag.pattern ?? regexes.number;
      inst._zod.parse = (payload, _ctx) => {
        if (def.coerce)
          try {
            payload.value = Number(payload.value);
          } catch (_) {
          }
        const input = payload.value;
        if (typeof input === "number" && !Number.isNaN(input) && Number.isFinite(input)) {
          return payload;
        }
        const received = typeof input === "number" ? Number.isNaN(input) ? "NaN" : !Number.isFinite(input) ? "Infinity" : void 0 : void 0;
        payload.issues.push({
          expected: "number",
          code: "invalid_type",
          input,
          inst,
          ...received ? { received } : {}
        });
        return payload;
      };
    });
    exports2.$ZodNumberFormat = core.$constructor("$ZodNumber", (inst, def) => {
      checks.$ZodCheckNumberFormat.init(inst, def);
      exports2.$ZodNumber.init(inst, def);
    });
    exports2.$ZodBoolean = core.$constructor("$ZodBoolean", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.pattern = regexes.boolean;
      inst._zod.parse = (payload, _ctx) => {
        if (def.coerce)
          try {
            payload.value = Boolean(payload.value);
          } catch (_) {
          }
        const input = payload.value;
        if (typeof input === "boolean")
          return payload;
        payload.issues.push({
          expected: "boolean",
          code: "invalid_type",
          input,
          inst
        });
        return payload;
      };
    });
    exports2.$ZodBigInt = core.$constructor("$ZodBigInt", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.pattern = regexes.bigint;
      inst._zod.parse = (payload, _ctx) => {
        if (def.coerce)
          try {
            payload.value = BigInt(payload.value);
          } catch (_) {
          }
        if (typeof payload.value === "bigint")
          return payload;
        payload.issues.push({
          expected: "bigint",
          code: "invalid_type",
          input: payload.value,
          inst
        });
        return payload;
      };
    });
    exports2.$ZodBigIntFormat = core.$constructor("$ZodBigInt", (inst, def) => {
      checks.$ZodCheckBigIntFormat.init(inst, def);
      exports2.$ZodBigInt.init(inst, def);
    });
    exports2.$ZodSymbol = core.$constructor("$ZodSymbol", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, _ctx) => {
        const input = payload.value;
        if (typeof input === "symbol")
          return payload;
        payload.issues.push({
          expected: "symbol",
          code: "invalid_type",
          input,
          inst
        });
        return payload;
      };
    });
    exports2.$ZodUndefined = core.$constructor("$ZodUndefined", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.pattern = regexes.undefined;
      inst._zod.values = /* @__PURE__ */ new Set([void 0]);
      inst._zod.optin = "optional";
      inst._zod.optout = "optional";
      inst._zod.parse = (payload, _ctx) => {
        const input = payload.value;
        if (typeof input === "undefined")
          return payload;
        payload.issues.push({
          expected: "undefined",
          code: "invalid_type",
          input,
          inst
        });
        return payload;
      };
    });
    exports2.$ZodNull = core.$constructor("$ZodNull", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.pattern = regexes.null;
      inst._zod.values = /* @__PURE__ */ new Set([null]);
      inst._zod.parse = (payload, _ctx) => {
        const input = payload.value;
        if (input === null)
          return payload;
        payload.issues.push({
          expected: "null",
          code: "invalid_type",
          input,
          inst
        });
        return payload;
      };
    });
    exports2.$ZodAny = core.$constructor("$ZodAny", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload) => payload;
    });
    exports2.$ZodUnknown = core.$constructor("$ZodUnknown", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload) => payload;
    });
    exports2.$ZodNever = core.$constructor("$ZodNever", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, _ctx) => {
        payload.issues.push({
          expected: "never",
          code: "invalid_type",
          input: payload.value,
          inst
        });
        return payload;
      };
    });
    exports2.$ZodVoid = core.$constructor("$ZodVoid", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, _ctx) => {
        const input = payload.value;
        if (typeof input === "undefined")
          return payload;
        payload.issues.push({
          expected: "void",
          code: "invalid_type",
          input,
          inst
        });
        return payload;
      };
    });
    exports2.$ZodDate = core.$constructor("$ZodDate", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, _ctx) => {
        if (def.coerce) {
          try {
            payload.value = new Date(payload.value);
          } catch (_err) {
          }
        }
        const input = payload.value;
        const isDate = input instanceof Date;
        const isValidDate = isDate && !Number.isNaN(input.getTime());
        if (isValidDate)
          return payload;
        payload.issues.push({
          expected: "date",
          code: "invalid_type",
          input,
          ...isDate ? { received: "Invalid Date" } : {},
          inst
        });
        return payload;
      };
    });
    function handleArrayResult(result, final, index) {
      if (result.issues.length) {
        final.issues.push(...util.prefixIssues(index, result.issues));
      }
      final.value[index] = result.value;
    }
    exports2.$ZodArray = core.$constructor("$ZodArray", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, ctx) => {
        const input = payload.value;
        if (!Array.isArray(input)) {
          payload.issues.push({
            expected: "array",
            code: "invalid_type",
            input,
            inst
          });
          return payload;
        }
        payload.value = Array(input.length);
        const proms = [];
        for (let i = 0; i < input.length; i++) {
          const item = input[i];
          const result = def.element._zod.run({
            value: item,
            issues: []
          }, ctx);
          if (result instanceof Promise) {
            proms.push(result.then((result2) => handleArrayResult(result2, payload, i)));
          } else {
            handleArrayResult(result, payload, i);
          }
        }
        if (proms.length) {
          return Promise.all(proms).then(() => payload);
        }
        return payload;
      };
    });
    function handlePropertyResult(result, final, key, input) {
      if (result.issues.length) {
        final.issues.push(...util.prefixIssues(key, result.issues));
      }
      if (result.value === void 0) {
        if (key in input) {
          final.value[key] = void 0;
        }
      } else {
        final.value[key] = result.value;
      }
    }
    function normalizeDef(def) {
      const keys = Object.keys(def.shape);
      for (const k of keys) {
        if (!def.shape?.[k]?._zod?.traits?.has("$ZodType")) {
          throw new Error(`Invalid element at key "${k}": expected a Zod schema`);
        }
      }
      const okeys = util.optionalKeys(def.shape);
      return {
        ...def,
        keys,
        keySet: new Set(keys),
        numKeys: keys.length,
        optionalKeys: new Set(okeys)
      };
    }
    function handleCatchall(proms, input, payload, ctx, def, inst) {
      const unrecognized = [];
      const keySet = def.keySet;
      const _catchall = def.catchall._zod;
      const t = _catchall.def.type;
      for (const key of Object.keys(input)) {
        if (keySet.has(key))
          continue;
        if (t === "never") {
          unrecognized.push(key);
          continue;
        }
        const r = _catchall.run({ value: input[key], issues: [] }, ctx);
        if (r instanceof Promise) {
          proms.push(r.then((r2) => handlePropertyResult(r2, payload, key, input)));
        } else {
          handlePropertyResult(r, payload, key, input);
        }
      }
      if (unrecognized.length) {
        payload.issues.push({
          code: "unrecognized_keys",
          keys: unrecognized,
          input,
          inst
        });
      }
      if (!proms.length)
        return payload;
      return Promise.all(proms).then(() => {
        return payload;
      });
    }
    exports2.$ZodObject = core.$constructor("$ZodObject", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      const desc = Object.getOwnPropertyDescriptor(def, "shape");
      if (!desc?.get) {
        const sh = def.shape;
        Object.defineProperty(def, "shape", {
          get: () => {
            const newSh = { ...sh };
            Object.defineProperty(def, "shape", {
              value: newSh
            });
            return newSh;
          }
        });
      }
      const _normalized = util.cached(() => normalizeDef(def));
      util.defineLazy(inst._zod, "propValues", () => {
        const shape = def.shape;
        const propValues = {};
        for (const key in shape) {
          const field = shape[key]._zod;
          if (field.values) {
            propValues[key] ?? (propValues[key] = /* @__PURE__ */ new Set());
            for (const v of field.values)
              propValues[key].add(v);
          }
        }
        return propValues;
      });
      const isObject = util.isObject;
      const catchall = def.catchall;
      let value;
      inst._zod.parse = (payload, ctx) => {
        value ?? (value = _normalized.value);
        const input = payload.value;
        if (!isObject(input)) {
          payload.issues.push({
            expected: "object",
            code: "invalid_type",
            input,
            inst
          });
          return payload;
        }
        payload.value = {};
        const proms = [];
        const shape = value.shape;
        for (const key of value.keys) {
          const el = shape[key];
          const r = el._zod.run({ value: input[key], issues: [] }, ctx);
          if (r instanceof Promise) {
            proms.push(r.then((r2) => handlePropertyResult(r2, payload, key, input)));
          } else {
            handlePropertyResult(r, payload, key, input);
          }
        }
        if (!catchall) {
          return proms.length ? Promise.all(proms).then(() => payload) : payload;
        }
        return handleCatchall(proms, input, payload, ctx, _normalized.value, inst);
      };
    });
    exports2.$ZodObjectJIT = core.$constructor("$ZodObjectJIT", (inst, def) => {
      exports2.$ZodObject.init(inst, def);
      const superParse = inst._zod.parse;
      const _normalized = util.cached(() => normalizeDef(def));
      const generateFastpass = (shape) => {
        const doc = new doc_js_1.Doc(["shape", "payload", "ctx"]);
        const normalized = _normalized.value;
        const parseStr = (key) => {
          const k = util.esc(key);
          return `shape[${k}]._zod.run({ value: input[${k}], issues: [] }, ctx)`;
        };
        doc.write(`const input = payload.value;`);
        const ids = /* @__PURE__ */ Object.create(null);
        let counter = 0;
        for (const key of normalized.keys) {
          ids[key] = `key_${counter++}`;
        }
        doc.write(`const newResult = {};`);
        for (const key of normalized.keys) {
          const id = ids[key];
          const k = util.esc(key);
          doc.write(`const ${id} = ${parseStr(key)};`);
          doc.write(`
        if (${id}.issues.length) {
          payload.issues = payload.issues.concat(${id}.issues.map(iss => ({
            ...iss,
            path: iss.path ? [${k}, ...iss.path] : [${k}]
          })));
        }
        
        
        if (${id}.value === undefined) {
          if (${k} in input) {
            newResult[${k}] = undefined;
          }
        } else {
          newResult[${k}] = ${id}.value;
        }
        
      `);
        }
        doc.write(`payload.value = newResult;`);
        doc.write(`return payload;`);
        const fn = doc.compile();
        return (payload, ctx) => fn(shape, payload, ctx);
      };
      let fastpass;
      const isObject = util.isObject;
      const jit = !core.globalConfig.jitless;
      const allowsEval = util.allowsEval;
      const fastEnabled = jit && allowsEval.value;
      const catchall = def.catchall;
      let value;
      inst._zod.parse = (payload, ctx) => {
        value ?? (value = _normalized.value);
        const input = payload.value;
        if (!isObject(input)) {
          payload.issues.push({
            expected: "object",
            code: "invalid_type",
            input,
            inst
          });
          return payload;
        }
        if (jit && fastEnabled && ctx?.async === false && ctx.jitless !== true) {
          if (!fastpass)
            fastpass = generateFastpass(def.shape);
          payload = fastpass(payload, ctx);
          if (!catchall)
            return payload;
          return handleCatchall([], input, payload, ctx, value, inst);
        }
        return superParse(payload, ctx);
      };
    });
    function handleUnionResults(results, final, inst, ctx) {
      for (const result of results) {
        if (result.issues.length === 0) {
          final.value = result.value;
          return final;
        }
      }
      const nonaborted = results.filter((r) => !util.aborted(r));
      if (nonaborted.length === 1) {
        final.value = nonaborted[0].value;
        return nonaborted[0];
      }
      final.issues.push({
        code: "invalid_union",
        input: final.value,
        inst,
        errors: results.map((result) => result.issues.map((iss) => util.finalizeIssue(iss, ctx, core.config())))
      });
      return final;
    }
    exports2.$ZodUnion = core.$constructor("$ZodUnion", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      util.defineLazy(inst._zod, "optin", () => def.options.some((o) => o._zod.optin === "optional") ? "optional" : void 0);
      util.defineLazy(inst._zod, "optout", () => def.options.some((o) => o._zod.optout === "optional") ? "optional" : void 0);
      util.defineLazy(inst._zod, "values", () => {
        if (def.options.every((o) => o._zod.values)) {
          return new Set(def.options.flatMap((option) => Array.from(option._zod.values)));
        }
        return void 0;
      });
      util.defineLazy(inst._zod, "pattern", () => {
        if (def.options.every((o) => o._zod.pattern)) {
          const patterns = def.options.map((o) => o._zod.pattern);
          return new RegExp(`^(${patterns.map((p) => util.cleanRegex(p.source)).join("|")})$`);
        }
        return void 0;
      });
      const single = def.options.length === 1;
      const first = def.options[0]._zod.run;
      inst._zod.parse = (payload, ctx) => {
        if (single) {
          return first(payload, ctx);
        }
        let async = false;
        const results = [];
        for (const option of def.options) {
          const result = option._zod.run({
            value: payload.value,
            issues: []
          }, ctx);
          if (result instanceof Promise) {
            results.push(result);
            async = true;
          } else {
            if (result.issues.length === 0)
              return result;
            results.push(result);
          }
        }
        if (!async)
          return handleUnionResults(results, payload, inst, ctx);
        return Promise.all(results).then((results2) => {
          return handleUnionResults(results2, payload, inst, ctx);
        });
      };
    });
    exports2.$ZodDiscriminatedUnion = /* @__PURE__ */ core.$constructor("$ZodDiscriminatedUnion", (inst, def) => {
      exports2.$ZodUnion.init(inst, def);
      const _super = inst._zod.parse;
      util.defineLazy(inst._zod, "propValues", () => {
        const propValues = {};
        for (const option of def.options) {
          const pv = option._zod.propValues;
          if (!pv || Object.keys(pv).length === 0)
            throw new Error(`Invalid discriminated union option at index "${def.options.indexOf(option)}"`);
          for (const [k, v] of Object.entries(pv)) {
            if (!propValues[k])
              propValues[k] = /* @__PURE__ */ new Set();
            for (const val of v) {
              propValues[k].add(val);
            }
          }
        }
        return propValues;
      });
      const disc = util.cached(() => {
        const opts = def.options;
        const map = /* @__PURE__ */ new Map();
        for (const o of opts) {
          const values = o._zod.propValues?.[def.discriminator];
          if (!values || values.size === 0)
            throw new Error(`Invalid discriminated union option at index "${def.options.indexOf(o)}"`);
          for (const v of values) {
            if (map.has(v)) {
              throw new Error(`Duplicate discriminator value "${String(v)}"`);
            }
            map.set(v, o);
          }
        }
        return map;
      });
      inst._zod.parse = (payload, ctx) => {
        const input = payload.value;
        if (!util.isObject(input)) {
          payload.issues.push({
            code: "invalid_type",
            expected: "object",
            input,
            inst
          });
          return payload;
        }
        const opt = disc.value.get(input?.[def.discriminator]);
        if (opt) {
          return opt._zod.run(payload, ctx);
        }
        if (def.unionFallback) {
          return _super(payload, ctx);
        }
        payload.issues.push({
          code: "invalid_union",
          errors: [],
          note: "No matching discriminator",
          discriminator: def.discriminator,
          input,
          path: [def.discriminator],
          inst
        });
        return payload;
      };
    });
    exports2.$ZodIntersection = core.$constructor("$ZodIntersection", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, ctx) => {
        const input = payload.value;
        const left = def.left._zod.run({ value: input, issues: [] }, ctx);
        const right = def.right._zod.run({ value: input, issues: [] }, ctx);
        const async = left instanceof Promise || right instanceof Promise;
        if (async) {
          return Promise.all([left, right]).then(([left2, right2]) => {
            return handleIntersectionResults(payload, left2, right2);
          });
        }
        return handleIntersectionResults(payload, left, right);
      };
    });
    function mergeValues(a, b) {
      if (a === b) {
        return { valid: true, data: a };
      }
      if (a instanceof Date && b instanceof Date && +a === +b) {
        return { valid: true, data: a };
      }
      if (util.isPlainObject(a) && util.isPlainObject(b)) {
        const bKeys = Object.keys(b);
        const sharedKeys = Object.keys(a).filter((key) => bKeys.indexOf(key) !== -1);
        const newObj = { ...a, ...b };
        for (const key of sharedKeys) {
          const sharedValue = mergeValues(a[key], b[key]);
          if (!sharedValue.valid) {
            return {
              valid: false,
              mergeErrorPath: [key, ...sharedValue.mergeErrorPath]
            };
          }
          newObj[key] = sharedValue.data;
        }
        return { valid: true, data: newObj };
      }
      if (Array.isArray(a) && Array.isArray(b)) {
        if (a.length !== b.length) {
          return { valid: false, mergeErrorPath: [] };
        }
        const newArray = [];
        for (let index = 0; index < a.length; index++) {
          const itemA = a[index];
          const itemB = b[index];
          const sharedValue = mergeValues(itemA, itemB);
          if (!sharedValue.valid) {
            return {
              valid: false,
              mergeErrorPath: [index, ...sharedValue.mergeErrorPath]
            };
          }
          newArray.push(sharedValue.data);
        }
        return { valid: true, data: newArray };
      }
      return { valid: false, mergeErrorPath: [] };
    }
    function handleIntersectionResults(result, left, right) {
      if (left.issues.length) {
        result.issues.push(...left.issues);
      }
      if (right.issues.length) {
        result.issues.push(...right.issues);
      }
      if (util.aborted(result))
        return result;
      const merged = mergeValues(left.value, right.value);
      if (!merged.valid) {
        throw new Error(`Unmergable intersection. Error path: ${JSON.stringify(merged.mergeErrorPath)}`);
      }
      result.value = merged.data;
      return result;
    }
    exports2.$ZodTuple = core.$constructor("$ZodTuple", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      const items = def.items;
      const optStart = items.length - [...items].reverse().findIndex((item) => item._zod.optin !== "optional");
      inst._zod.parse = (payload, ctx) => {
        const input = payload.value;
        if (!Array.isArray(input)) {
          payload.issues.push({
            input,
            inst,
            expected: "tuple",
            code: "invalid_type"
          });
          return payload;
        }
        payload.value = [];
        const proms = [];
        if (!def.rest) {
          const tooBig = input.length > items.length;
          const tooSmall = input.length < optStart - 1;
          if (tooBig || tooSmall) {
            payload.issues.push({
              ...tooBig ? { code: "too_big", maximum: items.length } : { code: "too_small", minimum: items.length },
              input,
              inst,
              origin: "array"
            });
            return payload;
          }
        }
        let i = -1;
        for (const item of items) {
          i++;
          if (i >= input.length) {
            if (i >= optStart)
              continue;
          }
          const result = item._zod.run({
            value: input[i],
            issues: []
          }, ctx);
          if (result instanceof Promise) {
            proms.push(result.then((result2) => handleTupleResult(result2, payload, i)));
          } else {
            handleTupleResult(result, payload, i);
          }
        }
        if (def.rest) {
          const rest = input.slice(items.length);
          for (const el of rest) {
            i++;
            const result = def.rest._zod.run({
              value: el,
              issues: []
            }, ctx);
            if (result instanceof Promise) {
              proms.push(result.then((result2) => handleTupleResult(result2, payload, i)));
            } else {
              handleTupleResult(result, payload, i);
            }
          }
        }
        if (proms.length)
          return Promise.all(proms).then(() => payload);
        return payload;
      };
    });
    function handleTupleResult(result, final, index) {
      if (result.issues.length) {
        final.issues.push(...util.prefixIssues(index, result.issues));
      }
      final.value[index] = result.value;
    }
    exports2.$ZodRecord = core.$constructor("$ZodRecord", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, ctx) => {
        const input = payload.value;
        if (!util.isPlainObject(input)) {
          payload.issues.push({
            expected: "record",
            code: "invalid_type",
            input,
            inst
          });
          return payload;
        }
        const proms = [];
        if (def.keyType._zod.values) {
          const values = def.keyType._zod.values;
          payload.value = {};
          for (const key of values) {
            if (typeof key === "string" || typeof key === "number" || typeof key === "symbol") {
              const result = def.valueType._zod.run({ value: input[key], issues: [] }, ctx);
              if (result instanceof Promise) {
                proms.push(result.then((result2) => {
                  if (result2.issues.length) {
                    payload.issues.push(...util.prefixIssues(key, result2.issues));
                  }
                  payload.value[key] = result2.value;
                }));
              } else {
                if (result.issues.length) {
                  payload.issues.push(...util.prefixIssues(key, result.issues));
                }
                payload.value[key] = result.value;
              }
            }
          }
          let unrecognized;
          for (const key in input) {
            if (!values.has(key)) {
              unrecognized = unrecognized ?? [];
              unrecognized.push(key);
            }
          }
          if (unrecognized && unrecognized.length > 0) {
            payload.issues.push({
              code: "unrecognized_keys",
              input,
              inst,
              keys: unrecognized
            });
          }
        } else {
          payload.value = {};
          for (const key of Reflect.ownKeys(input)) {
            if (key === "__proto__")
              continue;
            const keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
            if (keyResult instanceof Promise) {
              throw new Error("Async schemas not supported in object keys currently");
            }
            if (keyResult.issues.length) {
              payload.issues.push({
                code: "invalid_key",
                origin: "record",
                issues: keyResult.issues.map((iss) => util.finalizeIssue(iss, ctx, core.config())),
                input: key,
                path: [key],
                inst
              });
              payload.value[keyResult.value] = keyResult.value;
              continue;
            }
            const result = def.valueType._zod.run({ value: input[key], issues: [] }, ctx);
            if (result instanceof Promise) {
              proms.push(result.then((result2) => {
                if (result2.issues.length) {
                  payload.issues.push(...util.prefixIssues(key, result2.issues));
                }
                payload.value[keyResult.value] = result2.value;
              }));
            } else {
              if (result.issues.length) {
                payload.issues.push(...util.prefixIssues(key, result.issues));
              }
              payload.value[keyResult.value] = result.value;
            }
          }
        }
        if (proms.length) {
          return Promise.all(proms).then(() => payload);
        }
        return payload;
      };
    });
    exports2.$ZodMap = core.$constructor("$ZodMap", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, ctx) => {
        const input = payload.value;
        if (!(input instanceof Map)) {
          payload.issues.push({
            expected: "map",
            code: "invalid_type",
            input,
            inst
          });
          return payload;
        }
        const proms = [];
        payload.value = /* @__PURE__ */ new Map();
        for (const [key, value] of input) {
          const keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
          const valueResult = def.valueType._zod.run({ value, issues: [] }, ctx);
          if (keyResult instanceof Promise || valueResult instanceof Promise) {
            proms.push(Promise.all([keyResult, valueResult]).then(([keyResult2, valueResult2]) => {
              handleMapResult(keyResult2, valueResult2, payload, key, input, inst, ctx);
            }));
          } else {
            handleMapResult(keyResult, valueResult, payload, key, input, inst, ctx);
          }
        }
        if (proms.length)
          return Promise.all(proms).then(() => payload);
        return payload;
      };
    });
    function handleMapResult(keyResult, valueResult, final, key, input, inst, ctx) {
      if (keyResult.issues.length) {
        if (util.propertyKeyTypes.has(typeof key)) {
          final.issues.push(...util.prefixIssues(key, keyResult.issues));
        } else {
          final.issues.push({
            code: "invalid_key",
            origin: "map",
            input,
            inst,
            issues: keyResult.issues.map((iss) => util.finalizeIssue(iss, ctx, core.config()))
          });
        }
      }
      if (valueResult.issues.length) {
        if (util.propertyKeyTypes.has(typeof key)) {
          final.issues.push(...util.prefixIssues(key, valueResult.issues));
        } else {
          final.issues.push({
            origin: "map",
            code: "invalid_element",
            input,
            inst,
            key,
            issues: valueResult.issues.map((iss) => util.finalizeIssue(iss, ctx, core.config()))
          });
        }
      }
      final.value.set(keyResult.value, valueResult.value);
    }
    exports2.$ZodSet = core.$constructor("$ZodSet", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, ctx) => {
        const input = payload.value;
        if (!(input instanceof Set)) {
          payload.issues.push({
            input,
            inst,
            expected: "set",
            code: "invalid_type"
          });
          return payload;
        }
        const proms = [];
        payload.value = /* @__PURE__ */ new Set();
        for (const item of input) {
          const result = def.valueType._zod.run({ value: item, issues: [] }, ctx);
          if (result instanceof Promise) {
            proms.push(result.then((result2) => handleSetResult(result2, payload)));
          } else
            handleSetResult(result, payload);
        }
        if (proms.length)
          return Promise.all(proms).then(() => payload);
        return payload;
      };
    });
    function handleSetResult(result, final) {
      if (result.issues.length) {
        final.issues.push(...result.issues);
      }
      final.value.add(result.value);
    }
    exports2.$ZodEnum = core.$constructor("$ZodEnum", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      const values = util.getEnumValues(def.entries);
      const valuesSet = new Set(values);
      inst._zod.values = valuesSet;
      inst._zod.pattern = new RegExp(`^(${values.filter((k) => util.propertyKeyTypes.has(typeof k)).map((o) => typeof o === "string" ? util.escapeRegex(o) : o.toString()).join("|")})$`);
      inst._zod.parse = (payload, _ctx) => {
        const input = payload.value;
        if (valuesSet.has(input)) {
          return payload;
        }
        payload.issues.push({
          code: "invalid_value",
          values,
          input,
          inst
        });
        return payload;
      };
    });
    exports2.$ZodLiteral = core.$constructor("$ZodLiteral", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      if (def.values.length === 0) {
        throw new Error("Cannot create literal schema with no valid values");
      }
      inst._zod.values = new Set(def.values);
      inst._zod.pattern = new RegExp(`^(${def.values.map((o) => typeof o === "string" ? util.escapeRegex(o) : o ? util.escapeRegex(o.toString()) : String(o)).join("|")})$`);
      inst._zod.parse = (payload, _ctx) => {
        const input = payload.value;
        if (inst._zod.values.has(input)) {
          return payload;
        }
        payload.issues.push({
          code: "invalid_value",
          values: def.values,
          input,
          inst
        });
        return payload;
      };
    });
    exports2.$ZodFile = core.$constructor("$ZodFile", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, _ctx) => {
        const input = payload.value;
        if (input instanceof File)
          return payload;
        payload.issues.push({
          expected: "file",
          code: "invalid_type",
          input,
          inst
        });
        return payload;
      };
    });
    exports2.$ZodTransform = core.$constructor("$ZodTransform", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, ctx) => {
        if (ctx.direction === "backward") {
          throw new core.$ZodEncodeError(inst.constructor.name);
        }
        const _out = def.transform(payload.value, payload);
        if (ctx.async) {
          const output = _out instanceof Promise ? _out : Promise.resolve(_out);
          return output.then((output2) => {
            payload.value = output2;
            return payload;
          });
        }
        if (_out instanceof Promise) {
          throw new core.$ZodAsyncError();
        }
        payload.value = _out;
        return payload;
      };
    });
    function handleOptionalResult(result, input) {
      if (result.issues.length && input === void 0) {
        return { issues: [], value: void 0 };
      }
      return result;
    }
    exports2.$ZodOptional = core.$constructor("$ZodOptional", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.optin = "optional";
      inst._zod.optout = "optional";
      util.defineLazy(inst._zod, "values", () => {
        return def.innerType._zod.values ? /* @__PURE__ */ new Set([...def.innerType._zod.values, void 0]) : void 0;
      });
      util.defineLazy(inst._zod, "pattern", () => {
        const pattern = def.innerType._zod.pattern;
        return pattern ? new RegExp(`^(${util.cleanRegex(pattern.source)})?$`) : void 0;
      });
      inst._zod.parse = (payload, ctx) => {
        if (def.innerType._zod.optin === "optional") {
          const result = def.innerType._zod.run(payload, ctx);
          if (result instanceof Promise)
            return result.then((r) => handleOptionalResult(r, payload.value));
          return handleOptionalResult(result, payload.value);
        }
        if (payload.value === void 0) {
          return payload;
        }
        return def.innerType._zod.run(payload, ctx);
      };
    });
    exports2.$ZodNullable = core.$constructor("$ZodNullable", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      util.defineLazy(inst._zod, "optin", () => def.innerType._zod.optin);
      util.defineLazy(inst._zod, "optout", () => def.innerType._zod.optout);
      util.defineLazy(inst._zod, "pattern", () => {
        const pattern = def.innerType._zod.pattern;
        return pattern ? new RegExp(`^(${util.cleanRegex(pattern.source)}|null)$`) : void 0;
      });
      util.defineLazy(inst._zod, "values", () => {
        return def.innerType._zod.values ? /* @__PURE__ */ new Set([...def.innerType._zod.values, null]) : void 0;
      });
      inst._zod.parse = (payload, ctx) => {
        if (payload.value === null)
          return payload;
        return def.innerType._zod.run(payload, ctx);
      };
    });
    exports2.$ZodDefault = core.$constructor("$ZodDefault", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.optin = "optional";
      util.defineLazy(inst._zod, "values", () => def.innerType._zod.values);
      inst._zod.parse = (payload, ctx) => {
        if (ctx.direction === "backward") {
          return def.innerType._zod.run(payload, ctx);
        }
        if (payload.value === void 0) {
          payload.value = def.defaultValue;
          return payload;
        }
        const result = def.innerType._zod.run(payload, ctx);
        if (result instanceof Promise) {
          return result.then((result2) => handleDefaultResult(result2, def));
        }
        return handleDefaultResult(result, def);
      };
    });
    function handleDefaultResult(payload, def) {
      if (payload.value === void 0) {
        payload.value = def.defaultValue;
      }
      return payload;
    }
    exports2.$ZodPrefault = core.$constructor("$ZodPrefault", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.optin = "optional";
      util.defineLazy(inst._zod, "values", () => def.innerType._zod.values);
      inst._zod.parse = (payload, ctx) => {
        if (ctx.direction === "backward") {
          return def.innerType._zod.run(payload, ctx);
        }
        if (payload.value === void 0) {
          payload.value = def.defaultValue;
        }
        return def.innerType._zod.run(payload, ctx);
      };
    });
    exports2.$ZodNonOptional = core.$constructor("$ZodNonOptional", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      util.defineLazy(inst._zod, "values", () => {
        const v = def.innerType._zod.values;
        return v ? new Set([...v].filter((x) => x !== void 0)) : void 0;
      });
      inst._zod.parse = (payload, ctx) => {
        const result = def.innerType._zod.run(payload, ctx);
        if (result instanceof Promise) {
          return result.then((result2) => handleNonOptionalResult(result2, inst));
        }
        return handleNonOptionalResult(result, inst);
      };
    });
    function handleNonOptionalResult(payload, inst) {
      if (!payload.issues.length && payload.value === void 0) {
        payload.issues.push({
          code: "invalid_type",
          expected: "nonoptional",
          input: payload.value,
          inst
        });
      }
      return payload;
    }
    exports2.$ZodSuccess = core.$constructor("$ZodSuccess", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, ctx) => {
        if (ctx.direction === "backward") {
          throw new core.$ZodEncodeError("ZodSuccess");
        }
        const result = def.innerType._zod.run(payload, ctx);
        if (result instanceof Promise) {
          return result.then((result2) => {
            payload.value = result2.issues.length === 0;
            return payload;
          });
        }
        payload.value = result.issues.length === 0;
        return payload;
      };
    });
    exports2.$ZodCatch = core.$constructor("$ZodCatch", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      util.defineLazy(inst._zod, "optin", () => def.innerType._zod.optin);
      util.defineLazy(inst._zod, "optout", () => def.innerType._zod.optout);
      util.defineLazy(inst._zod, "values", () => def.innerType._zod.values);
      inst._zod.parse = (payload, ctx) => {
        if (ctx.direction === "backward") {
          return def.innerType._zod.run(payload, ctx);
        }
        const result = def.innerType._zod.run(payload, ctx);
        if (result instanceof Promise) {
          return result.then((result2) => {
            payload.value = result2.value;
            if (result2.issues.length) {
              payload.value = def.catchValue({
                ...payload,
                error: {
                  issues: result2.issues.map((iss) => util.finalizeIssue(iss, ctx, core.config()))
                },
                input: payload.value
              });
              payload.issues = [];
            }
            return payload;
          });
        }
        payload.value = result.value;
        if (result.issues.length) {
          payload.value = def.catchValue({
            ...payload,
            error: {
              issues: result.issues.map((iss) => util.finalizeIssue(iss, ctx, core.config()))
            },
            input: payload.value
          });
          payload.issues = [];
        }
        return payload;
      };
    });
    exports2.$ZodNaN = core.$constructor("$ZodNaN", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, _ctx) => {
        if (typeof payload.value !== "number" || !Number.isNaN(payload.value)) {
          payload.issues.push({
            input: payload.value,
            inst,
            expected: "nan",
            code: "invalid_type"
          });
          return payload;
        }
        return payload;
      };
    });
    exports2.$ZodPipe = core.$constructor("$ZodPipe", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      util.defineLazy(inst._zod, "values", () => def.in._zod.values);
      util.defineLazy(inst._zod, "optin", () => def.in._zod.optin);
      util.defineLazy(inst._zod, "optout", () => def.out._zod.optout);
      util.defineLazy(inst._zod, "propValues", () => def.in._zod.propValues);
      inst._zod.parse = (payload, ctx) => {
        if (ctx.direction === "backward") {
          const right = def.out._zod.run(payload, ctx);
          if (right instanceof Promise) {
            return right.then((right2) => handlePipeResult(right2, def.in, ctx));
          }
          return handlePipeResult(right, def.in, ctx);
        }
        const left = def.in._zod.run(payload, ctx);
        if (left instanceof Promise) {
          return left.then((left2) => handlePipeResult(left2, def.out, ctx));
        }
        return handlePipeResult(left, def.out, ctx);
      };
    });
    function handlePipeResult(left, next2, ctx) {
      if (left.issues.length) {
        left.aborted = true;
        return left;
      }
      return next2._zod.run({ value: left.value, issues: left.issues }, ctx);
    }
    exports2.$ZodCodec = core.$constructor("$ZodCodec", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      util.defineLazy(inst._zod, "values", () => def.in._zod.values);
      util.defineLazy(inst._zod, "optin", () => def.in._zod.optin);
      util.defineLazy(inst._zod, "optout", () => def.out._zod.optout);
      util.defineLazy(inst._zod, "propValues", () => def.in._zod.propValues);
      inst._zod.parse = (payload, ctx) => {
        const direction = ctx.direction || "forward";
        if (direction === "forward") {
          const left = def.in._zod.run(payload, ctx);
          if (left instanceof Promise) {
            return left.then((left2) => handleCodecAResult(left2, def, ctx));
          }
          return handleCodecAResult(left, def, ctx);
        } else {
          const right = def.out._zod.run(payload, ctx);
          if (right instanceof Promise) {
            return right.then((right2) => handleCodecAResult(right2, def, ctx));
          }
          return handleCodecAResult(right, def, ctx);
        }
      };
    });
    function handleCodecAResult(result, def, ctx) {
      if (result.issues.length) {
        result.aborted = true;
        return result;
      }
      const direction = ctx.direction || "forward";
      if (direction === "forward") {
        const transformed = def.transform(result.value, result);
        if (transformed instanceof Promise) {
          return transformed.then((value) => handleCodecTxResult(result, value, def.out, ctx));
        }
        return handleCodecTxResult(result, transformed, def.out, ctx);
      } else {
        const transformed = def.reverseTransform(result.value, result);
        if (transformed instanceof Promise) {
          return transformed.then((value) => handleCodecTxResult(result, value, def.in, ctx));
        }
        return handleCodecTxResult(result, transformed, def.in, ctx);
      }
    }
    function handleCodecTxResult(left, value, nextSchema, ctx) {
      if (left.issues.length) {
        left.aborted = true;
        return left;
      }
      return nextSchema._zod.run({ value, issues: left.issues }, ctx);
    }
    exports2.$ZodReadonly = core.$constructor("$ZodReadonly", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      util.defineLazy(inst._zod, "propValues", () => def.innerType._zod.propValues);
      util.defineLazy(inst._zod, "values", () => def.innerType._zod.values);
      util.defineLazy(inst._zod, "optin", () => def.innerType._zod.optin);
      util.defineLazy(inst._zod, "optout", () => def.innerType._zod.optout);
      inst._zod.parse = (payload, ctx) => {
        if (ctx.direction === "backward") {
          return def.innerType._zod.run(payload, ctx);
        }
        const result = def.innerType._zod.run(payload, ctx);
        if (result instanceof Promise) {
          return result.then(handleReadonlyResult);
        }
        return handleReadonlyResult(result);
      };
    });
    function handleReadonlyResult(payload) {
      payload.value = Object.freeze(payload.value);
      return payload;
    }
    exports2.$ZodTemplateLiteral = core.$constructor("$ZodTemplateLiteral", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      const regexParts = [];
      for (const part of def.parts) {
        if (typeof part === "object" && part !== null) {
          if (!part._zod.pattern) {
            throw new Error(`Invalid template literal part, no pattern found: ${[...part._zod.traits].shift()}`);
          }
          const source = part._zod.pattern instanceof RegExp ? part._zod.pattern.source : part._zod.pattern;
          if (!source)
            throw new Error(`Invalid template literal part: ${part._zod.traits}`);
          const start = source.startsWith("^") ? 1 : 0;
          const end = source.endsWith("$") ? source.length - 1 : source.length;
          regexParts.push(source.slice(start, end));
        } else if (part === null || util.primitiveTypes.has(typeof part)) {
          regexParts.push(util.escapeRegex(`${part}`));
        } else {
          throw new Error(`Invalid template literal part: ${part}`);
        }
      }
      inst._zod.pattern = new RegExp(`^${regexParts.join("")}$`);
      inst._zod.parse = (payload, _ctx) => {
        if (typeof payload.value !== "string") {
          payload.issues.push({
            input: payload.value,
            inst,
            expected: "template_literal",
            code: "invalid_type"
          });
          return payload;
        }
        inst._zod.pattern.lastIndex = 0;
        if (!inst._zod.pattern.test(payload.value)) {
          payload.issues.push({
            input: payload.value,
            inst,
            code: "invalid_format",
            format: def.format ?? "template_literal",
            pattern: inst._zod.pattern.source
          });
          return payload;
        }
        return payload;
      };
    });
    exports2.$ZodFunction = core.$constructor("$ZodFunction", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._def = def;
      inst._zod.def = def;
      inst.implement = (func) => {
        if (typeof func !== "function") {
          throw new Error("implement() must be called with a function");
        }
        return function(...args) {
          const parsedArgs = inst._def.input ? (0, parse_js_1.parse)(inst._def.input, args) : args;
          const result = Reflect.apply(func, this, parsedArgs);
          if (inst._def.output) {
            return (0, parse_js_1.parse)(inst._def.output, result);
          }
          return result;
        };
      };
      inst.implementAsync = (func) => {
        if (typeof func !== "function") {
          throw new Error("implementAsync() must be called with a function");
        }
        return async function(...args) {
          const parsedArgs = inst._def.input ? await (0, parse_js_1.parseAsync)(inst._def.input, args) : args;
          const result = await Reflect.apply(func, this, parsedArgs);
          if (inst._def.output) {
            return await (0, parse_js_1.parseAsync)(inst._def.output, result);
          }
          return result;
        };
      };
      inst._zod.parse = (payload, _ctx) => {
        if (typeof payload.value !== "function") {
          payload.issues.push({
            code: "invalid_type",
            expected: "function",
            input: payload.value,
            inst
          });
          return payload;
        }
        const hasPromiseOutput = inst._def.output && inst._def.output._zod.def.type === "promise";
        if (hasPromiseOutput) {
          payload.value = inst.implementAsync(payload.value);
        } else {
          payload.value = inst.implement(payload.value);
        }
        return payload;
      };
      inst.input = (...args) => {
        const F = inst.constructor;
        if (Array.isArray(args[0])) {
          return new F({
            type: "function",
            input: new exports2.$ZodTuple({
              type: "tuple",
              items: args[0],
              rest: args[1]
            }),
            output: inst._def.output
          });
        }
        return new F({
          type: "function",
          input: args[0],
          output: inst._def.output
        });
      };
      inst.output = (output) => {
        const F = inst.constructor;
        return new F({
          type: "function",
          input: inst._def.input,
          output
        });
      };
      return inst;
    });
    exports2.$ZodPromise = core.$constructor("$ZodPromise", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, ctx) => {
        return Promise.resolve(payload.value).then((inner) => def.innerType._zod.run({ value: inner, issues: [] }, ctx));
      };
    });
    exports2.$ZodLazy = core.$constructor("$ZodLazy", (inst, def) => {
      exports2.$ZodType.init(inst, def);
      util.defineLazy(inst._zod, "innerType", () => def.getter());
      util.defineLazy(inst._zod, "pattern", () => inst._zod.innerType._zod.pattern);
      util.defineLazy(inst._zod, "propValues", () => inst._zod.innerType._zod.propValues);
      util.defineLazy(inst._zod, "optin", () => inst._zod.innerType._zod.optin ?? void 0);
      util.defineLazy(inst._zod, "optout", () => inst._zod.innerType._zod.optout ?? void 0);
      inst._zod.parse = (payload, ctx) => {
        const inner = inst._zod.innerType;
        return inner._zod.run(payload, ctx);
      };
    });
    exports2.$ZodCustom = core.$constructor("$ZodCustom", (inst, def) => {
      checks.$ZodCheck.init(inst, def);
      exports2.$ZodType.init(inst, def);
      inst._zod.parse = (payload, _) => {
        return payload;
      };
      inst._zod.check = (payload) => {
        const input = payload.value;
        const r = def.fn(input);
        if (r instanceof Promise) {
          return r.then((r2) => handleRefineResult(r2, payload, input, inst));
        }
        handleRefineResult(r, payload, input, inst);
        return;
      };
    });
    function handleRefineResult(result, payload, input, inst) {
      if (!result) {
        const _iss = {
          code: "custom",
          input,
          inst,
          // incorporates params.error into issue reporting
          path: [...inst._zod.def.path ?? []],
          // incorporates params.error into issue reporting
          continue: !inst._zod.def.abort
          // params: inst._zod.def.params,
        };
        if (inst._zod.def.params)
          _iss.params = inst._zod.def.params;
        payload.issues.push(util.issue(_iss));
      }
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ar.cjs
var require_ar = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ar.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\u062D\u0631\u0641", verb: "\u0623\u0646 \u064A\u062D\u0648\u064A" },
        file: { unit: "\u0628\u0627\u064A\u062A", verb: "\u0623\u0646 \u064A\u062D\u0648\u064A" },
        array: { unit: "\u0639\u0646\u0635\u0631", verb: "\u0623\u0646 \u064A\u062D\u0648\u064A" },
        set: { unit: "\u0639\u0646\u0635\u0631", verb: "\u0623\u0646 \u064A\u062D\u0648\u064A" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "number";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "array";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u0645\u062F\u062E\u0644",
        email: "\u0628\u0631\u064A\u062F \u0625\u0644\u0643\u062A\u0631\u0648\u0646\u064A",
        url: "\u0631\u0627\u0628\u0637",
        emoji: "\u0625\u064A\u0645\u0648\u062C\u064A",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "\u062A\u0627\u0631\u064A\u062E \u0648\u0648\u0642\u062A \u0628\u0645\u0639\u064A\u0627\u0631 ISO",
        date: "\u062A\u0627\u0631\u064A\u062E \u0628\u0645\u0639\u064A\u0627\u0631 ISO",
        time: "\u0648\u0642\u062A \u0628\u0645\u0639\u064A\u0627\u0631 ISO",
        duration: "\u0645\u062F\u0629 \u0628\u0645\u0639\u064A\u0627\u0631 ISO",
        ipv4: "\u0639\u0646\u0648\u0627\u0646 IPv4",
        ipv6: "\u0639\u0646\u0648\u0627\u0646 IPv6",
        cidrv4: "\u0645\u062F\u0649 \u0639\u0646\u0627\u0648\u064A\u0646 \u0628\u0635\u064A\u063A\u0629 IPv4",
        cidrv6: "\u0645\u062F\u0649 \u0639\u0646\u0627\u0648\u064A\u0646 \u0628\u0635\u064A\u063A\u0629 IPv6",
        base64: "\u0646\u064E\u0635 \u0628\u062A\u0631\u0645\u064A\u0632 base64-encoded",
        base64url: "\u0646\u064E\u0635 \u0628\u062A\u0631\u0645\u064A\u0632 base64url-encoded",
        json_string: "\u0646\u064E\u0635 \u0639\u0644\u0649 \u0647\u064A\u0626\u0629 JSON",
        e164: "\u0631\u0642\u0645 \u0647\u0627\u062A\u0641 \u0628\u0645\u0639\u064A\u0627\u0631 E.164",
        jwt: "JWT",
        template_literal: "\u0645\u062F\u062E\u0644"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u0645\u062F\u062E\u0644\u0627\u062A \u063A\u064A\u0631 \u0645\u0642\u0628\u0648\u0644\u0629: \u064A\u0641\u062A\u0631\u0636 \u0625\u062F\u062E\u0627\u0644 ${issue.expected}\u060C \u0648\u0644\u0643\u0646 \u062A\u0645 \u0625\u062F\u062E\u0627\u0644 ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u0645\u062F\u062E\u0644\u0627\u062A \u063A\u064A\u0631 \u0645\u0642\u0628\u0648\u0644\u0629: \u064A\u0641\u062A\u0631\u0636 \u0625\u062F\u062E\u0627\u0644 ${util.stringifyPrimitive(issue.values[0])}`;
            return `\u0627\u062E\u062A\u064A\u0627\u0631 \u063A\u064A\u0631 \u0645\u0642\u0628\u0648\u0644: \u064A\u062A\u0648\u0642\u0639 \u0627\u0646\u062A\u0642\u0627\u0621 \u0623\u062D\u062F \u0647\u0630\u0647 \u0627\u0644\u062E\u064A\u0627\u0631\u0627\u062A: ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return ` \u0623\u0643\u0628\u0631 \u0645\u0646 \u0627\u0644\u0644\u0627\u0632\u0645: \u064A\u0641\u062A\u0631\u0636 \u0623\u0646 \u062A\u0643\u0648\u0646 ${issue.origin ?? "\u0627\u0644\u0642\u064A\u0645\u0629"} ${adj} ${issue.maximum.toString()} ${sizing.unit ?? "\u0639\u0646\u0635\u0631"}`;
            return `\u0623\u0643\u0628\u0631 \u0645\u0646 \u0627\u0644\u0644\u0627\u0632\u0645: \u064A\u0641\u062A\u0631\u0636 \u0623\u0646 \u062A\u0643\u0648\u0646 ${issue.origin ?? "\u0627\u0644\u0642\u064A\u0645\u0629"} ${adj} ${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u0623\u0635\u063A\u0631 \u0645\u0646 \u0627\u0644\u0644\u0627\u0632\u0645: \u064A\u0641\u062A\u0631\u0636 \u0644\u0640 ${issue.origin} \u0623\u0646 \u064A\u0643\u0648\u0646 ${adj} ${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `\u0623\u0635\u063A\u0631 \u0645\u0646 \u0627\u0644\u0644\u0627\u0632\u0645: \u064A\u0641\u062A\u0631\u0636 \u0644\u0640 ${issue.origin} \u0623\u0646 \u064A\u0643\u0648\u0646 ${adj} ${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `\u0646\u064E\u0635 \u063A\u064A\u0631 \u0645\u0642\u0628\u0648\u0644: \u064A\u062C\u0628 \u0623\u0646 \u064A\u0628\u062F\u0623 \u0628\u0640 "${issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `\u0646\u064E\u0635 \u063A\u064A\u0631 \u0645\u0642\u0628\u0648\u0644: \u064A\u062C\u0628 \u0623\u0646 \u064A\u0646\u062A\u0647\u064A \u0628\u0640 "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `\u0646\u064E\u0635 \u063A\u064A\u0631 \u0645\u0642\u0628\u0648\u0644: \u064A\u062C\u0628 \u0623\u0646 \u064A\u062A\u0636\u0645\u0651\u064E\u0646 "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `\u0646\u064E\u0635 \u063A\u064A\u0631 \u0645\u0642\u0628\u0648\u0644: \u064A\u062C\u0628 \u0623\u0646 \u064A\u0637\u0627\u0628\u0642 \u0627\u0644\u0646\u0645\u0637 ${_issue.pattern}`;
            return `${Nouns[_issue.format] ?? issue.format} \u063A\u064A\u0631 \u0645\u0642\u0628\u0648\u0644`;
          }
          case "not_multiple_of":
            return `\u0631\u0642\u0645 \u063A\u064A\u0631 \u0645\u0642\u0628\u0648\u0644: \u064A\u062C\u0628 \u0623\u0646 \u064A\u0643\u0648\u0646 \u0645\u0646 \u0645\u0636\u0627\u0639\u0641\u0627\u062A ${issue.divisor}`;
          case "unrecognized_keys":
            return `\u0645\u0639\u0631\u0641${issue.keys.length > 1 ? "\u0627\u062A" : ""} \u063A\u0631\u064A\u0628${issue.keys.length > 1 ? "\u0629" : ""}: ${util.joinValues(issue.keys, "\u060C ")}`;
          case "invalid_key":
            return `\u0645\u0639\u0631\u0641 \u063A\u064A\u0631 \u0645\u0642\u0628\u0648\u0644 \u0641\u064A ${issue.origin}`;
          case "invalid_union":
            return "\u0645\u062F\u062E\u0644 \u063A\u064A\u0631 \u0645\u0642\u0628\u0648\u0644";
          case "invalid_element":
            return `\u0645\u062F\u062E\u0644 \u063A\u064A\u0631 \u0645\u0642\u0628\u0648\u0644 \u0641\u064A ${issue.origin}`;
          default:
            return "\u0645\u062F\u062E\u0644 \u063A\u064A\u0631 \u0645\u0642\u0628\u0648\u0644";
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/az.cjs
var require_az = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/az.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "simvol", verb: "olmal\u0131d\u0131r" },
        file: { unit: "bayt", verb: "olmal\u0131d\u0131r" },
        array: { unit: "element", verb: "olmal\u0131d\u0131r" },
        set: { unit: "element", verb: "olmal\u0131d\u0131r" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "number";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "array";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "input",
        email: "email address",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO datetime",
        date: "ISO date",
        time: "ISO time",
        duration: "ISO duration",
        ipv4: "IPv4 address",
        ipv6: "IPv6 address",
        cidrv4: "IPv4 range",
        cidrv6: "IPv6 range",
        base64: "base64-encoded string",
        base64url: "base64url-encoded string",
        json_string: "JSON string",
        e164: "E.164 number",
        jwt: "JWT",
        template_literal: "input"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Yanl\u0131\u015F d\u0259y\u0259r: g\xF6zl\u0259nil\u0259n ${issue.expected}, daxil olan ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Yanl\u0131\u015F d\u0259y\u0259r: g\xF6zl\u0259nil\u0259n ${util.stringifyPrimitive(issue.values[0])}`;
            return `Yanl\u0131\u015F se\xE7im: a\u015Fa\u011F\u0131dak\u0131lardan biri olmal\u0131d\u0131r: ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\xC7ox b\xF6y\xFCk: g\xF6zl\u0259nil\u0259n ${issue.origin ?? "d\u0259y\u0259r"} ${adj}${issue.maximum.toString()} ${sizing.unit ?? "element"}`;
            return `\xC7ox b\xF6y\xFCk: g\xF6zl\u0259nil\u0259n ${issue.origin ?? "d\u0259y\u0259r"} ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\xC7ox ki\xE7ik: g\xF6zl\u0259nil\u0259n ${issue.origin} ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            return `\xC7ox ki\xE7ik: g\xF6zl\u0259nil\u0259n ${issue.origin} ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Yanl\u0131\u015F m\u0259tn: "${_issue.prefix}" il\u0259 ba\u015Flamal\u0131d\u0131r`;
            if (_issue.format === "ends_with")
              return `Yanl\u0131\u015F m\u0259tn: "${_issue.suffix}" il\u0259 bitm\u0259lidir`;
            if (_issue.format === "includes")
              return `Yanl\u0131\u015F m\u0259tn: "${_issue.includes}" daxil olmal\u0131d\u0131r`;
            if (_issue.format === "regex")
              return `Yanl\u0131\u015F m\u0259tn: ${_issue.pattern} \u015Fablonuna uy\u011Fun olmal\u0131d\u0131r`;
            return `Yanl\u0131\u015F ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Yanl\u0131\u015F \u0259d\u0259d: ${issue.divisor} il\u0259 b\xF6l\xFCn\u0259 bil\u0259n olmal\u0131d\u0131r`;
          case "unrecognized_keys":
            return `Tan\u0131nmayan a\xE7ar${issue.keys.length > 1 ? "lar" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `${issue.origin} daxilind\u0259 yanl\u0131\u015F a\xE7ar`;
          case "invalid_union":
            return "Yanl\u0131\u015F d\u0259y\u0259r";
          case "invalid_element":
            return `${issue.origin} daxilind\u0259 yanl\u0131\u015F d\u0259y\u0259r`;
          default:
            return `Yanl\u0131\u015F d\u0259y\u0259r`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/be.cjs
var require_be = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/be.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    function getBelarusianPlural(count, one, few, many) {
      const absCount = Math.abs(count);
      const lastDigit = absCount % 10;
      const lastTwoDigits = absCount % 100;
      if (lastTwoDigits >= 11 && lastTwoDigits <= 19) {
        return many;
      }
      if (lastDigit === 1) {
        return one;
      }
      if (lastDigit >= 2 && lastDigit <= 4) {
        return few;
      }
      return many;
    }
    var error = () => {
      const Sizable = {
        string: {
          unit: {
            one: "\u0441\u0456\u043C\u0432\u0430\u043B",
            few: "\u0441\u0456\u043C\u0432\u0430\u043B\u044B",
            many: "\u0441\u0456\u043C\u0432\u0430\u043B\u0430\u045E"
          },
          verb: "\u043C\u0435\u0446\u044C"
        },
        array: {
          unit: {
            one: "\u044D\u043B\u0435\u043C\u0435\u043D\u0442",
            few: "\u044D\u043B\u0435\u043C\u0435\u043D\u0442\u044B",
            many: "\u044D\u043B\u0435\u043C\u0435\u043D\u0442\u0430\u045E"
          },
          verb: "\u043C\u0435\u0446\u044C"
        },
        set: {
          unit: {
            one: "\u044D\u043B\u0435\u043C\u0435\u043D\u0442",
            few: "\u044D\u043B\u0435\u043C\u0435\u043D\u0442\u044B",
            many: "\u044D\u043B\u0435\u043C\u0435\u043D\u0442\u0430\u045E"
          },
          verb: "\u043C\u0435\u0446\u044C"
        },
        file: {
          unit: {
            one: "\u0431\u0430\u0439\u0442",
            few: "\u0431\u0430\u0439\u0442\u044B",
            many: "\u0431\u0430\u0439\u0442\u0430\u045E"
          },
          verb: "\u043C\u0435\u0446\u044C"
        }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "\u043B\u0456\u043A";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "\u043C\u0430\u0441\u0456\u045E";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u0443\u0432\u043E\u0434",
        email: "email \u0430\u0434\u0440\u0430\u0441",
        url: "URL",
        emoji: "\u044D\u043C\u043E\u0434\u0437\u0456",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO \u0434\u0430\u0442\u0430 \u0456 \u0447\u0430\u0441",
        date: "ISO \u0434\u0430\u0442\u0430",
        time: "ISO \u0447\u0430\u0441",
        duration: "ISO \u043F\u0440\u0430\u0446\u044F\u0433\u043B\u0430\u0441\u0446\u044C",
        ipv4: "IPv4 \u0430\u0434\u0440\u0430\u0441",
        ipv6: "IPv6 \u0430\u0434\u0440\u0430\u0441",
        cidrv4: "IPv4 \u0434\u044B\u044F\u043F\u0430\u0437\u043E\u043D",
        cidrv6: "IPv6 \u0434\u044B\u044F\u043F\u0430\u0437\u043E\u043D",
        base64: "\u0440\u0430\u0434\u043E\u043A \u0443 \u0444\u0430\u0440\u043C\u0430\u0446\u0435 base64",
        base64url: "\u0440\u0430\u0434\u043E\u043A \u0443 \u0444\u0430\u0440\u043C\u0430\u0446\u0435 base64url",
        json_string: "JSON \u0440\u0430\u0434\u043E\u043A",
        e164: "\u043D\u0443\u043C\u0430\u0440 E.164",
        jwt: "JWT",
        template_literal: "\u0443\u0432\u043E\u0434"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u041D\u044F\u043F\u0440\u0430\u0432\u0456\u043B\u044C\u043D\u044B \u045E\u0432\u043E\u0434: \u0447\u0430\u043A\u0430\u045E\u0441\u044F ${issue.expected}, \u0430\u0442\u0440\u044B\u043C\u0430\u043D\u0430 ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u041D\u044F\u043F\u0440\u0430\u0432\u0456\u043B\u044C\u043D\u044B \u045E\u0432\u043E\u0434: \u0447\u0430\u043A\u0430\u043B\u0430\u0441\u044F ${util.stringifyPrimitive(issue.values[0])}`;
            return `\u041D\u044F\u043F\u0440\u0430\u0432\u0456\u043B\u044C\u043D\u044B \u0432\u0430\u0440\u044B\u044F\u043D\u0442: \u0447\u0430\u043A\u0430\u045E\u0441\u044F \u0430\u0434\u0437\u0456\u043D \u0437 ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              const maxValue = Number(issue.maximum);
              const unit = getBelarusianPlural(maxValue, sizing.unit.one, sizing.unit.few, sizing.unit.many);
              return `\u0417\u0430\u043D\u0430\u0434\u0442\u0430 \u0432\u044F\u043B\u0456\u043A\u0456: \u0447\u0430\u043A\u0430\u043B\u0430\u0441\u044F, \u0448\u0442\u043E ${issue.origin ?? "\u0437\u043D\u0430\u0447\u044D\u043D\u043D\u0435"} \u043F\u0430\u0432\u0456\u043D\u043D\u0430 ${sizing.verb} ${adj}${issue.maximum.toString()} ${unit}`;
            }
            return `\u0417\u0430\u043D\u0430\u0434\u0442\u0430 \u0432\u044F\u043B\u0456\u043A\u0456: \u0447\u0430\u043A\u0430\u043B\u0430\u0441\u044F, \u0448\u0442\u043E ${issue.origin ?? "\u0437\u043D\u0430\u0447\u044D\u043D\u043D\u0435"} \u043F\u0430\u0432\u0456\u043D\u043D\u0430 \u0431\u044B\u0446\u044C ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              const minValue = Number(issue.minimum);
              const unit = getBelarusianPlural(minValue, sizing.unit.one, sizing.unit.few, sizing.unit.many);
              return `\u0417\u0430\u043D\u0430\u0434\u0442\u0430 \u043C\u0430\u043B\u044B: \u0447\u0430\u043A\u0430\u043B\u0430\u0441\u044F, \u0448\u0442\u043E ${issue.origin} \u043F\u0430\u0432\u0456\u043D\u043D\u0430 ${sizing.verb} ${adj}${issue.minimum.toString()} ${unit}`;
            }
            return `\u0417\u0430\u043D\u0430\u0434\u0442\u0430 \u043C\u0430\u043B\u044B: \u0447\u0430\u043A\u0430\u043B\u0430\u0441\u044F, \u0448\u0442\u043E ${issue.origin} \u043F\u0430\u0432\u0456\u043D\u043D\u0430 \u0431\u044B\u0446\u044C ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `\u041D\u044F\u043F\u0440\u0430\u0432\u0456\u043B\u044C\u043D\u044B \u0440\u0430\u0434\u043E\u043A: \u043F\u0430\u0432\u0456\u043D\u0435\u043D \u043F\u0430\u0447\u044B\u043D\u0430\u0446\u0446\u0430 \u0437 "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `\u041D\u044F\u043F\u0440\u0430\u0432\u0456\u043B\u044C\u043D\u044B \u0440\u0430\u0434\u043E\u043A: \u043F\u0430\u0432\u0456\u043D\u0435\u043D \u0437\u0430\u043A\u0430\u043D\u0447\u0432\u0430\u0446\u0446\u0430 \u043D\u0430 "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `\u041D\u044F\u043F\u0440\u0430\u0432\u0456\u043B\u044C\u043D\u044B \u0440\u0430\u0434\u043E\u043A: \u043F\u0430\u0432\u0456\u043D\u0435\u043D \u0437\u043C\u044F\u0448\u0447\u0430\u0446\u044C "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `\u041D\u044F\u043F\u0440\u0430\u0432\u0456\u043B\u044C\u043D\u044B \u0440\u0430\u0434\u043E\u043A: \u043F\u0430\u0432\u0456\u043D\u0435\u043D \u0430\u0434\u043F\u0430\u0432\u044F\u0434\u0430\u0446\u044C \u0448\u0430\u0431\u043B\u043E\u043D\u0443 ${_issue.pattern}`;
            return `\u041D\u044F\u043F\u0440\u0430\u0432\u0456\u043B\u044C\u043D\u044B ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\u041D\u044F\u043F\u0440\u0430\u0432\u0456\u043B\u044C\u043D\u044B \u043B\u0456\u043A: \u043F\u0430\u0432\u0456\u043D\u0435\u043D \u0431\u044B\u0446\u044C \u043A\u0440\u0430\u0442\u043D\u044B\u043C ${issue.divisor}`;
          case "unrecognized_keys":
            return `\u041D\u0435\u0440\u0430\u0441\u043F\u0430\u0437\u043D\u0430\u043D\u044B ${issue.keys.length > 1 ? "\u043A\u043B\u044E\u0447\u044B" : "\u043A\u043B\u044E\u0447"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `\u041D\u044F\u043F\u0440\u0430\u0432\u0456\u043B\u044C\u043D\u044B \u043A\u043B\u044E\u0447 \u0443 ${issue.origin}`;
          case "invalid_union":
            return "\u041D\u044F\u043F\u0440\u0430\u0432\u0456\u043B\u044C\u043D\u044B \u045E\u0432\u043E\u0434";
          case "invalid_element":
            return `\u041D\u044F\u043F\u0440\u0430\u0432\u0456\u043B\u044C\u043D\u0430\u0435 \u0437\u043D\u0430\u0447\u044D\u043D\u043D\u0435 \u045E ${issue.origin}`;
          default:
            return `\u041D\u044F\u043F\u0440\u0430\u0432\u0456\u043B\u044C\u043D\u044B \u045E\u0432\u043E\u0434`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/bg.cjs
var require_bg = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/bg.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.parsedType = void 0;
    exports2.default = default_1;
    var util = __importStar(require_util());
    var parsedType = (data) => {
      const t = typeof data;
      switch (t) {
        case "number": {
          return Number.isNaN(data) ? "NaN" : "\u0447\u0438\u0441\u043B\u043E";
        }
        case "object": {
          if (Array.isArray(data)) {
            return "\u043C\u0430\u0441\u0438\u0432";
          }
          if (data === null) {
            return "null";
          }
          if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
            return data.constructor.name;
          }
        }
      }
      return t;
    };
    exports2.parsedType = parsedType;
    var error = () => {
      const Sizable = {
        string: { unit: "\u0441\u0438\u043C\u0432\u043E\u043B\u0430", verb: "\u0434\u0430 \u0441\u044A\u0434\u044A\u0440\u0436\u0430" },
        file: { unit: "\u0431\u0430\u0439\u0442\u0430", verb: "\u0434\u0430 \u0441\u044A\u0434\u044A\u0440\u0436\u0430" },
        array: { unit: "\u0435\u043B\u0435\u043C\u0435\u043D\u0442\u0430", verb: "\u0434\u0430 \u0441\u044A\u0434\u044A\u0440\u0436\u0430" },
        set: { unit: "\u0435\u043B\u0435\u043C\u0435\u043D\u0442\u0430", verb: "\u0434\u0430 \u0441\u044A\u0434\u044A\u0440\u0436\u0430" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const Nouns = {
        regex: "\u0432\u0445\u043E\u0434",
        email: "\u0438\u043C\u0435\u0439\u043B \u0430\u0434\u0440\u0435\u0441",
        url: "URL",
        emoji: "\u0435\u043C\u043E\u0434\u0436\u0438",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO \u0432\u0440\u0435\u043C\u0435",
        date: "ISO \u0434\u0430\u0442\u0430",
        time: "ISO \u0432\u0440\u0435\u043C\u0435",
        duration: "ISO \u043F\u0440\u043E\u0434\u044A\u043B\u0436\u0438\u0442\u0435\u043B\u043D\u043E\u0441\u0442",
        ipv4: "IPv4 \u0430\u0434\u0440\u0435\u0441",
        ipv6: "IPv6 \u0430\u0434\u0440\u0435\u0441",
        cidrv4: "IPv4 \u0434\u0438\u0430\u043F\u0430\u0437\u043E\u043D",
        cidrv6: "IPv6 \u0434\u0438\u0430\u043F\u0430\u0437\u043E\u043D",
        base64: "base64-\u043A\u043E\u0434\u0438\u0440\u0430\u043D \u043D\u0438\u0437",
        base64url: "base64url-\u043A\u043E\u0434\u0438\u0440\u0430\u043D \u043D\u0438\u0437",
        json_string: "JSON \u043D\u0438\u0437",
        e164: "E.164 \u043D\u043E\u043C\u0435\u0440",
        jwt: "JWT",
        template_literal: "\u0432\u0445\u043E\u0434"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u0435\u043D \u0432\u0445\u043E\u0434: \u043E\u0447\u0430\u043A\u0432\u0430\u043D ${issue.expected}, \u043F\u043E\u043B\u0443\u0447\u0435\u043D ${(0, exports2.parsedType)(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u0435\u043D \u0432\u0445\u043E\u0434: \u043E\u0447\u0430\u043A\u0432\u0430\u043D ${util.stringifyPrimitive(issue.values[0])}`;
            return `\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u043D\u0430 \u043E\u043F\u0446\u0438\u044F: \u043E\u0447\u0430\u043A\u0432\u0430\u043D\u043E \u0435\u0434\u043D\u043E \u043E\u0442 ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\u0422\u0432\u044A\u0440\u0434\u0435 \u0433\u043E\u043B\u044F\u043C\u043E: \u043E\u0447\u0430\u043A\u0432\u0430 \u0441\u0435 ${issue.origin ?? "\u0441\u0442\u043E\u0439\u043D\u043E\u0441\u0442"} \u0434\u0430 \u0441\u044A\u0434\u044A\u0440\u0436\u0430 ${adj}${issue.maximum.toString()} ${sizing.unit ?? "\u0435\u043B\u0435\u043C\u0435\u043D\u0442\u0430"}`;
            return `\u0422\u0432\u044A\u0440\u0434\u0435 \u0433\u043E\u043B\u044F\u043C\u043E: \u043E\u0447\u0430\u043A\u0432\u0430 \u0441\u0435 ${issue.origin ?? "\u0441\u0442\u043E\u0439\u043D\u043E\u0441\u0442"} \u0434\u0430 \u0431\u044A\u0434\u0435 ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u0422\u0432\u044A\u0440\u0434\u0435 \u043C\u0430\u043B\u043A\u043E: \u043E\u0447\u0430\u043A\u0432\u0430 \u0441\u0435 ${issue.origin} \u0434\u0430 \u0441\u044A\u0434\u044A\u0440\u0436\u0430 ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `\u0422\u0432\u044A\u0440\u0434\u0435 \u043C\u0430\u043B\u043A\u043E: \u043E\u0447\u0430\u043A\u0432\u0430 \u0441\u0435 ${issue.origin} \u0434\u0430 \u0431\u044A\u0434\u0435 ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u0435\u043D \u043D\u0438\u0437: \u0442\u0440\u044F\u0431\u0432\u0430 \u0434\u0430 \u0437\u0430\u043F\u043E\u0447\u0432\u0430 \u0441 "${_issue.prefix}"`;
            }
            if (_issue.format === "ends_with")
              return `\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u0435\u043D \u043D\u0438\u0437: \u0442\u0440\u044F\u0431\u0432\u0430 \u0434\u0430 \u0437\u0430\u0432\u044A\u0440\u0448\u0432\u0430 \u0441 "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u0435\u043D \u043D\u0438\u0437: \u0442\u0440\u044F\u0431\u0432\u0430 \u0434\u0430 \u0432\u043A\u043B\u044E\u0447\u0432\u0430 "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u0435\u043D \u043D\u0438\u0437: \u0442\u0440\u044F\u0431\u0432\u0430 \u0434\u0430 \u0441\u044A\u0432\u043F\u0430\u0434\u0430 \u0441 ${_issue.pattern}`;
            let invalid_adj = "\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u0435\u043D";
            if (_issue.format === "emoji")
              invalid_adj = "\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u043D\u043E";
            if (_issue.format === "datetime")
              invalid_adj = "\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u043D\u043E";
            if (_issue.format === "date")
              invalid_adj = "\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u043D\u0430";
            if (_issue.format === "time")
              invalid_adj = "\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u043D\u043E";
            if (_issue.format === "duration")
              invalid_adj = "\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u043D\u0430";
            return `${invalid_adj} ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u043D\u043E \u0447\u0438\u0441\u043B\u043E: \u0442\u0440\u044F\u0431\u0432\u0430 \u0434\u0430 \u0431\u044A\u0434\u0435 \u043A\u0440\u0430\u0442\u043D\u043E \u043D\u0430 ${issue.divisor}`;
          case "unrecognized_keys":
            return `\u041D\u0435\u0440\u0430\u0437\u043F\u043E\u0437\u043D\u0430\u0442${issue.keys.length > 1 ? "\u0438" : ""} \u043A\u043B\u044E\u0447${issue.keys.length > 1 ? "\u043E\u0432\u0435" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u0435\u043D \u043A\u043B\u044E\u0447 \u0432 ${issue.origin}`;
          case "invalid_union":
            return "\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u0435\u043D \u0432\u0445\u043E\u0434";
          case "invalid_element":
            return `\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u043D\u0430 \u0441\u0442\u043E\u0439\u043D\u043E\u0441\u0442 \u0432 ${issue.origin}`;
          default:
            return `\u041D\u0435\u0432\u0430\u043B\u0438\u0434\u0435\u043D \u0432\u0445\u043E\u0434`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ca.cjs
var require_ca = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ca.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "car\xE0cters", verb: "contenir" },
        file: { unit: "bytes", verb: "contenir" },
        array: { unit: "elements", verb: "contenir" },
        set: { unit: "elements", verb: "contenir" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "number";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "array";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "entrada",
        email: "adre\xE7a electr\xF2nica",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "data i hora ISO",
        date: "data ISO",
        time: "hora ISO",
        duration: "durada ISO",
        ipv4: "adre\xE7a IPv4",
        ipv6: "adre\xE7a IPv6",
        cidrv4: "rang IPv4",
        cidrv6: "rang IPv6",
        base64: "cadena codificada en base64",
        base64url: "cadena codificada en base64url",
        json_string: "cadena JSON",
        e164: "n\xFAmero E.164",
        jwt: "JWT",
        template_literal: "entrada"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Tipus inv\xE0lid: s'esperava ${issue.expected}, s'ha rebut ${parsedType(issue.input)}`;
          // return `Tipus invàlid: s'esperava ${issue.expected}, s'ha rebut ${util.getParsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Valor inv\xE0lid: s'esperava ${util.stringifyPrimitive(issue.values[0])}`;
            return `Opci\xF3 inv\xE0lida: s'esperava una de ${util.joinValues(issue.values, " o ")}`;
          case "too_big": {
            const adj = issue.inclusive ? "com a m\xE0xim" : "menys de";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Massa gran: s'esperava que ${issue.origin ?? "el valor"} contingu\xE9s ${adj} ${issue.maximum.toString()} ${sizing.unit ?? "elements"}`;
            return `Massa gran: s'esperava que ${issue.origin ?? "el valor"} fos ${adj} ${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? "com a m\xEDnim" : "m\xE9s de";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Massa petit: s'esperava que ${issue.origin} contingu\xE9s ${adj} ${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `Massa petit: s'esperava que ${issue.origin} fos ${adj} ${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `Format inv\xE0lid: ha de comen\xE7ar amb "${_issue.prefix}"`;
            }
            if (_issue.format === "ends_with")
              return `Format inv\xE0lid: ha d'acabar amb "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Format inv\xE0lid: ha d'incloure "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Format inv\xE0lid: ha de coincidir amb el patr\xF3 ${_issue.pattern}`;
            return `Format inv\xE0lid per a ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `N\xFAmero inv\xE0lid: ha de ser m\xFAltiple de ${issue.divisor}`;
          case "unrecognized_keys":
            return `Clau${issue.keys.length > 1 ? "s" : ""} no reconeguda${issue.keys.length > 1 ? "s" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Clau inv\xE0lida a ${issue.origin}`;
          case "invalid_union":
            return "Entrada inv\xE0lida";
          // Could also be "Tipus d'unió invàlid" but "Entrada invàlida" is more general
          case "invalid_element":
            return `Element inv\xE0lid a ${issue.origin}`;
          default:
            return `Entrada inv\xE0lida`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/cs.cjs
var require_cs = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/cs.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "znak\u016F", verb: "m\xEDt" },
        file: { unit: "bajt\u016F", verb: "m\xEDt" },
        array: { unit: "prvk\u016F", verb: "m\xEDt" },
        set: { unit: "prvk\u016F", verb: "m\xEDt" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "\u010D\xEDslo";
          }
          case "string": {
            return "\u0159et\u011Bzec";
          }
          case "boolean": {
            return "boolean";
          }
          case "bigint": {
            return "bigint";
          }
          case "function": {
            return "funkce";
          }
          case "symbol": {
            return "symbol";
          }
          case "undefined": {
            return "undefined";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "pole";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "regul\xE1rn\xED v\xFDraz",
        email: "e-mailov\xE1 adresa",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "datum a \u010Das ve form\xE1tu ISO",
        date: "datum ve form\xE1tu ISO",
        time: "\u010Das ve form\xE1tu ISO",
        duration: "doba trv\xE1n\xED ISO",
        ipv4: "IPv4 adresa",
        ipv6: "IPv6 adresa",
        cidrv4: "rozsah IPv4",
        cidrv6: "rozsah IPv6",
        base64: "\u0159et\u011Bzec zak\xF3dovan\xFD ve form\xE1tu base64",
        base64url: "\u0159et\u011Bzec zak\xF3dovan\xFD ve form\xE1tu base64url",
        json_string: "\u0159et\u011Bzec ve form\xE1tu JSON",
        e164: "\u010D\xEDslo E.164",
        jwt: "JWT",
        template_literal: "vstup"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Neplatn\xFD vstup: o\u010Dek\xE1v\xE1no ${issue.expected}, obdr\u017Eeno ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Neplatn\xFD vstup: o\u010Dek\xE1v\xE1no ${util.stringifyPrimitive(issue.values[0])}`;
            return `Neplatn\xE1 mo\u017Enost: o\u010Dek\xE1v\xE1na jedna z hodnot ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Hodnota je p\u0159\xEDli\u0161 velk\xE1: ${issue.origin ?? "hodnota"} mus\xED m\xEDt ${adj}${issue.maximum.toString()} ${sizing.unit ?? "prvk\u016F"}`;
            }
            return `Hodnota je p\u0159\xEDli\u0161 velk\xE1: ${issue.origin ?? "hodnota"} mus\xED b\xFDt ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Hodnota je p\u0159\xEDli\u0161 mal\xE1: ${issue.origin ?? "hodnota"} mus\xED m\xEDt ${adj}${issue.minimum.toString()} ${sizing.unit ?? "prvk\u016F"}`;
            }
            return `Hodnota je p\u0159\xEDli\u0161 mal\xE1: ${issue.origin ?? "hodnota"} mus\xED b\xFDt ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Neplatn\xFD \u0159et\u011Bzec: mus\xED za\u010D\xEDnat na "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `Neplatn\xFD \u0159et\u011Bzec: mus\xED kon\u010Dit na "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Neplatn\xFD \u0159et\u011Bzec: mus\xED obsahovat "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Neplatn\xFD \u0159et\u011Bzec: mus\xED odpov\xEDdat vzoru ${_issue.pattern}`;
            return `Neplatn\xFD form\xE1t ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Neplatn\xE9 \u010D\xEDslo: mus\xED b\xFDt n\xE1sobkem ${issue.divisor}`;
          case "unrecognized_keys":
            return `Nezn\xE1m\xE9 kl\xED\u010De: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Neplatn\xFD kl\xED\u010D v ${issue.origin}`;
          case "invalid_union":
            return "Neplatn\xFD vstup";
          case "invalid_element":
            return `Neplatn\xE1 hodnota v ${issue.origin}`;
          default:
            return `Neplatn\xFD vstup`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/da.cjs
var require_da = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/da.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "tegn", verb: "havde" },
        file: { unit: "bytes", verb: "havde" },
        array: { unit: "elementer", verb: "indeholdt" },
        set: { unit: "elementer", verb: "indeholdt" }
      };
      const TypeNames = {
        string: "streng",
        number: "tal",
        boolean: "boolean",
        array: "liste",
        object: "objekt",
        set: "s\xE6t",
        file: "fil"
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      function getTypeName(type) {
        return TypeNames[type] ?? type;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "tal";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "liste";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
            return "objekt";
          }
        }
        return t;
      };
      const Nouns = {
        regex: "input",
        email: "e-mailadresse",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO dato- og klokkesl\xE6t",
        date: "ISO-dato",
        time: "ISO-klokkesl\xE6t",
        duration: "ISO-varighed",
        ipv4: "IPv4-omr\xE5de",
        ipv6: "IPv6-omr\xE5de",
        cidrv4: "IPv4-spektrum",
        cidrv6: "IPv6-spektrum",
        base64: "base64-kodet streng",
        base64url: "base64url-kodet streng",
        json_string: "JSON-streng",
        e164: "E.164-nummer",
        jwt: "JWT",
        template_literal: "input"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Ugyldigt input: forventede ${getTypeName(issue.expected)}, fik ${getTypeName(parsedType(issue.input))}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Ugyldig v\xE6rdi: forventede ${util.stringifyPrimitive(issue.values[0])}`;
            return `Ugyldigt valg: forventede en af f\xF8lgende ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            const origin = getTypeName(issue.origin);
            if (sizing)
              return `For stor: forventede ${origin ?? "value"} ${sizing.verb} ${adj} ${issue.maximum.toString()} ${sizing.unit ?? "elementer"}`;
            return `For stor: forventede ${origin ?? "value"} havde ${adj} ${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            const origin = getTypeName(issue.origin);
            if (sizing) {
              return `For lille: forventede ${origin} ${sizing.verb} ${adj} ${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `For lille: forventede ${origin} havde ${adj} ${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Ugyldig streng: skal starte med "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `Ugyldig streng: skal ende med "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Ugyldig streng: skal indeholde "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Ugyldig streng: skal matche m\xF8nsteret ${_issue.pattern}`;
            return `Ugyldig ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Ugyldigt tal: skal v\xE6re deleligt med ${issue.divisor}`;
          case "unrecognized_keys":
            return `${issue.keys.length > 1 ? "Ukendte n\xF8gler" : "Ukendt n\xF8gle"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Ugyldig n\xF8gle i ${issue.origin}`;
          case "invalid_union":
            return "Ugyldigt input: matcher ingen af de tilladte typer";
          case "invalid_element":
            return `Ugyldig v\xE6rdi i ${issue.origin}`;
          default:
            return `Ugyldigt input`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/de.cjs
var require_de = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/de.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "Zeichen", verb: "zu haben" },
        file: { unit: "Bytes", verb: "zu haben" },
        array: { unit: "Elemente", verb: "zu haben" },
        set: { unit: "Elemente", verb: "zu haben" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "Zahl";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "Array";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "Eingabe",
        email: "E-Mail-Adresse",
        url: "URL",
        emoji: "Emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO-Datum und -Uhrzeit",
        date: "ISO-Datum",
        time: "ISO-Uhrzeit",
        duration: "ISO-Dauer",
        ipv4: "IPv4-Adresse",
        ipv6: "IPv6-Adresse",
        cidrv4: "IPv4-Bereich",
        cidrv6: "IPv6-Bereich",
        base64: "Base64-codierter String",
        base64url: "Base64-URL-codierter String",
        json_string: "JSON-String",
        e164: "E.164-Nummer",
        jwt: "JWT",
        template_literal: "Eingabe"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Ung\xFCltige Eingabe: erwartet ${issue.expected}, erhalten ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Ung\xFCltige Eingabe: erwartet ${util.stringifyPrimitive(issue.values[0])}`;
            return `Ung\xFCltige Option: erwartet eine von ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Zu gro\xDF: erwartet, dass ${issue.origin ?? "Wert"} ${adj}${issue.maximum.toString()} ${sizing.unit ?? "Elemente"} hat`;
            return `Zu gro\xDF: erwartet, dass ${issue.origin ?? "Wert"} ${adj}${issue.maximum.toString()} ist`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Zu klein: erwartet, dass ${issue.origin} ${adj}${issue.minimum.toString()} ${sizing.unit} hat`;
            }
            return `Zu klein: erwartet, dass ${issue.origin} ${adj}${issue.minimum.toString()} ist`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Ung\xFCltiger String: muss mit "${_issue.prefix}" beginnen`;
            if (_issue.format === "ends_with")
              return `Ung\xFCltiger String: muss mit "${_issue.suffix}" enden`;
            if (_issue.format === "includes")
              return `Ung\xFCltiger String: muss "${_issue.includes}" enthalten`;
            if (_issue.format === "regex")
              return `Ung\xFCltiger String: muss dem Muster ${_issue.pattern} entsprechen`;
            return `Ung\xFCltig: ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Ung\xFCltige Zahl: muss ein Vielfaches von ${issue.divisor} sein`;
          case "unrecognized_keys":
            return `${issue.keys.length > 1 ? "Unbekannte Schl\xFCssel" : "Unbekannter Schl\xFCssel"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Ung\xFCltiger Schl\xFCssel in ${issue.origin}`;
          case "invalid_union":
            return "Ung\xFCltige Eingabe";
          case "invalid_element":
            return `Ung\xFCltiger Wert in ${issue.origin}`;
          default:
            return `Ung\xFCltige Eingabe`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/en.cjs
var require_en = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/en.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.parsedType = void 0;
    exports2.default = default_1;
    var util = __importStar(require_util());
    var parsedType = (data) => {
      const t = typeof data;
      switch (t) {
        case "number": {
          return Number.isNaN(data) ? "NaN" : "number";
        }
        case "object": {
          if (Array.isArray(data)) {
            return "array";
          }
          if (data === null) {
            return "null";
          }
          if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
            return data.constructor.name;
          }
        }
      }
      return t;
    };
    exports2.parsedType = parsedType;
    var error = () => {
      const Sizable = {
        string: { unit: "characters", verb: "to have" },
        file: { unit: "bytes", verb: "to have" },
        array: { unit: "items", verb: "to have" },
        set: { unit: "items", verb: "to have" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const Nouns = {
        regex: "input",
        email: "email address",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO datetime",
        date: "ISO date",
        time: "ISO time",
        duration: "ISO duration",
        ipv4: "IPv4 address",
        ipv6: "IPv6 address",
        cidrv4: "IPv4 range",
        cidrv6: "IPv6 range",
        base64: "base64-encoded string",
        base64url: "base64url-encoded string",
        json_string: "JSON string",
        e164: "E.164 number",
        jwt: "JWT",
        template_literal: "input"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Invalid input: expected ${issue.expected}, received ${(0, exports2.parsedType)(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Invalid input: expected ${util.stringifyPrimitive(issue.values[0])}`;
            return `Invalid option: expected one of ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Too big: expected ${issue.origin ?? "value"} to have ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elements"}`;
            return `Too big: expected ${issue.origin ?? "value"} to be ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Too small: expected ${issue.origin} to have ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `Too small: expected ${issue.origin} to be ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `Invalid string: must start with "${_issue.prefix}"`;
            }
            if (_issue.format === "ends_with")
              return `Invalid string: must end with "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Invalid string: must include "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Invalid string: must match pattern ${_issue.pattern}`;
            return `Invalid ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Invalid number: must be a multiple of ${issue.divisor}`;
          case "unrecognized_keys":
            return `Unrecognized key${issue.keys.length > 1 ? "s" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Invalid key in ${issue.origin}`;
          case "invalid_union":
            return "Invalid input";
          case "invalid_element":
            return `Invalid value in ${issue.origin}`;
          default:
            return `Invalid input`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/eo.cjs
var require_eo = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/eo.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.parsedType = void 0;
    exports2.default = default_1;
    var util = __importStar(require_util());
    var parsedType = (data) => {
      const t = typeof data;
      switch (t) {
        case "number": {
          return Number.isNaN(data) ? "NaN" : "nombro";
        }
        case "object": {
          if (Array.isArray(data)) {
            return "tabelo";
          }
          if (data === null) {
            return "senvalora";
          }
          if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
            return data.constructor.name;
          }
        }
      }
      return t;
    };
    exports2.parsedType = parsedType;
    var error = () => {
      const Sizable = {
        string: { unit: "karaktrojn", verb: "havi" },
        file: { unit: "bajtojn", verb: "havi" },
        array: { unit: "elementojn", verb: "havi" },
        set: { unit: "elementojn", verb: "havi" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const Nouns = {
        regex: "enigo",
        email: "retadreso",
        url: "URL",
        emoji: "emo\u011Dio",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO-datotempo",
        date: "ISO-dato",
        time: "ISO-tempo",
        duration: "ISO-da\u016Dro",
        ipv4: "IPv4-adreso",
        ipv6: "IPv6-adreso",
        cidrv4: "IPv4-rango",
        cidrv6: "IPv6-rango",
        base64: "64-ume kodita karaktraro",
        base64url: "URL-64-ume kodita karaktraro",
        json_string: "JSON-karaktraro",
        e164: "E.164-nombro",
        jwt: "JWT",
        template_literal: "enigo"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Nevalida enigo: atendi\u011Dis ${issue.expected}, ricevi\u011Dis ${(0, exports2.parsedType)(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Nevalida enigo: atendi\u011Dis ${util.stringifyPrimitive(issue.values[0])}`;
            return `Nevalida opcio: atendi\u011Dis unu el ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Tro granda: atendi\u011Dis ke ${issue.origin ?? "valoro"} havu ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elementojn"}`;
            return `Tro granda: atendi\u011Dis ke ${issue.origin ?? "valoro"} havu ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Tro malgranda: atendi\u011Dis ke ${issue.origin} havu ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `Tro malgranda: atendi\u011Dis ke ${issue.origin} estu ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Nevalida karaktraro: devas komenci\u011Di per "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `Nevalida karaktraro: devas fini\u011Di per "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Nevalida karaktraro: devas inkluzivi "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Nevalida karaktraro: devas kongrui kun la modelo ${_issue.pattern}`;
            return `Nevalida ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Nevalida nombro: devas esti oblo de ${issue.divisor}`;
          case "unrecognized_keys":
            return `Nekonata${issue.keys.length > 1 ? "j" : ""} \u015Dlosilo${issue.keys.length > 1 ? "j" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Nevalida \u015Dlosilo en ${issue.origin}`;
          case "invalid_union":
            return "Nevalida enigo";
          case "invalid_element":
            return `Nevalida valoro en ${issue.origin}`;
          default:
            return `Nevalida enigo`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/es.cjs
var require_es = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/es.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "caracteres", verb: "tener" },
        file: { unit: "bytes", verb: "tener" },
        array: { unit: "elementos", verb: "tener" },
        set: { unit: "elementos", verb: "tener" }
      };
      const TypeNames = {
        string: "texto",
        number: "n\xFAmero",
        boolean: "booleano",
        array: "arreglo",
        object: "objeto",
        set: "conjunto",
        file: "archivo",
        date: "fecha",
        bigint: "n\xFAmero grande",
        symbol: "s\xEDmbolo",
        undefined: "indefinido",
        null: "nulo",
        function: "funci\xF3n",
        map: "mapa",
        record: "registro",
        tuple: "tupla",
        enum: "enumeraci\xF3n",
        union: "uni\xF3n",
        literal: "literal",
        promise: "promesa",
        void: "vac\xEDo",
        never: "nunca",
        unknown: "desconocido",
        any: "cualquiera"
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      function getTypeName(type) {
        return TypeNames[type] ?? type;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "number";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "array";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype) {
              return data.constructor.name;
            }
            return "object";
          }
        }
        return t;
      };
      const Nouns = {
        regex: "entrada",
        email: "direcci\xF3n de correo electr\xF3nico",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "fecha y hora ISO",
        date: "fecha ISO",
        time: "hora ISO",
        duration: "duraci\xF3n ISO",
        ipv4: "direcci\xF3n IPv4",
        ipv6: "direcci\xF3n IPv6",
        cidrv4: "rango IPv4",
        cidrv6: "rango IPv6",
        base64: "cadena codificada en base64",
        base64url: "URL codificada en base64",
        json_string: "cadena JSON",
        e164: "n\xFAmero E.164",
        jwt: "JWT",
        template_literal: "entrada"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Entrada inv\xE1lida: se esperaba ${getTypeName(issue.expected)}, recibido ${getTypeName(parsedType(issue.input))}`;
          // return `Entrada inválida: se esperaba ${issue.expected}, recibido ${util.getParsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Entrada inv\xE1lida: se esperaba ${util.stringifyPrimitive(issue.values[0])}`;
            return `Opci\xF3n inv\xE1lida: se esperaba una de ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            const origin = getTypeName(issue.origin);
            if (sizing)
              return `Demasiado grande: se esperaba que ${origin ?? "valor"} tuviera ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elementos"}`;
            return `Demasiado grande: se esperaba que ${origin ?? "valor"} fuera ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            const origin = getTypeName(issue.origin);
            if (sizing) {
              return `Demasiado peque\xF1o: se esperaba que ${origin} tuviera ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `Demasiado peque\xF1o: se esperaba que ${origin} fuera ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Cadena inv\xE1lida: debe comenzar con "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `Cadena inv\xE1lida: debe terminar en "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Cadena inv\xE1lida: debe incluir "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Cadena inv\xE1lida: debe coincidir con el patr\xF3n ${_issue.pattern}`;
            return `Inv\xE1lido ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `N\xFAmero inv\xE1lido: debe ser m\xFAltiplo de ${issue.divisor}`;
          case "unrecognized_keys":
            return `Llave${issue.keys.length > 1 ? "s" : ""} desconocida${issue.keys.length > 1 ? "s" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Llave inv\xE1lida en ${getTypeName(issue.origin)}`;
          case "invalid_union":
            return "Entrada inv\xE1lida";
          case "invalid_element":
            return `Valor inv\xE1lido en ${getTypeName(issue.origin)}`;
          default:
            return `Entrada inv\xE1lida`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/fa.cjs
var require_fa = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/fa.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\u06A9\u0627\u0631\u0627\u06A9\u062A\u0631", verb: "\u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u062F" },
        file: { unit: "\u0628\u0627\u06CC\u062A", verb: "\u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u062F" },
        array: { unit: "\u0622\u06CC\u062A\u0645", verb: "\u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u062F" },
        set: { unit: "\u0622\u06CC\u062A\u0645", verb: "\u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u062F" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "\u0639\u062F\u062F";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "\u0622\u0631\u0627\u06CC\u0647";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u0648\u0631\u0648\u062F\u06CC",
        email: "\u0622\u062F\u0631\u0633 \u0627\u06CC\u0645\u06CC\u0644",
        url: "URL",
        emoji: "\u0627\u06CC\u0645\u0648\u062C\u06CC",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "\u062A\u0627\u0631\u06CC\u062E \u0648 \u0632\u0645\u0627\u0646 \u0627\u06CC\u0632\u0648",
        date: "\u062A\u0627\u0631\u06CC\u062E \u0627\u06CC\u0632\u0648",
        time: "\u0632\u0645\u0627\u0646 \u0627\u06CC\u0632\u0648",
        duration: "\u0645\u062F\u062A \u0632\u0645\u0627\u0646 \u0627\u06CC\u0632\u0648",
        ipv4: "IPv4 \u0622\u062F\u0631\u0633",
        ipv6: "IPv6 \u0622\u062F\u0631\u0633",
        cidrv4: "IPv4 \u062F\u0627\u0645\u0646\u0647",
        cidrv6: "IPv6 \u062F\u0627\u0645\u0646\u0647",
        base64: "base64-encoded \u0631\u0634\u062A\u0647",
        base64url: "base64url-encoded \u0631\u0634\u062A\u0647",
        json_string: "JSON \u0631\u0634\u062A\u0647",
        e164: "E.164 \u0639\u062F\u062F",
        jwt: "JWT",
        template_literal: "\u0648\u0631\u0648\u062F\u06CC"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u0648\u0631\u0648\u062F\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631: \u0645\u06CC\u200C\u0628\u0627\u06CC\u0633\u062A ${issue.expected} \u0645\u06CC\u200C\u0628\u0648\u062F\u060C ${parsedType(issue.input)} \u062F\u0631\u06CC\u0627\u0641\u062A \u0634\u062F`;
          case "invalid_value":
            if (issue.values.length === 1) {
              return `\u0648\u0631\u0648\u062F\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631: \u0645\u06CC\u200C\u0628\u0627\u06CC\u0633\u062A ${util.stringifyPrimitive(issue.values[0])} \u0645\u06CC\u200C\u0628\u0648\u062F`;
            }
            return `\u06AF\u0632\u06CC\u0646\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631: \u0645\u06CC\u200C\u0628\u0627\u06CC\u0633\u062A \u06CC\u06A9\u06CC \u0627\u0632 ${util.joinValues(issue.values, "|")} \u0645\u06CC\u200C\u0628\u0648\u062F`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u062E\u06CC\u0644\u06CC \u0628\u0632\u0631\u06AF: ${issue.origin ?? "\u0645\u0642\u062F\u0627\u0631"} \u0628\u0627\u06CC\u062F ${adj}${issue.maximum.toString()} ${sizing.unit ?? "\u0639\u0646\u0635\u0631"} \u0628\u0627\u0634\u062F`;
            }
            return `\u062E\u06CC\u0644\u06CC \u0628\u0632\u0631\u06AF: ${issue.origin ?? "\u0645\u0642\u062F\u0627\u0631"} \u0628\u0627\u06CC\u062F ${adj}${issue.maximum.toString()} \u0628\u0627\u0634\u062F`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u062E\u06CC\u0644\u06CC \u06A9\u0648\u0686\u06A9: ${issue.origin} \u0628\u0627\u06CC\u062F ${adj}${issue.minimum.toString()} ${sizing.unit} \u0628\u0627\u0634\u062F`;
            }
            return `\u062E\u06CC\u0644\u06CC \u06A9\u0648\u0686\u06A9: ${issue.origin} \u0628\u0627\u06CC\u062F ${adj}${issue.minimum.toString()} \u0628\u0627\u0634\u062F`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `\u0631\u0634\u062A\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631: \u0628\u0627\u06CC\u062F \u0628\u0627 "${_issue.prefix}" \u0634\u0631\u0648\u0639 \u0634\u0648\u062F`;
            }
            if (_issue.format === "ends_with") {
              return `\u0631\u0634\u062A\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631: \u0628\u0627\u06CC\u062F \u0628\u0627 "${_issue.suffix}" \u062A\u0645\u0627\u0645 \u0634\u0648\u062F`;
            }
            if (_issue.format === "includes") {
              return `\u0631\u0634\u062A\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631: \u0628\u0627\u06CC\u062F \u0634\u0627\u0645\u0644 "${_issue.includes}" \u0628\u0627\u0634\u062F`;
            }
            if (_issue.format === "regex") {
              return `\u0631\u0634\u062A\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631: \u0628\u0627\u06CC\u062F \u0628\u0627 \u0627\u0644\u06AF\u0648\u06CC ${_issue.pattern} \u0645\u0637\u0627\u0628\u0642\u062A \u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u062F`;
            }
            return `${Nouns[_issue.format] ?? issue.format} \u0646\u0627\u0645\u0639\u062A\u0628\u0631`;
          }
          case "not_multiple_of":
            return `\u0639\u062F\u062F \u0646\u0627\u0645\u0639\u062A\u0628\u0631: \u0628\u0627\u06CC\u062F \u0645\u0636\u0631\u0628 ${issue.divisor} \u0628\u0627\u0634\u062F`;
          case "unrecognized_keys":
            return `\u06A9\u0644\u06CC\u062F${issue.keys.length > 1 ? "\u0647\u0627\u06CC" : ""} \u0646\u0627\u0634\u0646\u0627\u0633: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `\u06A9\u0644\u06CC\u062F \u0646\u0627\u0634\u0646\u0627\u0633 \u062F\u0631 ${issue.origin}`;
          case "invalid_union":
            return `\u0648\u0631\u0648\u062F\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631`;
          case "invalid_element":
            return `\u0645\u0642\u062F\u0627\u0631 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u062F\u0631 ${issue.origin}`;
          default:
            return `\u0648\u0631\u0648\u062F\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/fi.cjs
var require_fi = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/fi.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "merkki\xE4", subject: "merkkijonon" },
        file: { unit: "tavua", subject: "tiedoston" },
        array: { unit: "alkiota", subject: "listan" },
        set: { unit: "alkiota", subject: "joukon" },
        number: { unit: "", subject: "luvun" },
        bigint: { unit: "", subject: "suuren kokonaisluvun" },
        int: { unit: "", subject: "kokonaisluvun" },
        date: { unit: "", subject: "p\xE4iv\xE4m\xE4\xE4r\xE4n" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "number";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "array";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "s\xE4\xE4nn\xF6llinen lauseke",
        email: "s\xE4hk\xF6postiosoite",
        url: "URL-osoite",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO-aikaleima",
        date: "ISO-p\xE4iv\xE4m\xE4\xE4r\xE4",
        time: "ISO-aika",
        duration: "ISO-kesto",
        ipv4: "IPv4-osoite",
        ipv6: "IPv6-osoite",
        cidrv4: "IPv4-alue",
        cidrv6: "IPv6-alue",
        base64: "base64-koodattu merkkijono",
        base64url: "base64url-koodattu merkkijono",
        json_string: "JSON-merkkijono",
        e164: "E.164-luku",
        jwt: "JWT",
        template_literal: "templaattimerkkijono"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Virheellinen tyyppi: odotettiin ${issue.expected}, oli ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Virheellinen sy\xF6te: t\xE4ytyy olla ${util.stringifyPrimitive(issue.values[0])}`;
            return `Virheellinen valinta: t\xE4ytyy olla yksi seuraavista: ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Liian suuri: ${sizing.subject} t\xE4ytyy olla ${adj}${issue.maximum.toString()} ${sizing.unit}`.trim();
            }
            return `Liian suuri: arvon t\xE4ytyy olla ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Liian pieni: ${sizing.subject} t\xE4ytyy olla ${adj}${issue.minimum.toString()} ${sizing.unit}`.trim();
            }
            return `Liian pieni: arvon t\xE4ytyy olla ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Virheellinen sy\xF6te: t\xE4ytyy alkaa "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `Virheellinen sy\xF6te: t\xE4ytyy loppua "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Virheellinen sy\xF6te: t\xE4ytyy sis\xE4lt\xE4\xE4 "${_issue.includes}"`;
            if (_issue.format === "regex") {
              return `Virheellinen sy\xF6te: t\xE4ytyy vastata s\xE4\xE4nn\xF6llist\xE4 lauseketta ${_issue.pattern}`;
            }
            return `Virheellinen ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Virheellinen luku: t\xE4ytyy olla luvun ${issue.divisor} monikerta`;
          case "unrecognized_keys":
            return `${issue.keys.length > 1 ? "Tuntemattomat avaimet" : "Tuntematon avain"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return "Virheellinen avain tietueessa";
          case "invalid_union":
            return "Virheellinen unioni";
          case "invalid_element":
            return "Virheellinen arvo joukossa";
          default:
            return `Virheellinen sy\xF6te`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/fr.cjs
var require_fr = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/fr.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "caract\xE8res", verb: "avoir" },
        file: { unit: "octets", verb: "avoir" },
        array: { unit: "\xE9l\xE9ments", verb: "avoir" },
        set: { unit: "\xE9l\xE9ments", verb: "avoir" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "nombre";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "tableau";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "entr\xE9e",
        email: "adresse e-mail",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "date et heure ISO",
        date: "date ISO",
        time: "heure ISO",
        duration: "dur\xE9e ISO",
        ipv4: "adresse IPv4",
        ipv6: "adresse IPv6",
        cidrv4: "plage IPv4",
        cidrv6: "plage IPv6",
        base64: "cha\xEEne encod\xE9e en base64",
        base64url: "cha\xEEne encod\xE9e en base64url",
        json_string: "cha\xEEne JSON",
        e164: "num\xE9ro E.164",
        jwt: "JWT",
        template_literal: "entr\xE9e"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Entr\xE9e invalide : ${issue.expected} attendu, ${parsedType(issue.input)} re\xE7u`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Entr\xE9e invalide : ${util.stringifyPrimitive(issue.values[0])} attendu`;
            return `Option invalide : une valeur parmi ${util.joinValues(issue.values, "|")} attendue`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Trop grand : ${issue.origin ?? "valeur"} doit ${sizing.verb} ${adj}${issue.maximum.toString()} ${sizing.unit ?? "\xE9l\xE9ment(s)"}`;
            return `Trop grand : ${issue.origin ?? "valeur"} doit \xEAtre ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Trop petit : ${issue.origin} doit ${sizing.verb} ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `Trop petit : ${issue.origin} doit \xEAtre ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Cha\xEEne invalide : doit commencer par "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `Cha\xEEne invalide : doit se terminer par "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Cha\xEEne invalide : doit inclure "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Cha\xEEne invalide : doit correspondre au mod\xE8le ${_issue.pattern}`;
            return `${Nouns[_issue.format] ?? issue.format} invalide`;
          }
          case "not_multiple_of":
            return `Nombre invalide : doit \xEAtre un multiple de ${issue.divisor}`;
          case "unrecognized_keys":
            return `Cl\xE9${issue.keys.length > 1 ? "s" : ""} non reconnue${issue.keys.length > 1 ? "s" : ""} : ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Cl\xE9 invalide dans ${issue.origin}`;
          case "invalid_union":
            return "Entr\xE9e invalide";
          case "invalid_element":
            return `Valeur invalide dans ${issue.origin}`;
          default:
            return `Entr\xE9e invalide`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/fr-CA.cjs
var require_fr_CA = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/fr-CA.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "caract\xE8res", verb: "avoir" },
        file: { unit: "octets", verb: "avoir" },
        array: { unit: "\xE9l\xE9ments", verb: "avoir" },
        set: { unit: "\xE9l\xE9ments", verb: "avoir" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "number";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "array";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "entr\xE9e",
        email: "adresse courriel",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "date-heure ISO",
        date: "date ISO",
        time: "heure ISO",
        duration: "dur\xE9e ISO",
        ipv4: "adresse IPv4",
        ipv6: "adresse IPv6",
        cidrv4: "plage IPv4",
        cidrv6: "plage IPv6",
        base64: "cha\xEEne encod\xE9e en base64",
        base64url: "cha\xEEne encod\xE9e en base64url",
        json_string: "cha\xEEne JSON",
        e164: "num\xE9ro E.164",
        jwt: "JWT",
        template_literal: "entr\xE9e"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Entr\xE9e invalide : attendu ${issue.expected}, re\xE7u ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Entr\xE9e invalide : attendu ${util.stringifyPrimitive(issue.values[0])}`;
            return `Option invalide : attendu l'une des valeurs suivantes ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "\u2264" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Trop grand : attendu que ${issue.origin ?? "la valeur"} ait ${adj}${issue.maximum.toString()} ${sizing.unit}`;
            return `Trop grand : attendu que ${issue.origin ?? "la valeur"} soit ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? "\u2265" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Trop petit : attendu que ${issue.origin} ait ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `Trop petit : attendu que ${issue.origin} soit ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `Cha\xEEne invalide : doit commencer par "${_issue.prefix}"`;
            }
            if (_issue.format === "ends_with")
              return `Cha\xEEne invalide : doit se terminer par "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Cha\xEEne invalide : doit inclure "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Cha\xEEne invalide : doit correspondre au motif ${_issue.pattern}`;
            return `${Nouns[_issue.format] ?? issue.format} invalide`;
          }
          case "not_multiple_of":
            return `Nombre invalide : doit \xEAtre un multiple de ${issue.divisor}`;
          case "unrecognized_keys":
            return `Cl\xE9${issue.keys.length > 1 ? "s" : ""} non reconnue${issue.keys.length > 1 ? "s" : ""} : ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Cl\xE9 invalide dans ${issue.origin}`;
          case "invalid_union":
            return "Entr\xE9e invalide";
          case "invalid_element":
            return `Valeur invalide dans ${issue.origin}`;
          default:
            return `Entr\xE9e invalide`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/he.cjs
var require_he = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/he.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\u05D0\u05D5\u05EA\u05D9\u05D5\u05EA", verb: "\u05DC\u05DB\u05DC\u05D5\u05DC" },
        file: { unit: "\u05D1\u05D9\u05D9\u05D8\u05D9\u05DD", verb: "\u05DC\u05DB\u05DC\u05D5\u05DC" },
        array: { unit: "\u05E4\u05E8\u05D9\u05D8\u05D9\u05DD", verb: "\u05DC\u05DB\u05DC\u05D5\u05DC" },
        set: { unit: "\u05E4\u05E8\u05D9\u05D8\u05D9\u05DD", verb: "\u05DC\u05DB\u05DC\u05D5\u05DC" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "number";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "array";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u05E7\u05DC\u05D8",
        email: "\u05DB\u05EA\u05D5\u05D1\u05EA \u05D0\u05D9\u05DE\u05D9\u05D9\u05DC",
        url: "\u05DB\u05EA\u05D5\u05D1\u05EA \u05E8\u05E9\u05EA",
        emoji: "\u05D0\u05D9\u05DE\u05D5\u05D2'\u05D9",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "\u05EA\u05D0\u05E8\u05D9\u05DA \u05D5\u05D6\u05DE\u05DF ISO",
        date: "\u05EA\u05D0\u05E8\u05D9\u05DA ISO",
        time: "\u05D6\u05DE\u05DF ISO",
        duration: "\u05DE\u05E9\u05DA \u05D6\u05DE\u05DF ISO",
        ipv4: "\u05DB\u05EA\u05D5\u05D1\u05EA IPv4",
        ipv6: "\u05DB\u05EA\u05D5\u05D1\u05EA IPv6",
        cidrv4: "\u05D8\u05D5\u05D5\u05D7 IPv4",
        cidrv6: "\u05D8\u05D5\u05D5\u05D7 IPv6",
        base64: "\u05DE\u05D7\u05E8\u05D5\u05D6\u05EA \u05D1\u05D1\u05E1\u05D9\u05E1 64",
        base64url: "\u05DE\u05D7\u05E8\u05D5\u05D6\u05EA \u05D1\u05D1\u05E1\u05D9\u05E1 64 \u05DC\u05DB\u05EA\u05D5\u05D1\u05D5\u05EA \u05E8\u05E9\u05EA",
        json_string: "\u05DE\u05D7\u05E8\u05D5\u05D6\u05EA JSON",
        e164: "\u05DE\u05E1\u05E4\u05E8 E.164",
        jwt: "JWT",
        template_literal: "\u05E7\u05DC\u05D8"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u05E7\u05DC\u05D8 \u05DC\u05D0 \u05EA\u05E7\u05D9\u05DF: \u05E6\u05E8\u05D9\u05DA ${issue.expected}, \u05D4\u05EA\u05E7\u05D1\u05DC ${parsedType(issue.input)}`;
          // return `Invalid input: expected ${issue.expected}, received ${util.getParsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u05E7\u05DC\u05D8 \u05DC\u05D0 \u05EA\u05E7\u05D9\u05DF: \u05E6\u05E8\u05D9\u05DA ${util.stringifyPrimitive(issue.values[0])}`;
            return `\u05E7\u05DC\u05D8 \u05DC\u05D0 \u05EA\u05E7\u05D9\u05DF: \u05E6\u05E8\u05D9\u05DA \u05D0\u05D7\u05EA \u05DE\u05D4\u05D0\u05E4\u05E9\u05E8\u05D5\u05D9\u05D5\u05EA  ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\u05D2\u05D3\u05D5\u05DC \u05DE\u05D3\u05D9: ${issue.origin ?? "value"} \u05E6\u05E8\u05D9\u05DA \u05DC\u05D4\u05D9\u05D5\u05EA ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elements"}`;
            return `\u05D2\u05D3\u05D5\u05DC \u05DE\u05D3\u05D9: ${issue.origin ?? "value"} \u05E6\u05E8\u05D9\u05DA \u05DC\u05D4\u05D9\u05D5\u05EA ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u05E7\u05D8\u05DF \u05DE\u05D3\u05D9: ${issue.origin} \u05E6\u05E8\u05D9\u05DA \u05DC\u05D4\u05D9\u05D5\u05EA ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `\u05E7\u05D8\u05DF \u05DE\u05D3\u05D9: ${issue.origin} \u05E6\u05E8\u05D9\u05DA \u05DC\u05D4\u05D9\u05D5\u05EA ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `\u05DE\u05D7\u05E8\u05D5\u05D6\u05EA \u05DC\u05D0 \u05EA\u05E7\u05D9\u05E0\u05D4: \u05D7\u05D9\u05D9\u05D1\u05EA \u05DC\u05D4\u05EA\u05D7\u05D9\u05DC \u05D1"${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `\u05DE\u05D7\u05E8\u05D5\u05D6\u05EA \u05DC\u05D0 \u05EA\u05E7\u05D9\u05E0\u05D4: \u05D7\u05D9\u05D9\u05D1\u05EA \u05DC\u05D4\u05E1\u05EA\u05D9\u05D9\u05DD \u05D1 "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `\u05DE\u05D7\u05E8\u05D5\u05D6\u05EA \u05DC\u05D0 \u05EA\u05E7\u05D9\u05E0\u05D4: \u05D7\u05D9\u05D9\u05D1\u05EA \u05DC\u05DB\u05DC\u05D5\u05DC "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `\u05DE\u05D7\u05E8\u05D5\u05D6\u05EA \u05DC\u05D0 \u05EA\u05E7\u05D9\u05E0\u05D4: \u05D7\u05D9\u05D9\u05D1\u05EA \u05DC\u05D4\u05EA\u05D0\u05D9\u05DD \u05DC\u05EA\u05D1\u05E0\u05D9\u05EA ${_issue.pattern}`;
            return `${Nouns[_issue.format] ?? issue.format} \u05DC\u05D0 \u05EA\u05E7\u05D9\u05DF`;
          }
          case "not_multiple_of":
            return `\u05DE\u05E1\u05E4\u05E8 \u05DC\u05D0 \u05EA\u05E7\u05D9\u05DF: \u05D7\u05D9\u05D9\u05D1 \u05DC\u05D4\u05D9\u05D5\u05EA \u05DE\u05DB\u05E4\u05DC\u05D4 \u05E9\u05DC ${issue.divisor}`;
          case "unrecognized_keys":
            return `\u05DE\u05E4\u05EA\u05D7${issue.keys.length > 1 ? "\u05D5\u05EA" : ""} \u05DC\u05D0 \u05DE\u05D6\u05D5\u05D4${issue.keys.length > 1 ? "\u05D9\u05DD" : "\u05D4"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `\u05DE\u05E4\u05EA\u05D7 \u05DC\u05D0 \u05EA\u05E7\u05D9\u05DF \u05D1${issue.origin}`;
          case "invalid_union":
            return "\u05E7\u05DC\u05D8 \u05DC\u05D0 \u05EA\u05E7\u05D9\u05DF";
          case "invalid_element":
            return `\u05E2\u05E8\u05DA \u05DC\u05D0 \u05EA\u05E7\u05D9\u05DF \u05D1${issue.origin}`;
          default:
            return `\u05E7\u05DC\u05D8 \u05DC\u05D0 \u05EA\u05E7\u05D9\u05DF`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/hu.cjs
var require_hu = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/hu.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "karakter", verb: "legyen" },
        file: { unit: "byte", verb: "legyen" },
        array: { unit: "elem", verb: "legyen" },
        set: { unit: "elem", verb: "legyen" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "sz\xE1m";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "t\xF6mb";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "bemenet",
        email: "email c\xEDm",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO id\u0151b\xE9lyeg",
        date: "ISO d\xE1tum",
        time: "ISO id\u0151",
        duration: "ISO id\u0151intervallum",
        ipv4: "IPv4 c\xEDm",
        ipv6: "IPv6 c\xEDm",
        cidrv4: "IPv4 tartom\xE1ny",
        cidrv6: "IPv6 tartom\xE1ny",
        base64: "base64-k\xF3dolt string",
        base64url: "base64url-k\xF3dolt string",
        json_string: "JSON string",
        e164: "E.164 sz\xE1m",
        jwt: "JWT",
        template_literal: "bemenet"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\xC9rv\xE9nytelen bemenet: a v\xE1rt \xE9rt\xE9k ${issue.expected}, a kapott \xE9rt\xE9k ${parsedType(issue.input)}`;
          // return `Invalid input: expected ${issue.expected}, received ${util.getParsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\xC9rv\xE9nytelen bemenet: a v\xE1rt \xE9rt\xE9k ${util.stringifyPrimitive(issue.values[0])}`;
            return `\xC9rv\xE9nytelen opci\xF3: valamelyik \xE9rt\xE9k v\xE1rt ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `T\xFAl nagy: ${issue.origin ?? "\xE9rt\xE9k"} m\xE9rete t\xFAl nagy ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elem"}`;
            return `T\xFAl nagy: a bemeneti \xE9rt\xE9k ${issue.origin ?? "\xE9rt\xE9k"} t\xFAl nagy: ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `T\xFAl kicsi: a bemeneti \xE9rt\xE9k ${issue.origin} m\xE9rete t\xFAl kicsi ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `T\xFAl kicsi: a bemeneti \xE9rt\xE9k ${issue.origin} t\xFAl kicsi ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `\xC9rv\xE9nytelen string: "${_issue.prefix}" \xE9rt\xE9kkel kell kezd\u0151dnie`;
            if (_issue.format === "ends_with")
              return `\xC9rv\xE9nytelen string: "${_issue.suffix}" \xE9rt\xE9kkel kell v\xE9gz\u0151dnie`;
            if (_issue.format === "includes")
              return `\xC9rv\xE9nytelen string: "${_issue.includes}" \xE9rt\xE9ket kell tartalmaznia`;
            if (_issue.format === "regex")
              return `\xC9rv\xE9nytelen string: ${_issue.pattern} mint\xE1nak kell megfelelnie`;
            return `\xC9rv\xE9nytelen ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\xC9rv\xE9nytelen sz\xE1m: ${issue.divisor} t\xF6bbsz\xF6r\xF6s\xE9nek kell lennie`;
          case "unrecognized_keys":
            return `Ismeretlen kulcs${issue.keys.length > 1 ? "s" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `\xC9rv\xE9nytelen kulcs ${issue.origin}`;
          case "invalid_union":
            return "\xC9rv\xE9nytelen bemenet";
          case "invalid_element":
            return `\xC9rv\xE9nytelen \xE9rt\xE9k: ${issue.origin}`;
          default:
            return `\xC9rv\xE9nytelen bemenet`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/id.cjs
var require_id = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/id.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "karakter", verb: "memiliki" },
        file: { unit: "byte", verb: "memiliki" },
        array: { unit: "item", verb: "memiliki" },
        set: { unit: "item", verb: "memiliki" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "number";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "array";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "input",
        email: "alamat email",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "tanggal dan waktu format ISO",
        date: "tanggal format ISO",
        time: "jam format ISO",
        duration: "durasi format ISO",
        ipv4: "alamat IPv4",
        ipv6: "alamat IPv6",
        cidrv4: "rentang alamat IPv4",
        cidrv6: "rentang alamat IPv6",
        base64: "string dengan enkode base64",
        base64url: "string dengan enkode base64url",
        json_string: "string JSON",
        e164: "angka E.164",
        jwt: "JWT",
        template_literal: "input"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Input tidak valid: diharapkan ${issue.expected}, diterima ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Input tidak valid: diharapkan ${util.stringifyPrimitive(issue.values[0])}`;
            return `Pilihan tidak valid: diharapkan salah satu dari ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Terlalu besar: diharapkan ${issue.origin ?? "value"} memiliki ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elemen"}`;
            return `Terlalu besar: diharapkan ${issue.origin ?? "value"} menjadi ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Terlalu kecil: diharapkan ${issue.origin} memiliki ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `Terlalu kecil: diharapkan ${issue.origin} menjadi ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `String tidak valid: harus dimulai dengan "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `String tidak valid: harus berakhir dengan "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `String tidak valid: harus menyertakan "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `String tidak valid: harus sesuai pola ${_issue.pattern}`;
            return `${Nouns[_issue.format] ?? issue.format} tidak valid`;
          }
          case "not_multiple_of":
            return `Angka tidak valid: harus kelipatan dari ${issue.divisor}`;
          case "unrecognized_keys":
            return `Kunci tidak dikenali ${issue.keys.length > 1 ? "s" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Kunci tidak valid di ${issue.origin}`;
          case "invalid_union":
            return "Input tidak valid";
          case "invalid_element":
            return `Nilai tidak valid di ${issue.origin}`;
          default:
            return `Input tidak valid`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/is.cjs
var require_is = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/is.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.parsedType = void 0;
    exports2.default = default_1;
    var util = __importStar(require_util());
    var parsedType = (data) => {
      const t = typeof data;
      switch (t) {
        case "number": {
          return Number.isNaN(data) ? "NaN" : "n\xFAmer";
        }
        case "object": {
          if (Array.isArray(data)) {
            return "fylki";
          }
          if (data === null) {
            return "null";
          }
          if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
            return data.constructor.name;
          }
        }
      }
      return t;
    };
    exports2.parsedType = parsedType;
    var error = () => {
      const Sizable = {
        string: { unit: "stafi", verb: "a\xF0 hafa" },
        file: { unit: "b\xE6ti", verb: "a\xF0 hafa" },
        array: { unit: "hluti", verb: "a\xF0 hafa" },
        set: { unit: "hluti", verb: "a\xF0 hafa" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const Nouns = {
        regex: "gildi",
        email: "netfang",
        url: "vefsl\xF3\xF0",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO dagsetning og t\xEDmi",
        date: "ISO dagsetning",
        time: "ISO t\xEDmi",
        duration: "ISO t\xEDmalengd",
        ipv4: "IPv4 address",
        ipv6: "IPv6 address",
        cidrv4: "IPv4 range",
        cidrv6: "IPv6 range",
        base64: "base64-encoded strengur",
        base64url: "base64url-encoded strengur",
        json_string: "JSON strengur",
        e164: "E.164 t\xF6lugildi",
        jwt: "JWT",
        template_literal: "gildi"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Rangt gildi: \xDE\xFA sl\xF3st inn ${(0, exports2.parsedType)(issue.input)} \xFEar sem \xE1 a\xF0 vera ${issue.expected}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Rangt gildi: gert r\xE1\xF0 fyrir ${util.stringifyPrimitive(issue.values[0])}`;
            return `\xD3gilt val: m\xE1 vera eitt af eftirfarandi ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Of st\xF3rt: gert er r\xE1\xF0 fyrir a\xF0 ${issue.origin ?? "gildi"} hafi ${adj}${issue.maximum.toString()} ${sizing.unit ?? "hluti"}`;
            return `Of st\xF3rt: gert er r\xE1\xF0 fyrir a\xF0 ${issue.origin ?? "gildi"} s\xE9 ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Of l\xEDti\xF0: gert er r\xE1\xF0 fyrir a\xF0 ${issue.origin} hafi ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `Of l\xEDti\xF0: gert er r\xE1\xF0 fyrir a\xF0 ${issue.origin} s\xE9 ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `\xD3gildur strengur: ver\xF0ur a\xF0 byrja \xE1 "${_issue.prefix}"`;
            }
            if (_issue.format === "ends_with")
              return `\xD3gildur strengur: ver\xF0ur a\xF0 enda \xE1 "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `\xD3gildur strengur: ver\xF0ur a\xF0 innihalda "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `\xD3gildur strengur: ver\xF0ur a\xF0 fylgja mynstri ${_issue.pattern}`;
            return `Rangt ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `R\xF6ng tala: ver\xF0ur a\xF0 vera margfeldi af ${issue.divisor}`;
          case "unrecognized_keys":
            return `\xD3\xFEekkt ${issue.keys.length > 1 ? "ir lyklar" : "ur lykill"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Rangur lykill \xED ${issue.origin}`;
          case "invalid_union":
            return "Rangt gildi";
          case "invalid_element":
            return `Rangt gildi \xED ${issue.origin}`;
          default:
            return `Rangt gildi`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/it.cjs
var require_it = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/it.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "caratteri", verb: "avere" },
        file: { unit: "byte", verb: "avere" },
        array: { unit: "elementi", verb: "avere" },
        set: { unit: "elementi", verb: "avere" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "numero";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "vettore";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "input",
        email: "indirizzo email",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "data e ora ISO",
        date: "data ISO",
        time: "ora ISO",
        duration: "durata ISO",
        ipv4: "indirizzo IPv4",
        ipv6: "indirizzo IPv6",
        cidrv4: "intervallo IPv4",
        cidrv6: "intervallo IPv6",
        base64: "stringa codificata in base64",
        base64url: "URL codificata in base64",
        json_string: "stringa JSON",
        e164: "numero E.164",
        jwt: "JWT",
        template_literal: "input"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Input non valido: atteso ${issue.expected}, ricevuto ${parsedType(issue.input)}`;
          // return `Input non valido: atteso ${issue.expected}, ricevuto ${util.getParsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Input non valido: atteso ${util.stringifyPrimitive(issue.values[0])}`;
            return `Opzione non valida: atteso uno tra ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Troppo grande: ${issue.origin ?? "valore"} deve avere ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elementi"}`;
            return `Troppo grande: ${issue.origin ?? "valore"} deve essere ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Troppo piccolo: ${issue.origin} deve avere ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `Troppo piccolo: ${issue.origin} deve essere ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Stringa non valida: deve iniziare con "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `Stringa non valida: deve terminare con "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Stringa non valida: deve includere "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Stringa non valida: deve corrispondere al pattern ${_issue.pattern}`;
            return `Invalid ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Numero non valido: deve essere un multiplo di ${issue.divisor}`;
          case "unrecognized_keys":
            return `Chiav${issue.keys.length > 1 ? "i" : "e"} non riconosciut${issue.keys.length > 1 ? "e" : "a"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Chiave non valida in ${issue.origin}`;
          case "invalid_union":
            return "Input non valido";
          case "invalid_element":
            return `Valore non valido in ${issue.origin}`;
          default:
            return `Input non valido`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ja.cjs
var require_ja = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ja.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\u6587\u5B57", verb: "\u3067\u3042\u308B" },
        file: { unit: "\u30D0\u30A4\u30C8", verb: "\u3067\u3042\u308B" },
        array: { unit: "\u8981\u7D20", verb: "\u3067\u3042\u308B" },
        set: { unit: "\u8981\u7D20", verb: "\u3067\u3042\u308B" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "\u6570\u5024";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "\u914D\u5217";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u5165\u529B\u5024",
        email: "\u30E1\u30FC\u30EB\u30A2\u30C9\u30EC\u30B9",
        url: "URL",
        emoji: "\u7D75\u6587\u5B57",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO\u65E5\u6642",
        date: "ISO\u65E5\u4ED8",
        time: "ISO\u6642\u523B",
        duration: "ISO\u671F\u9593",
        ipv4: "IPv4\u30A2\u30C9\u30EC\u30B9",
        ipv6: "IPv6\u30A2\u30C9\u30EC\u30B9",
        cidrv4: "IPv4\u7BC4\u56F2",
        cidrv6: "IPv6\u7BC4\u56F2",
        base64: "base64\u30A8\u30F3\u30B3\u30FC\u30C9\u6587\u5B57\u5217",
        base64url: "base64url\u30A8\u30F3\u30B3\u30FC\u30C9\u6587\u5B57\u5217",
        json_string: "JSON\u6587\u5B57\u5217",
        e164: "E.164\u756A\u53F7",
        jwt: "JWT",
        template_literal: "\u5165\u529B\u5024"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u7121\u52B9\u306A\u5165\u529B: ${issue.expected}\u304C\u671F\u5F85\u3055\u308C\u307E\u3057\u305F\u304C\u3001${parsedType(issue.input)}\u304C\u5165\u529B\u3055\u308C\u307E\u3057\u305F`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u7121\u52B9\u306A\u5165\u529B: ${util.stringifyPrimitive(issue.values[0])}\u304C\u671F\u5F85\u3055\u308C\u307E\u3057\u305F`;
            return `\u7121\u52B9\u306A\u9078\u629E: ${util.joinValues(issue.values, "\u3001")}\u306E\u3044\u305A\u308C\u304B\u3067\u3042\u308B\u5FC5\u8981\u304C\u3042\u308A\u307E\u3059`;
          case "too_big": {
            const adj = issue.inclusive ? "\u4EE5\u4E0B\u3067\u3042\u308B" : "\u3088\u308A\u5C0F\u3055\u3044";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\u5927\u304D\u3059\u304E\u308B\u5024: ${issue.origin ?? "\u5024"}\u306F${issue.maximum.toString()}${sizing.unit ?? "\u8981\u7D20"}${adj}\u5FC5\u8981\u304C\u3042\u308A\u307E\u3059`;
            return `\u5927\u304D\u3059\u304E\u308B\u5024: ${issue.origin ?? "\u5024"}\u306F${issue.maximum.toString()}${adj}\u5FC5\u8981\u304C\u3042\u308A\u307E\u3059`;
          }
          case "too_small": {
            const adj = issue.inclusive ? "\u4EE5\u4E0A\u3067\u3042\u308B" : "\u3088\u308A\u5927\u304D\u3044";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\u5C0F\u3055\u3059\u304E\u308B\u5024: ${issue.origin}\u306F${issue.minimum.toString()}${sizing.unit}${adj}\u5FC5\u8981\u304C\u3042\u308A\u307E\u3059`;
            return `\u5C0F\u3055\u3059\u304E\u308B\u5024: ${issue.origin}\u306F${issue.minimum.toString()}${adj}\u5FC5\u8981\u304C\u3042\u308A\u307E\u3059`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `\u7121\u52B9\u306A\u6587\u5B57\u5217: "${_issue.prefix}"\u3067\u59CB\u307E\u308B\u5FC5\u8981\u304C\u3042\u308A\u307E\u3059`;
            if (_issue.format === "ends_with")
              return `\u7121\u52B9\u306A\u6587\u5B57\u5217: "${_issue.suffix}"\u3067\u7D42\u308F\u308B\u5FC5\u8981\u304C\u3042\u308A\u307E\u3059`;
            if (_issue.format === "includes")
              return `\u7121\u52B9\u306A\u6587\u5B57\u5217: "${_issue.includes}"\u3092\u542B\u3080\u5FC5\u8981\u304C\u3042\u308A\u307E\u3059`;
            if (_issue.format === "regex")
              return `\u7121\u52B9\u306A\u6587\u5B57\u5217: \u30D1\u30BF\u30FC\u30F3${_issue.pattern}\u306B\u4E00\u81F4\u3059\u308B\u5FC5\u8981\u304C\u3042\u308A\u307E\u3059`;
            return `\u7121\u52B9\u306A${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\u7121\u52B9\u306A\u6570\u5024: ${issue.divisor}\u306E\u500D\u6570\u3067\u3042\u308B\u5FC5\u8981\u304C\u3042\u308A\u307E\u3059`;
          case "unrecognized_keys":
            return `\u8A8D\u8B58\u3055\u308C\u3066\u3044\u306A\u3044\u30AD\u30FC${issue.keys.length > 1 ? "\u7FA4" : ""}: ${util.joinValues(issue.keys, "\u3001")}`;
          case "invalid_key":
            return `${issue.origin}\u5185\u306E\u7121\u52B9\u306A\u30AD\u30FC`;
          case "invalid_union":
            return "\u7121\u52B9\u306A\u5165\u529B";
          case "invalid_element":
            return `${issue.origin}\u5185\u306E\u7121\u52B9\u306A\u5024`;
          default:
            return `\u7121\u52B9\u306A\u5165\u529B`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ka.cjs
var require_ka = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ka.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.parsedType = void 0;
    exports2.default = default_1;
    var util = __importStar(require_util());
    var parsedType = (data) => {
      const t = typeof data;
      switch (t) {
        case "number": {
          return Number.isNaN(data) ? "NaN" : "\u10E0\u10D8\u10EA\u10EE\u10D5\u10D8";
        }
        case "object": {
          if (Array.isArray(data)) {
            return "\u10DB\u10D0\u10E1\u10D8\u10D5\u10D8";
          }
          if (data === null) {
            return "null";
          }
          if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
            return data.constructor.name;
          }
        }
      }
      const typeMap = {
        string: "\u10E1\u10E2\u10E0\u10D8\u10DC\u10D2\u10D8",
        boolean: "\u10D1\u10E3\u10DA\u10D4\u10D0\u10DC\u10D8",
        undefined: "undefined",
        bigint: "bigint",
        symbol: "symbol",
        function: "\u10E4\u10E3\u10DC\u10E5\u10EA\u10D8\u10D0"
      };
      return typeMap[t] ?? t;
    };
    exports2.parsedType = parsedType;
    var error = () => {
      const Sizable = {
        string: { unit: "\u10E1\u10D8\u10DB\u10D1\u10DD\u10DA\u10DD", verb: "\u10E3\u10DC\u10D3\u10D0 \u10E8\u10D4\u10D8\u10EA\u10D0\u10D5\u10D3\u10D4\u10E1" },
        file: { unit: "\u10D1\u10D0\u10D8\u10E2\u10D8", verb: "\u10E3\u10DC\u10D3\u10D0 \u10E8\u10D4\u10D8\u10EA\u10D0\u10D5\u10D3\u10D4\u10E1" },
        array: { unit: "\u10D4\u10DA\u10D4\u10DB\u10D4\u10DC\u10E2\u10D8", verb: "\u10E3\u10DC\u10D3\u10D0 \u10E8\u10D4\u10D8\u10EA\u10D0\u10D5\u10D3\u10D4\u10E1" },
        set: { unit: "\u10D4\u10DA\u10D4\u10DB\u10D4\u10DC\u10E2\u10D8", verb: "\u10E3\u10DC\u10D3\u10D0 \u10E8\u10D4\u10D8\u10EA\u10D0\u10D5\u10D3\u10D4\u10E1" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const Nouns = {
        regex: "\u10E8\u10D4\u10E7\u10D5\u10D0\u10DC\u10D0",
        email: "\u10D4\u10DA-\u10E4\u10DD\u10E1\u10E2\u10D8\u10E1 \u10DB\u10D8\u10E1\u10D0\u10DB\u10D0\u10E0\u10D7\u10D8",
        url: "URL",
        emoji: "\u10D4\u10DB\u10DD\u10EF\u10D8",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "\u10D7\u10D0\u10E0\u10D8\u10E6\u10D8-\u10D3\u10E0\u10DD",
        date: "\u10D7\u10D0\u10E0\u10D8\u10E6\u10D8",
        time: "\u10D3\u10E0\u10DD",
        duration: "\u10EE\u10D0\u10DC\u10D2\u10E0\u10EB\u10DA\u10D8\u10D5\u10DD\u10D1\u10D0",
        ipv4: "IPv4 \u10DB\u10D8\u10E1\u10D0\u10DB\u10D0\u10E0\u10D7\u10D8",
        ipv6: "IPv6 \u10DB\u10D8\u10E1\u10D0\u10DB\u10D0\u10E0\u10D7\u10D8",
        cidrv4: "IPv4 \u10D3\u10D8\u10D0\u10DE\u10D0\u10D6\u10DD\u10DC\u10D8",
        cidrv6: "IPv6 \u10D3\u10D8\u10D0\u10DE\u10D0\u10D6\u10DD\u10DC\u10D8",
        base64: "base64-\u10D9\u10DD\u10D3\u10D8\u10E0\u10D4\u10D1\u10E3\u10DA\u10D8 \u10E1\u10E2\u10E0\u10D8\u10DC\u10D2\u10D8",
        base64url: "base64url-\u10D9\u10DD\u10D3\u10D8\u10E0\u10D4\u10D1\u10E3\u10DA\u10D8 \u10E1\u10E2\u10E0\u10D8\u10DC\u10D2\u10D8",
        json_string: "JSON \u10E1\u10E2\u10E0\u10D8\u10DC\u10D2\u10D8",
        e164: "E.164 \u10DC\u10DD\u10DB\u10D4\u10E0\u10D8",
        jwt: "JWT",
        template_literal: "\u10E8\u10D4\u10E7\u10D5\u10D0\u10DC\u10D0"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 \u10E8\u10D4\u10E7\u10D5\u10D0\u10DC\u10D0: \u10DB\u10DD\u10E1\u10D0\u10DA\u10DD\u10D3\u10DC\u10D4\u10DA\u10D8 ${issue.expected}, \u10DB\u10D8\u10E6\u10D4\u10D1\u10E3\u10DA\u10D8 ${(0, exports2.parsedType)(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 \u10E8\u10D4\u10E7\u10D5\u10D0\u10DC\u10D0: \u10DB\u10DD\u10E1\u10D0\u10DA\u10DD\u10D3\u10DC\u10D4\u10DA\u10D8 ${util.stringifyPrimitive(issue.values[0])}`;
            return `\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 \u10D5\u10D0\u10E0\u10D8\u10D0\u10DC\u10E2\u10D8: \u10DB\u10DD\u10E1\u10D0\u10DA\u10DD\u10D3\u10DC\u10D4\u10DA\u10D8\u10D0 \u10D4\u10E0\u10D7-\u10D4\u10E0\u10D7\u10D8 ${util.joinValues(issue.values, "|")}-\u10D3\u10D0\u10DC`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\u10D6\u10D4\u10D3\u10DB\u10D4\u10E2\u10D0\u10D3 \u10D3\u10D8\u10D3\u10D8: \u10DB\u10DD\u10E1\u10D0\u10DA\u10DD\u10D3\u10DC\u10D4\u10DA\u10D8 ${issue.origin ?? "\u10DB\u10DC\u10D8\u10E8\u10D5\u10DC\u10D4\u10DA\u10DD\u10D1\u10D0"} ${sizing.verb} ${adj}${issue.maximum.toString()} ${sizing.unit}`;
            return `\u10D6\u10D4\u10D3\u10DB\u10D4\u10E2\u10D0\u10D3 \u10D3\u10D8\u10D3\u10D8: \u10DB\u10DD\u10E1\u10D0\u10DA\u10DD\u10D3\u10DC\u10D4\u10DA\u10D8 ${issue.origin ?? "\u10DB\u10DC\u10D8\u10E8\u10D5\u10DC\u10D4\u10DA\u10DD\u10D1\u10D0"} \u10D8\u10E7\u10DD\u10E1 ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u10D6\u10D4\u10D3\u10DB\u10D4\u10E2\u10D0\u10D3 \u10DE\u10D0\u10E2\u10D0\u10E0\u10D0: \u10DB\u10DD\u10E1\u10D0\u10DA\u10DD\u10D3\u10DC\u10D4\u10DA\u10D8 ${issue.origin} ${sizing.verb} ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `\u10D6\u10D4\u10D3\u10DB\u10D4\u10E2\u10D0\u10D3 \u10DE\u10D0\u10E2\u10D0\u10E0\u10D0: \u10DB\u10DD\u10E1\u10D0\u10DA\u10DD\u10D3\u10DC\u10D4\u10DA\u10D8 ${issue.origin} \u10D8\u10E7\u10DD\u10E1 ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 \u10E1\u10E2\u10E0\u10D8\u10DC\u10D2\u10D8: \u10E3\u10DC\u10D3\u10D0 \u10D8\u10EC\u10E7\u10D4\u10D1\u10DD\u10D3\u10D4\u10E1 "${_issue.prefix}"-\u10D8\u10D7`;
            }
            if (_issue.format === "ends_with")
              return `\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 \u10E1\u10E2\u10E0\u10D8\u10DC\u10D2\u10D8: \u10E3\u10DC\u10D3\u10D0 \u10DB\u10D7\u10D0\u10D5\u10E0\u10D3\u10D4\u10D1\u10DD\u10D3\u10D4\u10E1 "${_issue.suffix}"-\u10D8\u10D7`;
            if (_issue.format === "includes")
              return `\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 \u10E1\u10E2\u10E0\u10D8\u10DC\u10D2\u10D8: \u10E3\u10DC\u10D3\u10D0 \u10E8\u10D4\u10D8\u10EA\u10D0\u10D5\u10D3\u10D4\u10E1 "${_issue.includes}"-\u10E1`;
            if (_issue.format === "regex")
              return `\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 \u10E1\u10E2\u10E0\u10D8\u10DC\u10D2\u10D8: \u10E3\u10DC\u10D3\u10D0 \u10E8\u10D4\u10D4\u10E1\u10D0\u10D1\u10D0\u10DB\u10D4\u10D1\u10DD\u10D3\u10D4\u10E1 \u10E8\u10D0\u10D1\u10DA\u10DD\u10DC\u10E1 ${_issue.pattern}`;
            return `\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 \u10E0\u10D8\u10EA\u10EE\u10D5\u10D8: \u10E3\u10DC\u10D3\u10D0 \u10D8\u10E7\u10DD\u10E1 ${issue.divisor}-\u10D8\u10E1 \u10EF\u10D4\u10E0\u10D0\u10D3\u10D8`;
          case "unrecognized_keys":
            return `\u10E3\u10EA\u10DC\u10DD\u10D1\u10D8 \u10D2\u10D0\u10E1\u10D0\u10E6\u10D4\u10D1${issue.keys.length > 1 ? "\u10D4\u10D1\u10D8" : "\u10D8"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 \u10D2\u10D0\u10E1\u10D0\u10E6\u10D4\u10D1\u10D8 ${issue.origin}-\u10E8\u10D8`;
          case "invalid_union":
            return "\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 \u10E8\u10D4\u10E7\u10D5\u10D0\u10DC\u10D0";
          case "invalid_element":
            return `\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 \u10DB\u10DC\u10D8\u10E8\u10D5\u10DC\u10D4\u10DA\u10DD\u10D1\u10D0 ${issue.origin}-\u10E8\u10D8`;
          default:
            return `\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 \u10E8\u10D4\u10E7\u10D5\u10D0\u10DC\u10D0`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/km.cjs
var require_km = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/km.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\u178F\u17BD\u17A2\u1780\u17D2\u179F\u179A", verb: "\u1782\u17BD\u179A\u1798\u17B6\u1793" },
        file: { unit: "\u1794\u17C3", verb: "\u1782\u17BD\u179A\u1798\u17B6\u1793" },
        array: { unit: "\u1792\u17B6\u178F\u17BB", verb: "\u1782\u17BD\u179A\u1798\u17B6\u1793" },
        set: { unit: "\u1792\u17B6\u178F\u17BB", verb: "\u1782\u17BD\u179A\u1798\u17B6\u1793" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "\u1798\u17B7\u1793\u1798\u17C2\u1793\u1787\u17B6\u179B\u17C1\u1781 (NaN)" : "\u179B\u17C1\u1781";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "\u17A2\u17B6\u179A\u17C1 (Array)";
            }
            if (data === null) {
              return "\u1782\u17D2\u1798\u17B6\u1793\u178F\u1798\u17D2\u179B\u17C3 (null)";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u1791\u17B7\u1793\u17D2\u1793\u1793\u17D0\u1799\u1794\u1789\u17D2\u1785\u17BC\u179B",
        email: "\u17A2\u17B6\u179F\u1799\u178A\u17D2\u178B\u17B6\u1793\u17A2\u17CA\u17B8\u1798\u17C2\u179B",
        url: "URL",
        emoji: "\u179F\u1789\u17D2\u1789\u17B6\u17A2\u17B6\u179A\u1798\u17D2\u1798\u178E\u17CD",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "\u1780\u17B6\u179B\u1794\u179A\u17B7\u1785\u17D2\u1786\u17C1\u1791 \u1793\u17B7\u1784\u1798\u17C9\u17C4\u1784 ISO",
        date: "\u1780\u17B6\u179B\u1794\u179A\u17B7\u1785\u17D2\u1786\u17C1\u1791 ISO",
        time: "\u1798\u17C9\u17C4\u1784 ISO",
        duration: "\u179A\u1799\u17C8\u1796\u17C1\u179B ISO",
        ipv4: "\u17A2\u17B6\u179F\u1799\u178A\u17D2\u178B\u17B6\u1793 IPv4",
        ipv6: "\u17A2\u17B6\u179F\u1799\u178A\u17D2\u178B\u17B6\u1793 IPv6",
        cidrv4: "\u178A\u17C2\u1793\u17A2\u17B6\u179F\u1799\u178A\u17D2\u178B\u17B6\u1793 IPv4",
        cidrv6: "\u178A\u17C2\u1793\u17A2\u17B6\u179F\u1799\u178A\u17D2\u178B\u17B6\u1793 IPv6",
        base64: "\u1781\u17D2\u179F\u17C2\u17A2\u1780\u17D2\u179F\u179A\u17A2\u17CA\u17B7\u1780\u17BC\u178A base64",
        base64url: "\u1781\u17D2\u179F\u17C2\u17A2\u1780\u17D2\u179F\u179A\u17A2\u17CA\u17B7\u1780\u17BC\u178A base64url",
        json_string: "\u1781\u17D2\u179F\u17C2\u17A2\u1780\u17D2\u179F\u179A JSON",
        e164: "\u179B\u17C1\u1781 E.164",
        jwt: "JWT",
        template_literal: "\u1791\u17B7\u1793\u17D2\u1793\u1793\u17D0\u1799\u1794\u1789\u17D2\u1785\u17BC\u179B"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u1791\u17B7\u1793\u17D2\u1793\u1793\u17D0\u1799\u1794\u1789\u17D2\u1785\u17BC\u179B\u1798\u17B7\u1793\u178F\u17D2\u179A\u17B9\u1798\u178F\u17D2\u179A\u17BC\u179C\u17D6 \u178F\u17D2\u179A\u17BC\u179C\u1780\u17B6\u179A ${issue.expected} \u1794\u17C9\u17BB\u1793\u17D2\u178F\u17C2\u1791\u1791\u17BD\u179B\u1794\u17B6\u1793 ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u1791\u17B7\u1793\u17D2\u1793\u1793\u17D0\u1799\u1794\u1789\u17D2\u1785\u17BC\u179B\u1798\u17B7\u1793\u178F\u17D2\u179A\u17B9\u1798\u178F\u17D2\u179A\u17BC\u179C\u17D6 \u178F\u17D2\u179A\u17BC\u179C\u1780\u17B6\u179A ${util.stringifyPrimitive(issue.values[0])}`;
            return `\u1787\u1798\u17D2\u179A\u17BE\u179F\u1798\u17B7\u1793\u178F\u17D2\u179A\u17B9\u1798\u178F\u17D2\u179A\u17BC\u179C\u17D6 \u178F\u17D2\u179A\u17BC\u179C\u1787\u17B6\u1798\u17BD\u1799\u1780\u17D2\u1793\u17BB\u1784\u1785\u17C6\u178E\u17C4\u1798 ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\u1792\u17C6\u1796\u17C1\u1780\u17D6 \u178F\u17D2\u179A\u17BC\u179C\u1780\u17B6\u179A ${issue.origin ?? "\u178F\u1798\u17D2\u179B\u17C3"} ${adj} ${issue.maximum.toString()} ${sizing.unit ?? "\u1792\u17B6\u178F\u17BB"}`;
            return `\u1792\u17C6\u1796\u17C1\u1780\u17D6 \u178F\u17D2\u179A\u17BC\u179C\u1780\u17B6\u179A ${issue.origin ?? "\u178F\u1798\u17D2\u179B\u17C3"} ${adj} ${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u178F\u17BC\u1785\u1796\u17C1\u1780\u17D6 \u178F\u17D2\u179A\u17BC\u179C\u1780\u17B6\u179A ${issue.origin} ${adj} ${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `\u178F\u17BC\u1785\u1796\u17C1\u1780\u17D6 \u178F\u17D2\u179A\u17BC\u179C\u1780\u17B6\u179A ${issue.origin} ${adj} ${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `\u1781\u17D2\u179F\u17C2\u17A2\u1780\u17D2\u179F\u179A\u1798\u17B7\u1793\u178F\u17D2\u179A\u17B9\u1798\u178F\u17D2\u179A\u17BC\u179C\u17D6 \u178F\u17D2\u179A\u17BC\u179C\u1785\u17B6\u1794\u17CB\u1795\u17D2\u178F\u17BE\u1798\u178A\u17C4\u1799 "${_issue.prefix}"`;
            }
            if (_issue.format === "ends_with")
              return `\u1781\u17D2\u179F\u17C2\u17A2\u1780\u17D2\u179F\u179A\u1798\u17B7\u1793\u178F\u17D2\u179A\u17B9\u1798\u178F\u17D2\u179A\u17BC\u179C\u17D6 \u178F\u17D2\u179A\u17BC\u179C\u1794\u1789\u17D2\u1785\u1794\u17CB\u178A\u17C4\u1799 "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `\u1781\u17D2\u179F\u17C2\u17A2\u1780\u17D2\u179F\u179A\u1798\u17B7\u1793\u178F\u17D2\u179A\u17B9\u1798\u178F\u17D2\u179A\u17BC\u179C\u17D6 \u178F\u17D2\u179A\u17BC\u179C\u1798\u17B6\u1793 "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `\u1781\u17D2\u179F\u17C2\u17A2\u1780\u17D2\u179F\u179A\u1798\u17B7\u1793\u178F\u17D2\u179A\u17B9\u1798\u178F\u17D2\u179A\u17BC\u179C\u17D6 \u178F\u17D2\u179A\u17BC\u179C\u178F\u17C2\u1795\u17D2\u1782\u17BC\u1795\u17D2\u1782\u1784\u1793\u17B9\u1784\u1791\u1798\u17D2\u179A\u1784\u17CB\u178A\u17C2\u179B\u1794\u17B6\u1793\u1780\u17C6\u178E\u178F\u17CB ${_issue.pattern}`;
            return `\u1798\u17B7\u1793\u178F\u17D2\u179A\u17B9\u1798\u178F\u17D2\u179A\u17BC\u179C\u17D6 ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\u179B\u17C1\u1781\u1798\u17B7\u1793\u178F\u17D2\u179A\u17B9\u1798\u178F\u17D2\u179A\u17BC\u179C\u17D6 \u178F\u17D2\u179A\u17BC\u179C\u178F\u17C2\u1787\u17B6\u1796\u17A0\u17BB\u1782\u17BB\u178E\u1793\u17C3 ${issue.divisor}`;
          case "unrecognized_keys":
            return `\u179A\u1780\u1783\u17BE\u1789\u179F\u17C4\u1798\u17B7\u1793\u179F\u17D2\u1782\u17B6\u179B\u17CB\u17D6 ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `\u179F\u17C4\u1798\u17B7\u1793\u178F\u17D2\u179A\u17B9\u1798\u178F\u17D2\u179A\u17BC\u179C\u1793\u17C5\u1780\u17D2\u1793\u17BB\u1784 ${issue.origin}`;
          case "invalid_union":
            return `\u1791\u17B7\u1793\u17D2\u1793\u1793\u17D0\u1799\u1798\u17B7\u1793\u178F\u17D2\u179A\u17B9\u1798\u178F\u17D2\u179A\u17BC\u179C`;
          case "invalid_element":
            return `\u1791\u17B7\u1793\u17D2\u1793\u1793\u17D0\u1799\u1798\u17B7\u1793\u178F\u17D2\u179A\u17B9\u1798\u178F\u17D2\u179A\u17BC\u179C\u1793\u17C5\u1780\u17D2\u1793\u17BB\u1784 ${issue.origin}`;
          default:
            return `\u1791\u17B7\u1793\u17D2\u1793\u1793\u17D0\u1799\u1798\u17B7\u1793\u178F\u17D2\u179A\u17B9\u1798\u178F\u17D2\u179A\u17BC\u179C`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/kh.cjs
var require_kh = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/kh.cjs"(exports2, module2) {
    "use strict";
    var __importDefault = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var km_js_1 = __importDefault(require_km());
    function default_1() {
      return (0, km_js_1.default)();
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ko.cjs
var require_ko = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ko.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\uBB38\uC790", verb: "to have" },
        file: { unit: "\uBC14\uC774\uD2B8", verb: "to have" },
        array: { unit: "\uAC1C", verb: "to have" },
        set: { unit: "\uAC1C", verb: "to have" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "number";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "array";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\uC785\uB825",
        email: "\uC774\uBA54\uC77C \uC8FC\uC18C",
        url: "URL",
        emoji: "\uC774\uBAA8\uC9C0",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO \uB0A0\uC9DC\uC2DC\uAC04",
        date: "ISO \uB0A0\uC9DC",
        time: "ISO \uC2DC\uAC04",
        duration: "ISO \uAE30\uAC04",
        ipv4: "IPv4 \uC8FC\uC18C",
        ipv6: "IPv6 \uC8FC\uC18C",
        cidrv4: "IPv4 \uBC94\uC704",
        cidrv6: "IPv6 \uBC94\uC704",
        base64: "base64 \uC778\uCF54\uB529 \uBB38\uC790\uC5F4",
        base64url: "base64url \uC778\uCF54\uB529 \uBB38\uC790\uC5F4",
        json_string: "JSON \uBB38\uC790\uC5F4",
        e164: "E.164 \uBC88\uD638",
        jwt: "JWT",
        template_literal: "\uC785\uB825"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\uC798\uBABB\uB41C \uC785\uB825: \uC608\uC0C1 \uD0C0\uC785\uC740 ${issue.expected}, \uBC1B\uC740 \uD0C0\uC785\uC740 ${parsedType(issue.input)}\uC785\uB2C8\uB2E4`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\uC798\uBABB\uB41C \uC785\uB825: \uAC12\uC740 ${util.stringifyPrimitive(issue.values[0])} \uC774\uC5B4\uC57C \uD569\uB2C8\uB2E4`;
            return `\uC798\uBABB\uB41C \uC635\uC158: ${util.joinValues(issue.values, "\uB610\uB294 ")} \uC911 \uD558\uB098\uC5EC\uC57C \uD569\uB2C8\uB2E4`;
          case "too_big": {
            const adj = issue.inclusive ? "\uC774\uD558" : "\uBBF8\uB9CC";
            const suffix = adj === "\uBBF8\uB9CC" ? "\uC774\uC5B4\uC57C \uD569\uB2C8\uB2E4" : "\uC5EC\uC57C \uD569\uB2C8\uB2E4";
            const sizing = getSizing(issue.origin);
            const unit = sizing?.unit ?? "\uC694\uC18C";
            if (sizing)
              return `${issue.origin ?? "\uAC12"}\uC774 \uB108\uBB34 \uD07D\uB2C8\uB2E4: ${issue.maximum.toString()}${unit} ${adj}${suffix}`;
            return `${issue.origin ?? "\uAC12"}\uC774 \uB108\uBB34 \uD07D\uB2C8\uB2E4: ${issue.maximum.toString()} ${adj}${suffix}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? "\uC774\uC0C1" : "\uCD08\uACFC";
            const suffix = adj === "\uC774\uC0C1" ? "\uC774\uC5B4\uC57C \uD569\uB2C8\uB2E4" : "\uC5EC\uC57C \uD569\uB2C8\uB2E4";
            const sizing = getSizing(issue.origin);
            const unit = sizing?.unit ?? "\uC694\uC18C";
            if (sizing) {
              return `${issue.origin ?? "\uAC12"}\uC774 \uB108\uBB34 \uC791\uC2B5\uB2C8\uB2E4: ${issue.minimum.toString()}${unit} ${adj}${suffix}`;
            }
            return `${issue.origin ?? "\uAC12"}\uC774 \uB108\uBB34 \uC791\uC2B5\uB2C8\uB2E4: ${issue.minimum.toString()} ${adj}${suffix}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `\uC798\uBABB\uB41C \uBB38\uC790\uC5F4: "${_issue.prefix}"(\uC73C)\uB85C \uC2DC\uC791\uD574\uC57C \uD569\uB2C8\uB2E4`;
            }
            if (_issue.format === "ends_with")
              return `\uC798\uBABB\uB41C \uBB38\uC790\uC5F4: "${_issue.suffix}"(\uC73C)\uB85C \uB05D\uB098\uC57C \uD569\uB2C8\uB2E4`;
            if (_issue.format === "includes")
              return `\uC798\uBABB\uB41C \uBB38\uC790\uC5F4: "${_issue.includes}"\uC744(\uB97C) \uD3EC\uD568\uD574\uC57C \uD569\uB2C8\uB2E4`;
            if (_issue.format === "regex")
              return `\uC798\uBABB\uB41C \uBB38\uC790\uC5F4: \uC815\uADDC\uC2DD ${_issue.pattern} \uD328\uD134\uACFC \uC77C\uCE58\uD574\uC57C \uD569\uB2C8\uB2E4`;
            return `\uC798\uBABB\uB41C ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\uC798\uBABB\uB41C \uC22B\uC790: ${issue.divisor}\uC758 \uBC30\uC218\uC5EC\uC57C \uD569\uB2C8\uB2E4`;
          case "unrecognized_keys":
            return `\uC778\uC2DD\uD560 \uC218 \uC5C6\uB294 \uD0A4: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `\uC798\uBABB\uB41C \uD0A4: ${issue.origin}`;
          case "invalid_union":
            return `\uC798\uBABB\uB41C \uC785\uB825`;
          case "invalid_element":
            return `\uC798\uBABB\uB41C \uAC12: ${issue.origin}`;
          default:
            return `\uC798\uBABB\uB41C \uC785\uB825`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/lt.cjs
var require_lt = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/lt.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.parsedType = void 0;
    exports2.default = default_1;
    var util = __importStar(require_util());
    var parsedType = (data) => {
      const t = typeof data;
      return parsedTypeFromType(t, data);
    };
    exports2.parsedType = parsedType;
    var parsedTypeFromType = (t, data = void 0) => {
      switch (t) {
        case "number": {
          return Number.isNaN(data) ? "NaN" : "skai\u010Dius";
        }
        case "bigint": {
          return "sveikasis skai\u010Dius";
        }
        case "string": {
          return "eilut\u0117";
        }
        case "boolean": {
          return "login\u0117 reik\u0161m\u0117";
        }
        case "undefined":
        case "void": {
          return "neapibr\u0117\u017Eta reik\u0161m\u0117";
        }
        case "function": {
          return "funkcija";
        }
        case "symbol": {
          return "simbolis";
        }
        case "object": {
          if (data === void 0)
            return "ne\u017Einomas objektas";
          if (data === null)
            return "nulin\u0117 reik\u0161m\u0117";
          if (Array.isArray(data))
            return "masyvas";
          if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
            return data.constructor.name;
          }
          return "objektas";
        }
        //Zod types below
        case "null": {
          return "nulin\u0117 reik\u0161m\u0117";
        }
      }
      return t;
    };
    var capitalizeFirstCharacter = (text) => {
      return text.charAt(0).toUpperCase() + text.slice(1);
    };
    function getUnitTypeFromNumber(number) {
      const abs = Math.abs(number);
      const last = abs % 10;
      const last2 = abs % 100;
      if (last2 >= 11 && last2 <= 19 || last === 0)
        return "many";
      if (last === 1)
        return "one";
      return "few";
    }
    var error = () => {
      const Sizable = {
        string: {
          unit: {
            one: "simbolis",
            few: "simboliai",
            many: "simboli\u0173"
          },
          verb: {
            smaller: {
              inclusive: "turi b\u016Bti ne ilgesn\u0117 kaip",
              notInclusive: "turi b\u016Bti trumpesn\u0117 kaip"
            },
            bigger: {
              inclusive: "turi b\u016Bti ne trumpesn\u0117 kaip",
              notInclusive: "turi b\u016Bti ilgesn\u0117 kaip"
            }
          }
        },
        file: {
          unit: {
            one: "baitas",
            few: "baitai",
            many: "bait\u0173"
          },
          verb: {
            smaller: {
              inclusive: "turi b\u016Bti ne didesnis kaip",
              notInclusive: "turi b\u016Bti ma\u017Eesnis kaip"
            },
            bigger: {
              inclusive: "turi b\u016Bti ne ma\u017Eesnis kaip",
              notInclusive: "turi b\u016Bti didesnis kaip"
            }
          }
        },
        array: {
          unit: {
            one: "element\u0105",
            few: "elementus",
            many: "element\u0173"
          },
          verb: {
            smaller: {
              inclusive: "turi tur\u0117ti ne daugiau kaip",
              notInclusive: "turi tur\u0117ti ma\u017Eiau kaip"
            },
            bigger: {
              inclusive: "turi tur\u0117ti ne ma\u017Eiau kaip",
              notInclusive: "turi tur\u0117ti daugiau kaip"
            }
          }
        },
        set: {
          unit: {
            one: "element\u0105",
            few: "elementus",
            many: "element\u0173"
          },
          verb: {
            smaller: {
              inclusive: "turi tur\u0117ti ne daugiau kaip",
              notInclusive: "turi tur\u0117ti ma\u017Eiau kaip"
            },
            bigger: {
              inclusive: "turi tur\u0117ti ne ma\u017Eiau kaip",
              notInclusive: "turi tur\u0117ti daugiau kaip"
            }
          }
        }
      };
      function getSizing(origin, unitType, inclusive, targetShouldBe) {
        const result = Sizable[origin] ?? null;
        if (result === null)
          return result;
        return {
          unit: result.unit[unitType],
          verb: result.verb[targetShouldBe][inclusive ? "inclusive" : "notInclusive"]
        };
      }
      const Nouns = {
        regex: "\u012Fvestis",
        email: "el. pa\u0161to adresas",
        url: "URL",
        emoji: "jaustukas",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO data ir laikas",
        date: "ISO data",
        time: "ISO laikas",
        duration: "ISO trukm\u0117",
        ipv4: "IPv4 adresas",
        ipv6: "IPv6 adresas",
        cidrv4: "IPv4 tinklo prefiksas (CIDR)",
        cidrv6: "IPv6 tinklo prefiksas (CIDR)",
        base64: "base64 u\u017Ekoduota eilut\u0117",
        base64url: "base64url u\u017Ekoduota eilut\u0117",
        json_string: "JSON eilut\u0117",
        e164: "E.164 numeris",
        jwt: "JWT",
        template_literal: "\u012Fvestis"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Gautas tipas ${(0, exports2.parsedType)(issue.input)}, o tik\u0117tasi - ${parsedTypeFromType(issue.expected)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Privalo b\u016Bti ${util.stringifyPrimitive(issue.values[0])}`;
            return `Privalo b\u016Bti vienas i\u0161 ${util.joinValues(issue.values, "|")} pasirinkim\u0173`;
          case "too_big": {
            const origin = parsedTypeFromType(issue.origin);
            const sizing = getSizing(issue.origin, getUnitTypeFromNumber(Number(issue.maximum)), issue.inclusive ?? false, "smaller");
            if (sizing?.verb)
              return `${capitalizeFirstCharacter(origin ?? issue.origin ?? "reik\u0161m\u0117")} ${sizing.verb} ${issue.maximum.toString()} ${sizing.unit ?? "element\u0173"}`;
            const adj = issue.inclusive ? "ne didesnis kaip" : "ma\u017Eesnis kaip";
            return `${capitalizeFirstCharacter(origin ?? issue.origin ?? "reik\u0161m\u0117")} turi b\u016Bti ${adj} ${issue.maximum.toString()} ${sizing?.unit}`;
          }
          case "too_small": {
            const origin = parsedTypeFromType(issue.origin);
            const sizing = getSizing(issue.origin, getUnitTypeFromNumber(Number(issue.minimum)), issue.inclusive ?? false, "bigger");
            if (sizing?.verb)
              return `${capitalizeFirstCharacter(origin ?? issue.origin ?? "reik\u0161m\u0117")} ${sizing.verb} ${issue.minimum.toString()} ${sizing.unit ?? "element\u0173"}`;
            const adj = issue.inclusive ? "ne ma\u017Eesnis kaip" : "didesnis kaip";
            return `${capitalizeFirstCharacter(origin ?? issue.origin ?? "reik\u0161m\u0117")} turi b\u016Bti ${adj} ${issue.minimum.toString()} ${sizing?.unit}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `Eilut\u0117 privalo prasid\u0117ti "${_issue.prefix}"`;
            }
            if (_issue.format === "ends_with")
              return `Eilut\u0117 privalo pasibaigti "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Eilut\u0117 privalo \u012Ftraukti "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Eilut\u0117 privalo atitikti ${_issue.pattern}`;
            return `Neteisingas ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Skai\u010Dius privalo b\u016Bti ${issue.divisor} kartotinis.`;
          case "unrecognized_keys":
            return `Neatpa\u017Eint${issue.keys.length > 1 ? "i" : "as"} rakt${issue.keys.length > 1 ? "ai" : "as"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return "Rastas klaidingas raktas";
          case "invalid_union":
            return "Klaidinga \u012Fvestis";
          case "invalid_element": {
            const origin = parsedTypeFromType(issue.origin);
            return `${capitalizeFirstCharacter(origin ?? issue.origin ?? "reik\u0161m\u0117")} turi klaiding\u0105 \u012Fvest\u012F`;
          }
          default:
            return "Klaidinga \u012Fvestis";
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/mk.cjs
var require_mk = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/mk.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\u0437\u043D\u0430\u0446\u0438", verb: "\u0434\u0430 \u0438\u043C\u0430\u0430\u0442" },
        file: { unit: "\u0431\u0430\u0458\u0442\u0438", verb: "\u0434\u0430 \u0438\u043C\u0430\u0430\u0442" },
        array: { unit: "\u0441\u0442\u0430\u0432\u043A\u0438", verb: "\u0434\u0430 \u0438\u043C\u0430\u0430\u0442" },
        set: { unit: "\u0441\u0442\u0430\u0432\u043A\u0438", verb: "\u0434\u0430 \u0438\u043C\u0430\u0430\u0442" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "\u0431\u0440\u043E\u0458";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "\u043D\u0438\u0437\u0430";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u0432\u043D\u0435\u0441",
        email: "\u0430\u0434\u0440\u0435\u0441\u0430 \u043D\u0430 \u0435-\u043F\u043E\u0448\u0442\u0430",
        url: "URL",
        emoji: "\u0435\u043C\u043E\u045F\u0438",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO \u0434\u0430\u0442\u0443\u043C \u0438 \u0432\u0440\u0435\u043C\u0435",
        date: "ISO \u0434\u0430\u0442\u0443\u043C",
        time: "ISO \u0432\u0440\u0435\u043C\u0435",
        duration: "ISO \u0432\u0440\u0435\u043C\u0435\u0442\u0440\u0430\u0435\u045A\u0435",
        ipv4: "IPv4 \u0430\u0434\u0440\u0435\u0441\u0430",
        ipv6: "IPv6 \u0430\u0434\u0440\u0435\u0441\u0430",
        cidrv4: "IPv4 \u043E\u043F\u0441\u0435\u0433",
        cidrv6: "IPv6 \u043E\u043F\u0441\u0435\u0433",
        base64: "base64-\u0435\u043D\u043A\u043E\u0434\u0438\u0440\u0430\u043D\u0430 \u043D\u0438\u0437\u0430",
        base64url: "base64url-\u0435\u043D\u043A\u043E\u0434\u0438\u0440\u0430\u043D\u0430 \u043D\u0438\u0437\u0430",
        json_string: "JSON \u043D\u0438\u0437\u0430",
        e164: "E.164 \u0431\u0440\u043E\u0458",
        jwt: "JWT",
        template_literal: "\u0432\u043D\u0435\u0441"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u0413\u0440\u0435\u0448\u0435\u043D \u0432\u043D\u0435\u0441: \u0441\u0435 \u043E\u0447\u0435\u043A\u0443\u0432\u0430 ${issue.expected}, \u043F\u0440\u0438\u043C\u0435\u043D\u043E ${parsedType(issue.input)}`;
          // return `Invalid input: expected ${issue.expected}, received ${util.getParsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Invalid input: expected ${util.stringifyPrimitive(issue.values[0])}`;
            return `\u0413\u0440\u0435\u0448\u0430\u043D\u0430 \u043E\u043F\u0446\u0438\u0458\u0430: \u0441\u0435 \u043E\u0447\u0435\u043A\u0443\u0432\u0430 \u0435\u0434\u043D\u0430 ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\u041F\u0440\u0435\u043C\u043D\u043E\u0433\u0443 \u0433\u043E\u043B\u0435\u043C: \u0441\u0435 \u043E\u0447\u0435\u043A\u0443\u0432\u0430 ${issue.origin ?? "\u0432\u0440\u0435\u0434\u043D\u043E\u0441\u0442\u0430"} \u0434\u0430 \u0438\u043C\u0430 ${adj}${issue.maximum.toString()} ${sizing.unit ?? "\u0435\u043B\u0435\u043C\u0435\u043D\u0442\u0438"}`;
            return `\u041F\u0440\u0435\u043C\u043D\u043E\u0433\u0443 \u0433\u043E\u043B\u0435\u043C: \u0441\u0435 \u043E\u0447\u0435\u043A\u0443\u0432\u0430 ${issue.origin ?? "\u0432\u0440\u0435\u0434\u043D\u043E\u0441\u0442\u0430"} \u0434\u0430 \u0431\u0438\u0434\u0435 ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u041F\u0440\u0435\u043C\u043D\u043E\u0433\u0443 \u043C\u0430\u043B: \u0441\u0435 \u043E\u0447\u0435\u043A\u0443\u0432\u0430 ${issue.origin} \u0434\u0430 \u0438\u043C\u0430 ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `\u041F\u0440\u0435\u043C\u043D\u043E\u0433\u0443 \u043C\u0430\u043B: \u0441\u0435 \u043E\u0447\u0435\u043A\u0443\u0432\u0430 ${issue.origin} \u0434\u0430 \u0431\u0438\u0434\u0435 ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `\u041D\u0435\u0432\u0430\u0436\u0435\u0447\u043A\u0430 \u043D\u0438\u0437\u0430: \u043C\u043E\u0440\u0430 \u0434\u0430 \u0437\u0430\u043F\u043E\u0447\u043D\u0443\u0432\u0430 \u0441\u043E "${_issue.prefix}"`;
            }
            if (_issue.format === "ends_with")
              return `\u041D\u0435\u0432\u0430\u0436\u0435\u0447\u043A\u0430 \u043D\u0438\u0437\u0430: \u043C\u043E\u0440\u0430 \u0434\u0430 \u0437\u0430\u0432\u0440\u0448\u0443\u0432\u0430 \u0441\u043E "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `\u041D\u0435\u0432\u0430\u0436\u0435\u0447\u043A\u0430 \u043D\u0438\u0437\u0430: \u043C\u043E\u0440\u0430 \u0434\u0430 \u0432\u043A\u043B\u0443\u0447\u0443\u0432\u0430 "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `\u041D\u0435\u0432\u0430\u0436\u0435\u0447\u043A\u0430 \u043D\u0438\u0437\u0430: \u043C\u043E\u0440\u0430 \u0434\u0430 \u043E\u0434\u0433\u043E\u0430\u0440\u0430 \u043D\u0430 \u043F\u0430\u0442\u0435\u0440\u043D\u043E\u0442 ${_issue.pattern}`;
            return `Invalid ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\u0413\u0440\u0435\u0448\u0435\u043D \u0431\u0440\u043E\u0458: \u043C\u043E\u0440\u0430 \u0434\u0430 \u0431\u0438\u0434\u0435 \u0434\u0435\u043B\u0438\u0432 \u0441\u043E ${issue.divisor}`;
          case "unrecognized_keys":
            return `${issue.keys.length > 1 ? "\u041D\u0435\u043F\u0440\u0435\u043F\u043E\u0437\u043D\u0430\u0435\u043D\u0438 \u043A\u043B\u0443\u0447\u0435\u0432\u0438" : "\u041D\u0435\u043F\u0440\u0435\u043F\u043E\u0437\u043D\u0430\u0435\u043D \u043A\u043B\u0443\u0447"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `\u0413\u0440\u0435\u0448\u0435\u043D \u043A\u043B\u0443\u0447 \u0432\u043E ${issue.origin}`;
          case "invalid_union":
            return "\u0413\u0440\u0435\u0448\u0435\u043D \u0432\u043D\u0435\u0441";
          case "invalid_element":
            return `\u0413\u0440\u0435\u0448\u043D\u0430 \u0432\u0440\u0435\u0434\u043D\u043E\u0441\u0442 \u0432\u043E ${issue.origin}`;
          default:
            return `\u0413\u0440\u0435\u0448\u0435\u043D \u0432\u043D\u0435\u0441`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ms.cjs
var require_ms = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ms.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "aksara", verb: "mempunyai" },
        file: { unit: "bait", verb: "mempunyai" },
        array: { unit: "elemen", verb: "mempunyai" },
        set: { unit: "elemen", verb: "mempunyai" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "nombor";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "array";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "input",
        email: "alamat e-mel",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "tarikh masa ISO",
        date: "tarikh ISO",
        time: "masa ISO",
        duration: "tempoh ISO",
        ipv4: "alamat IPv4",
        ipv6: "alamat IPv6",
        cidrv4: "julat IPv4",
        cidrv6: "julat IPv6",
        base64: "string dikodkan base64",
        base64url: "string dikodkan base64url",
        json_string: "string JSON",
        e164: "nombor E.164",
        jwt: "JWT",
        template_literal: "input"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Input tidak sah: dijangka ${issue.expected}, diterima ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Input tidak sah: dijangka ${util.stringifyPrimitive(issue.values[0])}`;
            return `Pilihan tidak sah: dijangka salah satu daripada ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Terlalu besar: dijangka ${issue.origin ?? "nilai"} ${sizing.verb} ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elemen"}`;
            return `Terlalu besar: dijangka ${issue.origin ?? "nilai"} adalah ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Terlalu kecil: dijangka ${issue.origin} ${sizing.verb} ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `Terlalu kecil: dijangka ${issue.origin} adalah ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `String tidak sah: mesti bermula dengan "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `String tidak sah: mesti berakhir dengan "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `String tidak sah: mesti mengandungi "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `String tidak sah: mesti sepadan dengan corak ${_issue.pattern}`;
            return `${Nouns[_issue.format] ?? issue.format} tidak sah`;
          }
          case "not_multiple_of":
            return `Nombor tidak sah: perlu gandaan ${issue.divisor}`;
          case "unrecognized_keys":
            return `Kunci tidak dikenali: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Kunci tidak sah dalam ${issue.origin}`;
          case "invalid_union":
            return "Input tidak sah";
          case "invalid_element":
            return `Nilai tidak sah dalam ${issue.origin}`;
          default:
            return `Input tidak sah`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/nl.cjs
var require_nl = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/nl.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "tekens" },
        file: { unit: "bytes" },
        array: { unit: "elementen" },
        set: { unit: "elementen" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "getal";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "array";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "invoer",
        email: "emailadres",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO datum en tijd",
        date: "ISO datum",
        time: "ISO tijd",
        duration: "ISO duur",
        ipv4: "IPv4-adres",
        ipv6: "IPv6-adres",
        cidrv4: "IPv4-bereik",
        cidrv6: "IPv6-bereik",
        base64: "base64-gecodeerde tekst",
        base64url: "base64 URL-gecodeerde tekst",
        json_string: "JSON string",
        e164: "E.164-nummer",
        jwt: "JWT",
        template_literal: "invoer"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Ongeldige invoer: verwacht ${issue.expected}, ontving ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Ongeldige invoer: verwacht ${util.stringifyPrimitive(issue.values[0])}`;
            return `Ongeldige optie: verwacht \xE9\xE9n van ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Te lang: verwacht dat ${issue.origin ?? "waarde"} ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elementen"} bevat`;
            return `Te lang: verwacht dat ${issue.origin ?? "waarde"} ${adj}${issue.maximum.toString()} is`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Te kort: verwacht dat ${issue.origin} ${adj}${issue.minimum.toString()} ${sizing.unit} bevat`;
            }
            return `Te kort: verwacht dat ${issue.origin} ${adj}${issue.minimum.toString()} is`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `Ongeldige tekst: moet met "${_issue.prefix}" beginnen`;
            }
            if (_issue.format === "ends_with")
              return `Ongeldige tekst: moet op "${_issue.suffix}" eindigen`;
            if (_issue.format === "includes")
              return `Ongeldige tekst: moet "${_issue.includes}" bevatten`;
            if (_issue.format === "regex")
              return `Ongeldige tekst: moet overeenkomen met patroon ${_issue.pattern}`;
            return `Ongeldig: ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Ongeldig getal: moet een veelvoud van ${issue.divisor} zijn`;
          case "unrecognized_keys":
            return `Onbekende key${issue.keys.length > 1 ? "s" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Ongeldige key in ${issue.origin}`;
          case "invalid_union":
            return "Ongeldige invoer";
          case "invalid_element":
            return `Ongeldige waarde in ${issue.origin}`;
          default:
            return `Ongeldige invoer`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/no.cjs
var require_no = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/no.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "tegn", verb: "\xE5 ha" },
        file: { unit: "bytes", verb: "\xE5 ha" },
        array: { unit: "elementer", verb: "\xE5 inneholde" },
        set: { unit: "elementer", verb: "\xE5 inneholde" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "tall";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "liste";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "input",
        email: "e-postadresse",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO dato- og klokkeslett",
        date: "ISO-dato",
        time: "ISO-klokkeslett",
        duration: "ISO-varighet",
        ipv4: "IPv4-omr\xE5de",
        ipv6: "IPv6-omr\xE5de",
        cidrv4: "IPv4-spekter",
        cidrv6: "IPv6-spekter",
        base64: "base64-enkodet streng",
        base64url: "base64url-enkodet streng",
        json_string: "JSON-streng",
        e164: "E.164-nummer",
        jwt: "JWT",
        template_literal: "input"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Ugyldig input: forventet ${issue.expected}, fikk ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Ugyldig verdi: forventet ${util.stringifyPrimitive(issue.values[0])}`;
            return `Ugyldig valg: forventet en av ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `For stor(t): forventet ${issue.origin ?? "value"} til \xE5 ha ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elementer"}`;
            return `For stor(t): forventet ${issue.origin ?? "value"} til \xE5 ha ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `For lite(n): forventet ${issue.origin} til \xE5 ha ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `For lite(n): forventet ${issue.origin} til \xE5 ha ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Ugyldig streng: m\xE5 starte med "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `Ugyldig streng: m\xE5 ende med "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Ugyldig streng: m\xE5 inneholde "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Ugyldig streng: m\xE5 matche m\xF8nsteret ${_issue.pattern}`;
            return `Ugyldig ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Ugyldig tall: m\xE5 v\xE6re et multiplum av ${issue.divisor}`;
          case "unrecognized_keys":
            return `${issue.keys.length > 1 ? "Ukjente n\xF8kler" : "Ukjent n\xF8kkel"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Ugyldig n\xF8kkel i ${issue.origin}`;
          case "invalid_union":
            return "Ugyldig input";
          case "invalid_element":
            return `Ugyldig verdi i ${issue.origin}`;
          default:
            return `Ugyldig input`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ota.cjs
var require_ota = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ota.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "harf", verb: "olmal\u0131d\u0131r" },
        file: { unit: "bayt", verb: "olmal\u0131d\u0131r" },
        array: { unit: "unsur", verb: "olmal\u0131d\u0131r" },
        set: { unit: "unsur", verb: "olmal\u0131d\u0131r" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "numara";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "saf";
            }
            if (data === null) {
              return "gayb";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "giren",
        email: "epostag\xE2h",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO heng\xE2m\u0131",
        date: "ISO tarihi",
        time: "ISO zaman\u0131",
        duration: "ISO m\xFCddeti",
        ipv4: "IPv4 ni\u015F\xE2n\u0131",
        ipv6: "IPv6 ni\u015F\xE2n\u0131",
        cidrv4: "IPv4 menzili",
        cidrv6: "IPv6 menzili",
        base64: "base64-\u015Fifreli metin",
        base64url: "base64url-\u015Fifreli metin",
        json_string: "JSON metin",
        e164: "E.164 say\u0131s\u0131",
        jwt: "JWT",
        template_literal: "giren"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `F\xE2sit giren: umulan ${issue.expected}, al\u0131nan ${parsedType(issue.input)}`;
          // return `Fâsit giren: umulan ${issue.expected}, alınan ${util.getParsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `F\xE2sit giren: umulan ${util.stringifyPrimitive(issue.values[0])}`;
            return `F\xE2sit tercih: m\xFBteberler ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Fazla b\xFCy\xFCk: ${issue.origin ?? "value"}, ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elements"} sahip olmal\u0131yd\u0131.`;
            return `Fazla b\xFCy\xFCk: ${issue.origin ?? "value"}, ${adj}${issue.maximum.toString()} olmal\u0131yd\u0131.`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Fazla k\xFC\xE7\xFCk: ${issue.origin}, ${adj}${issue.minimum.toString()} ${sizing.unit} sahip olmal\u0131yd\u0131.`;
            }
            return `Fazla k\xFC\xE7\xFCk: ${issue.origin}, ${adj}${issue.minimum.toString()} olmal\u0131yd\u0131.`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `F\xE2sit metin: "${_issue.prefix}" ile ba\u015Flamal\u0131.`;
            if (_issue.format === "ends_with")
              return `F\xE2sit metin: "${_issue.suffix}" ile bitmeli.`;
            if (_issue.format === "includes")
              return `F\xE2sit metin: "${_issue.includes}" ihtiv\xE2 etmeli.`;
            if (_issue.format === "regex")
              return `F\xE2sit metin: ${_issue.pattern} nak\u015F\u0131na uymal\u0131.`;
            return `F\xE2sit ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `F\xE2sit say\u0131: ${issue.divisor} kat\u0131 olmal\u0131yd\u0131.`;
          case "unrecognized_keys":
            return `Tan\u0131nmayan anahtar ${issue.keys.length > 1 ? "s" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `${issue.origin} i\xE7in tan\u0131nmayan anahtar var.`;
          case "invalid_union":
            return "Giren tan\u0131namad\u0131.";
          case "invalid_element":
            return `${issue.origin} i\xE7in tan\u0131nmayan k\u0131ymet var.`;
          default:
            return `K\u0131ymet tan\u0131namad\u0131.`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ps.cjs
var require_ps = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ps.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\u062A\u0648\u06A9\u064A", verb: "\u0648\u0644\u0631\u064A" },
        file: { unit: "\u0628\u0627\u06CC\u067C\u0633", verb: "\u0648\u0644\u0631\u064A" },
        array: { unit: "\u062A\u0648\u06A9\u064A", verb: "\u0648\u0644\u0631\u064A" },
        set: { unit: "\u062A\u0648\u06A9\u064A", verb: "\u0648\u0644\u0631\u064A" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "\u0639\u062F\u062F";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "\u0627\u0631\u06D0";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u0648\u0631\u0648\u062F\u064A",
        email: "\u0628\u0631\u06CC\u069A\u0646\u0627\u0644\u06CC\u06A9",
        url: "\u06CC\u0648 \u0622\u0631 \u0627\u0644",
        emoji: "\u0627\u06CC\u0645\u0648\u062C\u064A",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "\u0646\u06CC\u067C\u0647 \u0627\u0648 \u0648\u062E\u062A",
        date: "\u0646\u06D0\u067C\u0647",
        time: "\u0648\u062E\u062A",
        duration: "\u0645\u0648\u062F\u0647",
        ipv4: "\u062F IPv4 \u067E\u062A\u0647",
        ipv6: "\u062F IPv6 \u067E\u062A\u0647",
        cidrv4: "\u062F IPv4 \u0633\u0627\u062D\u0647",
        cidrv6: "\u062F IPv6 \u0633\u0627\u062D\u0647",
        base64: "base64-encoded \u0645\u062A\u0646",
        base64url: "base64url-encoded \u0645\u062A\u0646",
        json_string: "JSON \u0645\u062A\u0646",
        e164: "\u062F E.164 \u0634\u0645\u06D0\u0631\u0647",
        jwt: "JWT",
        template_literal: "\u0648\u0631\u0648\u062F\u064A"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u0646\u0627\u0633\u0645 \u0648\u0631\u0648\u062F\u064A: \u0628\u0627\u06CC\u062F ${issue.expected} \u0648\u0627\u06CC, \u0645\u06AB\u0631 ${parsedType(issue.input)} \u062A\u0631\u0644\u0627\u0633\u0647 \u0634\u0648`;
          case "invalid_value":
            if (issue.values.length === 1) {
              return `\u0646\u0627\u0633\u0645 \u0648\u0631\u0648\u062F\u064A: \u0628\u0627\u06CC\u062F ${util.stringifyPrimitive(issue.values[0])} \u0648\u0627\u06CC`;
            }
            return `\u0646\u0627\u0633\u0645 \u0627\u0646\u062A\u062E\u0627\u0628: \u0628\u0627\u06CC\u062F \u06CC\u0648 \u0644\u0647 ${util.joinValues(issue.values, "|")} \u0685\u062E\u0647 \u0648\u0627\u06CC`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u0689\u06CC\u0631 \u0644\u0648\u06CC: ${issue.origin ?? "\u0627\u0631\u0632\u069A\u062A"} \u0628\u0627\u06CC\u062F ${adj}${issue.maximum.toString()} ${sizing.unit ?? "\u0639\u0646\u0635\u0631\u0648\u0646\u0647"} \u0648\u0644\u0631\u064A`;
            }
            return `\u0689\u06CC\u0631 \u0644\u0648\u06CC: ${issue.origin ?? "\u0627\u0631\u0632\u069A\u062A"} \u0628\u0627\u06CC\u062F ${adj}${issue.maximum.toString()} \u0648\u064A`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u0689\u06CC\u0631 \u06A9\u0648\u0686\u0646\u06CC: ${issue.origin} \u0628\u0627\u06CC\u062F ${adj}${issue.minimum.toString()} ${sizing.unit} \u0648\u0644\u0631\u064A`;
            }
            return `\u0689\u06CC\u0631 \u06A9\u0648\u0686\u0646\u06CC: ${issue.origin} \u0628\u0627\u06CC\u062F ${adj}${issue.minimum.toString()} \u0648\u064A`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `\u0646\u0627\u0633\u0645 \u0645\u062A\u0646: \u0628\u0627\u06CC\u062F \u062F "${_issue.prefix}" \u0633\u0631\u0647 \u067E\u06CC\u0644 \u0634\u064A`;
            }
            if (_issue.format === "ends_with") {
              return `\u0646\u0627\u0633\u0645 \u0645\u062A\u0646: \u0628\u0627\u06CC\u062F \u062F "${_issue.suffix}" \u0633\u0631\u0647 \u067E\u0627\u06CC \u062A\u0647 \u0648\u0631\u0633\u064A\u0696\u064A`;
            }
            if (_issue.format === "includes") {
              return `\u0646\u0627\u0633\u0645 \u0645\u062A\u0646: \u0628\u0627\u06CC\u062F "${_issue.includes}" \u0648\u0644\u0631\u064A`;
            }
            if (_issue.format === "regex") {
              return `\u0646\u0627\u0633\u0645 \u0645\u062A\u0646: \u0628\u0627\u06CC\u062F \u062F ${_issue.pattern} \u0633\u0631\u0647 \u0645\u0637\u0627\u0628\u0642\u062A \u0648\u0644\u0631\u064A`;
            }
            return `${Nouns[_issue.format] ?? issue.format} \u0646\u0627\u0633\u0645 \u062F\u06CC`;
          }
          case "not_multiple_of":
            return `\u0646\u0627\u0633\u0645 \u0639\u062F\u062F: \u0628\u0627\u06CC\u062F \u062F ${issue.divisor} \u0645\u0636\u0631\u0628 \u0648\u064A`;
          case "unrecognized_keys":
            return `\u0646\u0627\u0633\u0645 ${issue.keys.length > 1 ? "\u06A9\u0644\u06CC\u0689\u0648\u0646\u0647" : "\u06A9\u0644\u06CC\u0689"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `\u0646\u0627\u0633\u0645 \u06A9\u0644\u06CC\u0689 \u067E\u0647 ${issue.origin} \u06A9\u06D0`;
          case "invalid_union":
            return `\u0646\u0627\u0633\u0645\u0647 \u0648\u0631\u0648\u062F\u064A`;
          case "invalid_element":
            return `\u0646\u0627\u0633\u0645 \u0639\u0646\u0635\u0631 \u067E\u0647 ${issue.origin} \u06A9\u06D0`;
          default:
            return `\u0646\u0627\u0633\u0645\u0647 \u0648\u0631\u0648\u062F\u064A`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/pl.cjs
var require_pl = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/pl.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "znak\xF3w", verb: "mie\u0107" },
        file: { unit: "bajt\xF3w", verb: "mie\u0107" },
        array: { unit: "element\xF3w", verb: "mie\u0107" },
        set: { unit: "element\xF3w", verb: "mie\u0107" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "liczba";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "tablica";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "wyra\u017Cenie",
        email: "adres email",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "data i godzina w formacie ISO",
        date: "data w formacie ISO",
        time: "godzina w formacie ISO",
        duration: "czas trwania ISO",
        ipv4: "adres IPv4",
        ipv6: "adres IPv6",
        cidrv4: "zakres IPv4",
        cidrv6: "zakres IPv6",
        base64: "ci\u0105g znak\xF3w zakodowany w formacie base64",
        base64url: "ci\u0105g znak\xF3w zakodowany w formacie base64url",
        json_string: "ci\u0105g znak\xF3w w formacie JSON",
        e164: "liczba E.164",
        jwt: "JWT",
        template_literal: "wej\u015Bcie"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Nieprawid\u0142owe dane wej\u015Bciowe: oczekiwano ${issue.expected}, otrzymano ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Nieprawid\u0142owe dane wej\u015Bciowe: oczekiwano ${util.stringifyPrimitive(issue.values[0])}`;
            return `Nieprawid\u0142owa opcja: oczekiwano jednej z warto\u015Bci ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Za du\u017Ca warto\u015B\u0107: oczekiwano, \u017Ce ${issue.origin ?? "warto\u015B\u0107"} b\u0119dzie mie\u0107 ${adj}${issue.maximum.toString()} ${sizing.unit ?? "element\xF3w"}`;
            }
            return `Zbyt du\u017C(y/a/e): oczekiwano, \u017Ce ${issue.origin ?? "warto\u015B\u0107"} b\u0119dzie wynosi\u0107 ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Za ma\u0142a warto\u015B\u0107: oczekiwano, \u017Ce ${issue.origin ?? "warto\u015B\u0107"} b\u0119dzie mie\u0107 ${adj}${issue.minimum.toString()} ${sizing.unit ?? "element\xF3w"}`;
            }
            return `Zbyt ma\u0142(y/a/e): oczekiwano, \u017Ce ${issue.origin ?? "warto\u015B\u0107"} b\u0119dzie wynosi\u0107 ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Nieprawid\u0142owy ci\u0105g znak\xF3w: musi zaczyna\u0107 si\u0119 od "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `Nieprawid\u0142owy ci\u0105g znak\xF3w: musi ko\u0144czy\u0107 si\u0119 na "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Nieprawid\u0142owy ci\u0105g znak\xF3w: musi zawiera\u0107 "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Nieprawid\u0142owy ci\u0105g znak\xF3w: musi odpowiada\u0107 wzorcowi ${_issue.pattern}`;
            return `Nieprawid\u0142ow(y/a/e) ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Nieprawid\u0142owa liczba: musi by\u0107 wielokrotno\u015Bci\u0105 ${issue.divisor}`;
          case "unrecognized_keys":
            return `Nierozpoznane klucze${issue.keys.length > 1 ? "s" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Nieprawid\u0142owy klucz w ${issue.origin}`;
          case "invalid_union":
            return "Nieprawid\u0142owe dane wej\u015Bciowe";
          case "invalid_element":
            return `Nieprawid\u0142owa warto\u015B\u0107 w ${issue.origin}`;
          default:
            return `Nieprawid\u0142owe dane wej\u015Bciowe`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/pt.cjs
var require_pt = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/pt.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "caracteres", verb: "ter" },
        file: { unit: "bytes", verb: "ter" },
        array: { unit: "itens", verb: "ter" },
        set: { unit: "itens", verb: "ter" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "n\xFAmero";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "array";
            }
            if (data === null) {
              return "nulo";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "padr\xE3o",
        email: "endere\xE7o de e-mail",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "data e hora ISO",
        date: "data ISO",
        time: "hora ISO",
        duration: "dura\xE7\xE3o ISO",
        ipv4: "endere\xE7o IPv4",
        ipv6: "endere\xE7o IPv6",
        cidrv4: "faixa de IPv4",
        cidrv6: "faixa de IPv6",
        base64: "texto codificado em base64",
        base64url: "URL codificada em base64",
        json_string: "texto JSON",
        e164: "n\xFAmero E.164",
        jwt: "JWT",
        template_literal: "entrada"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Tipo inv\xE1lido: esperado ${issue.expected}, recebido ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Entrada inv\xE1lida: esperado ${util.stringifyPrimitive(issue.values[0])}`;
            return `Op\xE7\xE3o inv\xE1lida: esperada uma das ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Muito grande: esperado que ${issue.origin ?? "valor"} tivesse ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elementos"}`;
            return `Muito grande: esperado que ${issue.origin ?? "valor"} fosse ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Muito pequeno: esperado que ${issue.origin} tivesse ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `Muito pequeno: esperado que ${issue.origin} fosse ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Texto inv\xE1lido: deve come\xE7ar com "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `Texto inv\xE1lido: deve terminar com "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Texto inv\xE1lido: deve incluir "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Texto inv\xE1lido: deve corresponder ao padr\xE3o ${_issue.pattern}`;
            return `${Nouns[_issue.format] ?? issue.format} inv\xE1lido`;
          }
          case "not_multiple_of":
            return `N\xFAmero inv\xE1lido: deve ser m\xFAltiplo de ${issue.divisor}`;
          case "unrecognized_keys":
            return `Chave${issue.keys.length > 1 ? "s" : ""} desconhecida${issue.keys.length > 1 ? "s" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Chave inv\xE1lida em ${issue.origin}`;
          case "invalid_union":
            return "Entrada inv\xE1lida";
          case "invalid_element":
            return `Valor inv\xE1lido em ${issue.origin}`;
          default:
            return `Campo inv\xE1lido`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ru.cjs
var require_ru = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ru.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    function getRussianPlural(count, one, few, many) {
      const absCount = Math.abs(count);
      const lastDigit = absCount % 10;
      const lastTwoDigits = absCount % 100;
      if (lastTwoDigits >= 11 && lastTwoDigits <= 19) {
        return many;
      }
      if (lastDigit === 1) {
        return one;
      }
      if (lastDigit >= 2 && lastDigit <= 4) {
        return few;
      }
      return many;
    }
    var error = () => {
      const Sizable = {
        string: {
          unit: {
            one: "\u0441\u0438\u043C\u0432\u043E\u043B",
            few: "\u0441\u0438\u043C\u0432\u043E\u043B\u0430",
            many: "\u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432"
          },
          verb: "\u0438\u043C\u0435\u0442\u044C"
        },
        file: {
          unit: {
            one: "\u0431\u0430\u0439\u0442",
            few: "\u0431\u0430\u0439\u0442\u0430",
            many: "\u0431\u0430\u0439\u0442"
          },
          verb: "\u0438\u043C\u0435\u0442\u044C"
        },
        array: {
          unit: {
            one: "\u044D\u043B\u0435\u043C\u0435\u043D\u0442",
            few: "\u044D\u043B\u0435\u043C\u0435\u043D\u0442\u0430",
            many: "\u044D\u043B\u0435\u043C\u0435\u043D\u0442\u043E\u0432"
          },
          verb: "\u0438\u043C\u0435\u0442\u044C"
        },
        set: {
          unit: {
            one: "\u044D\u043B\u0435\u043C\u0435\u043D\u0442",
            few: "\u044D\u043B\u0435\u043C\u0435\u043D\u0442\u0430",
            many: "\u044D\u043B\u0435\u043C\u0435\u043D\u0442\u043E\u0432"
          },
          verb: "\u0438\u043C\u0435\u0442\u044C"
        }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "\u0447\u0438\u0441\u043B\u043E";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "\u043C\u0430\u0441\u0441\u0438\u0432";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u0432\u0432\u043E\u0434",
        email: "email \u0430\u0434\u0440\u0435\u0441",
        url: "URL",
        emoji: "\u044D\u043C\u043E\u0434\u0437\u0438",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO \u0434\u0430\u0442\u0430 \u0438 \u0432\u0440\u0435\u043C\u044F",
        date: "ISO \u0434\u0430\u0442\u0430",
        time: "ISO \u0432\u0440\u0435\u043C\u044F",
        duration: "ISO \u0434\u043B\u0438\u0442\u0435\u043B\u044C\u043D\u043E\u0441\u0442\u044C",
        ipv4: "IPv4 \u0430\u0434\u0440\u0435\u0441",
        ipv6: "IPv6 \u0430\u0434\u0440\u0435\u0441",
        cidrv4: "IPv4 \u0434\u0438\u0430\u043F\u0430\u0437\u043E\u043D",
        cidrv6: "IPv6 \u0434\u0438\u0430\u043F\u0430\u0437\u043E\u043D",
        base64: "\u0441\u0442\u0440\u043E\u043A\u0430 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 base64",
        base64url: "\u0441\u0442\u0440\u043E\u043A\u0430 \u0432 \u0444\u043E\u0440\u043C\u0430\u0442\u0435 base64url",
        json_string: "JSON \u0441\u0442\u0440\u043E\u043A\u0430",
        e164: "\u043D\u043E\u043C\u0435\u0440 E.164",
        jwt: "JWT",
        template_literal: "\u0432\u0432\u043E\u0434"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u041D\u0435\u0432\u0435\u0440\u043D\u044B\u0439 \u0432\u0432\u043E\u0434: \u043E\u0436\u0438\u0434\u0430\u043B\u043E\u0441\u044C ${issue.expected}, \u043F\u043E\u043B\u0443\u0447\u0435\u043D\u043E ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u041D\u0435\u0432\u0435\u0440\u043D\u044B\u0439 \u0432\u0432\u043E\u0434: \u043E\u0436\u0438\u0434\u0430\u043B\u043E\u0441\u044C ${util.stringifyPrimitive(issue.values[0])}`;
            return `\u041D\u0435\u0432\u0435\u0440\u043D\u044B\u0439 \u0432\u0430\u0440\u0438\u0430\u043D\u0442: \u043E\u0436\u0438\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0434\u043D\u043E \u0438\u0437 ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              const maxValue = Number(issue.maximum);
              const unit = getRussianPlural(maxValue, sizing.unit.one, sizing.unit.few, sizing.unit.many);
              return `\u0421\u043B\u0438\u0448\u043A\u043E\u043C \u0431\u043E\u043B\u044C\u0448\u043E\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435: \u043E\u0436\u0438\u0434\u0430\u043B\u043E\u0441\u044C, \u0447\u0442\u043E ${issue.origin ?? "\u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435"} \u0431\u0443\u0434\u0435\u0442 \u0438\u043C\u0435\u0442\u044C ${adj}${issue.maximum.toString()} ${unit}`;
            }
            return `\u0421\u043B\u0438\u0448\u043A\u043E\u043C \u0431\u043E\u043B\u044C\u0448\u043E\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435: \u043E\u0436\u0438\u0434\u0430\u043B\u043E\u0441\u044C, \u0447\u0442\u043E ${issue.origin ?? "\u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435"} \u0431\u0443\u0434\u0435\u0442 ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              const minValue = Number(issue.minimum);
              const unit = getRussianPlural(minValue, sizing.unit.one, sizing.unit.few, sizing.unit.many);
              return `\u0421\u043B\u0438\u0448\u043A\u043E\u043C \u043C\u0430\u043B\u0435\u043D\u044C\u043A\u043E\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435: \u043E\u0436\u0438\u0434\u0430\u043B\u043E\u0441\u044C, \u0447\u0442\u043E ${issue.origin} \u0431\u0443\u0434\u0435\u0442 \u0438\u043C\u0435\u0442\u044C ${adj}${issue.minimum.toString()} ${unit}`;
            }
            return `\u0421\u043B\u0438\u0448\u043A\u043E\u043C \u043C\u0430\u043B\u0435\u043D\u044C\u043A\u043E\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435: \u043E\u0436\u0438\u0434\u0430\u043B\u043E\u0441\u044C, \u0447\u0442\u043E ${issue.origin} \u0431\u0443\u0434\u0435\u0442 ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `\u041D\u0435\u0432\u0435\u0440\u043D\u0430\u044F \u0441\u0442\u0440\u043E\u043A\u0430: \u0434\u043E\u043B\u0436\u043D\u0430 \u043D\u0430\u0447\u0438\u043D\u0430\u0442\u044C\u0441\u044F \u0441 "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `\u041D\u0435\u0432\u0435\u0440\u043D\u0430\u044F \u0441\u0442\u0440\u043E\u043A\u0430: \u0434\u043E\u043B\u0436\u043D\u0430 \u0437\u0430\u043A\u0430\u043D\u0447\u0438\u0432\u0430\u0442\u044C\u0441\u044F \u043D\u0430 "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `\u041D\u0435\u0432\u0435\u0440\u043D\u0430\u044F \u0441\u0442\u0440\u043E\u043A\u0430: \u0434\u043E\u043B\u0436\u043D\u0430 \u0441\u043E\u0434\u0435\u0440\u0436\u0430\u0442\u044C "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `\u041D\u0435\u0432\u0435\u0440\u043D\u0430\u044F \u0441\u0442\u0440\u043E\u043A\u0430: \u0434\u043E\u043B\u0436\u043D\u0430 \u0441\u043E\u043E\u0442\u0432\u0435\u0442\u0441\u0442\u0432\u043E\u0432\u0430\u0442\u044C \u0448\u0430\u0431\u043B\u043E\u043D\u0443 ${_issue.pattern}`;
            return `\u041D\u0435\u0432\u0435\u0440\u043D\u044B\u0439 ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\u041D\u0435\u0432\u0435\u0440\u043D\u043E\u0435 \u0447\u0438\u0441\u043B\u043E: \u0434\u043E\u043B\u0436\u043D\u043E \u0431\u044B\u0442\u044C \u043A\u0440\u0430\u0442\u043D\u044B\u043C ${issue.divisor}`;
          case "unrecognized_keys":
            return `\u041D\u0435\u0440\u0430\u0441\u043F\u043E\u0437\u043D\u0430\u043D\u043D${issue.keys.length > 1 ? "\u044B\u0435" : "\u044B\u0439"} \u043A\u043B\u044E\u0447${issue.keys.length > 1 ? "\u0438" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `\u041D\u0435\u0432\u0435\u0440\u043D\u044B\u0439 \u043A\u043B\u044E\u0447 \u0432 ${issue.origin}`;
          case "invalid_union":
            return "\u041D\u0435\u0432\u0435\u0440\u043D\u044B\u0435 \u0432\u0445\u043E\u0434\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435";
          case "invalid_element":
            return `\u041D\u0435\u0432\u0435\u0440\u043D\u043E\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435 \u0432 ${issue.origin}`;
          default:
            return `\u041D\u0435\u0432\u0435\u0440\u043D\u044B\u0435 \u0432\u0445\u043E\u0434\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/sl.cjs
var require_sl = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/sl.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "znakov", verb: "imeti" },
        file: { unit: "bajtov", verb: "imeti" },
        array: { unit: "elementov", verb: "imeti" },
        set: { unit: "elementov", verb: "imeti" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "\u0161tevilo";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "tabela";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "vnos",
        email: "e-po\u0161tni naslov",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO datum in \u010Das",
        date: "ISO datum",
        time: "ISO \u010Das",
        duration: "ISO trajanje",
        ipv4: "IPv4 naslov",
        ipv6: "IPv6 naslov",
        cidrv4: "obseg IPv4",
        cidrv6: "obseg IPv6",
        base64: "base64 kodiran niz",
        base64url: "base64url kodiran niz",
        json_string: "JSON niz",
        e164: "E.164 \u0161tevilka",
        jwt: "JWT",
        template_literal: "vnos"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Neveljaven vnos: pri\u010Dakovano ${issue.expected}, prejeto ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Neveljaven vnos: pri\u010Dakovano ${util.stringifyPrimitive(issue.values[0])}`;
            return `Neveljavna mo\u017Enost: pri\u010Dakovano eno izmed ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Preveliko: pri\u010Dakovano, da bo ${issue.origin ?? "vrednost"} imelo ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elementov"}`;
            return `Preveliko: pri\u010Dakovano, da bo ${issue.origin ?? "vrednost"} ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Premajhno: pri\u010Dakovano, da bo ${issue.origin} imelo ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `Premajhno: pri\u010Dakovano, da bo ${issue.origin} ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `Neveljaven niz: mora se za\u010Deti z "${_issue.prefix}"`;
            }
            if (_issue.format === "ends_with")
              return `Neveljaven niz: mora se kon\u010Dati z "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Neveljaven niz: mora vsebovati "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Neveljaven niz: mora ustrezati vzorcu ${_issue.pattern}`;
            return `Neveljaven ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Neveljavno \u0161tevilo: mora biti ve\u010Dkratnik ${issue.divisor}`;
          case "unrecognized_keys":
            return `Neprepoznan${issue.keys.length > 1 ? "i klju\u010Di" : " klju\u010D"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Neveljaven klju\u010D v ${issue.origin}`;
          case "invalid_union":
            return "Neveljaven vnos";
          case "invalid_element":
            return `Neveljavna vrednost v ${issue.origin}`;
          default:
            return "Neveljaven vnos";
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/sv.cjs
var require_sv = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/sv.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "tecken", verb: "att ha" },
        file: { unit: "bytes", verb: "att ha" },
        array: { unit: "objekt", verb: "att inneh\xE5lla" },
        set: { unit: "objekt", verb: "att inneh\xE5lla" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "antal";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "lista";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "regulj\xE4rt uttryck",
        email: "e-postadress",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO-datum och tid",
        date: "ISO-datum",
        time: "ISO-tid",
        duration: "ISO-varaktighet",
        ipv4: "IPv4-intervall",
        ipv6: "IPv6-intervall",
        cidrv4: "IPv4-spektrum",
        cidrv6: "IPv6-spektrum",
        base64: "base64-kodad str\xE4ng",
        base64url: "base64url-kodad str\xE4ng",
        json_string: "JSON-str\xE4ng",
        e164: "E.164-nummer",
        jwt: "JWT",
        template_literal: "mall-literal"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Ogiltig inmatning: f\xF6rv\xE4ntat ${issue.expected}, fick ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Ogiltig inmatning: f\xF6rv\xE4ntat ${util.stringifyPrimitive(issue.values[0])}`;
            return `Ogiltigt val: f\xF6rv\xE4ntade en av ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `F\xF6r stor(t): f\xF6rv\xE4ntade ${issue.origin ?? "v\xE4rdet"} att ha ${adj}${issue.maximum.toString()} ${sizing.unit ?? "element"}`;
            }
            return `F\xF6r stor(t): f\xF6rv\xE4ntat ${issue.origin ?? "v\xE4rdet"} att ha ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `F\xF6r lite(t): f\xF6rv\xE4ntade ${issue.origin ?? "v\xE4rdet"} att ha ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `F\xF6r lite(t): f\xF6rv\xE4ntade ${issue.origin ?? "v\xE4rdet"} att ha ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `Ogiltig str\xE4ng: m\xE5ste b\xF6rja med "${_issue.prefix}"`;
            }
            if (_issue.format === "ends_with")
              return `Ogiltig str\xE4ng: m\xE5ste sluta med "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Ogiltig str\xE4ng: m\xE5ste inneh\xE5lla "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Ogiltig str\xE4ng: m\xE5ste matcha m\xF6nstret "${_issue.pattern}"`;
            return `Ogiltig(t) ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Ogiltigt tal: m\xE5ste vara en multipel av ${issue.divisor}`;
          case "unrecognized_keys":
            return `${issue.keys.length > 1 ? "Ok\xE4nda nycklar" : "Ok\xE4nd nyckel"}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Ogiltig nyckel i ${issue.origin ?? "v\xE4rdet"}`;
          case "invalid_union":
            return "Ogiltig input";
          case "invalid_element":
            return `Ogiltigt v\xE4rde i ${issue.origin ?? "v\xE4rdet"}`;
          default:
            return `Ogiltig input`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ta.cjs
var require_ta = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ta.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\u0B8E\u0BB4\u0BC1\u0BA4\u0BCD\u0BA4\u0BC1\u0B95\u0BCD\u0B95\u0BB3\u0BCD", verb: "\u0B95\u0BCA\u0BA3\u0BCD\u0B9F\u0BBF\u0BB0\u0BC1\u0B95\u0BCD\u0B95 \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD" },
        file: { unit: "\u0BAA\u0BC8\u0B9F\u0BCD\u0B9F\u0BC1\u0B95\u0BB3\u0BCD", verb: "\u0B95\u0BCA\u0BA3\u0BCD\u0B9F\u0BBF\u0BB0\u0BC1\u0B95\u0BCD\u0B95 \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD" },
        array: { unit: "\u0B89\u0BB1\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1\u0B95\u0BB3\u0BCD", verb: "\u0B95\u0BCA\u0BA3\u0BCD\u0B9F\u0BBF\u0BB0\u0BC1\u0B95\u0BCD\u0B95 \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD" },
        set: { unit: "\u0B89\u0BB1\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1\u0B95\u0BB3\u0BCD", verb: "\u0B95\u0BCA\u0BA3\u0BCD\u0B9F\u0BBF\u0BB0\u0BC1\u0B95\u0BCD\u0B95 \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "\u0B8E\u0BA3\u0BCD \u0B85\u0BB2\u0BCD\u0BB2\u0BBE\u0BA4\u0BA4\u0BC1" : "\u0B8E\u0BA3\u0BCD";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "\u0B85\u0BA3\u0BBF";
            }
            if (data === null) {
              return "\u0BB5\u0BC6\u0BB1\u0BC1\u0BAE\u0BC8";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u0B89\u0BB3\u0BCD\u0BB3\u0BC0\u0B9F\u0BC1",
        email: "\u0BAE\u0BBF\u0BA9\u0BCD\u0BA9\u0B9E\u0BCD\u0B9A\u0BB2\u0BCD \u0BAE\u0BC1\u0B95\u0BB5\u0BB0\u0BBF",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO \u0BA4\u0BC7\u0BA4\u0BBF \u0BA8\u0BC7\u0BB0\u0BAE\u0BCD",
        date: "ISO \u0BA4\u0BC7\u0BA4\u0BBF",
        time: "ISO \u0BA8\u0BC7\u0BB0\u0BAE\u0BCD",
        duration: "ISO \u0B95\u0BBE\u0BB2 \u0B85\u0BB3\u0BB5\u0BC1",
        ipv4: "IPv4 \u0BAE\u0BC1\u0B95\u0BB5\u0BB0\u0BBF",
        ipv6: "IPv6 \u0BAE\u0BC1\u0B95\u0BB5\u0BB0\u0BBF",
        cidrv4: "IPv4 \u0BB5\u0BB0\u0BAE\u0BCD\u0BAA\u0BC1",
        cidrv6: "IPv6 \u0BB5\u0BB0\u0BAE\u0BCD\u0BAA\u0BC1",
        base64: "base64-encoded \u0B9A\u0BB0\u0BAE\u0BCD",
        base64url: "base64url-encoded \u0B9A\u0BB0\u0BAE\u0BCD",
        json_string: "JSON \u0B9A\u0BB0\u0BAE\u0BCD",
        e164: "E.164 \u0B8E\u0BA3\u0BCD",
        jwt: "JWT",
        template_literal: "input"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u0BA4\u0BB5\u0BB1\u0BBE\u0BA9 \u0B89\u0BB3\u0BCD\u0BB3\u0BC0\u0B9F\u0BC1: \u0B8E\u0BA4\u0BBF\u0BB0\u0BCD\u0BAA\u0BBE\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1 ${issue.expected}, \u0BAA\u0BC6\u0BB1\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1 ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u0BA4\u0BB5\u0BB1\u0BBE\u0BA9 \u0B89\u0BB3\u0BCD\u0BB3\u0BC0\u0B9F\u0BC1: \u0B8E\u0BA4\u0BBF\u0BB0\u0BCD\u0BAA\u0BBE\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1 ${util.stringifyPrimitive(issue.values[0])}`;
            return `\u0BA4\u0BB5\u0BB1\u0BBE\u0BA9 \u0BB5\u0BBF\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BAE\u0BCD: \u0B8E\u0BA4\u0BBF\u0BB0\u0BCD\u0BAA\u0BBE\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1 ${util.joinValues(issue.values, "|")} \u0B87\u0BB2\u0BCD \u0B92\u0BA9\u0BCD\u0BB1\u0BC1`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u0BAE\u0BBF\u0B95 \u0BAA\u0BC6\u0BB0\u0BBF\u0BAF\u0BA4\u0BC1: \u0B8E\u0BA4\u0BBF\u0BB0\u0BCD\u0BAA\u0BBE\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1 ${issue.origin ?? "\u0BAE\u0BA4\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1"} ${adj}${issue.maximum.toString()} ${sizing.unit ?? "\u0B89\u0BB1\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1\u0B95\u0BB3\u0BCD"} \u0B86\u0B95 \u0B87\u0BB0\u0BC1\u0B95\u0BCD\u0B95 \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD`;
            }
            return `\u0BAE\u0BBF\u0B95 \u0BAA\u0BC6\u0BB0\u0BBF\u0BAF\u0BA4\u0BC1: \u0B8E\u0BA4\u0BBF\u0BB0\u0BCD\u0BAA\u0BBE\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1 ${issue.origin ?? "\u0BAE\u0BA4\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1"} ${adj}${issue.maximum.toString()} \u0B86\u0B95 \u0B87\u0BB0\u0BC1\u0B95\u0BCD\u0B95 \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u0BAE\u0BBF\u0B95\u0B9A\u0BCD \u0B9A\u0BBF\u0BB1\u0BBF\u0BAF\u0BA4\u0BC1: \u0B8E\u0BA4\u0BBF\u0BB0\u0BCD\u0BAA\u0BBE\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1 ${issue.origin} ${adj}${issue.minimum.toString()} ${sizing.unit} \u0B86\u0B95 \u0B87\u0BB0\u0BC1\u0B95\u0BCD\u0B95 \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD`;
            }
            return `\u0BAE\u0BBF\u0B95\u0B9A\u0BCD \u0B9A\u0BBF\u0BB1\u0BBF\u0BAF\u0BA4\u0BC1: \u0B8E\u0BA4\u0BBF\u0BB0\u0BCD\u0BAA\u0BBE\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1 ${issue.origin} ${adj}${issue.minimum.toString()} \u0B86\u0B95 \u0B87\u0BB0\u0BC1\u0B95\u0BCD\u0B95 \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `\u0BA4\u0BB5\u0BB1\u0BBE\u0BA9 \u0B9A\u0BB0\u0BAE\u0BCD: "${_issue.prefix}" \u0B87\u0BB2\u0BCD \u0BA4\u0BCA\u0B9F\u0B99\u0BCD\u0B95 \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD`;
            if (_issue.format === "ends_with")
              return `\u0BA4\u0BB5\u0BB1\u0BBE\u0BA9 \u0B9A\u0BB0\u0BAE\u0BCD: "${_issue.suffix}" \u0B87\u0BB2\u0BCD \u0BAE\u0BC1\u0B9F\u0BBF\u0BB5\u0B9F\u0BC8\u0BAF \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD`;
            if (_issue.format === "includes")
              return `\u0BA4\u0BB5\u0BB1\u0BBE\u0BA9 \u0B9A\u0BB0\u0BAE\u0BCD: "${_issue.includes}" \u0B90 \u0B89\u0BB3\u0BCD\u0BB3\u0B9F\u0B95\u0BCD\u0B95 \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD`;
            if (_issue.format === "regex")
              return `\u0BA4\u0BB5\u0BB1\u0BBE\u0BA9 \u0B9A\u0BB0\u0BAE\u0BCD: ${_issue.pattern} \u0BAE\u0BC1\u0BB1\u0BC8\u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9F\u0BA9\u0BCD \u0BAA\u0BCA\u0BB0\u0BC1\u0BA8\u0BCD\u0BA4 \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD`;
            return `\u0BA4\u0BB5\u0BB1\u0BBE\u0BA9 ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\u0BA4\u0BB5\u0BB1\u0BBE\u0BA9 \u0B8E\u0BA3\u0BCD: ${issue.divisor} \u0B87\u0BA9\u0BCD \u0BAA\u0BB2\u0BAE\u0BBE\u0B95 \u0B87\u0BB0\u0BC1\u0B95\u0BCD\u0B95 \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD`;
          case "unrecognized_keys":
            return `\u0B85\u0B9F\u0BC8\u0BAF\u0BBE\u0BB3\u0BAE\u0BCD \u0BA4\u0BC6\u0BB0\u0BBF\u0BAF\u0BBE\u0BA4 \u0BB5\u0BBF\u0B9A\u0BC8${issue.keys.length > 1 ? "\u0B95\u0BB3\u0BCD" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `${issue.origin} \u0B87\u0BB2\u0BCD \u0BA4\u0BB5\u0BB1\u0BBE\u0BA9 \u0BB5\u0BBF\u0B9A\u0BC8`;
          case "invalid_union":
            return "\u0BA4\u0BB5\u0BB1\u0BBE\u0BA9 \u0B89\u0BB3\u0BCD\u0BB3\u0BC0\u0B9F\u0BC1";
          case "invalid_element":
            return `${issue.origin} \u0B87\u0BB2\u0BCD \u0BA4\u0BB5\u0BB1\u0BBE\u0BA9 \u0BAE\u0BA4\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1`;
          default:
            return `\u0BA4\u0BB5\u0BB1\u0BBE\u0BA9 \u0B89\u0BB3\u0BCD\u0BB3\u0BC0\u0B9F\u0BC1`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/th.cjs
var require_th = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/th.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\u0E15\u0E31\u0E27\u0E2D\u0E31\u0E01\u0E29\u0E23", verb: "\u0E04\u0E27\u0E23\u0E21\u0E35" },
        file: { unit: "\u0E44\u0E1A\u0E15\u0E4C", verb: "\u0E04\u0E27\u0E23\u0E21\u0E35" },
        array: { unit: "\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23", verb: "\u0E04\u0E27\u0E23\u0E21\u0E35" },
        set: { unit: "\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23", verb: "\u0E04\u0E27\u0E23\u0E21\u0E35" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "\u0E44\u0E21\u0E48\u0E43\u0E0A\u0E48\u0E15\u0E31\u0E27\u0E40\u0E25\u0E02 (NaN)" : "\u0E15\u0E31\u0E27\u0E40\u0E25\u0E02";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "\u0E2D\u0E32\u0E23\u0E4C\u0E40\u0E23\u0E22\u0E4C (Array)";
            }
            if (data === null) {
              return "\u0E44\u0E21\u0E48\u0E21\u0E35\u0E04\u0E48\u0E32 (null)";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u0E02\u0E49\u0E2D\u0E21\u0E39\u0E25\u0E17\u0E35\u0E48\u0E1B\u0E49\u0E2D\u0E19",
        email: "\u0E17\u0E35\u0E48\u0E2D\u0E22\u0E39\u0E48\u0E2D\u0E35\u0E40\u0E21\u0E25",
        url: "URL",
        emoji: "\u0E2D\u0E34\u0E42\u0E21\u0E08\u0E34",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48\u0E40\u0E27\u0E25\u0E32\u0E41\u0E1A\u0E1A ISO",
        date: "\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48\u0E41\u0E1A\u0E1A ISO",
        time: "\u0E40\u0E27\u0E25\u0E32\u0E41\u0E1A\u0E1A ISO",
        duration: "\u0E0A\u0E48\u0E27\u0E07\u0E40\u0E27\u0E25\u0E32\u0E41\u0E1A\u0E1A ISO",
        ipv4: "\u0E17\u0E35\u0E48\u0E2D\u0E22\u0E39\u0E48 IPv4",
        ipv6: "\u0E17\u0E35\u0E48\u0E2D\u0E22\u0E39\u0E48 IPv6",
        cidrv4: "\u0E0A\u0E48\u0E27\u0E07 IP \u0E41\u0E1A\u0E1A IPv4",
        cidrv6: "\u0E0A\u0E48\u0E27\u0E07 IP \u0E41\u0E1A\u0E1A IPv6",
        base64: "\u0E02\u0E49\u0E2D\u0E04\u0E27\u0E32\u0E21\u0E41\u0E1A\u0E1A Base64",
        base64url: "\u0E02\u0E49\u0E2D\u0E04\u0E27\u0E32\u0E21\u0E41\u0E1A\u0E1A Base64 \u0E2A\u0E33\u0E2B\u0E23\u0E31\u0E1A URL",
        json_string: "\u0E02\u0E49\u0E2D\u0E04\u0E27\u0E32\u0E21\u0E41\u0E1A\u0E1A JSON",
        e164: "\u0E40\u0E1A\u0E2D\u0E23\u0E4C\u0E42\u0E17\u0E23\u0E28\u0E31\u0E1E\u0E17\u0E4C\u0E23\u0E30\u0E2B\u0E27\u0E48\u0E32\u0E07\u0E1B\u0E23\u0E30\u0E40\u0E17\u0E28 (E.164)",
        jwt: "\u0E42\u0E17\u0E40\u0E04\u0E19 JWT",
        template_literal: "\u0E02\u0E49\u0E2D\u0E21\u0E39\u0E25\u0E17\u0E35\u0E48\u0E1B\u0E49\u0E2D\u0E19"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u0E1B\u0E23\u0E30\u0E40\u0E20\u0E17\u0E02\u0E49\u0E2D\u0E21\u0E39\u0E25\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07: \u0E04\u0E27\u0E23\u0E40\u0E1B\u0E47\u0E19 ${issue.expected} \u0E41\u0E15\u0E48\u0E44\u0E14\u0E49\u0E23\u0E31\u0E1A ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u0E04\u0E48\u0E32\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07: \u0E04\u0E27\u0E23\u0E40\u0E1B\u0E47\u0E19 ${util.stringifyPrimitive(issue.values[0])}`;
            return `\u0E15\u0E31\u0E27\u0E40\u0E25\u0E37\u0E2D\u0E01\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07: \u0E04\u0E27\u0E23\u0E40\u0E1B\u0E47\u0E19\u0E2B\u0E19\u0E36\u0E48\u0E07\u0E43\u0E19 ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "\u0E44\u0E21\u0E48\u0E40\u0E01\u0E34\u0E19" : "\u0E19\u0E49\u0E2D\u0E22\u0E01\u0E27\u0E48\u0E32";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\u0E40\u0E01\u0E34\u0E19\u0E01\u0E33\u0E2B\u0E19\u0E14: ${issue.origin ?? "\u0E04\u0E48\u0E32"} \u0E04\u0E27\u0E23\u0E21\u0E35${adj} ${issue.maximum.toString()} ${sizing.unit ?? "\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23"}`;
            return `\u0E40\u0E01\u0E34\u0E19\u0E01\u0E33\u0E2B\u0E19\u0E14: ${issue.origin ?? "\u0E04\u0E48\u0E32"} \u0E04\u0E27\u0E23\u0E21\u0E35${adj} ${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? "\u0E2D\u0E22\u0E48\u0E32\u0E07\u0E19\u0E49\u0E2D\u0E22" : "\u0E21\u0E32\u0E01\u0E01\u0E27\u0E48\u0E32";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u0E19\u0E49\u0E2D\u0E22\u0E01\u0E27\u0E48\u0E32\u0E01\u0E33\u0E2B\u0E19\u0E14: ${issue.origin} \u0E04\u0E27\u0E23\u0E21\u0E35${adj} ${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `\u0E19\u0E49\u0E2D\u0E22\u0E01\u0E27\u0E48\u0E32\u0E01\u0E33\u0E2B\u0E19\u0E14: ${issue.origin} \u0E04\u0E27\u0E23\u0E21\u0E35${adj} ${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `\u0E23\u0E39\u0E1B\u0E41\u0E1A\u0E1A\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07: \u0E02\u0E49\u0E2D\u0E04\u0E27\u0E32\u0E21\u0E15\u0E49\u0E2D\u0E07\u0E02\u0E36\u0E49\u0E19\u0E15\u0E49\u0E19\u0E14\u0E49\u0E27\u0E22 "${_issue.prefix}"`;
            }
            if (_issue.format === "ends_with")
              return `\u0E23\u0E39\u0E1B\u0E41\u0E1A\u0E1A\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07: \u0E02\u0E49\u0E2D\u0E04\u0E27\u0E32\u0E21\u0E15\u0E49\u0E2D\u0E07\u0E25\u0E07\u0E17\u0E49\u0E32\u0E22\u0E14\u0E49\u0E27\u0E22 "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `\u0E23\u0E39\u0E1B\u0E41\u0E1A\u0E1A\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07: \u0E02\u0E49\u0E2D\u0E04\u0E27\u0E32\u0E21\u0E15\u0E49\u0E2D\u0E07\u0E21\u0E35 "${_issue.includes}" \u0E2D\u0E22\u0E39\u0E48\u0E43\u0E19\u0E02\u0E49\u0E2D\u0E04\u0E27\u0E32\u0E21`;
            if (_issue.format === "regex")
              return `\u0E23\u0E39\u0E1B\u0E41\u0E1A\u0E1A\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07: \u0E15\u0E49\u0E2D\u0E07\u0E15\u0E23\u0E07\u0E01\u0E31\u0E1A\u0E23\u0E39\u0E1B\u0E41\u0E1A\u0E1A\u0E17\u0E35\u0E48\u0E01\u0E33\u0E2B\u0E19\u0E14 ${_issue.pattern}`;
            return `\u0E23\u0E39\u0E1B\u0E41\u0E1A\u0E1A\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07: ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\u0E15\u0E31\u0E27\u0E40\u0E25\u0E02\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07: \u0E15\u0E49\u0E2D\u0E07\u0E40\u0E1B\u0E47\u0E19\u0E08\u0E33\u0E19\u0E27\u0E19\u0E17\u0E35\u0E48\u0E2B\u0E32\u0E23\u0E14\u0E49\u0E27\u0E22 ${issue.divisor} \u0E44\u0E14\u0E49\u0E25\u0E07\u0E15\u0E31\u0E27`;
          case "unrecognized_keys":
            return `\u0E1E\u0E1A\u0E04\u0E35\u0E22\u0E4C\u0E17\u0E35\u0E48\u0E44\u0E21\u0E48\u0E23\u0E39\u0E49\u0E08\u0E31\u0E01: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `\u0E04\u0E35\u0E22\u0E4C\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07\u0E43\u0E19 ${issue.origin}`;
          case "invalid_union":
            return "\u0E02\u0E49\u0E2D\u0E21\u0E39\u0E25\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07: \u0E44\u0E21\u0E48\u0E15\u0E23\u0E07\u0E01\u0E31\u0E1A\u0E23\u0E39\u0E1B\u0E41\u0E1A\u0E1A\u0E22\u0E39\u0E40\u0E19\u0E35\u0E22\u0E19\u0E17\u0E35\u0E48\u0E01\u0E33\u0E2B\u0E19\u0E14\u0E44\u0E27\u0E49";
          case "invalid_element":
            return `\u0E02\u0E49\u0E2D\u0E21\u0E39\u0E25\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07\u0E43\u0E19 ${issue.origin}`;
          default:
            return `\u0E02\u0E49\u0E2D\u0E21\u0E39\u0E25\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/tr.cjs
var require_tr = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/tr.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.parsedType = void 0;
    exports2.default = default_1;
    var util = __importStar(require_util());
    var parsedType = (data) => {
      const t = typeof data;
      switch (t) {
        case "number": {
          return Number.isNaN(data) ? "NaN" : "number";
        }
        case "object": {
          if (Array.isArray(data)) {
            return "array";
          }
          if (data === null) {
            return "null";
          }
          if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
            return data.constructor.name;
          }
        }
      }
      return t;
    };
    exports2.parsedType = parsedType;
    var error = () => {
      const Sizable = {
        string: { unit: "karakter", verb: "olmal\u0131" },
        file: { unit: "bayt", verb: "olmal\u0131" },
        array: { unit: "\xF6\u011Fe", verb: "olmal\u0131" },
        set: { unit: "\xF6\u011Fe", verb: "olmal\u0131" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const Nouns = {
        regex: "girdi",
        email: "e-posta adresi",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO tarih ve saat",
        date: "ISO tarih",
        time: "ISO saat",
        duration: "ISO s\xFCre",
        ipv4: "IPv4 adresi",
        ipv6: "IPv6 adresi",
        cidrv4: "IPv4 aral\u0131\u011F\u0131",
        cidrv6: "IPv6 aral\u0131\u011F\u0131",
        base64: "base64 ile \u015Fifrelenmi\u015F metin",
        base64url: "base64url ile \u015Fifrelenmi\u015F metin",
        json_string: "JSON dizesi",
        e164: "E.164 say\u0131s\u0131",
        jwt: "JWT",
        template_literal: "\u015Eablon dizesi"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `Ge\xE7ersiz de\u011Fer: beklenen ${issue.expected}, al\u0131nan ${(0, exports2.parsedType)(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `Ge\xE7ersiz de\u011Fer: beklenen ${util.stringifyPrimitive(issue.values[0])}`;
            return `Ge\xE7ersiz se\xE7enek: a\u015Fa\u011F\u0131dakilerden biri olmal\u0131: ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\xC7ok b\xFCy\xFCk: beklenen ${issue.origin ?? "de\u011Fer"} ${adj}${issue.maximum.toString()} ${sizing.unit ?? "\xF6\u011Fe"}`;
            return `\xC7ok b\xFCy\xFCk: beklenen ${issue.origin ?? "de\u011Fer"} ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\xC7ok k\xFC\xE7\xFCk: beklenen ${issue.origin} ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            return `\xC7ok k\xFC\xE7\xFCk: beklenen ${issue.origin} ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Ge\xE7ersiz metin: "${_issue.prefix}" ile ba\u015Flamal\u0131`;
            if (_issue.format === "ends_with")
              return `Ge\xE7ersiz metin: "${_issue.suffix}" ile bitmeli`;
            if (_issue.format === "includes")
              return `Ge\xE7ersiz metin: "${_issue.includes}" i\xE7ermeli`;
            if (_issue.format === "regex")
              return `Ge\xE7ersiz metin: ${_issue.pattern} desenine uymal\u0131`;
            return `Ge\xE7ersiz ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `Ge\xE7ersiz say\u0131: ${issue.divisor} ile tam b\xF6l\xFCnebilmeli`;
          case "unrecognized_keys":
            return `Tan\u0131nmayan anahtar${issue.keys.length > 1 ? "lar" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `${issue.origin} i\xE7inde ge\xE7ersiz anahtar`;
          case "invalid_union":
            return "Ge\xE7ersiz de\u011Fer";
          case "invalid_element":
            return `${issue.origin} i\xE7inde ge\xE7ersiz de\u011Fer`;
          default:
            return `Ge\xE7ersiz de\u011Fer`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/uk.cjs
var require_uk = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/uk.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\u0441\u0438\u043C\u0432\u043E\u043B\u0456\u0432", verb: "\u043C\u0430\u0442\u0438\u043C\u0435" },
        file: { unit: "\u0431\u0430\u0439\u0442\u0456\u0432", verb: "\u043C\u0430\u0442\u0438\u043C\u0435" },
        array: { unit: "\u0435\u043B\u0435\u043C\u0435\u043D\u0442\u0456\u0432", verb: "\u043C\u0430\u0442\u0438\u043C\u0435" },
        set: { unit: "\u0435\u043B\u0435\u043C\u0435\u043D\u0442\u0456\u0432", verb: "\u043C\u0430\u0442\u0438\u043C\u0435" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "\u0447\u0438\u0441\u043B\u043E";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "\u043C\u0430\u0441\u0438\u0432";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u0432\u0445\u0456\u0434\u043D\u0456 \u0434\u0430\u043D\u0456",
        email: "\u0430\u0434\u0440\u0435\u0441\u0430 \u0435\u043B\u0435\u043A\u0442\u0440\u043E\u043D\u043D\u043E\u0457 \u043F\u043E\u0448\u0442\u0438",
        url: "URL",
        emoji: "\u0435\u043C\u043E\u0434\u0437\u0456",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "\u0434\u0430\u0442\u0430 \u0442\u0430 \u0447\u0430\u0441 ISO",
        date: "\u0434\u0430\u0442\u0430 ISO",
        time: "\u0447\u0430\u0441 ISO",
        duration: "\u0442\u0440\u0438\u0432\u0430\u043B\u0456\u0441\u0442\u044C ISO",
        ipv4: "\u0430\u0434\u0440\u0435\u0441\u0430 IPv4",
        ipv6: "\u0430\u0434\u0440\u0435\u0441\u0430 IPv6",
        cidrv4: "\u0434\u0456\u0430\u043F\u0430\u0437\u043E\u043D IPv4",
        cidrv6: "\u0434\u0456\u0430\u043F\u0430\u0437\u043E\u043D IPv6",
        base64: "\u0440\u044F\u0434\u043E\u043A \u0443 \u043A\u043E\u0434\u0443\u0432\u0430\u043D\u043D\u0456 base64",
        base64url: "\u0440\u044F\u0434\u043E\u043A \u0443 \u043A\u043E\u0434\u0443\u0432\u0430\u043D\u043D\u0456 base64url",
        json_string: "\u0440\u044F\u0434\u043E\u043A JSON",
        e164: "\u043D\u043E\u043C\u0435\u0440 E.164",
        jwt: "JWT",
        template_literal: "\u0432\u0445\u0456\u0434\u043D\u0456 \u0434\u0430\u043D\u0456"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0456 \u0432\u0445\u0456\u0434\u043D\u0456 \u0434\u0430\u043D\u0456: \u043E\u0447\u0456\u043A\u0443\u0454\u0442\u044C\u0441\u044F ${issue.expected}, \u043E\u0442\u0440\u0438\u043C\u0430\u043D\u043E ${parsedType(issue.input)}`;
          // return `Неправильні вхідні дані: очікується ${issue.expected}, отримано ${util.getParsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0456 \u0432\u0445\u0456\u0434\u043D\u0456 \u0434\u0430\u043D\u0456: \u043E\u0447\u0456\u043A\u0443\u0454\u0442\u044C\u0441\u044F ${util.stringifyPrimitive(issue.values[0])}`;
            return `\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0430 \u043E\u043F\u0446\u0456\u044F: \u043E\u0447\u0456\u043A\u0443\u0454\u0442\u044C\u0441\u044F \u043E\u0434\u043D\u0435 \u0437 ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\u0417\u0430\u043D\u0430\u0434\u0442\u043E \u0432\u0435\u043B\u0438\u043A\u0435: \u043E\u0447\u0456\u043A\u0443\u0454\u0442\u044C\u0441\u044F, \u0449\u043E ${issue.origin ?? "\u0437\u043D\u0430\u0447\u0435\u043D\u043D\u044F"} ${sizing.verb} ${adj}${issue.maximum.toString()} ${sizing.unit ?? "\u0435\u043B\u0435\u043C\u0435\u043D\u0442\u0456\u0432"}`;
            return `\u0417\u0430\u043D\u0430\u0434\u0442\u043E \u0432\u0435\u043B\u0438\u043A\u0435: \u043E\u0447\u0456\u043A\u0443\u0454\u0442\u044C\u0441\u044F, \u0449\u043E ${issue.origin ?? "\u0437\u043D\u0430\u0447\u0435\u043D\u043D\u044F"} \u0431\u0443\u0434\u0435 ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u0417\u0430\u043D\u0430\u0434\u0442\u043E \u043C\u0430\u043B\u0435: \u043E\u0447\u0456\u043A\u0443\u0454\u0442\u044C\u0441\u044F, \u0449\u043E ${issue.origin} ${sizing.verb} ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `\u0417\u0430\u043D\u0430\u0434\u0442\u043E \u043C\u0430\u043B\u0435: \u043E\u0447\u0456\u043A\u0443\u0454\u0442\u044C\u0441\u044F, \u0449\u043E ${issue.origin} \u0431\u0443\u0434\u0435 ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0438\u0439 \u0440\u044F\u0434\u043E\u043A: \u043F\u043E\u0432\u0438\u043D\u0435\u043D \u043F\u043E\u0447\u0438\u043D\u0430\u0442\u0438\u0441\u044F \u0437 "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0438\u0439 \u0440\u044F\u0434\u043E\u043A: \u043F\u043E\u0432\u0438\u043D\u0435\u043D \u0437\u0430\u043A\u0456\u043D\u0447\u0443\u0432\u0430\u0442\u0438\u0441\u044F \u043D\u0430 "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0438\u0439 \u0440\u044F\u0434\u043E\u043A: \u043F\u043E\u0432\u0438\u043D\u0435\u043D \u043C\u0456\u0441\u0442\u0438\u0442\u0438 "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0438\u0439 \u0440\u044F\u0434\u043E\u043A: \u043F\u043E\u0432\u0438\u043D\u0435\u043D \u0432\u0456\u0434\u043F\u043E\u0432\u0456\u0434\u0430\u0442\u0438 \u0448\u0430\u0431\u043B\u043E\u043D\u0443 ${_issue.pattern}`;
            return `\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0438\u0439 ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0435 \u0447\u0438\u0441\u043B\u043E: \u043F\u043E\u0432\u0438\u043D\u043D\u043E \u0431\u0443\u0442\u0438 \u043A\u0440\u0430\u0442\u043D\u0438\u043C ${issue.divisor}`;
          case "unrecognized_keys":
            return `\u041D\u0435\u0440\u043E\u0437\u043F\u0456\u0437\u043D\u0430\u043D\u0438\u0439 \u043A\u043B\u044E\u0447${issue.keys.length > 1 ? "\u0456" : ""}: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0438\u0439 \u043A\u043B\u044E\u0447 \u0443 ${issue.origin}`;
          case "invalid_union":
            return "\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0456 \u0432\u0445\u0456\u0434\u043D\u0456 \u0434\u0430\u043D\u0456";
          case "invalid_element":
            return `\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0435 \u0437\u043D\u0430\u0447\u0435\u043D\u043D\u044F \u0443 ${issue.origin}`;
          default:
            return `\u041D\u0435\u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u0456 \u0432\u0445\u0456\u0434\u043D\u0456 \u0434\u0430\u043D\u0456`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ua.cjs
var require_ua = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ua.cjs"(exports2, module2) {
    "use strict";
    var __importDefault = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var uk_js_1 = __importDefault(require_uk());
    function default_1() {
      return (0, uk_js_1.default)();
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ur.cjs
var require_ur = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/ur.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\u062D\u0631\u0648\u0641", verb: "\u06C1\u0648\u0646\u0627" },
        file: { unit: "\u0628\u0627\u0626\u0679\u0633", verb: "\u06C1\u0648\u0646\u0627" },
        array: { unit: "\u0622\u0626\u0679\u0645\u0632", verb: "\u06C1\u0648\u0646\u0627" },
        set: { unit: "\u0622\u0626\u0679\u0645\u0632", verb: "\u06C1\u0648\u0646\u0627" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "\u0646\u0645\u0628\u0631";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "\u0622\u0631\u06D2";
            }
            if (data === null) {
              return "\u0646\u0644";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u0627\u0646 \u067E\u0679",
        email: "\u0627\u06CC \u0645\u06CC\u0644 \u0627\u06CC\u0688\u0631\u06CC\u0633",
        url: "\u06CC\u0648 \u0622\u0631 \u0627\u06CC\u0644",
        emoji: "\u0627\u06CC\u0645\u0648\u062C\u06CC",
        uuid: "\u06CC\u0648 \u06CC\u0648 \u0622\u0626\u06CC \u0688\u06CC",
        uuidv4: "\u06CC\u0648 \u06CC\u0648 \u0622\u0626\u06CC \u0688\u06CC \u0648\u06CC 4",
        uuidv6: "\u06CC\u0648 \u06CC\u0648 \u0622\u0626\u06CC \u0688\u06CC \u0648\u06CC 6",
        nanoid: "\u0646\u06CC\u0646\u0648 \u0622\u0626\u06CC \u0688\u06CC",
        guid: "\u062C\u06CC \u06CC\u0648 \u0622\u0626\u06CC \u0688\u06CC",
        cuid: "\u0633\u06CC \u06CC\u0648 \u0622\u0626\u06CC \u0688\u06CC",
        cuid2: "\u0633\u06CC \u06CC\u0648 \u0622\u0626\u06CC \u0688\u06CC 2",
        ulid: "\u06CC\u0648 \u0627\u06CC\u0644 \u0622\u0626\u06CC \u0688\u06CC",
        xid: "\u0627\u06CC\u06A9\u0633 \u0622\u0626\u06CC \u0688\u06CC",
        ksuid: "\u06A9\u06D2 \u0627\u06CC\u0633 \u06CC\u0648 \u0622\u0626\u06CC \u0688\u06CC",
        datetime: "\u0622\u0626\u06CC \u0627\u06CC\u0633 \u0627\u0648 \u0688\u06CC\u0679 \u0679\u0627\u0626\u0645",
        date: "\u0622\u0626\u06CC \u0627\u06CC\u0633 \u0627\u0648 \u062A\u0627\u0631\u06CC\u062E",
        time: "\u0622\u0626\u06CC \u0627\u06CC\u0633 \u0627\u0648 \u0648\u0642\u062A",
        duration: "\u0622\u0626\u06CC \u0627\u06CC\u0633 \u0627\u0648 \u0645\u062F\u062A",
        ipv4: "\u0622\u0626\u06CC \u067E\u06CC \u0648\u06CC 4 \u0627\u06CC\u0688\u0631\u06CC\u0633",
        ipv6: "\u0622\u0626\u06CC \u067E\u06CC \u0648\u06CC 6 \u0627\u06CC\u0688\u0631\u06CC\u0633",
        cidrv4: "\u0622\u0626\u06CC \u067E\u06CC \u0648\u06CC 4 \u0631\u06CC\u0646\u062C",
        cidrv6: "\u0622\u0626\u06CC \u067E\u06CC \u0648\u06CC 6 \u0631\u06CC\u0646\u062C",
        base64: "\u0628\u06CC\u0633 64 \u0627\u0646 \u06A9\u0648\u0688\u0688 \u0633\u0679\u0631\u0646\u06AF",
        base64url: "\u0628\u06CC\u0633 64 \u06CC\u0648 \u0622\u0631 \u0627\u06CC\u0644 \u0627\u0646 \u06A9\u0648\u0688\u0688 \u0633\u0679\u0631\u0646\u06AF",
        json_string: "\u062C\u06D2 \u0627\u06CC\u0633 \u0627\u0648 \u0627\u06CC\u0646 \u0633\u0679\u0631\u0646\u06AF",
        e164: "\u0627\u06CC 164 \u0646\u0645\u0628\u0631",
        jwt: "\u062C\u06D2 \u0688\u0628\u0644\u06CC\u0648 \u0679\u06CC",
        template_literal: "\u0627\u0646 \u067E\u0679"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u063A\u0644\u0637 \u0627\u0646 \u067E\u0679: ${issue.expected} \u0645\u062A\u0648\u0642\u0639 \u062A\u06BE\u0627\u060C ${parsedType(issue.input)} \u0645\u0648\u0635\u0648\u0644 \u06C1\u0648\u0627`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u063A\u0644\u0637 \u0627\u0646 \u067E\u0679: ${util.stringifyPrimitive(issue.values[0])} \u0645\u062A\u0648\u0642\u0639 \u062A\u06BE\u0627`;
            return `\u063A\u0644\u0637 \u0622\u067E\u0634\u0646: ${util.joinValues(issue.values, "|")} \u0645\u06CC\u06BA \u0633\u06D2 \u0627\u06CC\u06A9 \u0645\u062A\u0648\u0642\u0639 \u062A\u06BE\u0627`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\u0628\u06C1\u062A \u0628\u0691\u0627: ${issue.origin ?? "\u0648\u06CC\u0644\u06CC\u0648"} \u06A9\u06D2 ${adj}${issue.maximum.toString()} ${sizing.unit ?? "\u0639\u0646\u0627\u0635\u0631"} \u06C1\u0648\u0646\u06D2 \u0645\u062A\u0648\u0642\u0639 \u062A\u06BE\u06D2`;
            return `\u0628\u06C1\u062A \u0628\u0691\u0627: ${issue.origin ?? "\u0648\u06CC\u0644\u06CC\u0648"} \u06A9\u0627 ${adj}${issue.maximum.toString()} \u06C1\u0648\u0646\u0627 \u0645\u062A\u0648\u0642\u0639 \u062A\u06BE\u0627`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u0628\u06C1\u062A \u0686\u06BE\u0648\u0679\u0627: ${issue.origin} \u06A9\u06D2 ${adj}${issue.minimum.toString()} ${sizing.unit} \u06C1\u0648\u0646\u06D2 \u0645\u062A\u0648\u0642\u0639 \u062A\u06BE\u06D2`;
            }
            return `\u0628\u06C1\u062A \u0686\u06BE\u0648\u0679\u0627: ${issue.origin} \u06A9\u0627 ${adj}${issue.minimum.toString()} \u06C1\u0648\u0646\u0627 \u0645\u062A\u0648\u0642\u0639 \u062A\u06BE\u0627`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `\u063A\u0644\u0637 \u0633\u0679\u0631\u0646\u06AF: "${_issue.prefix}" \u0633\u06D2 \u0634\u0631\u0648\u0639 \u06C1\u0648\u0646\u0627 \u0686\u0627\u06C1\u06CC\u06D2`;
            }
            if (_issue.format === "ends_with")
              return `\u063A\u0644\u0637 \u0633\u0679\u0631\u0646\u06AF: "${_issue.suffix}" \u067E\u0631 \u062E\u062A\u0645 \u06C1\u0648\u0646\u0627 \u0686\u0627\u06C1\u06CC\u06D2`;
            if (_issue.format === "includes")
              return `\u063A\u0644\u0637 \u0633\u0679\u0631\u0646\u06AF: "${_issue.includes}" \u0634\u0627\u0645\u0644 \u06C1\u0648\u0646\u0627 \u0686\u0627\u06C1\u06CC\u06D2`;
            if (_issue.format === "regex")
              return `\u063A\u0644\u0637 \u0633\u0679\u0631\u0646\u06AF: \u067E\u06CC\u0679\u0631\u0646 ${_issue.pattern} \u0633\u06D2 \u0645\u06CC\u0686 \u06C1\u0648\u0646\u0627 \u0686\u0627\u06C1\u06CC\u06D2`;
            return `\u063A\u0644\u0637 ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\u063A\u0644\u0637 \u0646\u0645\u0628\u0631: ${issue.divisor} \u06A9\u0627 \u0645\u0636\u0627\u0639\u0641 \u06C1\u0648\u0646\u0627 \u0686\u0627\u06C1\u06CC\u06D2`;
          case "unrecognized_keys":
            return `\u063A\u06CC\u0631 \u062A\u0633\u0644\u06CC\u0645 \u0634\u062F\u06C1 \u06A9\u06CC${issue.keys.length > 1 ? "\u0632" : ""}: ${util.joinValues(issue.keys, "\u060C ")}`;
          case "invalid_key":
            return `${issue.origin} \u0645\u06CC\u06BA \u063A\u0644\u0637 \u06A9\u06CC`;
          case "invalid_union":
            return "\u063A\u0644\u0637 \u0627\u0646 \u067E\u0679";
          case "invalid_element":
            return `${issue.origin} \u0645\u06CC\u06BA \u063A\u0644\u0637 \u0648\u06CC\u0644\u06CC\u0648`;
          default:
            return `\u063A\u0644\u0637 \u0627\u0646 \u067E\u0679`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/vi.cjs
var require_vi = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/vi.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "k\xFD t\u1EF1", verb: "c\xF3" },
        file: { unit: "byte", verb: "c\xF3" },
        array: { unit: "ph\u1EA7n t\u1EED", verb: "c\xF3" },
        set: { unit: "ph\u1EA7n t\u1EED", verb: "c\xF3" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "s\u1ED1";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "m\u1EA3ng";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u0111\u1EA7u v\xE0o",
        email: "\u0111\u1ECBa ch\u1EC9 email",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ng\xE0y gi\u1EDD ISO",
        date: "ng\xE0y ISO",
        time: "gi\u1EDD ISO",
        duration: "kho\u1EA3ng th\u1EDDi gian ISO",
        ipv4: "\u0111\u1ECBa ch\u1EC9 IPv4",
        ipv6: "\u0111\u1ECBa ch\u1EC9 IPv6",
        cidrv4: "d\u1EA3i IPv4",
        cidrv6: "d\u1EA3i IPv6",
        base64: "chu\u1ED7i m\xE3 h\xF3a base64",
        base64url: "chu\u1ED7i m\xE3 h\xF3a base64url",
        json_string: "chu\u1ED7i JSON",
        e164: "s\u1ED1 E.164",
        jwt: "JWT",
        template_literal: "\u0111\u1EA7u v\xE0o"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u0110\u1EA7u v\xE0o kh\xF4ng h\u1EE3p l\u1EC7: mong \u0111\u1EE3i ${issue.expected}, nh\u1EADn \u0111\u01B0\u1EE3c ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u0110\u1EA7u v\xE0o kh\xF4ng h\u1EE3p l\u1EC7: mong \u0111\u1EE3i ${util.stringifyPrimitive(issue.values[0])}`;
            return `T\xF9y ch\u1ECDn kh\xF4ng h\u1EE3p l\u1EC7: mong \u0111\u1EE3i m\u1ED9t trong c\xE1c gi\xE1 tr\u1ECB ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `Qu\xE1 l\u1EDBn: mong \u0111\u1EE3i ${issue.origin ?? "gi\xE1 tr\u1ECB"} ${sizing.verb} ${adj}${issue.maximum.toString()} ${sizing.unit ?? "ph\u1EA7n t\u1EED"}`;
            return `Qu\xE1 l\u1EDBn: mong \u0111\u1EE3i ${issue.origin ?? "gi\xE1 tr\u1ECB"} ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `Qu\xE1 nh\u1ECF: mong \u0111\u1EE3i ${issue.origin} ${sizing.verb} ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `Qu\xE1 nh\u1ECF: mong \u0111\u1EE3i ${issue.origin} ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `Chu\u1ED7i kh\xF4ng h\u1EE3p l\u1EC7: ph\u1EA3i b\u1EAFt \u0111\u1EA7u b\u1EB1ng "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `Chu\u1ED7i kh\xF4ng h\u1EE3p l\u1EC7: ph\u1EA3i k\u1EBFt th\xFAc b\u1EB1ng "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `Chu\u1ED7i kh\xF4ng h\u1EE3p l\u1EC7: ph\u1EA3i bao g\u1ED3m "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `Chu\u1ED7i kh\xF4ng h\u1EE3p l\u1EC7: ph\u1EA3i kh\u1EDBp v\u1EDBi m\u1EABu ${_issue.pattern}`;
            return `${Nouns[_issue.format] ?? issue.format} kh\xF4ng h\u1EE3p l\u1EC7`;
          }
          case "not_multiple_of":
            return `S\u1ED1 kh\xF4ng h\u1EE3p l\u1EC7: ph\u1EA3i l\xE0 b\u1ED9i s\u1ED1 c\u1EE7a ${issue.divisor}`;
          case "unrecognized_keys":
            return `Kh\xF3a kh\xF4ng \u0111\u01B0\u1EE3c nh\u1EADn d\u1EA1ng: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `Kh\xF3a kh\xF4ng h\u1EE3p l\u1EC7 trong ${issue.origin}`;
          case "invalid_union":
            return "\u0110\u1EA7u v\xE0o kh\xF4ng h\u1EE3p l\u1EC7";
          case "invalid_element":
            return `Gi\xE1 tr\u1ECB kh\xF4ng h\u1EE3p l\u1EC7 trong ${issue.origin}`;
          default:
            return `\u0110\u1EA7u v\xE0o kh\xF4ng h\u1EE3p l\u1EC7`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/zh-CN.cjs
var require_zh_CN = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/zh-CN.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\u5B57\u7B26", verb: "\u5305\u542B" },
        file: { unit: "\u5B57\u8282", verb: "\u5305\u542B" },
        array: { unit: "\u9879", verb: "\u5305\u542B" },
        set: { unit: "\u9879", verb: "\u5305\u542B" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "\u975E\u6570\u5B57(NaN)" : "\u6570\u5B57";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "\u6570\u7EC4";
            }
            if (data === null) {
              return "\u7A7A\u503C(null)";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u8F93\u5165",
        email: "\u7535\u5B50\u90AE\u4EF6",
        url: "URL",
        emoji: "\u8868\u60C5\u7B26\u53F7",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO\u65E5\u671F\u65F6\u95F4",
        date: "ISO\u65E5\u671F",
        time: "ISO\u65F6\u95F4",
        duration: "ISO\u65F6\u957F",
        ipv4: "IPv4\u5730\u5740",
        ipv6: "IPv6\u5730\u5740",
        cidrv4: "IPv4\u7F51\u6BB5",
        cidrv6: "IPv6\u7F51\u6BB5",
        base64: "base64\u7F16\u7801\u5B57\u7B26\u4E32",
        base64url: "base64url\u7F16\u7801\u5B57\u7B26\u4E32",
        json_string: "JSON\u5B57\u7B26\u4E32",
        e164: "E.164\u53F7\u7801",
        jwt: "JWT",
        template_literal: "\u8F93\u5165"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u65E0\u6548\u8F93\u5165\uFF1A\u671F\u671B ${issue.expected}\uFF0C\u5B9E\u9645\u63A5\u6536 ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u65E0\u6548\u8F93\u5165\uFF1A\u671F\u671B ${util.stringifyPrimitive(issue.values[0])}`;
            return `\u65E0\u6548\u9009\u9879\uFF1A\u671F\u671B\u4EE5\u4E0B\u4E4B\u4E00 ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\u6570\u503C\u8FC7\u5927\uFF1A\u671F\u671B ${issue.origin ?? "\u503C"} ${adj}${issue.maximum.toString()} ${sizing.unit ?? "\u4E2A\u5143\u7D20"}`;
            return `\u6570\u503C\u8FC7\u5927\uFF1A\u671F\u671B ${issue.origin ?? "\u503C"} ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u6570\u503C\u8FC7\u5C0F\uFF1A\u671F\u671B ${issue.origin} ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `\u6570\u503C\u8FC7\u5C0F\uFF1A\u671F\u671B ${issue.origin} ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `\u65E0\u6548\u5B57\u7B26\u4E32\uFF1A\u5FC5\u987B\u4EE5 "${_issue.prefix}" \u5F00\u5934`;
            if (_issue.format === "ends_with")
              return `\u65E0\u6548\u5B57\u7B26\u4E32\uFF1A\u5FC5\u987B\u4EE5 "${_issue.suffix}" \u7ED3\u5C3E`;
            if (_issue.format === "includes")
              return `\u65E0\u6548\u5B57\u7B26\u4E32\uFF1A\u5FC5\u987B\u5305\u542B "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `\u65E0\u6548\u5B57\u7B26\u4E32\uFF1A\u5FC5\u987B\u6EE1\u8DB3\u6B63\u5219\u8868\u8FBE\u5F0F ${_issue.pattern}`;
            return `\u65E0\u6548${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\u65E0\u6548\u6570\u5B57\uFF1A\u5FC5\u987B\u662F ${issue.divisor} \u7684\u500D\u6570`;
          case "unrecognized_keys":
            return `\u51FA\u73B0\u672A\u77E5\u7684\u952E(key): ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `${issue.origin} \u4E2D\u7684\u952E(key)\u65E0\u6548`;
          case "invalid_union":
            return "\u65E0\u6548\u8F93\u5165";
          case "invalid_element":
            return `${issue.origin} \u4E2D\u5305\u542B\u65E0\u6548\u503C(value)`;
          default:
            return `\u65E0\u6548\u8F93\u5165`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/zh-TW.cjs
var require_zh_TW = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/zh-TW.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\u5B57\u5143", verb: "\u64C1\u6709" },
        file: { unit: "\u4F4D\u5143\u7D44", verb: "\u64C1\u6709" },
        array: { unit: "\u9805\u76EE", verb: "\u64C1\u6709" },
        set: { unit: "\u9805\u76EE", verb: "\u64C1\u6709" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "number";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "array";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u8F38\u5165",
        email: "\u90F5\u4EF6\u5730\u5740",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "ISO \u65E5\u671F\u6642\u9593",
        date: "ISO \u65E5\u671F",
        time: "ISO \u6642\u9593",
        duration: "ISO \u671F\u9593",
        ipv4: "IPv4 \u4F4D\u5740",
        ipv6: "IPv6 \u4F4D\u5740",
        cidrv4: "IPv4 \u7BC4\u570D",
        cidrv6: "IPv6 \u7BC4\u570D",
        base64: "base64 \u7DE8\u78BC\u5B57\u4E32",
        base64url: "base64url \u7DE8\u78BC\u5B57\u4E32",
        json_string: "JSON \u5B57\u4E32",
        e164: "E.164 \u6578\u503C",
        jwt: "JWT",
        template_literal: "\u8F38\u5165"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\u7121\u6548\u7684\u8F38\u5165\u503C\uFF1A\u9810\u671F\u70BA ${issue.expected}\uFF0C\u4F46\u6536\u5230 ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\u7121\u6548\u7684\u8F38\u5165\u503C\uFF1A\u9810\u671F\u70BA ${util.stringifyPrimitive(issue.values[0])}`;
            return `\u7121\u6548\u7684\u9078\u9805\uFF1A\u9810\u671F\u70BA\u4EE5\u4E0B\u5176\u4E2D\u4E4B\u4E00 ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `\u6578\u503C\u904E\u5927\uFF1A\u9810\u671F ${issue.origin ?? "\u503C"} \u61C9\u70BA ${adj}${issue.maximum.toString()} ${sizing.unit ?? "\u500B\u5143\u7D20"}`;
            return `\u6578\u503C\u904E\u5927\uFF1A\u9810\u671F ${issue.origin ?? "\u503C"} \u61C9\u70BA ${adj}${issue.maximum.toString()}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing) {
              return `\u6578\u503C\u904E\u5C0F\uFF1A\u9810\u671F ${issue.origin} \u61C9\u70BA ${adj}${issue.minimum.toString()} ${sizing.unit}`;
            }
            return `\u6578\u503C\u904E\u5C0F\uFF1A\u9810\u671F ${issue.origin} \u61C9\u70BA ${adj}${issue.minimum.toString()}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with") {
              return `\u7121\u6548\u7684\u5B57\u4E32\uFF1A\u5FC5\u9808\u4EE5 "${_issue.prefix}" \u958B\u982D`;
            }
            if (_issue.format === "ends_with")
              return `\u7121\u6548\u7684\u5B57\u4E32\uFF1A\u5FC5\u9808\u4EE5 "${_issue.suffix}" \u7D50\u5C3E`;
            if (_issue.format === "includes")
              return `\u7121\u6548\u7684\u5B57\u4E32\uFF1A\u5FC5\u9808\u5305\u542B "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `\u7121\u6548\u7684\u5B57\u4E32\uFF1A\u5FC5\u9808\u7B26\u5408\u683C\u5F0F ${_issue.pattern}`;
            return `\u7121\u6548\u7684 ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `\u7121\u6548\u7684\u6578\u5B57\uFF1A\u5FC5\u9808\u70BA ${issue.divisor} \u7684\u500D\u6578`;
          case "unrecognized_keys":
            return `\u7121\u6CD5\u8B58\u5225\u7684\u9375\u503C${issue.keys.length > 1 ? "\u5011" : ""}\uFF1A${util.joinValues(issue.keys, "\u3001")}`;
          case "invalid_key":
            return `${issue.origin} \u4E2D\u6709\u7121\u6548\u7684\u9375\u503C`;
          case "invalid_union":
            return "\u7121\u6548\u7684\u8F38\u5165\u503C";
          case "invalid_element":
            return `${issue.origin} \u4E2D\u6709\u7121\u6548\u7684\u503C`;
          default:
            return `\u7121\u6548\u7684\u8F38\u5165\u503C`;
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/yo.cjs
var require_yo = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/yo.cjs"(exports2, module2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = default_1;
    var util = __importStar(require_util());
    var error = () => {
      const Sizable = {
        string: { unit: "\xE0mi", verb: "n\xED" },
        file: { unit: "bytes", verb: "n\xED" },
        array: { unit: "nkan", verb: "n\xED" },
        set: { unit: "nkan", verb: "n\xED" }
      };
      function getSizing(origin) {
        return Sizable[origin] ?? null;
      }
      const parsedType = (data) => {
        const t = typeof data;
        switch (t) {
          case "number": {
            return Number.isNaN(data) ? "NaN" : "n\u1ECD\u0301mb\xE0";
          }
          case "object": {
            if (Array.isArray(data)) {
              return "akop\u1ECD";
            }
            if (data === null) {
              return "null";
            }
            if (Object.getPrototypeOf(data) !== Object.prototype && data.constructor) {
              return data.constructor.name;
            }
          }
        }
        return t;
      };
      const Nouns = {
        regex: "\u1EB9\u0300r\u1ECD \xECb\xE1w\u1ECDl\xE9",
        email: "\xE0d\xEDr\u1EB9\u0301s\xEC \xECm\u1EB9\u0301l\xEC",
        url: "URL",
        emoji: "emoji",
        uuid: "UUID",
        uuidv4: "UUIDv4",
        uuidv6: "UUIDv6",
        nanoid: "nanoid",
        guid: "GUID",
        cuid: "cuid",
        cuid2: "cuid2",
        ulid: "ULID",
        xid: "XID",
        ksuid: "KSUID",
        datetime: "\xE0k\xF3k\xF2 ISO",
        date: "\u1ECDj\u1ECD\u0301 ISO",
        time: "\xE0k\xF3k\xF2 ISO",
        duration: "\xE0k\xF3k\xF2 t\xF3 p\xE9 ISO",
        ipv4: "\xE0d\xEDr\u1EB9\u0301s\xEC IPv4",
        ipv6: "\xE0d\xEDr\u1EB9\u0301s\xEC IPv6",
        cidrv4: "\xE0gb\xE8gb\xE8 IPv4",
        cidrv6: "\xE0gb\xE8gb\xE8 IPv6",
        base64: "\u1ECD\u0300r\u1ECD\u0300 t\xED a k\u1ECD\u0301 n\xED base64",
        base64url: "\u1ECD\u0300r\u1ECD\u0300 base64url",
        json_string: "\u1ECD\u0300r\u1ECD\u0300 JSON",
        e164: "n\u1ECD\u0301mb\xE0 E.164",
        jwt: "JWT",
        template_literal: "\u1EB9\u0300r\u1ECD \xECb\xE1w\u1ECDl\xE9"
      };
      return (issue) => {
        switch (issue.code) {
          case "invalid_type":
            return `\xCCb\xE1w\u1ECDl\xE9 a\u1E63\xEC\u1E63e: a n\xED l\xE1ti fi ${issue.expected}, \xE0m\u1ECD\u0300 a r\xED ${parsedType(issue.input)}`;
          case "invalid_value":
            if (issue.values.length === 1)
              return `\xCCb\xE1w\u1ECDl\xE9 a\u1E63\xEC\u1E63e: a n\xED l\xE1ti fi ${util.stringifyPrimitive(issue.values[0])}`;
            return `\xC0\u1E63\xE0y\xE0n a\u1E63\xEC\u1E63e: yan \u1ECD\u0300kan l\xE1ra ${util.joinValues(issue.values, "|")}`;
          case "too_big": {
            const adj = issue.inclusive ? "<=" : "<";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `T\xF3 p\u1ECD\u0300 j\xF9: a n\xED l\xE1ti j\u1EB9\u0301 p\xE9 ${issue.origin ?? "iye"} ${sizing.verb} ${adj}${issue.maximum} ${sizing.unit}`;
            return `T\xF3 p\u1ECD\u0300 j\xF9: a n\xED l\xE1ti j\u1EB9\u0301 ${adj}${issue.maximum}`;
          }
          case "too_small": {
            const adj = issue.inclusive ? ">=" : ">";
            const sizing = getSizing(issue.origin);
            if (sizing)
              return `K\xE9r\xE9 ju: a n\xED l\xE1ti j\u1EB9\u0301 p\xE9 ${issue.origin} ${sizing.verb} ${adj}${issue.minimum} ${sizing.unit}`;
            return `K\xE9r\xE9 ju: a n\xED l\xE1ti j\u1EB9\u0301 ${adj}${issue.minimum}`;
          }
          case "invalid_format": {
            const _issue = issue;
            if (_issue.format === "starts_with")
              return `\u1ECC\u0300r\u1ECD\u0300 a\u1E63\xEC\u1E63e: gb\u1ECD\u0301d\u1ECD\u0300 b\u1EB9\u0300r\u1EB9\u0300 p\u1EB9\u0300l\xFA "${_issue.prefix}"`;
            if (_issue.format === "ends_with")
              return `\u1ECC\u0300r\u1ECD\u0300 a\u1E63\xEC\u1E63e: gb\u1ECD\u0301d\u1ECD\u0300 par\xED p\u1EB9\u0300l\xFA "${_issue.suffix}"`;
            if (_issue.format === "includes")
              return `\u1ECC\u0300r\u1ECD\u0300 a\u1E63\xEC\u1E63e: gb\u1ECD\u0301d\u1ECD\u0300 n\xED "${_issue.includes}"`;
            if (_issue.format === "regex")
              return `\u1ECC\u0300r\u1ECD\u0300 a\u1E63\xEC\u1E63e: gb\u1ECD\u0301d\u1ECD\u0300 b\xE1 \xE0p\u1EB9\u1EB9r\u1EB9 mu ${_issue.pattern}`;
            return `A\u1E63\xEC\u1E63e: ${Nouns[_issue.format] ?? issue.format}`;
          }
          case "not_multiple_of":
            return `N\u1ECD\u0301mb\xE0 a\u1E63\xEC\u1E63e: gb\u1ECD\u0301d\u1ECD\u0300 j\u1EB9\u0301 \xE8y\xE0 p\xEDp\xEDn ti ${issue.divisor}`;
          case "unrecognized_keys":
            return `B\u1ECDt\xECn\xEC \xE0\xECm\u1ECD\u0300: ${util.joinValues(issue.keys, ", ")}`;
          case "invalid_key":
            return `B\u1ECDt\xECn\xEC a\u1E63\xEC\u1E63e n\xEDn\xFA ${issue.origin}`;
          case "invalid_union":
            return "\xCCb\xE1w\u1ECDl\xE9 a\u1E63\xEC\u1E63e";
          case "invalid_element":
            return `Iye a\u1E63\xEC\u1E63e n\xEDn\xFA ${issue.origin}`;
          default:
            return "\xCCb\xE1w\u1ECDl\xE9 a\u1E63\xEC\u1E63e";
        }
      };
    };
    function default_1() {
      return {
        localeError: error()
      };
    }
    module2.exports = exports2.default;
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/index.cjs
var require_locales = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/locales/index.cjs"(exports2) {
    "use strict";
    var __importDefault = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.yo = exports2.zhTW = exports2.zhCN = exports2.vi = exports2.ur = exports2.uk = exports2.ua = exports2.tr = exports2.th = exports2.ta = exports2.sv = exports2.sl = exports2.ru = exports2.pt = exports2.pl = exports2.ps = exports2.ota = exports2.no = exports2.nl = exports2.ms = exports2.mk = exports2.lt = exports2.ko = exports2.km = exports2.kh = exports2.ka = exports2.ja = exports2.it = exports2.is = exports2.id = exports2.hu = exports2.he = exports2.frCA = exports2.fr = exports2.fi = exports2.fa = exports2.es = exports2.eo = exports2.en = exports2.de = exports2.da = exports2.cs = exports2.ca = exports2.bg = exports2.be = exports2.az = exports2.ar = void 0;
    var ar_js_1 = require_ar();
    Object.defineProperty(exports2, "ar", { enumerable: true, get: function() {
      return __importDefault(ar_js_1).default;
    } });
    var az_js_1 = require_az();
    Object.defineProperty(exports2, "az", { enumerable: true, get: function() {
      return __importDefault(az_js_1).default;
    } });
    var be_js_1 = require_be();
    Object.defineProperty(exports2, "be", { enumerable: true, get: function() {
      return __importDefault(be_js_1).default;
    } });
    var bg_js_1 = require_bg();
    Object.defineProperty(exports2, "bg", { enumerable: true, get: function() {
      return __importDefault(bg_js_1).default;
    } });
    var ca_js_1 = require_ca();
    Object.defineProperty(exports2, "ca", { enumerable: true, get: function() {
      return __importDefault(ca_js_1).default;
    } });
    var cs_js_1 = require_cs();
    Object.defineProperty(exports2, "cs", { enumerable: true, get: function() {
      return __importDefault(cs_js_1).default;
    } });
    var da_js_1 = require_da();
    Object.defineProperty(exports2, "da", { enumerable: true, get: function() {
      return __importDefault(da_js_1).default;
    } });
    var de_js_1 = require_de();
    Object.defineProperty(exports2, "de", { enumerable: true, get: function() {
      return __importDefault(de_js_1).default;
    } });
    var en_js_1 = require_en();
    Object.defineProperty(exports2, "en", { enumerable: true, get: function() {
      return __importDefault(en_js_1).default;
    } });
    var eo_js_1 = require_eo();
    Object.defineProperty(exports2, "eo", { enumerable: true, get: function() {
      return __importDefault(eo_js_1).default;
    } });
    var es_js_1 = require_es();
    Object.defineProperty(exports2, "es", { enumerable: true, get: function() {
      return __importDefault(es_js_1).default;
    } });
    var fa_js_1 = require_fa();
    Object.defineProperty(exports2, "fa", { enumerable: true, get: function() {
      return __importDefault(fa_js_1).default;
    } });
    var fi_js_1 = require_fi();
    Object.defineProperty(exports2, "fi", { enumerable: true, get: function() {
      return __importDefault(fi_js_1).default;
    } });
    var fr_js_1 = require_fr();
    Object.defineProperty(exports2, "fr", { enumerable: true, get: function() {
      return __importDefault(fr_js_1).default;
    } });
    var fr_CA_js_1 = require_fr_CA();
    Object.defineProperty(exports2, "frCA", { enumerable: true, get: function() {
      return __importDefault(fr_CA_js_1).default;
    } });
    var he_js_1 = require_he();
    Object.defineProperty(exports2, "he", { enumerable: true, get: function() {
      return __importDefault(he_js_1).default;
    } });
    var hu_js_1 = require_hu();
    Object.defineProperty(exports2, "hu", { enumerable: true, get: function() {
      return __importDefault(hu_js_1).default;
    } });
    var id_js_1 = require_id();
    Object.defineProperty(exports2, "id", { enumerable: true, get: function() {
      return __importDefault(id_js_1).default;
    } });
    var is_js_1 = require_is();
    Object.defineProperty(exports2, "is", { enumerable: true, get: function() {
      return __importDefault(is_js_1).default;
    } });
    var it_js_1 = require_it();
    Object.defineProperty(exports2, "it", { enumerable: true, get: function() {
      return __importDefault(it_js_1).default;
    } });
    var ja_js_1 = require_ja();
    Object.defineProperty(exports2, "ja", { enumerable: true, get: function() {
      return __importDefault(ja_js_1).default;
    } });
    var ka_js_1 = require_ka();
    Object.defineProperty(exports2, "ka", { enumerable: true, get: function() {
      return __importDefault(ka_js_1).default;
    } });
    var kh_js_1 = require_kh();
    Object.defineProperty(exports2, "kh", { enumerable: true, get: function() {
      return __importDefault(kh_js_1).default;
    } });
    var km_js_1 = require_km();
    Object.defineProperty(exports2, "km", { enumerable: true, get: function() {
      return __importDefault(km_js_1).default;
    } });
    var ko_js_1 = require_ko();
    Object.defineProperty(exports2, "ko", { enumerable: true, get: function() {
      return __importDefault(ko_js_1).default;
    } });
    var lt_js_1 = require_lt();
    Object.defineProperty(exports2, "lt", { enumerable: true, get: function() {
      return __importDefault(lt_js_1).default;
    } });
    var mk_js_1 = require_mk();
    Object.defineProperty(exports2, "mk", { enumerable: true, get: function() {
      return __importDefault(mk_js_1).default;
    } });
    var ms_js_1 = require_ms();
    Object.defineProperty(exports2, "ms", { enumerable: true, get: function() {
      return __importDefault(ms_js_1).default;
    } });
    var nl_js_1 = require_nl();
    Object.defineProperty(exports2, "nl", { enumerable: true, get: function() {
      return __importDefault(nl_js_1).default;
    } });
    var no_js_1 = require_no();
    Object.defineProperty(exports2, "no", { enumerable: true, get: function() {
      return __importDefault(no_js_1).default;
    } });
    var ota_js_1 = require_ota();
    Object.defineProperty(exports2, "ota", { enumerable: true, get: function() {
      return __importDefault(ota_js_1).default;
    } });
    var ps_js_1 = require_ps();
    Object.defineProperty(exports2, "ps", { enumerable: true, get: function() {
      return __importDefault(ps_js_1).default;
    } });
    var pl_js_1 = require_pl();
    Object.defineProperty(exports2, "pl", { enumerable: true, get: function() {
      return __importDefault(pl_js_1).default;
    } });
    var pt_js_1 = require_pt();
    Object.defineProperty(exports2, "pt", { enumerable: true, get: function() {
      return __importDefault(pt_js_1).default;
    } });
    var ru_js_1 = require_ru();
    Object.defineProperty(exports2, "ru", { enumerable: true, get: function() {
      return __importDefault(ru_js_1).default;
    } });
    var sl_js_1 = require_sl();
    Object.defineProperty(exports2, "sl", { enumerable: true, get: function() {
      return __importDefault(sl_js_1).default;
    } });
    var sv_js_1 = require_sv();
    Object.defineProperty(exports2, "sv", { enumerable: true, get: function() {
      return __importDefault(sv_js_1).default;
    } });
    var ta_js_1 = require_ta();
    Object.defineProperty(exports2, "ta", { enumerable: true, get: function() {
      return __importDefault(ta_js_1).default;
    } });
    var th_js_1 = require_th();
    Object.defineProperty(exports2, "th", { enumerable: true, get: function() {
      return __importDefault(th_js_1).default;
    } });
    var tr_js_1 = require_tr();
    Object.defineProperty(exports2, "tr", { enumerable: true, get: function() {
      return __importDefault(tr_js_1).default;
    } });
    var ua_js_1 = require_ua();
    Object.defineProperty(exports2, "ua", { enumerable: true, get: function() {
      return __importDefault(ua_js_1).default;
    } });
    var uk_js_1 = require_uk();
    Object.defineProperty(exports2, "uk", { enumerable: true, get: function() {
      return __importDefault(uk_js_1).default;
    } });
    var ur_js_1 = require_ur();
    Object.defineProperty(exports2, "ur", { enumerable: true, get: function() {
      return __importDefault(ur_js_1).default;
    } });
    var vi_js_1 = require_vi();
    Object.defineProperty(exports2, "vi", { enumerable: true, get: function() {
      return __importDefault(vi_js_1).default;
    } });
    var zh_CN_js_1 = require_zh_CN();
    Object.defineProperty(exports2, "zhCN", { enumerable: true, get: function() {
      return __importDefault(zh_CN_js_1).default;
    } });
    var zh_TW_js_1 = require_zh_TW();
    Object.defineProperty(exports2, "zhTW", { enumerable: true, get: function() {
      return __importDefault(zh_TW_js_1).default;
    } });
    var yo_js_1 = require_yo();
    Object.defineProperty(exports2, "yo", { enumerable: true, get: function() {
      return __importDefault(yo_js_1).default;
    } });
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/registries.cjs
var require_registries = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/registries.cjs"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.globalRegistry = exports2.$ZodRegistry = exports2.$input = exports2.$output = void 0;
    exports2.registry = registry;
    exports2.$output = Symbol("ZodOutput");
    exports2.$input = Symbol("ZodInput");
    var $ZodRegistry = class {
      constructor() {
        this._map = /* @__PURE__ */ new WeakMap();
        this._idmap = /* @__PURE__ */ new Map();
      }
      add(schema, ..._meta) {
        const meta = _meta[0];
        this._map.set(schema, meta);
        if (meta && typeof meta === "object" && "id" in meta) {
          if (this._idmap.has(meta.id)) {
            throw new Error(`ID ${meta.id} already exists in the registry`);
          }
          this._idmap.set(meta.id, schema);
        }
        return this;
      }
      clear() {
        this._map = /* @__PURE__ */ new WeakMap();
        this._idmap = /* @__PURE__ */ new Map();
        return this;
      }
      remove(schema) {
        const meta = this._map.get(schema);
        if (meta && typeof meta === "object" && "id" in meta) {
          this._idmap.delete(meta.id);
        }
        this._map.delete(schema);
        return this;
      }
      get(schema) {
        const p = schema._zod.parent;
        if (p) {
          const pm = { ...this.get(p) ?? {} };
          delete pm.id;
          const f = { ...pm, ...this._map.get(schema) };
          return Object.keys(f).length ? f : void 0;
        }
        return this._map.get(schema);
      }
      has(schema) {
        return this._map.has(schema);
      }
    };
    exports2.$ZodRegistry = $ZodRegistry;
    function registry() {
      return new $ZodRegistry();
    }
    exports2.globalRegistry = registry();
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/api.cjs
var require_api = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/api.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.TimePrecision = void 0;
    exports2._string = _string;
    exports2._coercedString = _coercedString;
    exports2._email = _email;
    exports2._guid = _guid;
    exports2._uuid = _uuid;
    exports2._uuidv4 = _uuidv4;
    exports2._uuidv6 = _uuidv6;
    exports2._uuidv7 = _uuidv7;
    exports2._url = _url;
    exports2._emoji = _emoji;
    exports2._nanoid = _nanoid;
    exports2._cuid = _cuid;
    exports2._cuid2 = _cuid2;
    exports2._ulid = _ulid;
    exports2._xid = _xid;
    exports2._ksuid = _ksuid;
    exports2._ipv4 = _ipv4;
    exports2._ipv6 = _ipv6;
    exports2._cidrv4 = _cidrv4;
    exports2._cidrv6 = _cidrv6;
    exports2._base64 = _base64;
    exports2._base64url = _base64url;
    exports2._e164 = _e164;
    exports2._jwt = _jwt;
    exports2._isoDateTime = _isoDateTime;
    exports2._isoDate = _isoDate;
    exports2._isoTime = _isoTime;
    exports2._isoDuration = _isoDuration;
    exports2._number = _number;
    exports2._coercedNumber = _coercedNumber;
    exports2._int = _int;
    exports2._float32 = _float32;
    exports2._float64 = _float64;
    exports2._int32 = _int32;
    exports2._uint32 = _uint32;
    exports2._boolean = _boolean;
    exports2._coercedBoolean = _coercedBoolean;
    exports2._bigint = _bigint;
    exports2._coercedBigint = _coercedBigint;
    exports2._int64 = _int64;
    exports2._uint64 = _uint64;
    exports2._symbol = _symbol;
    exports2._undefined = _undefined;
    exports2._null = _null;
    exports2._any = _any;
    exports2._unknown = _unknown;
    exports2._never = _never;
    exports2._void = _void;
    exports2._date = _date;
    exports2._coercedDate = _coercedDate;
    exports2._nan = _nan;
    exports2._lt = _lt;
    exports2._lte = _lte;
    exports2._max = _lte;
    exports2._lte = _lte;
    exports2._max = _lte;
    exports2._gt = _gt;
    exports2._gte = _gte;
    exports2._min = _gte;
    exports2._gte = _gte;
    exports2._min = _gte;
    exports2._positive = _positive;
    exports2._negative = _negative;
    exports2._nonpositive = _nonpositive;
    exports2._nonnegative = _nonnegative;
    exports2._multipleOf = _multipleOf;
    exports2._maxSize = _maxSize;
    exports2._minSize = _minSize;
    exports2._size = _size;
    exports2._maxLength = _maxLength;
    exports2._minLength = _minLength;
    exports2._length = _length;
    exports2._regex = _regex;
    exports2._lowercase = _lowercase;
    exports2._uppercase = _uppercase;
    exports2._includes = _includes;
    exports2._startsWith = _startsWith;
    exports2._endsWith = _endsWith;
    exports2._property = _property;
    exports2._mime = _mime;
    exports2._overwrite = _overwrite;
    exports2._normalize = _normalize;
    exports2._trim = _trim;
    exports2._toLowerCase = _toLowerCase;
    exports2._toUpperCase = _toUpperCase;
    exports2._array = _array;
    exports2._union = _union;
    exports2._discriminatedUnion = _discriminatedUnion;
    exports2._intersection = _intersection;
    exports2._tuple = _tuple;
    exports2._record = _record;
    exports2._map = _map;
    exports2._set = _set;
    exports2._enum = _enum;
    exports2._nativeEnum = _nativeEnum;
    exports2._literal = _literal;
    exports2._file = _file;
    exports2._transform = _transform;
    exports2._optional = _optional;
    exports2._nullable = _nullable;
    exports2._default = _default;
    exports2._nonoptional = _nonoptional;
    exports2._success = _success;
    exports2._catch = _catch;
    exports2._pipe = _pipe;
    exports2._readonly = _readonly;
    exports2._templateLiteral = _templateLiteral;
    exports2._lazy = _lazy;
    exports2._promise = _promise;
    exports2._custom = _custom;
    exports2._refine = _refine;
    exports2._superRefine = _superRefine;
    exports2._check = _check;
    exports2._stringbool = _stringbool;
    exports2._stringFormat = _stringFormat;
    var checks = __importStar(require_checks());
    var schemas = __importStar(require_schemas());
    var util = __importStar(require_util());
    function _string(Class, params) {
      return new Class({
        type: "string",
        ...util.normalizeParams(params)
      });
    }
    function _coercedString(Class, params) {
      return new Class({
        type: "string",
        coerce: true,
        ...util.normalizeParams(params)
      });
    }
    function _email(Class, params) {
      return new Class({
        type: "string",
        format: "email",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _guid(Class, params) {
      return new Class({
        type: "string",
        format: "guid",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _uuid(Class, params) {
      return new Class({
        type: "string",
        format: "uuid",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _uuidv4(Class, params) {
      return new Class({
        type: "string",
        format: "uuid",
        check: "string_format",
        abort: false,
        version: "v4",
        ...util.normalizeParams(params)
      });
    }
    function _uuidv6(Class, params) {
      return new Class({
        type: "string",
        format: "uuid",
        check: "string_format",
        abort: false,
        version: "v6",
        ...util.normalizeParams(params)
      });
    }
    function _uuidv7(Class, params) {
      return new Class({
        type: "string",
        format: "uuid",
        check: "string_format",
        abort: false,
        version: "v7",
        ...util.normalizeParams(params)
      });
    }
    function _url(Class, params) {
      return new Class({
        type: "string",
        format: "url",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _emoji(Class, params) {
      return new Class({
        type: "string",
        format: "emoji",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _nanoid(Class, params) {
      return new Class({
        type: "string",
        format: "nanoid",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _cuid(Class, params) {
      return new Class({
        type: "string",
        format: "cuid",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _cuid2(Class, params) {
      return new Class({
        type: "string",
        format: "cuid2",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _ulid(Class, params) {
      return new Class({
        type: "string",
        format: "ulid",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _xid(Class, params) {
      return new Class({
        type: "string",
        format: "xid",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _ksuid(Class, params) {
      return new Class({
        type: "string",
        format: "ksuid",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _ipv4(Class, params) {
      return new Class({
        type: "string",
        format: "ipv4",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _ipv6(Class, params) {
      return new Class({
        type: "string",
        format: "ipv6",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _cidrv4(Class, params) {
      return new Class({
        type: "string",
        format: "cidrv4",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _cidrv6(Class, params) {
      return new Class({
        type: "string",
        format: "cidrv6",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _base64(Class, params) {
      return new Class({
        type: "string",
        format: "base64",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _base64url(Class, params) {
      return new Class({
        type: "string",
        format: "base64url",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _e164(Class, params) {
      return new Class({
        type: "string",
        format: "e164",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    function _jwt(Class, params) {
      return new Class({
        type: "string",
        format: "jwt",
        check: "string_format",
        abort: false,
        ...util.normalizeParams(params)
      });
    }
    exports2.TimePrecision = {
      Any: null,
      Minute: -1,
      Second: 0,
      Millisecond: 3,
      Microsecond: 6
    };
    function _isoDateTime(Class, params) {
      return new Class({
        type: "string",
        format: "datetime",
        check: "string_format",
        offset: false,
        local: false,
        precision: null,
        ...util.normalizeParams(params)
      });
    }
    function _isoDate(Class, params) {
      return new Class({
        type: "string",
        format: "date",
        check: "string_format",
        ...util.normalizeParams(params)
      });
    }
    function _isoTime(Class, params) {
      return new Class({
        type: "string",
        format: "time",
        check: "string_format",
        precision: null,
        ...util.normalizeParams(params)
      });
    }
    function _isoDuration(Class, params) {
      return new Class({
        type: "string",
        format: "duration",
        check: "string_format",
        ...util.normalizeParams(params)
      });
    }
    function _number(Class, params) {
      return new Class({
        type: "number",
        checks: [],
        ...util.normalizeParams(params)
      });
    }
    function _coercedNumber(Class, params) {
      return new Class({
        type: "number",
        coerce: true,
        checks: [],
        ...util.normalizeParams(params)
      });
    }
    function _int(Class, params) {
      return new Class({
        type: "number",
        check: "number_format",
        abort: false,
        format: "safeint",
        ...util.normalizeParams(params)
      });
    }
    function _float32(Class, params) {
      return new Class({
        type: "number",
        check: "number_format",
        abort: false,
        format: "float32",
        ...util.normalizeParams(params)
      });
    }
    function _float64(Class, params) {
      return new Class({
        type: "number",
        check: "number_format",
        abort: false,
        format: "float64",
        ...util.normalizeParams(params)
      });
    }
    function _int32(Class, params) {
      return new Class({
        type: "number",
        check: "number_format",
        abort: false,
        format: "int32",
        ...util.normalizeParams(params)
      });
    }
    function _uint32(Class, params) {
      return new Class({
        type: "number",
        check: "number_format",
        abort: false,
        format: "uint32",
        ...util.normalizeParams(params)
      });
    }
    function _boolean(Class, params) {
      return new Class({
        type: "boolean",
        ...util.normalizeParams(params)
      });
    }
    function _coercedBoolean(Class, params) {
      return new Class({
        type: "boolean",
        coerce: true,
        ...util.normalizeParams(params)
      });
    }
    function _bigint(Class, params) {
      return new Class({
        type: "bigint",
        ...util.normalizeParams(params)
      });
    }
    function _coercedBigint(Class, params) {
      return new Class({
        type: "bigint",
        coerce: true,
        ...util.normalizeParams(params)
      });
    }
    function _int64(Class, params) {
      return new Class({
        type: "bigint",
        check: "bigint_format",
        abort: false,
        format: "int64",
        ...util.normalizeParams(params)
      });
    }
    function _uint64(Class, params) {
      return new Class({
        type: "bigint",
        check: "bigint_format",
        abort: false,
        format: "uint64",
        ...util.normalizeParams(params)
      });
    }
    function _symbol(Class, params) {
      return new Class({
        type: "symbol",
        ...util.normalizeParams(params)
      });
    }
    function _undefined(Class, params) {
      return new Class({
        type: "undefined",
        ...util.normalizeParams(params)
      });
    }
    function _null(Class, params) {
      return new Class({
        type: "null",
        ...util.normalizeParams(params)
      });
    }
    function _any(Class) {
      return new Class({
        type: "any"
      });
    }
    function _unknown(Class) {
      return new Class({
        type: "unknown"
      });
    }
    function _never(Class, params) {
      return new Class({
        type: "never",
        ...util.normalizeParams(params)
      });
    }
    function _void(Class, params) {
      return new Class({
        type: "void",
        ...util.normalizeParams(params)
      });
    }
    function _date(Class, params) {
      return new Class({
        type: "date",
        ...util.normalizeParams(params)
      });
    }
    function _coercedDate(Class, params) {
      return new Class({
        type: "date",
        coerce: true,
        ...util.normalizeParams(params)
      });
    }
    function _nan(Class, params) {
      return new Class({
        type: "nan",
        ...util.normalizeParams(params)
      });
    }
    function _lt(value, params) {
      return new checks.$ZodCheckLessThan({
        check: "less_than",
        ...util.normalizeParams(params),
        value,
        inclusive: false
      });
    }
    function _lte(value, params) {
      return new checks.$ZodCheckLessThan({
        check: "less_than",
        ...util.normalizeParams(params),
        value,
        inclusive: true
      });
    }
    function _gt(value, params) {
      return new checks.$ZodCheckGreaterThan({
        check: "greater_than",
        ...util.normalizeParams(params),
        value,
        inclusive: false
      });
    }
    function _gte(value, params) {
      return new checks.$ZodCheckGreaterThan({
        check: "greater_than",
        ...util.normalizeParams(params),
        value,
        inclusive: true
      });
    }
    function _positive(params) {
      return _gt(0, params);
    }
    function _negative(params) {
      return _lt(0, params);
    }
    function _nonpositive(params) {
      return _lte(0, params);
    }
    function _nonnegative(params) {
      return _gte(0, params);
    }
    function _multipleOf(value, params) {
      return new checks.$ZodCheckMultipleOf({
        check: "multiple_of",
        ...util.normalizeParams(params),
        value
      });
    }
    function _maxSize(maximum, params) {
      return new checks.$ZodCheckMaxSize({
        check: "max_size",
        ...util.normalizeParams(params),
        maximum
      });
    }
    function _minSize(minimum, params) {
      return new checks.$ZodCheckMinSize({
        check: "min_size",
        ...util.normalizeParams(params),
        minimum
      });
    }
    function _size(size, params) {
      return new checks.$ZodCheckSizeEquals({
        check: "size_equals",
        ...util.normalizeParams(params),
        size
      });
    }
    function _maxLength(maximum, params) {
      const ch = new checks.$ZodCheckMaxLength({
        check: "max_length",
        ...util.normalizeParams(params),
        maximum
      });
      return ch;
    }
    function _minLength(minimum, params) {
      return new checks.$ZodCheckMinLength({
        check: "min_length",
        ...util.normalizeParams(params),
        minimum
      });
    }
    function _length(length, params) {
      return new checks.$ZodCheckLengthEquals({
        check: "length_equals",
        ...util.normalizeParams(params),
        length
      });
    }
    function _regex(pattern, params) {
      return new checks.$ZodCheckRegex({
        check: "string_format",
        format: "regex",
        ...util.normalizeParams(params),
        pattern
      });
    }
    function _lowercase(params) {
      return new checks.$ZodCheckLowerCase({
        check: "string_format",
        format: "lowercase",
        ...util.normalizeParams(params)
      });
    }
    function _uppercase(params) {
      return new checks.$ZodCheckUpperCase({
        check: "string_format",
        format: "uppercase",
        ...util.normalizeParams(params)
      });
    }
    function _includes(includes, params) {
      return new checks.$ZodCheckIncludes({
        check: "string_format",
        format: "includes",
        ...util.normalizeParams(params),
        includes
      });
    }
    function _startsWith(prefix, params) {
      return new checks.$ZodCheckStartsWith({
        check: "string_format",
        format: "starts_with",
        ...util.normalizeParams(params),
        prefix
      });
    }
    function _endsWith(suffix, params) {
      return new checks.$ZodCheckEndsWith({
        check: "string_format",
        format: "ends_with",
        ...util.normalizeParams(params),
        suffix
      });
    }
    function _property(property, schema, params) {
      return new checks.$ZodCheckProperty({
        check: "property",
        property,
        schema,
        ...util.normalizeParams(params)
      });
    }
    function _mime(types, params) {
      return new checks.$ZodCheckMimeType({
        check: "mime_type",
        mime: types,
        ...util.normalizeParams(params)
      });
    }
    function _overwrite(tx) {
      return new checks.$ZodCheckOverwrite({
        check: "overwrite",
        tx
      });
    }
    function _normalize(form) {
      return _overwrite((input) => input.normalize(form));
    }
    function _trim() {
      return _overwrite((input) => input.trim());
    }
    function _toLowerCase() {
      return _overwrite((input) => input.toLowerCase());
    }
    function _toUpperCase() {
      return _overwrite((input) => input.toUpperCase());
    }
    function _array(Class, element, params) {
      return new Class({
        type: "array",
        element,
        // get element() {
        //   return element;
        // },
        ...util.normalizeParams(params)
      });
    }
    function _union(Class, options, params) {
      return new Class({
        type: "union",
        options,
        ...util.normalizeParams(params)
      });
    }
    function _discriminatedUnion(Class, discriminator, options, params) {
      return new Class({
        type: "union",
        options,
        discriminator,
        ...util.normalizeParams(params)
      });
    }
    function _intersection(Class, left, right) {
      return new Class({
        type: "intersection",
        left,
        right
      });
    }
    function _tuple(Class, items, _paramsOrRest, _params) {
      const hasRest = _paramsOrRest instanceof schemas.$ZodType;
      const params = hasRest ? _params : _paramsOrRest;
      const rest = hasRest ? _paramsOrRest : null;
      return new Class({
        type: "tuple",
        items,
        rest,
        ...util.normalizeParams(params)
      });
    }
    function _record(Class, keyType, valueType, params) {
      return new Class({
        type: "record",
        keyType,
        valueType,
        ...util.normalizeParams(params)
      });
    }
    function _map(Class, keyType, valueType, params) {
      return new Class({
        type: "map",
        keyType,
        valueType,
        ...util.normalizeParams(params)
      });
    }
    function _set(Class, valueType, params) {
      return new Class({
        type: "set",
        valueType,
        ...util.normalizeParams(params)
      });
    }
    function _enum(Class, values, params) {
      const entries = Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values;
      return new Class({
        type: "enum",
        entries,
        ...util.normalizeParams(params)
      });
    }
    function _nativeEnum(Class, entries, params) {
      return new Class({
        type: "enum",
        entries,
        ...util.normalizeParams(params)
      });
    }
    function _literal(Class, value, params) {
      return new Class({
        type: "literal",
        values: Array.isArray(value) ? value : [value],
        ...util.normalizeParams(params)
      });
    }
    function _file(Class, params) {
      return new Class({
        type: "file",
        ...util.normalizeParams(params)
      });
    }
    function _transform(Class, fn) {
      return new Class({
        type: "transform",
        transform: fn
      });
    }
    function _optional(Class, innerType) {
      return new Class({
        type: "optional",
        innerType
      });
    }
    function _nullable(Class, innerType) {
      return new Class({
        type: "nullable",
        innerType
      });
    }
    function _default(Class, innerType, defaultValue) {
      return new Class({
        type: "default",
        innerType,
        get defaultValue() {
          return typeof defaultValue === "function" ? defaultValue() : util.shallowClone(defaultValue);
        }
      });
    }
    function _nonoptional(Class, innerType, params) {
      return new Class({
        type: "nonoptional",
        innerType,
        ...util.normalizeParams(params)
      });
    }
    function _success(Class, innerType) {
      return new Class({
        type: "success",
        innerType
      });
    }
    function _catch(Class, innerType, catchValue) {
      return new Class({
        type: "catch",
        innerType,
        catchValue: typeof catchValue === "function" ? catchValue : () => catchValue
      });
    }
    function _pipe(Class, in_, out) {
      return new Class({
        type: "pipe",
        in: in_,
        out
      });
    }
    function _readonly(Class, innerType) {
      return new Class({
        type: "readonly",
        innerType
      });
    }
    function _templateLiteral(Class, parts, params) {
      return new Class({
        type: "template_literal",
        parts,
        ...util.normalizeParams(params)
      });
    }
    function _lazy(Class, getter) {
      return new Class({
        type: "lazy",
        getter
      });
    }
    function _promise(Class, innerType) {
      return new Class({
        type: "promise",
        innerType
      });
    }
    function _custom(Class, fn, _params) {
      const norm = util.normalizeParams(_params);
      norm.abort ?? (norm.abort = true);
      const schema = new Class({
        type: "custom",
        check: "custom",
        fn,
        ...norm
      });
      return schema;
    }
    function _refine(Class, fn, _params) {
      const schema = new Class({
        type: "custom",
        check: "custom",
        fn,
        ...util.normalizeParams(_params)
      });
      return schema;
    }
    function _superRefine(fn) {
      const ch = _check((payload) => {
        payload.addIssue = (issue) => {
          if (typeof issue === "string") {
            payload.issues.push(util.issue(issue, payload.value, ch._zod.def));
          } else {
            const _issue = issue;
            if (_issue.fatal)
              _issue.continue = false;
            _issue.code ?? (_issue.code = "custom");
            _issue.input ?? (_issue.input = payload.value);
            _issue.inst ?? (_issue.inst = ch);
            _issue.continue ?? (_issue.continue = !ch._zod.def.abort);
            payload.issues.push(util.issue(_issue));
          }
        };
        return fn(payload.value, payload);
      });
      return ch;
    }
    function _check(fn, params) {
      const ch = new checks.$ZodCheck({
        check: "custom",
        ...util.normalizeParams(params)
      });
      ch._zod.check = fn;
      return ch;
    }
    function _stringbool(Classes, _params) {
      const params = util.normalizeParams(_params);
      let truthyArray = params.truthy ?? ["true", "1", "yes", "on", "y", "enabled"];
      let falsyArray = params.falsy ?? ["false", "0", "no", "off", "n", "disabled"];
      if (params.case !== "sensitive") {
        truthyArray = truthyArray.map((v) => typeof v === "string" ? v.toLowerCase() : v);
        falsyArray = falsyArray.map((v) => typeof v === "string" ? v.toLowerCase() : v);
      }
      const truthySet = new Set(truthyArray);
      const falsySet = new Set(falsyArray);
      const _Codec = Classes.Codec ?? schemas.$ZodCodec;
      const _Boolean = Classes.Boolean ?? schemas.$ZodBoolean;
      const _String = Classes.String ?? schemas.$ZodString;
      const stringSchema = new _String({ type: "string", error: params.error });
      const booleanSchema = new _Boolean({ type: "boolean", error: params.error });
      const codec = new _Codec({
        type: "pipe",
        in: stringSchema,
        out: booleanSchema,
        transform: ((input, payload) => {
          let data = input;
          if (params.case !== "sensitive")
            data = data.toLowerCase();
          if (truthySet.has(data)) {
            return true;
          } else if (falsySet.has(data)) {
            return false;
          } else {
            payload.issues.push({
              code: "invalid_value",
              expected: "stringbool",
              values: [...truthySet, ...falsySet],
              input: payload.value,
              inst: codec,
              continue: false
            });
            return {};
          }
        }),
        reverseTransform: ((input, _payload) => {
          if (input === true) {
            return truthyArray[0] || "true";
          } else {
            return falsyArray[0] || "false";
          }
        }),
        error: params.error
      });
      return codec;
    }
    function _stringFormat(Class, format, fnOrRegex, _params = {}) {
      const params = util.normalizeParams(_params);
      const def = {
        ...util.normalizeParams(_params),
        check: "string_format",
        type: "string",
        format,
        fn: typeof fnOrRegex === "function" ? fnOrRegex : (val) => fnOrRegex.test(val),
        ...params
      };
      if (fnOrRegex instanceof RegExp) {
        def.pattern = fnOrRegex;
      }
      const inst = new Class(def);
      return inst;
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/to-json-schema.cjs
var require_to_json_schema = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/to-json-schema.cjs"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.JSONSchemaGenerator = void 0;
    exports2.toJSONSchema = toJSONSchema;
    var registries_js_1 = require_registries();
    var util_js_1 = require_util();
    var JSONSchemaGenerator = class {
      constructor(params) {
        this.counter = 0;
        this.metadataRegistry = params?.metadata ?? registries_js_1.globalRegistry;
        this.target = params?.target ?? "draft-2020-12";
        this.unrepresentable = params?.unrepresentable ?? "throw";
        this.override = params?.override ?? (() => {
        });
        this.io = params?.io ?? "output";
        this.seen = /* @__PURE__ */ new Map();
      }
      process(schema, _params = { path: [], schemaPath: [] }) {
        var _a;
        const def = schema._zod.def;
        const formatMap = {
          guid: "uuid",
          url: "uri",
          datetime: "date-time",
          json_string: "json-string",
          regex: ""
          // do not set
        };
        const seen = this.seen.get(schema);
        if (seen) {
          seen.count++;
          const isCycle = _params.schemaPath.includes(schema);
          if (isCycle) {
            seen.cycle = _params.path;
          }
          return seen.schema;
        }
        const result = { schema: {}, count: 1, cycle: void 0, path: _params.path };
        this.seen.set(schema, result);
        const overrideSchema = schema._zod.toJSONSchema?.();
        if (overrideSchema) {
          result.schema = overrideSchema;
        } else {
          const params = {
            ..._params,
            schemaPath: [..._params.schemaPath, schema],
            path: _params.path
          };
          const parent = schema._zod.parent;
          if (parent) {
            result.ref = parent;
            this.process(parent, params);
            this.seen.get(parent).isParent = true;
          } else {
            const _json = result.schema;
            switch (def.type) {
              case "string": {
                const json = _json;
                json.type = "string";
                const { minimum, maximum, format, patterns, contentEncoding } = schema._zod.bag;
                if (typeof minimum === "number")
                  json.minLength = minimum;
                if (typeof maximum === "number")
                  json.maxLength = maximum;
                if (format) {
                  json.format = formatMap[format] ?? format;
                  if (json.format === "")
                    delete json.format;
                }
                if (contentEncoding)
                  json.contentEncoding = contentEncoding;
                if (patterns && patterns.size > 0) {
                  const regexes = [...patterns];
                  if (regexes.length === 1)
                    json.pattern = regexes[0].source;
                  else if (regexes.length > 1) {
                    result.schema.allOf = [
                      ...regexes.map((regex) => ({
                        ...this.target === "draft-7" || this.target === "draft-4" || this.target === "openapi-3.0" ? { type: "string" } : {},
                        pattern: regex.source
                      }))
                    ];
                  }
                }
                break;
              }
              case "number": {
                const json = _json;
                const { minimum, maximum, format, multipleOf, exclusiveMaximum, exclusiveMinimum } = schema._zod.bag;
                if (typeof format === "string" && format.includes("int"))
                  json.type = "integer";
                else
                  json.type = "number";
                if (typeof exclusiveMinimum === "number") {
                  if (this.target === "draft-4" || this.target === "openapi-3.0") {
                    json.minimum = exclusiveMinimum;
                    json.exclusiveMinimum = true;
                  } else {
                    json.exclusiveMinimum = exclusiveMinimum;
                  }
                }
                if (typeof minimum === "number") {
                  json.minimum = minimum;
                  if (typeof exclusiveMinimum === "number" && this.target !== "draft-4") {
                    if (exclusiveMinimum >= minimum)
                      delete json.minimum;
                    else
                      delete json.exclusiveMinimum;
                  }
                }
                if (typeof exclusiveMaximum === "number") {
                  if (this.target === "draft-4" || this.target === "openapi-3.0") {
                    json.maximum = exclusiveMaximum;
                    json.exclusiveMaximum = true;
                  } else {
                    json.exclusiveMaximum = exclusiveMaximum;
                  }
                }
                if (typeof maximum === "number") {
                  json.maximum = maximum;
                  if (typeof exclusiveMaximum === "number" && this.target !== "draft-4") {
                    if (exclusiveMaximum <= maximum)
                      delete json.maximum;
                    else
                      delete json.exclusiveMaximum;
                  }
                }
                if (typeof multipleOf === "number")
                  json.multipleOf = multipleOf;
                break;
              }
              case "boolean": {
                const json = _json;
                json.type = "boolean";
                break;
              }
              case "bigint": {
                if (this.unrepresentable === "throw") {
                  throw new Error("BigInt cannot be represented in JSON Schema");
                }
                break;
              }
              case "symbol": {
                if (this.unrepresentable === "throw") {
                  throw new Error("Symbols cannot be represented in JSON Schema");
                }
                break;
              }
              case "null": {
                if (this.target === "openapi-3.0") {
                  _json.type = "string";
                  _json.nullable = true;
                  _json.enum = [null];
                } else
                  _json.type = "null";
                break;
              }
              case "any": {
                break;
              }
              case "unknown": {
                break;
              }
              case "undefined": {
                if (this.unrepresentable === "throw") {
                  throw new Error("Undefined cannot be represented in JSON Schema");
                }
                break;
              }
              case "void": {
                if (this.unrepresentable === "throw") {
                  throw new Error("Void cannot be represented in JSON Schema");
                }
                break;
              }
              case "never": {
                _json.not = {};
                break;
              }
              case "date": {
                if (this.unrepresentable === "throw") {
                  throw new Error("Date cannot be represented in JSON Schema");
                }
                break;
              }
              case "array": {
                const json = _json;
                const { minimum, maximum } = schema._zod.bag;
                if (typeof minimum === "number")
                  json.minItems = minimum;
                if (typeof maximum === "number")
                  json.maxItems = maximum;
                json.type = "array";
                json.items = this.process(def.element, { ...params, path: [...params.path, "items"] });
                break;
              }
              case "object": {
                const json = _json;
                json.type = "object";
                json.properties = {};
                const shape = def.shape;
                for (const key in shape) {
                  json.properties[key] = this.process(shape[key], {
                    ...params,
                    path: [...params.path, "properties", key]
                  });
                }
                const allKeys = new Set(Object.keys(shape));
                const requiredKeys = new Set([...allKeys].filter((key) => {
                  const v = def.shape[key]._zod;
                  if (this.io === "input") {
                    return v.optin === void 0;
                  } else {
                    return v.optout === void 0;
                  }
                }));
                if (requiredKeys.size > 0) {
                  json.required = Array.from(requiredKeys);
                }
                if (def.catchall?._zod.def.type === "never") {
                  json.additionalProperties = false;
                } else if (!def.catchall) {
                  if (this.io === "output")
                    json.additionalProperties = false;
                } else if (def.catchall) {
                  json.additionalProperties = this.process(def.catchall, {
                    ...params,
                    path: [...params.path, "additionalProperties"]
                  });
                }
                break;
              }
              case "union": {
                const json = _json;
                const options = def.options.map((x, i) => this.process(x, {
                  ...params,
                  path: [...params.path, "anyOf", i]
                }));
                json.anyOf = options;
                break;
              }
              case "intersection": {
                const json = _json;
                const a = this.process(def.left, {
                  ...params,
                  path: [...params.path, "allOf", 0]
                });
                const b = this.process(def.right, {
                  ...params,
                  path: [...params.path, "allOf", 1]
                });
                const isSimpleIntersection = (val) => "allOf" in val && Object.keys(val).length === 1;
                const allOf = [
                  ...isSimpleIntersection(a) ? a.allOf : [a],
                  ...isSimpleIntersection(b) ? b.allOf : [b]
                ];
                json.allOf = allOf;
                break;
              }
              case "tuple": {
                const json = _json;
                json.type = "array";
                const prefixPath = this.target === "draft-2020-12" ? "prefixItems" : "items";
                const restPath = this.target === "draft-2020-12" ? "items" : this.target === "openapi-3.0" ? "items" : "additionalItems";
                const prefixItems = def.items.map((x, i) => this.process(x, {
                  ...params,
                  path: [...params.path, prefixPath, i]
                }));
                const rest = def.rest ? this.process(def.rest, {
                  ...params,
                  path: [...params.path, restPath, ...this.target === "openapi-3.0" ? [def.items.length] : []]
                }) : null;
                if (this.target === "draft-2020-12") {
                  json.prefixItems = prefixItems;
                  if (rest) {
                    json.items = rest;
                  }
                } else if (this.target === "openapi-3.0") {
                  json.items = {
                    anyOf: prefixItems
                  };
                  if (rest) {
                    json.items.anyOf.push(rest);
                  }
                  json.minItems = prefixItems.length;
                  if (!rest) {
                    json.maxItems = prefixItems.length;
                  }
                } else {
                  json.items = prefixItems;
                  if (rest) {
                    json.additionalItems = rest;
                  }
                }
                const { minimum, maximum } = schema._zod.bag;
                if (typeof minimum === "number")
                  json.minItems = minimum;
                if (typeof maximum === "number")
                  json.maxItems = maximum;
                break;
              }
              case "record": {
                const json = _json;
                json.type = "object";
                if (this.target === "draft-7" || this.target === "draft-2020-12") {
                  json.propertyNames = this.process(def.keyType, {
                    ...params,
                    path: [...params.path, "propertyNames"]
                  });
                }
                json.additionalProperties = this.process(def.valueType, {
                  ...params,
                  path: [...params.path, "additionalProperties"]
                });
                break;
              }
              case "map": {
                if (this.unrepresentable === "throw") {
                  throw new Error("Map cannot be represented in JSON Schema");
                }
                break;
              }
              case "set": {
                if (this.unrepresentable === "throw") {
                  throw new Error("Set cannot be represented in JSON Schema");
                }
                break;
              }
              case "enum": {
                const json = _json;
                const values = (0, util_js_1.getEnumValues)(def.entries);
                if (values.every((v) => typeof v === "number"))
                  json.type = "number";
                if (values.every((v) => typeof v === "string"))
                  json.type = "string";
                json.enum = values;
                break;
              }
              case "literal": {
                const json = _json;
                const vals = [];
                for (const val of def.values) {
                  if (val === void 0) {
                    if (this.unrepresentable === "throw") {
                      throw new Error("Literal `undefined` cannot be represented in JSON Schema");
                    } else {
                    }
                  } else if (typeof val === "bigint") {
                    if (this.unrepresentable === "throw") {
                      throw new Error("BigInt literals cannot be represented in JSON Schema");
                    } else {
                      vals.push(Number(val));
                    }
                  } else {
                    vals.push(val);
                  }
                }
                if (vals.length === 0) {
                } else if (vals.length === 1) {
                  const val = vals[0];
                  json.type = val === null ? "null" : typeof val;
                  if (this.target === "draft-4" || this.target === "openapi-3.0") {
                    json.enum = [val];
                  } else {
                    json.const = val;
                  }
                } else {
                  if (vals.every((v) => typeof v === "number"))
                    json.type = "number";
                  if (vals.every((v) => typeof v === "string"))
                    json.type = "string";
                  if (vals.every((v) => typeof v === "boolean"))
                    json.type = "string";
                  if (vals.every((v) => v === null))
                    json.type = "null";
                  json.enum = vals;
                }
                break;
              }
              case "file": {
                const json = _json;
                const file = {
                  type: "string",
                  format: "binary",
                  contentEncoding: "binary"
                };
                const { minimum, maximum, mime } = schema._zod.bag;
                if (minimum !== void 0)
                  file.minLength = minimum;
                if (maximum !== void 0)
                  file.maxLength = maximum;
                if (mime) {
                  if (mime.length === 1) {
                    file.contentMediaType = mime[0];
                    Object.assign(json, file);
                  } else {
                    json.anyOf = mime.map((m) => {
                      const mFile = { ...file, contentMediaType: m };
                      return mFile;
                    });
                  }
                } else {
                  Object.assign(json, file);
                }
                break;
              }
              case "transform": {
                if (this.unrepresentable === "throw") {
                  throw new Error("Transforms cannot be represented in JSON Schema");
                }
                break;
              }
              case "nullable": {
                const inner = this.process(def.innerType, params);
                if (this.target === "openapi-3.0") {
                  result.ref = def.innerType;
                  _json.nullable = true;
                } else {
                  _json.anyOf = [inner, { type: "null" }];
                }
                break;
              }
              case "nonoptional": {
                this.process(def.innerType, params);
                result.ref = def.innerType;
                break;
              }
              case "success": {
                const json = _json;
                json.type = "boolean";
                break;
              }
              case "default": {
                this.process(def.innerType, params);
                result.ref = def.innerType;
                _json.default = JSON.parse(JSON.stringify(def.defaultValue));
                break;
              }
              case "prefault": {
                this.process(def.innerType, params);
                result.ref = def.innerType;
                if (this.io === "input")
                  _json._prefault = JSON.parse(JSON.stringify(def.defaultValue));
                break;
              }
              case "catch": {
                this.process(def.innerType, params);
                result.ref = def.innerType;
                let catchValue;
                try {
                  catchValue = def.catchValue(void 0);
                } catch {
                  throw new Error("Dynamic catch values are not supported in JSON Schema");
                }
                _json.default = catchValue;
                break;
              }
              case "nan": {
                if (this.unrepresentable === "throw") {
                  throw new Error("NaN cannot be represented in JSON Schema");
                }
                break;
              }
              case "template_literal": {
                const json = _json;
                const pattern = schema._zod.pattern;
                if (!pattern)
                  throw new Error("Pattern not found in template literal");
                json.type = "string";
                json.pattern = pattern.source;
                break;
              }
              case "pipe": {
                const innerType = this.io === "input" ? def.in._zod.def.type === "transform" ? def.out : def.in : def.out;
                this.process(innerType, params);
                result.ref = innerType;
                break;
              }
              case "readonly": {
                this.process(def.innerType, params);
                result.ref = def.innerType;
                _json.readOnly = true;
                break;
              }
              // passthrough types
              case "promise": {
                this.process(def.innerType, params);
                result.ref = def.innerType;
                break;
              }
              case "optional": {
                this.process(def.innerType, params);
                result.ref = def.innerType;
                break;
              }
              case "lazy": {
                const innerType = schema._zod.innerType;
                this.process(innerType, params);
                result.ref = innerType;
                break;
              }
              case "custom": {
                if (this.unrepresentable === "throw") {
                  throw new Error("Custom types cannot be represented in JSON Schema");
                }
                break;
              }
              case "function": {
                if (this.unrepresentable === "throw") {
                  throw new Error("Function types cannot be represented in JSON Schema");
                }
                break;
              }
              default: {
                def;
              }
            }
          }
        }
        const meta = this.metadataRegistry.get(schema);
        if (meta)
          Object.assign(result.schema, meta);
        if (this.io === "input" && isTransforming(schema)) {
          delete result.schema.examples;
          delete result.schema.default;
        }
        if (this.io === "input" && result.schema._prefault)
          (_a = result.schema).default ?? (_a.default = result.schema._prefault);
        delete result.schema._prefault;
        const _result = this.seen.get(schema);
        return _result.schema;
      }
      emit(schema, _params) {
        const params = {
          cycles: _params?.cycles ?? "ref",
          reused: _params?.reused ?? "inline",
          // unrepresentable: _params?.unrepresentable ?? "throw",
          // uri: _params?.uri ?? ((id) => `${id}`),
          external: _params?.external ?? void 0
        };
        const root = this.seen.get(schema);
        if (!root)
          throw new Error("Unprocessed schema. This is a bug in Zod.");
        const makeURI = (entry) => {
          const defsSegment = this.target === "draft-2020-12" ? "$defs" : "definitions";
          if (params.external) {
            const externalId = params.external.registry.get(entry[0])?.id;
            const uriGenerator = params.external.uri ?? ((id2) => id2);
            if (externalId) {
              return { ref: uriGenerator(externalId) };
            }
            const id = entry[1].defId ?? entry[1].schema.id ?? `schema${this.counter++}`;
            entry[1].defId = id;
            return { defId: id, ref: `${uriGenerator("__shared")}#/${defsSegment}/${id}` };
          }
          if (entry[1] === root) {
            return { ref: "#" };
          }
          const uriPrefix = `#`;
          const defUriPrefix = `${uriPrefix}/${defsSegment}/`;
          const defId = entry[1].schema.id ?? `__schema${this.counter++}`;
          return { defId, ref: defUriPrefix + defId };
        };
        const extractToDef = (entry) => {
          if (entry[1].schema.$ref) {
            return;
          }
          const seen = entry[1];
          const { ref, defId } = makeURI(entry);
          seen.def = { ...seen.schema };
          if (defId)
            seen.defId = defId;
          const schema2 = seen.schema;
          for (const key in schema2) {
            delete schema2[key];
          }
          schema2.$ref = ref;
        };
        if (params.cycles === "throw") {
          for (const entry of this.seen.entries()) {
            const seen = entry[1];
            if (seen.cycle) {
              throw new Error(`Cycle detected: #/${seen.cycle?.join("/")}/<root>

Set the \`cycles\` parameter to \`"ref"\` to resolve cyclical schemas with defs.`);
            }
          }
        }
        for (const entry of this.seen.entries()) {
          const seen = entry[1];
          if (schema === entry[0]) {
            extractToDef(entry);
            continue;
          }
          if (params.external) {
            const ext = params.external.registry.get(entry[0])?.id;
            if (schema !== entry[0] && ext) {
              extractToDef(entry);
              continue;
            }
          }
          const id = this.metadataRegistry.get(entry[0])?.id;
          if (id) {
            extractToDef(entry);
            continue;
          }
          if (seen.cycle) {
            extractToDef(entry);
            continue;
          }
          if (seen.count > 1) {
            if (params.reused === "ref") {
              extractToDef(entry);
              continue;
            }
          }
        }
        const flattenRef = (zodSchema, params2) => {
          const seen = this.seen.get(zodSchema);
          const schema2 = seen.def ?? seen.schema;
          const _cached = { ...schema2 };
          if (seen.ref === null) {
            return;
          }
          const ref = seen.ref;
          seen.ref = null;
          if (ref) {
            flattenRef(ref, params2);
            const refSchema = this.seen.get(ref).schema;
            if (refSchema.$ref && (params2.target === "draft-7" || params2.target === "draft-4" || params2.target === "openapi-3.0")) {
              schema2.allOf = schema2.allOf ?? [];
              schema2.allOf.push(refSchema);
            } else {
              Object.assign(schema2, refSchema);
              Object.assign(schema2, _cached);
            }
          }
          if (!seen.isParent)
            this.override({
              zodSchema,
              jsonSchema: schema2,
              path: seen.path ?? []
            });
        };
        for (const entry of [...this.seen.entries()].reverse()) {
          flattenRef(entry[0], { target: this.target });
        }
        const result = {};
        if (this.target === "draft-2020-12") {
          result.$schema = "https://json-schema.org/draft/2020-12/schema";
        } else if (this.target === "draft-7") {
          result.$schema = "http://json-schema.org/draft-07/schema#";
        } else if (this.target === "draft-4") {
          result.$schema = "http://json-schema.org/draft-04/schema#";
        } else if (this.target === "openapi-3.0") {
        } else {
          console.warn(`Invalid target: ${this.target}`);
        }
        if (params.external?.uri) {
          const id = params.external.registry.get(schema)?.id;
          if (!id)
            throw new Error("Schema is missing an `id` property");
          result.$id = params.external.uri(id);
        }
        Object.assign(result, root.def);
        const defs = params.external?.defs ?? {};
        for (const entry of this.seen.entries()) {
          const seen = entry[1];
          if (seen.def && seen.defId) {
            defs[seen.defId] = seen.def;
          }
        }
        if (params.external) {
        } else {
          if (Object.keys(defs).length > 0) {
            if (this.target === "draft-2020-12") {
              result.$defs = defs;
            } else {
              result.definitions = defs;
            }
          }
        }
        try {
          return JSON.parse(JSON.stringify(result));
        } catch (_err) {
          throw new Error("Error converting schema to JSON.");
        }
      }
    };
    exports2.JSONSchemaGenerator = JSONSchemaGenerator;
    function toJSONSchema(input, _params) {
      if (input instanceof registries_js_1.$ZodRegistry) {
        const gen2 = new JSONSchemaGenerator(_params);
        const defs = {};
        for (const entry of input._idmap.entries()) {
          const [_, schema] = entry;
          gen2.process(schema);
        }
        const schemas = {};
        const external = {
          registry: input,
          uri: _params?.uri,
          defs
        };
        for (const entry of input._idmap.entries()) {
          const [key, schema] = entry;
          schemas[key] = gen2.emit(schema, {
            ..._params,
            external
          });
        }
        if (Object.keys(defs).length > 0) {
          const defsSegment = gen2.target === "draft-2020-12" ? "$defs" : "definitions";
          schemas.__shared = {
            [defsSegment]: defs
          };
        }
        return { schemas };
      }
      const gen = new JSONSchemaGenerator(_params);
      gen.process(input);
      return gen.emit(input, _params);
    }
    function isTransforming(_schema, _ctx) {
      const ctx = _ctx ?? { seen: /* @__PURE__ */ new Set() };
      if (ctx.seen.has(_schema))
        return false;
      ctx.seen.add(_schema);
      const schema = _schema;
      const def = schema._zod.def;
      switch (def.type) {
        case "string":
        case "number":
        case "bigint":
        case "boolean":
        case "date":
        case "symbol":
        case "undefined":
        case "null":
        case "any":
        case "unknown":
        case "never":
        case "void":
        case "literal":
        case "enum":
        case "nan":
        case "file":
        case "template_literal":
          return false;
        case "array": {
          return isTransforming(def.element, ctx);
        }
        case "object": {
          for (const key in def.shape) {
            if (isTransforming(def.shape[key], ctx))
              return true;
          }
          return false;
        }
        case "union": {
          for (const option of def.options) {
            if (isTransforming(option, ctx))
              return true;
          }
          return false;
        }
        case "intersection": {
          return isTransforming(def.left, ctx) || isTransforming(def.right, ctx);
        }
        case "tuple": {
          for (const item of def.items) {
            if (isTransforming(item, ctx))
              return true;
          }
          if (def.rest && isTransforming(def.rest, ctx))
            return true;
          return false;
        }
        case "record": {
          return isTransforming(def.keyType, ctx) || isTransforming(def.valueType, ctx);
        }
        case "map": {
          return isTransforming(def.keyType, ctx) || isTransforming(def.valueType, ctx);
        }
        case "set": {
          return isTransforming(def.valueType, ctx);
        }
        // inner types
        case "promise":
        case "optional":
        case "nonoptional":
        case "nullable":
        case "readonly":
          return isTransforming(def.innerType, ctx);
        case "lazy":
          return isTransforming(def.getter(), ctx);
        case "default": {
          return isTransforming(def.innerType, ctx);
        }
        case "prefault": {
          return isTransforming(def.innerType, ctx);
        }
        case "custom": {
          return false;
        }
        case "transform": {
          return true;
        }
        case "pipe": {
          return isTransforming(def.in, ctx) || isTransforming(def.out, ctx);
        }
        case "success": {
          return false;
        }
        case "catch": {
          return false;
        }
        case "function": {
          return false;
        }
        default:
          def;
      }
      throw new Error(`Unknown schema type: ${def.type}`);
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/json-schema.cjs
var require_json_schema = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/json-schema.cjs"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/index.cjs
var require_core2 = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/core/index.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __exportStar = exports2 && exports2.__exportStar || function(m, exports3) {
      for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports3, p)) __createBinding(exports3, m, p);
    };
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.JSONSchema = exports2.locales = exports2.regexes = exports2.util = void 0;
    __exportStar(require_core(), exports2);
    __exportStar(require_parse(), exports2);
    __exportStar(require_errors(), exports2);
    __exportStar(require_schemas(), exports2);
    __exportStar(require_checks(), exports2);
    __exportStar(require_versions(), exports2);
    exports2.util = __importStar(require_util());
    exports2.regexes = __importStar(require_regexes());
    exports2.locales = __importStar(require_locales());
    __exportStar(require_registries(), exports2);
    __exportStar(require_doc(), exports2);
    __exportStar(require_api(), exports2);
    __exportStar(require_to_json_schema(), exports2);
    exports2.JSONSchema = __importStar(require_json_schema());
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/checks.cjs
var require_checks2 = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/checks.cjs"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.toUpperCase = exports2.toLowerCase = exports2.trim = exports2.normalize = exports2.overwrite = exports2.mime = exports2.property = exports2.endsWith = exports2.startsWith = exports2.includes = exports2.uppercase = exports2.lowercase = exports2.regex = exports2.length = exports2.minLength = exports2.maxLength = exports2.size = exports2.minSize = exports2.maxSize = exports2.multipleOf = exports2.nonnegative = exports2.nonpositive = exports2.negative = exports2.positive = exports2.gte = exports2.gt = exports2.lte = exports2.lt = void 0;
    var index_js_1 = require_core2();
    Object.defineProperty(exports2, "lt", { enumerable: true, get: function() {
      return index_js_1._lt;
    } });
    Object.defineProperty(exports2, "lte", { enumerable: true, get: function() {
      return index_js_1._lte;
    } });
    Object.defineProperty(exports2, "gt", { enumerable: true, get: function() {
      return index_js_1._gt;
    } });
    Object.defineProperty(exports2, "gte", { enumerable: true, get: function() {
      return index_js_1._gte;
    } });
    Object.defineProperty(exports2, "positive", { enumerable: true, get: function() {
      return index_js_1._positive;
    } });
    Object.defineProperty(exports2, "negative", { enumerable: true, get: function() {
      return index_js_1._negative;
    } });
    Object.defineProperty(exports2, "nonpositive", { enumerable: true, get: function() {
      return index_js_1._nonpositive;
    } });
    Object.defineProperty(exports2, "nonnegative", { enumerable: true, get: function() {
      return index_js_1._nonnegative;
    } });
    Object.defineProperty(exports2, "multipleOf", { enumerable: true, get: function() {
      return index_js_1._multipleOf;
    } });
    Object.defineProperty(exports2, "maxSize", { enumerable: true, get: function() {
      return index_js_1._maxSize;
    } });
    Object.defineProperty(exports2, "minSize", { enumerable: true, get: function() {
      return index_js_1._minSize;
    } });
    Object.defineProperty(exports2, "size", { enumerable: true, get: function() {
      return index_js_1._size;
    } });
    Object.defineProperty(exports2, "maxLength", { enumerable: true, get: function() {
      return index_js_1._maxLength;
    } });
    Object.defineProperty(exports2, "minLength", { enumerable: true, get: function() {
      return index_js_1._minLength;
    } });
    Object.defineProperty(exports2, "length", { enumerable: true, get: function() {
      return index_js_1._length;
    } });
    Object.defineProperty(exports2, "regex", { enumerable: true, get: function() {
      return index_js_1._regex;
    } });
    Object.defineProperty(exports2, "lowercase", { enumerable: true, get: function() {
      return index_js_1._lowercase;
    } });
    Object.defineProperty(exports2, "uppercase", { enumerable: true, get: function() {
      return index_js_1._uppercase;
    } });
    Object.defineProperty(exports2, "includes", { enumerable: true, get: function() {
      return index_js_1._includes;
    } });
    Object.defineProperty(exports2, "startsWith", { enumerable: true, get: function() {
      return index_js_1._startsWith;
    } });
    Object.defineProperty(exports2, "endsWith", { enumerable: true, get: function() {
      return index_js_1._endsWith;
    } });
    Object.defineProperty(exports2, "property", { enumerable: true, get: function() {
      return index_js_1._property;
    } });
    Object.defineProperty(exports2, "mime", { enumerable: true, get: function() {
      return index_js_1._mime;
    } });
    Object.defineProperty(exports2, "overwrite", { enumerable: true, get: function() {
      return index_js_1._overwrite;
    } });
    Object.defineProperty(exports2, "normalize", { enumerable: true, get: function() {
      return index_js_1._normalize;
    } });
    Object.defineProperty(exports2, "trim", { enumerable: true, get: function() {
      return index_js_1._trim;
    } });
    Object.defineProperty(exports2, "toLowerCase", { enumerable: true, get: function() {
      return index_js_1._toLowerCase;
    } });
    Object.defineProperty(exports2, "toUpperCase", { enumerable: true, get: function() {
      return index_js_1._toUpperCase;
    } });
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/iso.cjs
var require_iso = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/iso.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.ZodISODuration = exports2.ZodISOTime = exports2.ZodISODate = exports2.ZodISODateTime = void 0;
    exports2.datetime = datetime;
    exports2.date = date;
    exports2.time = time;
    exports2.duration = duration;
    var core = __importStar(require_core2());
    var schemas = __importStar(require_schemas2());
    exports2.ZodISODateTime = core.$constructor("ZodISODateTime", (inst, def) => {
      core.$ZodISODateTime.init(inst, def);
      schemas.ZodStringFormat.init(inst, def);
    });
    function datetime(params) {
      return core._isoDateTime(exports2.ZodISODateTime, params);
    }
    exports2.ZodISODate = core.$constructor("ZodISODate", (inst, def) => {
      core.$ZodISODate.init(inst, def);
      schemas.ZodStringFormat.init(inst, def);
    });
    function date(params) {
      return core._isoDate(exports2.ZodISODate, params);
    }
    exports2.ZodISOTime = core.$constructor("ZodISOTime", (inst, def) => {
      core.$ZodISOTime.init(inst, def);
      schemas.ZodStringFormat.init(inst, def);
    });
    function time(params) {
      return core._isoTime(exports2.ZodISOTime, params);
    }
    exports2.ZodISODuration = core.$constructor("ZodISODuration", (inst, def) => {
      core.$ZodISODuration.init(inst, def);
      schemas.ZodStringFormat.init(inst, def);
    });
    function duration(params) {
      return core._isoDuration(exports2.ZodISODuration, params);
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/errors.cjs
var require_errors2 = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/errors.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.ZodRealError = exports2.ZodError = void 0;
    var core = __importStar(require_core2());
    var index_js_1 = require_core2();
    var util = __importStar(require_util());
    var initializer = (inst, issues) => {
      index_js_1.$ZodError.init(inst, issues);
      inst.name = "ZodError";
      Object.defineProperties(inst, {
        format: {
          value: (mapper) => core.formatError(inst, mapper)
          // enumerable: false,
        },
        flatten: {
          value: (mapper) => core.flattenError(inst, mapper)
          // enumerable: false,
        },
        addIssue: {
          value: (issue) => {
            inst.issues.push(issue);
            inst.message = JSON.stringify(inst.issues, util.jsonStringifyReplacer, 2);
          }
          // enumerable: false,
        },
        addIssues: {
          value: (issues2) => {
            inst.issues.push(...issues2);
            inst.message = JSON.stringify(inst.issues, util.jsonStringifyReplacer, 2);
          }
          // enumerable: false,
        },
        isEmpty: {
          get() {
            return inst.issues.length === 0;
          }
          // enumerable: false,
        }
      });
    };
    exports2.ZodError = core.$constructor("ZodError", initializer);
    exports2.ZodRealError = core.$constructor("ZodError", initializer, {
      Parent: Error
    });
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/parse.cjs
var require_parse2 = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/parse.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.safeDecodeAsync = exports2.safeEncodeAsync = exports2.safeDecode = exports2.safeEncode = exports2.decodeAsync = exports2.encodeAsync = exports2.decode = exports2.encode = exports2.safeParseAsync = exports2.safeParse = exports2.parseAsync = exports2.parse = void 0;
    var core = __importStar(require_core2());
    var errors_js_1 = require_errors2();
    exports2.parse = core._parse(errors_js_1.ZodRealError);
    exports2.parseAsync = core._parseAsync(errors_js_1.ZodRealError);
    exports2.safeParse = core._safeParse(errors_js_1.ZodRealError);
    exports2.safeParseAsync = core._safeParseAsync(errors_js_1.ZodRealError);
    exports2.encode = core._encode(errors_js_1.ZodRealError);
    exports2.decode = core._decode(errors_js_1.ZodRealError);
    exports2.encodeAsync = core._encodeAsync(errors_js_1.ZodRealError);
    exports2.decodeAsync = core._decodeAsync(errors_js_1.ZodRealError);
    exports2.safeEncode = core._safeEncode(errors_js_1.ZodRealError);
    exports2.safeDecode = core._safeDecode(errors_js_1.ZodRealError);
    exports2.safeEncodeAsync = core._safeEncodeAsync(errors_js_1.ZodRealError);
    exports2.safeDecodeAsync = core._safeDecodeAsync(errors_js_1.ZodRealError);
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/schemas.cjs
var require_schemas2 = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/schemas.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.ZodTransform = exports2.ZodFile = exports2.ZodLiteral = exports2.ZodEnum = exports2.ZodSet = exports2.ZodMap = exports2.ZodRecord = exports2.ZodTuple = exports2.ZodIntersection = exports2.ZodDiscriminatedUnion = exports2.ZodUnion = exports2.ZodObject = exports2.ZodArray = exports2.ZodDate = exports2.ZodVoid = exports2.ZodNever = exports2.ZodUnknown = exports2.ZodAny = exports2.ZodNull = exports2.ZodUndefined = exports2.ZodSymbol = exports2.ZodBigIntFormat = exports2.ZodBigInt = exports2.ZodBoolean = exports2.ZodNumberFormat = exports2.ZodNumber = exports2.ZodCustomStringFormat = exports2.ZodJWT = exports2.ZodE164 = exports2.ZodBase64URL = exports2.ZodBase64 = exports2.ZodCIDRv6 = exports2.ZodCIDRv4 = exports2.ZodIPv6 = exports2.ZodIPv4 = exports2.ZodKSUID = exports2.ZodXID = exports2.ZodULID = exports2.ZodCUID2 = exports2.ZodCUID = exports2.ZodNanoID = exports2.ZodEmoji = exports2.ZodURL = exports2.ZodUUID = exports2.ZodGUID = exports2.ZodEmail = exports2.ZodStringFormat = exports2.ZodString = exports2._ZodString = exports2.ZodType = void 0;
    exports2.stringbool = exports2.ZodCustom = exports2.ZodFunction = exports2.ZodPromise = exports2.ZodLazy = exports2.ZodTemplateLiteral = exports2.ZodReadonly = exports2.ZodCodec = exports2.ZodPipe = exports2.ZodNaN = exports2.ZodCatch = exports2.ZodSuccess = exports2.ZodNonOptional = exports2.ZodPrefault = exports2.ZodDefault = exports2.ZodNullable = exports2.ZodOptional = void 0;
    exports2.string = string;
    exports2.email = email;
    exports2.guid = guid;
    exports2.uuid = uuid;
    exports2.uuidv4 = uuidv4;
    exports2.uuidv6 = uuidv6;
    exports2.uuidv7 = uuidv7;
    exports2.url = url;
    exports2.httpUrl = httpUrl;
    exports2.emoji = emoji;
    exports2.nanoid = nanoid;
    exports2.cuid = cuid;
    exports2.cuid2 = cuid2;
    exports2.ulid = ulid;
    exports2.xid = xid;
    exports2.ksuid = ksuid;
    exports2.ipv4 = ipv4;
    exports2.ipv6 = ipv6;
    exports2.cidrv4 = cidrv4;
    exports2.cidrv6 = cidrv6;
    exports2.base64 = base64;
    exports2.base64url = base64url;
    exports2.e164 = e164;
    exports2.jwt = jwt;
    exports2.stringFormat = stringFormat;
    exports2.hostname = hostname;
    exports2.hex = hex;
    exports2.hash = hash;
    exports2.number = number;
    exports2.int = int;
    exports2.float32 = float32;
    exports2.float64 = float64;
    exports2.int32 = int32;
    exports2.uint32 = uint32;
    exports2.boolean = boolean;
    exports2.bigint = bigint;
    exports2.int64 = int64;
    exports2.uint64 = uint64;
    exports2.symbol = symbol;
    exports2.undefined = _undefined;
    exports2.null = _null;
    exports2.any = any;
    exports2.unknown = unknown;
    exports2.never = never;
    exports2.void = _void;
    exports2.date = date;
    exports2.array = array;
    exports2.keyof = keyof;
    exports2.object = object;
    exports2.strictObject = strictObject;
    exports2.looseObject = looseObject;
    exports2.union = union;
    exports2.discriminatedUnion = discriminatedUnion;
    exports2.intersection = intersection;
    exports2.tuple = tuple;
    exports2.record = record;
    exports2.partialRecord = partialRecord;
    exports2.map = map;
    exports2.set = set;
    exports2.enum = _enum;
    exports2.nativeEnum = nativeEnum;
    exports2.literal = literal;
    exports2.file = file;
    exports2.transform = transform;
    exports2.optional = optional;
    exports2.nullable = nullable;
    exports2.nullish = nullish;
    exports2._default = _default;
    exports2.prefault = prefault;
    exports2.nonoptional = nonoptional;
    exports2.success = success;
    exports2.catch = _catch;
    exports2.nan = nan;
    exports2.pipe = pipe;
    exports2.codec = codec;
    exports2.readonly = readonly;
    exports2.templateLiteral = templateLiteral;
    exports2.lazy = lazy;
    exports2.promise = promise;
    exports2._function = _function;
    exports2.function = _function;
    exports2._function = _function;
    exports2.function = _function;
    exports2.check = check;
    exports2.custom = custom;
    exports2.refine = refine;
    exports2.superRefine = superRefine;
    exports2.instanceof = _instanceof;
    exports2.json = json;
    exports2.preprocess = preprocess;
    var core = __importStar(require_core2());
    var index_js_1 = require_core2();
    var checks = __importStar(require_checks2());
    var iso = __importStar(require_iso());
    var parse = __importStar(require_parse2());
    exports2.ZodType = core.$constructor("ZodType", (inst, def) => {
      core.$ZodType.init(inst, def);
      inst.def = def;
      inst.type = def.type;
      Object.defineProperty(inst, "_def", { value: def });
      inst.check = (...checks2) => {
        return inst.clone(index_js_1.util.mergeDefs(def, {
          checks: [
            ...def.checks ?? [],
            ...checks2.map((ch) => typeof ch === "function" ? { _zod: { check: ch, def: { check: "custom" }, onattach: [] } } : ch)
          ]
        }));
      };
      inst.clone = (def2, params) => core.clone(inst, def2, params);
      inst.brand = () => inst;
      inst.register = ((reg, meta) => {
        reg.add(inst, meta);
        return inst;
      });
      inst.parse = (data, params) => parse.parse(inst, data, params, { callee: inst.parse });
      inst.safeParse = (data, params) => parse.safeParse(inst, data, params);
      inst.parseAsync = async (data, params) => parse.parseAsync(inst, data, params, { callee: inst.parseAsync });
      inst.safeParseAsync = async (data, params) => parse.safeParseAsync(inst, data, params);
      inst.spa = inst.safeParseAsync;
      inst.encode = (data, params) => parse.encode(inst, data, params);
      inst.decode = (data, params) => parse.decode(inst, data, params);
      inst.encodeAsync = async (data, params) => parse.encodeAsync(inst, data, params);
      inst.decodeAsync = async (data, params) => parse.decodeAsync(inst, data, params);
      inst.safeEncode = (data, params) => parse.safeEncode(inst, data, params);
      inst.safeDecode = (data, params) => parse.safeDecode(inst, data, params);
      inst.safeEncodeAsync = async (data, params) => parse.safeEncodeAsync(inst, data, params);
      inst.safeDecodeAsync = async (data, params) => parse.safeDecodeAsync(inst, data, params);
      inst.refine = (check2, params) => inst.check(refine(check2, params));
      inst.superRefine = (refinement) => inst.check(superRefine(refinement));
      inst.overwrite = (fn) => inst.check(checks.overwrite(fn));
      inst.optional = () => optional(inst);
      inst.nullable = () => nullable(inst);
      inst.nullish = () => optional(nullable(inst));
      inst.nonoptional = (params) => nonoptional(inst, params);
      inst.array = () => array(inst);
      inst.or = (arg) => union([inst, arg]);
      inst.and = (arg) => intersection(inst, arg);
      inst.transform = (tx) => pipe(inst, transform(tx));
      inst.default = (def2) => _default(inst, def2);
      inst.prefault = (def2) => prefault(inst, def2);
      inst.catch = (params) => _catch(inst, params);
      inst.pipe = (target) => pipe(inst, target);
      inst.readonly = () => readonly(inst);
      inst.describe = (description) => {
        const cl = inst.clone();
        core.globalRegistry.add(cl, { description });
        return cl;
      };
      Object.defineProperty(inst, "description", {
        get() {
          return core.globalRegistry.get(inst)?.description;
        },
        configurable: true
      });
      inst.meta = (...args) => {
        if (args.length === 0) {
          return core.globalRegistry.get(inst);
        }
        const cl = inst.clone();
        core.globalRegistry.add(cl, args[0]);
        return cl;
      };
      inst.isOptional = () => inst.safeParse(void 0).success;
      inst.isNullable = () => inst.safeParse(null).success;
      return inst;
    });
    exports2._ZodString = core.$constructor("_ZodString", (inst, def) => {
      core.$ZodString.init(inst, def);
      exports2.ZodType.init(inst, def);
      const bag = inst._zod.bag;
      inst.format = bag.format ?? null;
      inst.minLength = bag.minimum ?? null;
      inst.maxLength = bag.maximum ?? null;
      inst.regex = (...args) => inst.check(checks.regex(...args));
      inst.includes = (...args) => inst.check(checks.includes(...args));
      inst.startsWith = (...args) => inst.check(checks.startsWith(...args));
      inst.endsWith = (...args) => inst.check(checks.endsWith(...args));
      inst.min = (...args) => inst.check(checks.minLength(...args));
      inst.max = (...args) => inst.check(checks.maxLength(...args));
      inst.length = (...args) => inst.check(checks.length(...args));
      inst.nonempty = (...args) => inst.check(checks.minLength(1, ...args));
      inst.lowercase = (params) => inst.check(checks.lowercase(params));
      inst.uppercase = (params) => inst.check(checks.uppercase(params));
      inst.trim = () => inst.check(checks.trim());
      inst.normalize = (...args) => inst.check(checks.normalize(...args));
      inst.toLowerCase = () => inst.check(checks.toLowerCase());
      inst.toUpperCase = () => inst.check(checks.toUpperCase());
    });
    exports2.ZodString = core.$constructor("ZodString", (inst, def) => {
      core.$ZodString.init(inst, def);
      exports2._ZodString.init(inst, def);
      inst.email = (params) => inst.check(core._email(exports2.ZodEmail, params));
      inst.url = (params) => inst.check(core._url(exports2.ZodURL, params));
      inst.jwt = (params) => inst.check(core._jwt(exports2.ZodJWT, params));
      inst.emoji = (params) => inst.check(core._emoji(exports2.ZodEmoji, params));
      inst.guid = (params) => inst.check(core._guid(exports2.ZodGUID, params));
      inst.uuid = (params) => inst.check(core._uuid(exports2.ZodUUID, params));
      inst.uuidv4 = (params) => inst.check(core._uuidv4(exports2.ZodUUID, params));
      inst.uuidv6 = (params) => inst.check(core._uuidv6(exports2.ZodUUID, params));
      inst.uuidv7 = (params) => inst.check(core._uuidv7(exports2.ZodUUID, params));
      inst.nanoid = (params) => inst.check(core._nanoid(exports2.ZodNanoID, params));
      inst.guid = (params) => inst.check(core._guid(exports2.ZodGUID, params));
      inst.cuid = (params) => inst.check(core._cuid(exports2.ZodCUID, params));
      inst.cuid2 = (params) => inst.check(core._cuid2(exports2.ZodCUID2, params));
      inst.ulid = (params) => inst.check(core._ulid(exports2.ZodULID, params));
      inst.base64 = (params) => inst.check(core._base64(exports2.ZodBase64, params));
      inst.base64url = (params) => inst.check(core._base64url(exports2.ZodBase64URL, params));
      inst.xid = (params) => inst.check(core._xid(exports2.ZodXID, params));
      inst.ksuid = (params) => inst.check(core._ksuid(exports2.ZodKSUID, params));
      inst.ipv4 = (params) => inst.check(core._ipv4(exports2.ZodIPv4, params));
      inst.ipv6 = (params) => inst.check(core._ipv6(exports2.ZodIPv6, params));
      inst.cidrv4 = (params) => inst.check(core._cidrv4(exports2.ZodCIDRv4, params));
      inst.cidrv6 = (params) => inst.check(core._cidrv6(exports2.ZodCIDRv6, params));
      inst.e164 = (params) => inst.check(core._e164(exports2.ZodE164, params));
      inst.datetime = (params) => inst.check(iso.datetime(params));
      inst.date = (params) => inst.check(iso.date(params));
      inst.time = (params) => inst.check(iso.time(params));
      inst.duration = (params) => inst.check(iso.duration(params));
    });
    function string(params) {
      return core._string(exports2.ZodString, params);
    }
    exports2.ZodStringFormat = core.$constructor("ZodStringFormat", (inst, def) => {
      core.$ZodStringFormat.init(inst, def);
      exports2._ZodString.init(inst, def);
    });
    exports2.ZodEmail = core.$constructor("ZodEmail", (inst, def) => {
      core.$ZodEmail.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function email(params) {
      return core._email(exports2.ZodEmail, params);
    }
    exports2.ZodGUID = core.$constructor("ZodGUID", (inst, def) => {
      core.$ZodGUID.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function guid(params) {
      return core._guid(exports2.ZodGUID, params);
    }
    exports2.ZodUUID = core.$constructor("ZodUUID", (inst, def) => {
      core.$ZodUUID.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function uuid(params) {
      return core._uuid(exports2.ZodUUID, params);
    }
    function uuidv4(params) {
      return core._uuidv4(exports2.ZodUUID, params);
    }
    function uuidv6(params) {
      return core._uuidv6(exports2.ZodUUID, params);
    }
    function uuidv7(params) {
      return core._uuidv7(exports2.ZodUUID, params);
    }
    exports2.ZodURL = core.$constructor("ZodURL", (inst, def) => {
      core.$ZodURL.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function url(params) {
      return core._url(exports2.ZodURL, params);
    }
    function httpUrl(params) {
      return core._url(exports2.ZodURL, {
        protocol: /^https?$/,
        hostname: core.regexes.domain,
        ...index_js_1.util.normalizeParams(params)
      });
    }
    exports2.ZodEmoji = core.$constructor("ZodEmoji", (inst, def) => {
      core.$ZodEmoji.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function emoji(params) {
      return core._emoji(exports2.ZodEmoji, params);
    }
    exports2.ZodNanoID = core.$constructor("ZodNanoID", (inst, def) => {
      core.$ZodNanoID.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function nanoid(params) {
      return core._nanoid(exports2.ZodNanoID, params);
    }
    exports2.ZodCUID = core.$constructor("ZodCUID", (inst, def) => {
      core.$ZodCUID.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function cuid(params) {
      return core._cuid(exports2.ZodCUID, params);
    }
    exports2.ZodCUID2 = core.$constructor("ZodCUID2", (inst, def) => {
      core.$ZodCUID2.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function cuid2(params) {
      return core._cuid2(exports2.ZodCUID2, params);
    }
    exports2.ZodULID = core.$constructor("ZodULID", (inst, def) => {
      core.$ZodULID.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function ulid(params) {
      return core._ulid(exports2.ZodULID, params);
    }
    exports2.ZodXID = core.$constructor("ZodXID", (inst, def) => {
      core.$ZodXID.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function xid(params) {
      return core._xid(exports2.ZodXID, params);
    }
    exports2.ZodKSUID = core.$constructor("ZodKSUID", (inst, def) => {
      core.$ZodKSUID.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function ksuid(params) {
      return core._ksuid(exports2.ZodKSUID, params);
    }
    exports2.ZodIPv4 = core.$constructor("ZodIPv4", (inst, def) => {
      core.$ZodIPv4.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function ipv4(params) {
      return core._ipv4(exports2.ZodIPv4, params);
    }
    exports2.ZodIPv6 = core.$constructor("ZodIPv6", (inst, def) => {
      core.$ZodIPv6.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function ipv6(params) {
      return core._ipv6(exports2.ZodIPv6, params);
    }
    exports2.ZodCIDRv4 = core.$constructor("ZodCIDRv4", (inst, def) => {
      core.$ZodCIDRv4.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function cidrv4(params) {
      return core._cidrv4(exports2.ZodCIDRv4, params);
    }
    exports2.ZodCIDRv6 = core.$constructor("ZodCIDRv6", (inst, def) => {
      core.$ZodCIDRv6.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function cidrv6(params) {
      return core._cidrv6(exports2.ZodCIDRv6, params);
    }
    exports2.ZodBase64 = core.$constructor("ZodBase64", (inst, def) => {
      core.$ZodBase64.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function base64(params) {
      return core._base64(exports2.ZodBase64, params);
    }
    exports2.ZodBase64URL = core.$constructor("ZodBase64URL", (inst, def) => {
      core.$ZodBase64URL.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function base64url(params) {
      return core._base64url(exports2.ZodBase64URL, params);
    }
    exports2.ZodE164 = core.$constructor("ZodE164", (inst, def) => {
      core.$ZodE164.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function e164(params) {
      return core._e164(exports2.ZodE164, params);
    }
    exports2.ZodJWT = core.$constructor("ZodJWT", (inst, def) => {
      core.$ZodJWT.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function jwt(params) {
      return core._jwt(exports2.ZodJWT, params);
    }
    exports2.ZodCustomStringFormat = core.$constructor("ZodCustomStringFormat", (inst, def) => {
      core.$ZodCustomStringFormat.init(inst, def);
      exports2.ZodStringFormat.init(inst, def);
    });
    function stringFormat(format, fnOrRegex, _params = {}) {
      return core._stringFormat(exports2.ZodCustomStringFormat, format, fnOrRegex, _params);
    }
    function hostname(_params) {
      return core._stringFormat(exports2.ZodCustomStringFormat, "hostname", core.regexes.hostname, _params);
    }
    function hex(_params) {
      return core._stringFormat(exports2.ZodCustomStringFormat, "hex", core.regexes.hex, _params);
    }
    function hash(alg, params) {
      const enc = params?.enc ?? "hex";
      const format = `${alg}_${enc}`;
      const regex = core.regexes[format];
      if (!regex)
        throw new Error(`Unrecognized hash format: ${format}`);
      return core._stringFormat(exports2.ZodCustomStringFormat, format, regex, params);
    }
    exports2.ZodNumber = core.$constructor("ZodNumber", (inst, def) => {
      core.$ZodNumber.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.gt = (value, params) => inst.check(checks.gt(value, params));
      inst.gte = (value, params) => inst.check(checks.gte(value, params));
      inst.min = (value, params) => inst.check(checks.gte(value, params));
      inst.lt = (value, params) => inst.check(checks.lt(value, params));
      inst.lte = (value, params) => inst.check(checks.lte(value, params));
      inst.max = (value, params) => inst.check(checks.lte(value, params));
      inst.int = (params) => inst.check(int(params));
      inst.safe = (params) => inst.check(int(params));
      inst.positive = (params) => inst.check(checks.gt(0, params));
      inst.nonnegative = (params) => inst.check(checks.gte(0, params));
      inst.negative = (params) => inst.check(checks.lt(0, params));
      inst.nonpositive = (params) => inst.check(checks.lte(0, params));
      inst.multipleOf = (value, params) => inst.check(checks.multipleOf(value, params));
      inst.step = (value, params) => inst.check(checks.multipleOf(value, params));
      inst.finite = () => inst;
      const bag = inst._zod.bag;
      inst.minValue = Math.max(bag.minimum ?? Number.NEGATIVE_INFINITY, bag.exclusiveMinimum ?? Number.NEGATIVE_INFINITY) ?? null;
      inst.maxValue = Math.min(bag.maximum ?? Number.POSITIVE_INFINITY, bag.exclusiveMaximum ?? Number.POSITIVE_INFINITY) ?? null;
      inst.isInt = (bag.format ?? "").includes("int") || Number.isSafeInteger(bag.multipleOf ?? 0.5);
      inst.isFinite = true;
      inst.format = bag.format ?? null;
    });
    function number(params) {
      return core._number(exports2.ZodNumber, params);
    }
    exports2.ZodNumberFormat = core.$constructor("ZodNumberFormat", (inst, def) => {
      core.$ZodNumberFormat.init(inst, def);
      exports2.ZodNumber.init(inst, def);
    });
    function int(params) {
      return core._int(exports2.ZodNumberFormat, params);
    }
    function float32(params) {
      return core._float32(exports2.ZodNumberFormat, params);
    }
    function float64(params) {
      return core._float64(exports2.ZodNumberFormat, params);
    }
    function int32(params) {
      return core._int32(exports2.ZodNumberFormat, params);
    }
    function uint32(params) {
      return core._uint32(exports2.ZodNumberFormat, params);
    }
    exports2.ZodBoolean = core.$constructor("ZodBoolean", (inst, def) => {
      core.$ZodBoolean.init(inst, def);
      exports2.ZodType.init(inst, def);
    });
    function boolean(params) {
      return core._boolean(exports2.ZodBoolean, params);
    }
    exports2.ZodBigInt = core.$constructor("ZodBigInt", (inst, def) => {
      core.$ZodBigInt.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.gte = (value, params) => inst.check(checks.gte(value, params));
      inst.min = (value, params) => inst.check(checks.gte(value, params));
      inst.gt = (value, params) => inst.check(checks.gt(value, params));
      inst.gte = (value, params) => inst.check(checks.gte(value, params));
      inst.min = (value, params) => inst.check(checks.gte(value, params));
      inst.lt = (value, params) => inst.check(checks.lt(value, params));
      inst.lte = (value, params) => inst.check(checks.lte(value, params));
      inst.max = (value, params) => inst.check(checks.lte(value, params));
      inst.positive = (params) => inst.check(checks.gt(BigInt(0), params));
      inst.negative = (params) => inst.check(checks.lt(BigInt(0), params));
      inst.nonpositive = (params) => inst.check(checks.lte(BigInt(0), params));
      inst.nonnegative = (params) => inst.check(checks.gte(BigInt(0), params));
      inst.multipleOf = (value, params) => inst.check(checks.multipleOf(value, params));
      const bag = inst._zod.bag;
      inst.minValue = bag.minimum ?? null;
      inst.maxValue = bag.maximum ?? null;
      inst.format = bag.format ?? null;
    });
    function bigint(params) {
      return core._bigint(exports2.ZodBigInt, params);
    }
    exports2.ZodBigIntFormat = core.$constructor("ZodBigIntFormat", (inst, def) => {
      core.$ZodBigIntFormat.init(inst, def);
      exports2.ZodBigInt.init(inst, def);
    });
    function int64(params) {
      return core._int64(exports2.ZodBigIntFormat, params);
    }
    function uint64(params) {
      return core._uint64(exports2.ZodBigIntFormat, params);
    }
    exports2.ZodSymbol = core.$constructor("ZodSymbol", (inst, def) => {
      core.$ZodSymbol.init(inst, def);
      exports2.ZodType.init(inst, def);
    });
    function symbol(params) {
      return core._symbol(exports2.ZodSymbol, params);
    }
    exports2.ZodUndefined = core.$constructor("ZodUndefined", (inst, def) => {
      core.$ZodUndefined.init(inst, def);
      exports2.ZodType.init(inst, def);
    });
    function _undefined(params) {
      return core._undefined(exports2.ZodUndefined, params);
    }
    exports2.ZodNull = core.$constructor("ZodNull", (inst, def) => {
      core.$ZodNull.init(inst, def);
      exports2.ZodType.init(inst, def);
    });
    function _null(params) {
      return core._null(exports2.ZodNull, params);
    }
    exports2.ZodAny = core.$constructor("ZodAny", (inst, def) => {
      core.$ZodAny.init(inst, def);
      exports2.ZodType.init(inst, def);
    });
    function any() {
      return core._any(exports2.ZodAny);
    }
    exports2.ZodUnknown = core.$constructor("ZodUnknown", (inst, def) => {
      core.$ZodUnknown.init(inst, def);
      exports2.ZodType.init(inst, def);
    });
    function unknown() {
      return core._unknown(exports2.ZodUnknown);
    }
    exports2.ZodNever = core.$constructor("ZodNever", (inst, def) => {
      core.$ZodNever.init(inst, def);
      exports2.ZodType.init(inst, def);
    });
    function never(params) {
      return core._never(exports2.ZodNever, params);
    }
    exports2.ZodVoid = core.$constructor("ZodVoid", (inst, def) => {
      core.$ZodVoid.init(inst, def);
      exports2.ZodType.init(inst, def);
    });
    function _void(params) {
      return core._void(exports2.ZodVoid, params);
    }
    exports2.ZodDate = core.$constructor("ZodDate", (inst, def) => {
      core.$ZodDate.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.min = (value, params) => inst.check(checks.gte(value, params));
      inst.max = (value, params) => inst.check(checks.lte(value, params));
      const c = inst._zod.bag;
      inst.minDate = c.minimum ? new Date(c.minimum) : null;
      inst.maxDate = c.maximum ? new Date(c.maximum) : null;
    });
    function date(params) {
      return core._date(exports2.ZodDate, params);
    }
    exports2.ZodArray = core.$constructor("ZodArray", (inst, def) => {
      core.$ZodArray.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.element = def.element;
      inst.min = (minLength, params) => inst.check(checks.minLength(minLength, params));
      inst.nonempty = (params) => inst.check(checks.minLength(1, params));
      inst.max = (maxLength, params) => inst.check(checks.maxLength(maxLength, params));
      inst.length = (len, params) => inst.check(checks.length(len, params));
      inst.unwrap = () => inst.element;
    });
    function array(element, params) {
      return core._array(exports2.ZodArray, element, params);
    }
    function keyof(schema) {
      const shape = schema._zod.def.shape;
      return _enum(Object.keys(shape));
    }
    exports2.ZodObject = core.$constructor("ZodObject", (inst, def) => {
      core.$ZodObjectJIT.init(inst, def);
      exports2.ZodType.init(inst, def);
      index_js_1.util.defineLazy(inst, "shape", () => {
        return def.shape;
      });
      inst.keyof = () => _enum(Object.keys(inst._zod.def.shape));
      inst.catchall = (catchall) => inst.clone({ ...inst._zod.def, catchall });
      inst.passthrough = () => inst.clone({ ...inst._zod.def, catchall: unknown() });
      inst.loose = () => inst.clone({ ...inst._zod.def, catchall: unknown() });
      inst.strict = () => inst.clone({ ...inst._zod.def, catchall: never() });
      inst.strip = () => inst.clone({ ...inst._zod.def, catchall: void 0 });
      inst.extend = (incoming) => {
        return index_js_1.util.extend(inst, incoming);
      };
      inst.safeExtend = (incoming) => {
        return index_js_1.util.safeExtend(inst, incoming);
      };
      inst.merge = (other) => index_js_1.util.merge(inst, other);
      inst.pick = (mask) => index_js_1.util.pick(inst, mask);
      inst.omit = (mask) => index_js_1.util.omit(inst, mask);
      inst.partial = (...args) => index_js_1.util.partial(exports2.ZodOptional, inst, args[0]);
      inst.required = (...args) => index_js_1.util.required(exports2.ZodNonOptional, inst, args[0]);
    });
    function object(shape, params) {
      const def = {
        type: "object",
        shape: shape ?? {},
        ...index_js_1.util.normalizeParams(params)
      };
      return new exports2.ZodObject(def);
    }
    function strictObject(shape, params) {
      return new exports2.ZodObject({
        type: "object",
        shape,
        catchall: never(),
        ...index_js_1.util.normalizeParams(params)
      });
    }
    function looseObject(shape, params) {
      return new exports2.ZodObject({
        type: "object",
        shape,
        catchall: unknown(),
        ...index_js_1.util.normalizeParams(params)
      });
    }
    exports2.ZodUnion = core.$constructor("ZodUnion", (inst, def) => {
      core.$ZodUnion.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.options = def.options;
    });
    function union(options, params) {
      return new exports2.ZodUnion({
        type: "union",
        options,
        ...index_js_1.util.normalizeParams(params)
      });
    }
    exports2.ZodDiscriminatedUnion = core.$constructor("ZodDiscriminatedUnion", (inst, def) => {
      exports2.ZodUnion.init(inst, def);
      core.$ZodDiscriminatedUnion.init(inst, def);
    });
    function discriminatedUnion(discriminator, options, params) {
      return new exports2.ZodDiscriminatedUnion({
        type: "union",
        options,
        discriminator,
        ...index_js_1.util.normalizeParams(params)
      });
    }
    exports2.ZodIntersection = core.$constructor("ZodIntersection", (inst, def) => {
      core.$ZodIntersection.init(inst, def);
      exports2.ZodType.init(inst, def);
    });
    function intersection(left, right) {
      return new exports2.ZodIntersection({
        type: "intersection",
        left,
        right
      });
    }
    exports2.ZodTuple = core.$constructor("ZodTuple", (inst, def) => {
      core.$ZodTuple.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.rest = (rest) => inst.clone({
        ...inst._zod.def,
        rest
      });
    });
    function tuple(items, _paramsOrRest, _params) {
      const hasRest = _paramsOrRest instanceof core.$ZodType;
      const params = hasRest ? _params : _paramsOrRest;
      const rest = hasRest ? _paramsOrRest : null;
      return new exports2.ZodTuple({
        type: "tuple",
        items,
        rest,
        ...index_js_1.util.normalizeParams(params)
      });
    }
    exports2.ZodRecord = core.$constructor("ZodRecord", (inst, def) => {
      core.$ZodRecord.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.keyType = def.keyType;
      inst.valueType = def.valueType;
    });
    function record(keyType, valueType, params) {
      return new exports2.ZodRecord({
        type: "record",
        keyType,
        valueType,
        ...index_js_1.util.normalizeParams(params)
      });
    }
    function partialRecord(keyType, valueType, params) {
      const k = core.clone(keyType);
      k._zod.values = void 0;
      return new exports2.ZodRecord({
        type: "record",
        keyType: k,
        valueType,
        ...index_js_1.util.normalizeParams(params)
      });
    }
    exports2.ZodMap = core.$constructor("ZodMap", (inst, def) => {
      core.$ZodMap.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.keyType = def.keyType;
      inst.valueType = def.valueType;
    });
    function map(keyType, valueType, params) {
      return new exports2.ZodMap({
        type: "map",
        keyType,
        valueType,
        ...index_js_1.util.normalizeParams(params)
      });
    }
    exports2.ZodSet = core.$constructor("ZodSet", (inst, def) => {
      core.$ZodSet.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.min = (...args) => inst.check(core._minSize(...args));
      inst.nonempty = (params) => inst.check(core._minSize(1, params));
      inst.max = (...args) => inst.check(core._maxSize(...args));
      inst.size = (...args) => inst.check(core._size(...args));
    });
    function set(valueType, params) {
      return new exports2.ZodSet({
        type: "set",
        valueType,
        ...index_js_1.util.normalizeParams(params)
      });
    }
    exports2.ZodEnum = core.$constructor("ZodEnum", (inst, def) => {
      core.$ZodEnum.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.enum = def.entries;
      inst.options = Object.values(def.entries);
      const keys = new Set(Object.keys(def.entries));
      inst.extract = (values, params) => {
        const newEntries = {};
        for (const value of values) {
          if (keys.has(value)) {
            newEntries[value] = def.entries[value];
          } else
            throw new Error(`Key ${value} not found in enum`);
        }
        return new exports2.ZodEnum({
          ...def,
          checks: [],
          ...index_js_1.util.normalizeParams(params),
          entries: newEntries
        });
      };
      inst.exclude = (values, params) => {
        const newEntries = { ...def.entries };
        for (const value of values) {
          if (keys.has(value)) {
            delete newEntries[value];
          } else
            throw new Error(`Key ${value} not found in enum`);
        }
        return new exports2.ZodEnum({
          ...def,
          checks: [],
          ...index_js_1.util.normalizeParams(params),
          entries: newEntries
        });
      };
    });
    function _enum(values, params) {
      const entries = Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values;
      return new exports2.ZodEnum({
        type: "enum",
        entries,
        ...index_js_1.util.normalizeParams(params)
      });
    }
    function nativeEnum(entries, params) {
      return new exports2.ZodEnum({
        type: "enum",
        entries,
        ...index_js_1.util.normalizeParams(params)
      });
    }
    exports2.ZodLiteral = core.$constructor("ZodLiteral", (inst, def) => {
      core.$ZodLiteral.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.values = new Set(def.values);
      Object.defineProperty(inst, "value", {
        get() {
          if (def.values.length > 1) {
            throw new Error("This schema contains multiple valid literal values. Use `.values` instead.");
          }
          return def.values[0];
        }
      });
    });
    function literal(value, params) {
      return new exports2.ZodLiteral({
        type: "literal",
        values: Array.isArray(value) ? value : [value],
        ...index_js_1.util.normalizeParams(params)
      });
    }
    exports2.ZodFile = core.$constructor("ZodFile", (inst, def) => {
      core.$ZodFile.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.min = (size, params) => inst.check(core._minSize(size, params));
      inst.max = (size, params) => inst.check(core._maxSize(size, params));
      inst.mime = (types, params) => inst.check(core._mime(Array.isArray(types) ? types : [types], params));
    });
    function file(params) {
      return core._file(exports2.ZodFile, params);
    }
    exports2.ZodTransform = core.$constructor("ZodTransform", (inst, def) => {
      core.$ZodTransform.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst._zod.parse = (payload, _ctx) => {
        if (_ctx.direction === "backward") {
          throw new core.$ZodEncodeError(inst.constructor.name);
        }
        payload.addIssue = (issue) => {
          if (typeof issue === "string") {
            payload.issues.push(index_js_1.util.issue(issue, payload.value, def));
          } else {
            const _issue = issue;
            if (_issue.fatal)
              _issue.continue = false;
            _issue.code ?? (_issue.code = "custom");
            _issue.input ?? (_issue.input = payload.value);
            _issue.inst ?? (_issue.inst = inst);
            payload.issues.push(index_js_1.util.issue(_issue));
          }
        };
        const output = def.transform(payload.value, payload);
        if (output instanceof Promise) {
          return output.then((output2) => {
            payload.value = output2;
            return payload;
          });
        }
        payload.value = output;
        return payload;
      };
    });
    function transform(fn) {
      return new exports2.ZodTransform({
        type: "transform",
        transform: fn
      });
    }
    exports2.ZodOptional = core.$constructor("ZodOptional", (inst, def) => {
      core.$ZodOptional.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.unwrap = () => inst._zod.def.innerType;
    });
    function optional(innerType) {
      return new exports2.ZodOptional({
        type: "optional",
        innerType
      });
    }
    exports2.ZodNullable = core.$constructor("ZodNullable", (inst, def) => {
      core.$ZodNullable.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.unwrap = () => inst._zod.def.innerType;
    });
    function nullable(innerType) {
      return new exports2.ZodNullable({
        type: "nullable",
        innerType
      });
    }
    function nullish(innerType) {
      return optional(nullable(innerType));
    }
    exports2.ZodDefault = core.$constructor("ZodDefault", (inst, def) => {
      core.$ZodDefault.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.unwrap = () => inst._zod.def.innerType;
      inst.removeDefault = inst.unwrap;
    });
    function _default(innerType, defaultValue) {
      return new exports2.ZodDefault({
        type: "default",
        innerType,
        get defaultValue() {
          return typeof defaultValue === "function" ? defaultValue() : index_js_1.util.shallowClone(defaultValue);
        }
      });
    }
    exports2.ZodPrefault = core.$constructor("ZodPrefault", (inst, def) => {
      core.$ZodPrefault.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.unwrap = () => inst._zod.def.innerType;
    });
    function prefault(innerType, defaultValue) {
      return new exports2.ZodPrefault({
        type: "prefault",
        innerType,
        get defaultValue() {
          return typeof defaultValue === "function" ? defaultValue() : index_js_1.util.shallowClone(defaultValue);
        }
      });
    }
    exports2.ZodNonOptional = core.$constructor("ZodNonOptional", (inst, def) => {
      core.$ZodNonOptional.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.unwrap = () => inst._zod.def.innerType;
    });
    function nonoptional(innerType, params) {
      return new exports2.ZodNonOptional({
        type: "nonoptional",
        innerType,
        ...index_js_1.util.normalizeParams(params)
      });
    }
    exports2.ZodSuccess = core.$constructor("ZodSuccess", (inst, def) => {
      core.$ZodSuccess.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.unwrap = () => inst._zod.def.innerType;
    });
    function success(innerType) {
      return new exports2.ZodSuccess({
        type: "success",
        innerType
      });
    }
    exports2.ZodCatch = core.$constructor("ZodCatch", (inst, def) => {
      core.$ZodCatch.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.unwrap = () => inst._zod.def.innerType;
      inst.removeCatch = inst.unwrap;
    });
    function _catch(innerType, catchValue) {
      return new exports2.ZodCatch({
        type: "catch",
        innerType,
        catchValue: typeof catchValue === "function" ? catchValue : () => catchValue
      });
    }
    exports2.ZodNaN = core.$constructor("ZodNaN", (inst, def) => {
      core.$ZodNaN.init(inst, def);
      exports2.ZodType.init(inst, def);
    });
    function nan(params) {
      return core._nan(exports2.ZodNaN, params);
    }
    exports2.ZodPipe = core.$constructor("ZodPipe", (inst, def) => {
      core.$ZodPipe.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.in = def.in;
      inst.out = def.out;
    });
    function pipe(in_, out) {
      return new exports2.ZodPipe({
        type: "pipe",
        in: in_,
        out
        // ...util.normalizeParams(params),
      });
    }
    exports2.ZodCodec = core.$constructor("ZodCodec", (inst, def) => {
      exports2.ZodPipe.init(inst, def);
      core.$ZodCodec.init(inst, def);
    });
    function codec(in_, out, params) {
      return new exports2.ZodCodec({
        type: "pipe",
        in: in_,
        out,
        transform: params.decode,
        reverseTransform: params.encode
      });
    }
    exports2.ZodReadonly = core.$constructor("ZodReadonly", (inst, def) => {
      core.$ZodReadonly.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.unwrap = () => inst._zod.def.innerType;
    });
    function readonly(innerType) {
      return new exports2.ZodReadonly({
        type: "readonly",
        innerType
      });
    }
    exports2.ZodTemplateLiteral = core.$constructor("ZodTemplateLiteral", (inst, def) => {
      core.$ZodTemplateLiteral.init(inst, def);
      exports2.ZodType.init(inst, def);
    });
    function templateLiteral(parts, params) {
      return new exports2.ZodTemplateLiteral({
        type: "template_literal",
        parts,
        ...index_js_1.util.normalizeParams(params)
      });
    }
    exports2.ZodLazy = core.$constructor("ZodLazy", (inst, def) => {
      core.$ZodLazy.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.unwrap = () => inst._zod.def.getter();
    });
    function lazy(getter) {
      return new exports2.ZodLazy({
        type: "lazy",
        getter
      });
    }
    exports2.ZodPromise = core.$constructor("ZodPromise", (inst, def) => {
      core.$ZodPromise.init(inst, def);
      exports2.ZodType.init(inst, def);
      inst.unwrap = () => inst._zod.def.innerType;
    });
    function promise(innerType) {
      return new exports2.ZodPromise({
        type: "promise",
        innerType
      });
    }
    exports2.ZodFunction = core.$constructor("ZodFunction", (inst, def) => {
      core.$ZodFunction.init(inst, def);
      exports2.ZodType.init(inst, def);
    });
    function _function(params) {
      return new exports2.ZodFunction({
        type: "function",
        input: Array.isArray(params?.input) ? tuple(params?.input) : params?.input ?? array(unknown()),
        output: params?.output ?? unknown()
      });
    }
    exports2.ZodCustom = core.$constructor("ZodCustom", (inst, def) => {
      core.$ZodCustom.init(inst, def);
      exports2.ZodType.init(inst, def);
    });
    function check(fn) {
      const ch = new core.$ZodCheck({
        check: "custom"
        // ...util.normalizeParams(params),
      });
      ch._zod.check = fn;
      return ch;
    }
    function custom(fn, _params) {
      return core._custom(exports2.ZodCustom, fn ?? (() => true), _params);
    }
    function refine(fn, _params = {}) {
      return core._refine(exports2.ZodCustom, fn, _params);
    }
    function superRefine(fn) {
      return core._superRefine(fn);
    }
    function _instanceof(cls, params = {
      error: `Input not instance of ${cls.name}`
    }) {
      const inst = new exports2.ZodCustom({
        type: "custom",
        check: "custom",
        fn: (data) => data instanceof cls,
        abort: true,
        ...index_js_1.util.normalizeParams(params)
      });
      inst._zod.bag.Class = cls;
      return inst;
    }
    var stringbool = (...args) => core._stringbool({
      Codec: exports2.ZodCodec,
      Boolean: exports2.ZodBoolean,
      String: exports2.ZodString
    }, ...args);
    exports2.stringbool = stringbool;
    function json(params) {
      const jsonSchema = lazy(() => {
        return union([string(params), number(), boolean(), _null(), array(jsonSchema), record(string(), jsonSchema)]);
      });
      return jsonSchema;
    }
    function preprocess(fn, schema) {
      return pipe(transform(fn), schema);
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/compat.cjs
var require_compat = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/compat.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.ZodFirstPartyTypeKind = exports2.config = exports2.$brand = exports2.ZodIssueCode = void 0;
    exports2.setErrorMap = setErrorMap;
    exports2.getErrorMap = getErrorMap;
    var core = __importStar(require_core2());
    exports2.ZodIssueCode = {
      invalid_type: "invalid_type",
      too_big: "too_big",
      too_small: "too_small",
      invalid_format: "invalid_format",
      not_multiple_of: "not_multiple_of",
      unrecognized_keys: "unrecognized_keys",
      invalid_union: "invalid_union",
      invalid_key: "invalid_key",
      invalid_element: "invalid_element",
      invalid_value: "invalid_value",
      custom: "custom"
    };
    var index_js_1 = require_core2();
    Object.defineProperty(exports2, "$brand", { enumerable: true, get: function() {
      return index_js_1.$brand;
    } });
    Object.defineProperty(exports2, "config", { enumerable: true, get: function() {
      return index_js_1.config;
    } });
    function setErrorMap(map) {
      core.config({
        customError: map
      });
    }
    function getErrorMap() {
      return core.config().customError;
    }
    var ZodFirstPartyTypeKind;
    /* @__PURE__ */ (function(ZodFirstPartyTypeKind2) {
    })(ZodFirstPartyTypeKind || (exports2.ZodFirstPartyTypeKind = ZodFirstPartyTypeKind = {}));
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/coerce.cjs
var require_coerce = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/coerce.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.string = string;
    exports2.number = number;
    exports2.boolean = boolean;
    exports2.bigint = bigint;
    exports2.date = date;
    var core = __importStar(require_core2());
    var schemas = __importStar(require_schemas2());
    function string(params) {
      return core._coercedString(schemas.ZodString, params);
    }
    function number(params) {
      return core._coercedNumber(schemas.ZodNumber, params);
    }
    function boolean(params) {
      return core._coercedBoolean(schemas.ZodBoolean, params);
    }
    function bigint(params) {
      return core._coercedBigint(schemas.ZodBigInt, params);
    }
    function date(params) {
      return core._coercedDate(schemas.ZodDate, params);
    }
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/external.cjs
var require_external = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/v4/classic/external.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    var __exportStar = exports2 && exports2.__exportStar || function(m, exports3) {
      for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports3, p)) __createBinding(exports3, m, p);
    };
    var __importDefault = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.coerce = exports2.iso = exports2.ZodISODuration = exports2.ZodISOTime = exports2.ZodISODate = exports2.ZodISODateTime = exports2.locales = exports2.NEVER = exports2.util = exports2.TimePrecision = exports2.toJSONSchema = exports2.flattenError = exports2.formatError = exports2.prettifyError = exports2.treeifyError = exports2.regexes = exports2.clone = exports2.$brand = exports2.$input = exports2.$output = exports2.config = exports2.registry = exports2.globalRegistry = exports2.core = void 0;
    exports2.core = __importStar(require_core2());
    __exportStar(require_schemas2(), exports2);
    __exportStar(require_checks2(), exports2);
    __exportStar(require_errors2(), exports2);
    __exportStar(require_parse2(), exports2);
    __exportStar(require_compat(), exports2);
    var index_js_1 = require_core2();
    var en_js_1 = __importDefault(require_en());
    (0, index_js_1.config)((0, en_js_1.default)());
    var index_js_2 = require_core2();
    Object.defineProperty(exports2, "globalRegistry", { enumerable: true, get: function() {
      return index_js_2.globalRegistry;
    } });
    Object.defineProperty(exports2, "registry", { enumerable: true, get: function() {
      return index_js_2.registry;
    } });
    Object.defineProperty(exports2, "config", { enumerable: true, get: function() {
      return index_js_2.config;
    } });
    Object.defineProperty(exports2, "$output", { enumerable: true, get: function() {
      return index_js_2.$output;
    } });
    Object.defineProperty(exports2, "$input", { enumerable: true, get: function() {
      return index_js_2.$input;
    } });
    Object.defineProperty(exports2, "$brand", { enumerable: true, get: function() {
      return index_js_2.$brand;
    } });
    Object.defineProperty(exports2, "clone", { enumerable: true, get: function() {
      return index_js_2.clone;
    } });
    Object.defineProperty(exports2, "regexes", { enumerable: true, get: function() {
      return index_js_2.regexes;
    } });
    Object.defineProperty(exports2, "treeifyError", { enumerable: true, get: function() {
      return index_js_2.treeifyError;
    } });
    Object.defineProperty(exports2, "prettifyError", { enumerable: true, get: function() {
      return index_js_2.prettifyError;
    } });
    Object.defineProperty(exports2, "formatError", { enumerable: true, get: function() {
      return index_js_2.formatError;
    } });
    Object.defineProperty(exports2, "flattenError", { enumerable: true, get: function() {
      return index_js_2.flattenError;
    } });
    Object.defineProperty(exports2, "toJSONSchema", { enumerable: true, get: function() {
      return index_js_2.toJSONSchema;
    } });
    Object.defineProperty(exports2, "TimePrecision", { enumerable: true, get: function() {
      return index_js_2.TimePrecision;
    } });
    Object.defineProperty(exports2, "util", { enumerable: true, get: function() {
      return index_js_2.util;
    } });
    Object.defineProperty(exports2, "NEVER", { enumerable: true, get: function() {
      return index_js_2.NEVER;
    } });
    exports2.locales = __importStar(require_locales());
    var iso_js_1 = require_iso();
    Object.defineProperty(exports2, "ZodISODateTime", { enumerable: true, get: function() {
      return iso_js_1.ZodISODateTime;
    } });
    Object.defineProperty(exports2, "ZodISODate", { enumerable: true, get: function() {
      return iso_js_1.ZodISODate;
    } });
    Object.defineProperty(exports2, "ZodISOTime", { enumerable: true, get: function() {
      return iso_js_1.ZodISOTime;
    } });
    Object.defineProperty(exports2, "ZodISODuration", { enumerable: true, get: function() {
      return iso_js_1.ZodISODuration;
    } });
    exports2.iso = __importStar(require_iso());
    exports2.coerce = __importStar(require_coerce());
  }
});

// node_modules/.pnpm/zod@4.1.12/node_modules/zod/index.cjs
var require_zod = __commonJS({
  "node_modules/.pnpm/zod@4.1.12/node_modules/zod/index.cjs"(exports2) {
    "use strict";
    var __createBinding = exports2 && exports2.__createBinding || (Object.create ? (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      var desc = Object.getOwnPropertyDescriptor(m, k);
      if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
        desc = { enumerable: true, get: function() {
          return m[k];
        } };
      }
      Object.defineProperty(o, k2, desc);
    }) : (function(o, m, k, k2) {
      if (k2 === void 0) k2 = k;
      o[k2] = m[k];
    }));
    var __setModuleDefault = exports2 && exports2.__setModuleDefault || (Object.create ? (function(o, v) {
      Object.defineProperty(o, "default", { enumerable: true, value: v });
    }) : function(o, v) {
      o["default"] = v;
    });
    var __importStar = exports2 && exports2.__importStar || function(mod) {
      if (mod && mod.__esModule) return mod;
      var result = {};
      if (mod != null) {
        for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
      }
      __setModuleDefault(result, mod);
      return result;
    };
    var __exportStar = exports2 && exports2.__exportStar || function(m, exports3) {
      for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports3, p)) __createBinding(exports3, m, p);
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.z = void 0;
    var z25 = __importStar(require_external());
    exports2.z = z25;
    __exportStar(require_external(), exports2);
    exports2.default = z25;
  }
});

// ../backend/tc/contract.entry.ts
var contract_entry_exports = {};
__export(contract_entry_exports, {
  ACCENT_MIN_CONTRAST: () => ACCENT_MIN_CONTRAST,
  ButtonBlock: () => ButtonBlock,
  CHECKOUT_INBOX_DISMISS_REASON: () => CHECKOUT_INBOX_DISMISS_REASON,
  CHECKOUT_PHASE_NAME_RE: () => CHECKOUT_PHASE_NAME_RE,
  CHECKOUT_QUESTION_MAX: () => CHECKOUT_QUESTION_MAX,
  CONSULT_APPROVAL_STATES: () => CONSULT_APPROVAL_STATES,
  CONSULT_BLOCKS_MAX: () => CONSULT_BLOCKS_MAX,
  CONSULT_BLOCK_BODY_MAX: () => CONSULT_BLOCK_BODY_MAX,
  CONSULT_BLOCK_KEY_PATTERN: () => CONSULT_BLOCK_KEY_PATTERN,
  CONSULT_BLOCK_KINDS: () => CONSULT_BLOCK_KINDS,
  CONSULT_BLOCK_KIND_LABELS: () => CONSULT_BLOCK_KIND_LABELS,
  CONSULT_BLOCK_KIND_MAX: () => CONSULT_BLOCK_KIND_MAX,
  CONSULT_BLOCK_KIND_SECTION: () => CONSULT_BLOCK_KIND_SECTION,
  CONSULT_BLOCK_ONLY_SECTIONS: () => CONSULT_BLOCK_ONLY_SECTIONS,
  CONSULT_BLOCK_PARAGRAPHS_MAX: () => CONSULT_BLOCK_PARAGRAPHS_MAX,
  CONSULT_BLOCK_PARAGRAPH_MAX: () => CONSULT_BLOCK_PARAGRAPH_MAX,
  CONSULT_BLOCK_TITLE_MAX: () => CONSULT_BLOCK_TITLE_MAX,
  CONSULT_CASE_TYPES: () => CONSULT_CASE_TYPES,
  CONSULT_CASE_TYPE_LABELS: () => CONSULT_CASE_TYPE_LABELS,
  CONSULT_CUSTOM_BLOCKS_MAX: () => CONSULT_CUSTOM_BLOCKS_MAX,
  CONSULT_DEFAULT_SECTIONS_ON: () => CONSULT_DEFAULT_SECTIONS_ON,
  CONSULT_FINANCING_MAX: () => CONSULT_FINANCING_MAX,
  CONSULT_FINDINGS_MAX: () => CONSULT_FINDINGS_MAX,
  CONSULT_FINDING_TEXT_MAX: () => CONSULT_FINDING_TEXT_MAX,
  CONSULT_GALLERY_PICKS_MAX: () => CONSULT_GALLERY_PICKS_MAX,
  CONSULT_IF_WE_WAIT_NOTE: () => CONSULT_IF_WE_WAIT_NOTE,
  CONSULT_NEXT_STEP_MAX: () => CONSULT_NEXT_STEP_MAX,
  CONSULT_PERSONAL_NOTE_MAX: () => CONSULT_PERSONAL_NOTE_MAX,
  CONSULT_PRESENTER_NOTES_MAX: () => CONSULT_PRESENTER_NOTES_MAX,
  CONSULT_SECTIONS: () => CONSULT_SECTIONS,
  CONSULT_SECTIONS_COMING_SOON: () => CONSULT_SECTIONS_COMING_SOON,
  CONSULT_SECTION_LABELS: () => CONSULT_SECTION_LABELS,
  CONSULT_VIDEO_HOSTS: () => CONSULT_VIDEO_HOSTS,
  CONSULT_VIDEO_URL_MAX: () => CONSULT_VIDEO_URL_MAX,
  CONSULT_WAIT_CONDITION_MAX: () => CONSULT_WAIT_CONDITION_MAX,
  CONSULT_WAIT_STAGES_MAX: () => CONSULT_WAIT_STAGES_MAX,
  CONSULT_WAIT_STAGES_MIN: () => CONSULT_WAIT_STAGES_MIN,
  CONSULT_WAIT_STAGE_LABEL_MAX: () => CONSULT_WAIT_STAGE_LABEL_MAX,
  CONSULT_WAIT_STAGE_SENTENCE_MAX: () => CONSULT_WAIT_STAGE_SENTENCE_MAX,
  CaseCategory: () => CaseCategory,
  CaseEventType: () => CaseEventType,
  CaseStatus: () => CaseStatus,
  Cents: () => Cents,
  ChannelReadiness: () => ChannelReadiness,
  ChannelUnavailableReason: () => ChannelUnavailableReason,
  CommunicationSendBody: () => CommunicationSendBody,
  CommunicationStatus: () => CommunicationStatus,
  ConsentSource: () => ConsentSource,
  ConsentState: () => ConsentState,
  ConsultApprovalState: () => ConsultApprovalState,
  ConsultBlockApproveRequest: () => ConsultBlockApproveRequest,
  ConsultBlockContent: () => ConsultBlockContent,
  ConsultBlockCreateRequest: () => ConsultBlockCreateRequest,
  ConsultBlockDisableRequest: () => ConsultBlockDisableRequest,
  ConsultBlockKey: () => ConsultBlockKey,
  ConsultBlockKind: () => ConsultBlockKind,
  ConsultBlockResetRequest: () => ConsultBlockResetRequest,
  ConsultBlockSaveRequest: () => ConsultBlockSaveRequest,
  ConsultCaseType: () => ConsultCaseType,
  ConsultEducationContent: () => ConsultEducationContent,
  ConsultIfWeWaitContent: () => ConsultIfWeWaitContent,
  ConsultIntroContent: () => ConsultIntroContent,
  ConsultNextStepsContent: () => ConsultNextStepsContent,
  ConsultPersonalNote: () => ConsultPersonalNote,
  ConsultSectionKey: () => ConsultSectionKey,
  ConsultTextBlockFields: () => ConsultTextBlockFields,
  ConsultTooth: () => ConsultTooth,
  ConsultWaitStage: () => ConsultWaitStage,
  ContactAttemptDetail: () => ContactAttemptDetail,
  ContactPreference: () => ContactPreference,
  DEFAULT_NOTIFICATION_LEVEL: () => DEFAULT_NOTIFICATION_LEVEL,
  DIRECTORY_EMAIL_RE: () => DIRECTORY_EMAIL_RE,
  DividerBlock: () => DividerBlock,
  DraftMessageBody: () => DraftMessageBody,
  EMAIL_IDENTITY_LIMITS: () => EMAIL_IDENTITY_LIMITS,
  EMAIL_LIBRARY_ANSWER_CODES: () => EMAIL_LIBRARY_ANSWER_CODES,
  EMAIL_LIBRARY_ANSWER_KEYS: () => EMAIL_LIBRARY_ANSWER_KEYS,
  EMAIL_LIBRARY_CANCEL_HOURS: () => EMAIL_LIBRARY_CANCEL_HOURS,
  EMAIL_LIBRARY_LINK_KEYS: () => EMAIL_LIBRARY_LINK_KEYS,
  EMAIL_LIBRARY_LINK_MAX: () => EMAIL_LIBRARY_LINK_MAX,
  EMAIL_LIBRARY_MERGE_SETTINGS: () => EMAIL_LIBRARY_MERGE_SETTINGS,
  EMAIL_LIBRARY_MULTI_OPTIONS: () => EMAIL_LIBRARY_MULTI_OPTIONS,
  EMAIL_LIBRARY_NEVER_STORED: () => EMAIL_LIBRARY_NEVER_STORED,
  EMAIL_LIBRARY_PREVIEW_SAMPLES: () => EMAIL_LIBRARY_PREVIEW_SAMPLES,
  EMAIL_LIBRARY_PROCEDURE_IDS: () => EMAIL_LIBRARY_PROCEDURE_IDS,
  EMAIL_LIBRARY_RETIRED_SAVED_KEYS: () => EMAIL_LIBRARY_RETIRED_SAVED_KEYS,
  EMAIL_LIBRARY_SELECT_OPTIONS: () => EMAIL_LIBRARY_SELECT_OPTIONS,
  EMAIL_LIBRARY_TEXT_MAX: () => EMAIL_LIBRARY_TEXT_MAX,
  EMAIL_LIBRARY_VARIANTS: () => EMAIL_LIBRARY_VARIANTS,
  EMAIL_LIBRARY_YESNO_KEYS: () => EMAIL_LIBRARY_YESNO_KEYS,
  EMAIL_MERGE_TOKENS: () => EMAIL_MERGE_TOKENS,
  EMAIL_TEXT_ACTIONS_MAX: () => EMAIL_TEXT_ACTIONS_MAX,
  EMAIL_TEXT_BODY_CEILING: () => EMAIL_TEXT_BODY_CEILING,
  EMAIL_TEXT_BODY_MAX: () => EMAIL_TEXT_BODY_MAX,
  EditDraftBody: () => EditDraftBody,
  EmailBlock: () => EmailBlock,
  EmailBlocks: () => EmailBlocks,
  EmailLibraryAnswers: () => EmailLibraryAnswers,
  EmailLibraryCatalogResponse: () => EmailLibraryCatalogResponse,
  EmailLibraryMissingSetting: () => EmailLibraryMissingSetting,
  EmailLibraryPreviewRequest: () => EmailLibraryPreviewRequest,
  EmailLibraryPreviewResponse: () => EmailLibraryPreviewResponse,
  EmailLibraryProcedure: () => EmailLibraryProcedure,
  EmailLibraryProfilePutRequest: () => EmailLibraryProfilePutRequest,
  EmailLibraryProfileResponse: () => EmailLibraryProfileResponse,
  EmailLibraryQuestion: () => EmailLibraryQuestion,
  EmailLibrarySequence: () => EmailLibrarySequence,
  EmailLibraryStage: () => EmailLibraryStage,
  EmailTemplateCategory: () => EmailTemplateCategory,
  FollowupChannel: () => FollowupChannel,
  FollowupKind: () => FollowupKind,
  FollowupSource: () => FollowupSource,
  FollowupStatus: () => FollowupStatus,
  FooterBlock: () => FooterBlock,
  HYG_CHECKOUT_ACK_MAX: () => HYG_CHECKOUT_ACK_MAX,
  HYG_CHECKOUT_MESSAGE_EMPTY: () => HYG_CHECKOUT_MESSAGE_EMPTY,
  HYG_CHECKOUT_MESSAGE_MAX: () => HYG_CHECKOUT_MESSAGE_MAX,
  HYG_CHECKOUT_MESSAGE_TOO_LONG: () => HYG_CHECKOUT_MESSAGE_TOO_LONG,
  HeaderBlock: () => HeaderBlock,
  HighlightBlock: () => HighlightBlock,
  HygCheckoutMessage: () => HygCheckoutMessage,
  HygCheckoutMessagePost: () => HygCheckoutMessagePost,
  HygCheckoutMessagesResponse: () => HygCheckoutMessagesResponse,
  HygCheckoutQuestionBadge: () => HygCheckoutQuestionBadge,
  HygCheckoutQuestionBadgesResponse: () => HygCheckoutQuestionBadgesResponse,
  HygCheckoutThreadResponse: () => HygCheckoutThreadResponse,
  ImageBlock: () => ImageBlock,
  LIBRARY_SEQUENCE_TRACKS: () => LIBRARY_SEQUENCE_TRACKS,
  LOWER_PRIMARY: () => LOWER_PRIMARY,
  LibraryCadenceConfig: () => LibraryCadenceConfig,
  LibraryCadenceTier: () => LibraryCadenceTier,
  LibraryCrownPricing: () => LibraryCrownPricing,
  LibraryFinancingConfig: () => LibraryFinancingConfig,
  LibraryFinancingProvider: () => LibraryFinancingProvider,
  LibraryFinancingSettings: () => LibraryFinancingSettings,
  LibraryNurtureConfig: () => LibraryNurtureConfig,
  LibraryObjection: () => LibraryObjection,
  LibraryOpportunitiesConfig: () => LibraryOpportunitiesConfig,
  LibrarySectionSchemas: () => LibrarySectionSchemas,
  LibraryStage: () => LibraryStage,
  LibraryTag: () => LibraryTag,
  LibraryTreatmentCategory: () => LibraryTreatmentCategory,
  LostReason: () => LostReason,
  MessageBlockCode: () => MessageBlockCode,
  MessageChannel: () => MessageChannel,
  MessageDirection: () => MessageDirection,
  MessageSkipReason: () => MessageSkipReason,
  MessageStatus: () => MessageStatus,
  NEXT_TOUCH_REQUIRED: () => NEXT_TOUCH_REQUIRED,
  NURTURE_AUTOMATIC_SENDING_NOTE: () => NURTURE_AUTOMATIC_SENDING_NOTE,
  NURTURE_AUTO_SEND_OFF_REASONS: () => NURTURE_AUTO_SEND_OFF_REASONS,
  NURTURE_AUTO_SEND_ON_NOTE: () => NURTURE_AUTO_SEND_ON_NOTE,
  NURTURE_AUTO_SEND_WINDOW: () => NURTURE_AUTO_SEND_WINDOW,
  NURTURE_CAPS: () => NURTURE_CAPS,
  NURTURE_DEFAULT_INTENSITY: () => NURTURE_DEFAULT_INTENSITY,
  NURTURE_EMAIL_BODY_MAX: () => NURTURE_EMAIL_BODY_MAX,
  NURTURE_LIBRARY_PROCEDURE_MAX: () => NURTURE_LIBRARY_PROCEDURE_MAX,
  NURTURE_NEEDS_REVIEW_AFTER_MINUTES: () => NURTURE_NEEDS_REVIEW_AFTER_MINUTES,
  NURTURE_PAUSE_PATIENT_REPLIED: () => NURTURE_PAUSE_PATIENT_REPLIED,
  NURTURE_SENDER_ACTOR: () => NURTURE_SENDER_ACTOR,
  NURTURE_SEND_PROBLEM_WORDS: () => NURTURE_SEND_PROBLEM_WORDS,
  NURTURE_SEND_WINDOW: () => NURTURE_SEND_WINDOW,
  NURTURE_SMS_STOP_SUFFIX: () => NURTURE_SMS_STOP_SUFFIX,
  NURTURE_STOP_CASE_TERMINAL: () => NURTURE_STOP_CASE_TERMINAL,
  NURTURE_STOP_OPTED_OUT: () => NURTURE_STOP_OPTED_OUT,
  NURTURE_TRACKS: () => NURTURE_TRACKS,
  NextTouchInput: () => NextTouchInput,
  NotesRevisionDetail: () => NotesRevisionDetail,
  NurtureApproveAllResponse: () => NurtureApproveAllResponse,
  NurtureAutoSendOffReason: () => NurtureAutoSendOffReason,
  NurtureCadence: () => NurtureCadence,
  NurtureCampaignEmail: () => NurtureCampaignEmail,
  NurtureCampaignResponse: () => NurtureCampaignResponse,
  NurtureCaseResponse: () => NurtureCaseResponse,
  NurtureChannelState: () => NurtureChannelState,
  NurtureConfigResponse: () => NurtureConfigResponse,
  NurtureConsentHint: () => NurtureConsentHint,
  NurtureEnrollBody: () => NurtureEnrollBody,
  NurtureEnrollmentStatus: () => NurtureEnrollmentStatus,
  NurtureIntensity: () => NurtureIntensity,
  NurtureLibraryVariant: () => NurtureLibraryVariant,
  NurtureOutboxCampaign: () => NurtureOutboxCampaign,
  NurtureOutboxDraft: () => NurtureOutboxDraft,
  NurtureOutboxGroup: () => NurtureOutboxGroup,
  NurtureOutboxResponse: () => NurtureOutboxResponse,
  NurtureRescheduleBody: () => NurtureRescheduleBody,
  NurtureReviewBody: () => NurtureReviewBody,
  NurtureSendProblem: () => NurtureSendProblem,
  NurtureStopBody: () => NurtureStopBody,
  NurtureTrackAvailability: () => NurtureTrackAvailability,
  NurtureTrackConfig: () => NurtureTrackConfig,
  NurtureTrackKey: () => NurtureTrackKey,
  NurtureTrackUnavailableReason: () => NurtureTrackUnavailableReason,
  NurtureType: () => NurtureType,
  OPEN_CASE_STATUSES: () => OPEN_CASE_STATUSES,
  OPPORTUNITIES_WINDOW_DEFAULT_MONTHS: () => OPPORTUNITIES_WINDOW_DEFAULT_MONTHS,
  OPPORTUNITIES_WINDOW_MAX_MONTHS: () => OPPORTUNITIES_WINDOW_MAX_MONTHS,
  OPPORTUNITIES_WINDOW_MIN_MONTHS: () => OPPORTUNITIES_WINDOW_MIN_MONTHS,
  OdTextConsent: () => OdTextConsent,
  OfficeId: () => OfficeId,
  PLAN_ACCEPT_CONSENT_MAX: () => PLAN_ACCEPT_CONSENT_MAX,
  PLAN_ACCEPT_DRAFT_CONSENT: () => PLAN_ACCEPT_DRAFT_CONSENT,
  PLAN_ACCEPT_DRAFT_MARKER: () => PLAN_ACCEPT_DRAFT_MARKER,
  PLAN_ACCEPT_MOVES_FROM: () => PLAN_ACCEPT_MOVES_FROM,
  PLAN_ACCEPT_NAME_MAX: () => PLAN_ACCEPT_NAME_MAX,
  PLAN_ACCEPT_NAME_MIN: () => PLAN_ACCEPT_NAME_MIN,
  PLAN_ACCEPT_NOTE_MAX: () => PLAN_ACCEPT_NOTE_MAX,
  PLAN_ACCEPT_NO_FOLLOWUP: () => PLAN_ACCEPT_NO_FOLLOWUP,
  PLAN_ACCEPT_RECORD_CSP: () => PLAN_ACCEPT_RECORD_CSP,
  PLAN_ACCEPT_TIMES: () => PLAN_ACCEPT_TIMES,
  PLAN_ACCEPT_TIME_LABELS: () => PLAN_ACCEPT_TIME_LABELS,
  PLAN_ACTIVITY_KINDS: () => PLAN_ACTIVITY_KINDS,
  PLAN_ACTIVITY_MAX: () => PLAN_ACTIVITY_MAX,
  PLAN_ACTIVITY_WINDOW_HOURS: () => PLAN_ACTIVITY_WINDOW_HOURS,
  PLAN_ALERT_ACCEPTED_BODY: () => PLAN_ALERT_ACCEPTED_BODY,
  PLAN_ALERT_TITLE: () => PLAN_ALERT_TITLE,
  PLAN_ALERT_VIEWED_BODY: () => PLAN_ALERT_VIEWED_BODY,
  PLAN_CHART_EVENTS: () => PLAN_CHART_EVENTS,
  PLAN_PAGE_CSS: () => PLAN_PAGE_CSS,
  PLAN_PAGE_ESTIMATE_NOTE: () => PLAN_PAGE_ESTIMATE_NOTE,
  PLAN_PAGE_EXPIRY_CHOICES: () => PLAN_PAGE_EXPIRY_CHOICES,
  PLAN_PAGE_EXPIRY_DAYS_DEFAULT: () => PLAN_PAGE_EXPIRY_DAYS_DEFAULT,
  PLAN_PAGE_EXPIRY_DAYS_MAX: () => PLAN_PAGE_EXPIRY_DAYS_MAX,
  PLAN_PAGE_EXPIRY_DAYS_MIN: () => PLAN_PAGE_EXPIRY_DAYS_MIN,
  PLAN_PAGE_HISTORY_MAX: () => PLAN_PAGE_HISTORY_MAX,
  PLAN_PAGE_PRESENTS_FROM: () => PLAN_PAGE_PRESENTS_FROM,
  PLAN_PAGE_PUBLIC_PATH: () => PLAN_PAGE_PUBLIC_PATH,
  PLAN_PAGE_REVOKE_REASONS: () => PLAN_PAGE_REVOKE_REASONS,
  PLAN_PAGE_STATES: () => PLAN_PAGE_STATES,
  PLAN_PAGE_VIDEO_NOTE: () => PLAN_PAGE_VIDEO_NOTE,
  PRIMARY_OFFSET: () => PRIMARY_OFFSET,
  PRINT_BLANK: () => PRINT_BLANK,
  PRINT_FONT_FACES: () => PRINT_FONT_FACES,
  PRINT_FONT_FILES: () => PRINT_FONT_FILES,
  PRINT_FONT_PAIRS: () => PRINT_FONT_PAIRS,
  PRINT_LAYOUTS: () => PRINT_LAYOUTS,
  PRINT_LOGO_PLACEMENTS: () => PRINT_LOGO_PLACEMENTS,
  PRINT_LOGO_SIZES: () => PRINT_LOGO_SIZES,
  PRINT_PAGE: () => PRINT_PAGE,
  PRINT_PLACEHOLDERS: () => PRINT_PLACEHOLDERS,
  PRINT_PLACEHOLDER_LABELS: () => PRINT_PLACEHOLDER_LABELS,
  PRINT_STYLING_DEFAULTS: () => PRINT_STYLING_DEFAULTS,
  PRINT_TEMPLATE_TYPES: () => PRINT_TEMPLATE_TYPES,
  PRINT_TEMPLATE_TYPE_KEYS: () => PRINT_TEMPLATE_TYPE_KEYS,
  PatientInterestLevel: () => PatientInterestLevel,
  PerioStatus: () => PerioStatus,
  PlanAcceptTime: () => PlanAcceptTime,
  PlanActivityKind: () => PlanActivityKind,
  PlanChartEvent: () => PlanChartEvent,
  PlanPageRevokeReason: () => PlanPageRevokeReason,
  PlanPageState: () => PlanPageState,
  PreauthEventType: () => PreauthEventType,
  PreauthStatus: () => PreauthStatus,
  PreauthType: () => PreauthType,
  PrintEditableValues: () => PrintEditableValues,
  PrintStyling: () => PrintStyling,
  PrintStylingSaveRequest: () => PrintStylingSaveRequest,
  PrintTemplateFields: () => PrintTemplateFields,
  PrintTemplateSaveResponse: () => PrintTemplateSaveResponse,
  PrintTemplateState: () => PrintTemplateState,
  PrintTemplateTypeSchema: () => PrintTemplateTypeSchema,
  PrintTemplatesResponse: () => PrintTemplatesResponse,
  REFERRAL_ATTACHMENT_HINT: () => REFERRAL_ATTACHMENT_HINT,
  REFERRAL_CANCELLABLE_STATUSES: () => REFERRAL_CANCELLABLE_STATUSES,
  REFERRAL_CORRESPONDENCE_STATUSES: () => REFERRAL_CORRESPONDENCE_STATUSES,
  REFERRAL_DELETE_BLOCKING_EVENT_VERBS: () => REFERRAL_DELETE_BLOCKING_EVENT_VERBS,
  REFERRAL_DOCTOR_EDITABLE_STATUSES: () => REFERRAL_DOCTOR_EDITABLE_STATUSES,
  REFERRAL_EDITABLE_STATUSES: () => REFERRAL_EDITABLE_STATUSES,
  REFERRAL_EMAIL_MISSING_COPY: () => REFERRAL_EMAIL_MISSING_COPY,
  REFERRAL_EMAIL_UNAVAILABLE_COPY: () => REFERRAL_EMAIL_UNAVAILABLE_COPY,
  REFERRAL_EXTERNAL_FILE_TAG: () => REFERRAL_EXTERNAL_FILE_TAG,
  REFERRAL_FIELD_EDITABLE_STATUSES: () => REFERRAL_FIELD_EDITABLE_STATUSES,
  REFERRAL_FINDINGS_LABEL: () => REFERRAL_FINDINGS_LABEL,
  REFERRAL_LINK_ACTORS: () => REFERRAL_LINK_ACTORS,
  REFERRAL_MARK_LABELS: () => REFERRAL_MARK_LABELS,
  REFERRAL_NO_EMAIL_COPY: () => REFERRAL_NO_EMAIL_COPY,
  REFERRAL_PAGE_ACTOR: () => REFERRAL_PAGE_ACTOR,
  REFERRAL_QUIET_CHIP: () => REFERRAL_QUIET_CHIP,
  REFERRAL_QUIET_DAYS: () => REFERRAL_QUIET_DAYS,
  REFERRAL_QUIET_IGNORED_VERBS: () => REFERRAL_QUIET_IGNORED_VERBS,
  REFERRAL_READY_TO_EMAIL_COPY: () => REFERRAL_READY_TO_EMAIL_COPY,
  REFERRAL_READY_TO_SEND_COPY: () => REFERRAL_READY_TO_SEND_COPY,
  REFERRAL_REQUESTED_ITEMS_AUTO_LINE: () => REFERRAL_REQUESTED_ITEMS_AUTO_LINE,
  REFERRAL_SPECIALIST_FILES_HEADING: () => REFERRAL_SPECIALIST_FILES_HEADING,
  REFERRAL_TEMPLATE_BLANK: () => REFERRAL_TEMPLATE_BLANK,
  REFERRAL_TEMPLATE_BODY_MAX: () => REFERRAL_TEMPLATE_BODY_MAX,
  REFERRAL_TEMPLATE_KINDS: () => REFERRAL_TEMPLATE_KINDS,
  REFERRAL_TEMPLATE_KIND_LABELS: () => REFERRAL_TEMPLATE_KIND_LABELS,
  REFERRAL_TEMPLATE_PLACEHOLDERS: () => REFERRAL_TEMPLATE_PLACEHOLDERS,
  REFERRAL_TEMPLATE_PLACEHOLDER_LABELS: () => REFERRAL_TEMPLATE_PLACEHOLDER_LABELS,
  REFERRAL_TEMPLATE_SAMPLE_VALUES: () => REFERRAL_TEMPLATE_SAMPLE_VALUES,
  Radiograph: () => Radiograph,
  RecallType: () => RecallType,
  RecordOptOutBody: () => RecordOptOutBody,
  ReferralSource: () => ReferralSource,
  ReferralTemplateKind: () => ReferralTemplateKind,
  ReferralTemplateSaveRequest: () => ReferralTemplateSaveRequest,
  ReferralTemplateSaveResponse: () => ReferralTemplateSaveResponse,
  ReferralTemplateState: () => ReferralTemplateState,
  ReferralTemplatesResponse: () => ReferralTemplatesResponse,
  RenderEmailBody: () => RenderEmailBody,
  RenderedEmailResult: () => RenderedEmailResult,
  SENDABLE_MESSAGE_STATUSES: () => SENDABLE_MESSAGE_STATUSES,
  SHIPPED_CONSULT_BLOCKS: () => SHIPPED_CONSULT_BLOCKS,
  SHIPPED_CONSULT_TEMPLATES: () => SHIPPED_CONSULT_TEMPLATES,
  SIGNATURE_SOURCE_TEXT: () => SIGNATURE_SOURCE_TEXT,
  SignatureBlock: () => SignatureBlock,
  TC_CHECKOUT_OUTCOME_LABELS: () => TC_CHECKOUT_OUTCOME_LABELS,
  TC_CHECKOUT_PA_DETAILS_MAX: () => TC_CHECKOUT_PA_DETAILS_MAX,
  TC_CHECKOUT_PIPELINE_STATUSES: () => TC_CHECKOUT_PIPELINE_STATUSES,
  TC_CHECKOUT_PRIORITY_LABELS: () => TC_CHECKOUT_PRIORITY_LABELS,
  TC_CHECKOUT_PRIORITY_ORDER: () => TC_CHECKOUT_PRIORITY_ORDER,
  TC_CHECKOUT_RECORDS_MAX: () => TC_CHECKOUT_RECORDS_MAX,
  TC_CHECKOUT_RECORD_STATUS_LABELS: () => TC_CHECKOUT_RECORD_STATUS_LABELS,
  TC_CHECKOUT_ROUTE_DESTINATIONS: () => TC_CHECKOUT_ROUTE_DESTINATIONS,
  TC_CHECKOUT_ROUTE_LABELS: () => TC_CHECKOUT_ROUTE_LABELS,
  TC_CHECKOUT_STATUS_LABELS: () => TC_CHECKOUT_STATUS_LABELS,
  TC_CHECKOUT_WAITING: () => TC_CHECKOUT_WAITING,
  TC_CHECKOUT_WORKUP_SECTIONS: () => TC_CHECKOUT_WORKUP_SECTIONS,
  TC_CHECKOUT_WORKUP_SECTION_LABELS: () => TC_CHECKOUT_WORKUP_SECTION_LABELS,
  TC_CONSULT_ERROR: () => TC_CONSULT_ERROR,
  TC_CONSULT_ERROR_CODES: () => TC_CONSULT_ERROR_CODES,
  TC_EMAIL_IDENTITY_ADDRESS: () => TC_EMAIL_IDENTITY_ADDRESS,
  TC_EMAIL_IDENTITY_ADDRESS_LABEL: () => TC_EMAIL_IDENTITY_ADDRESS_LABEL,
  TC_EMAIL_IDENTITY_FIELD_LABELS: () => TC_EMAIL_IDENTITY_FIELD_LABELS,
  TC_INTAKE_KIND_LABELS: () => TC_INTAKE_KIND_LABELS,
  TC_NOTIFICATION_EVENT_LABELS: () => TC_NOTIFICATION_EVENT_LABELS,
  TC_NOTIFICATION_LEVEL_LABELS: () => TC_NOTIFICATION_LEVEL_LABELS,
  TC_PLAN_ACCEPT_ERROR_CODES: () => TC_PLAN_ACCEPT_ERROR_CODES,
  TC_PLAN_PAGE_ERROR: () => TC_PLAN_PAGE_ERROR,
  TC_PLAN_PAGE_ERROR_CODES: () => TC_PLAN_PAGE_ERROR_CODES,
  TC_PROVIDER_NAME_MAX: () => TC_PROVIDER_NAME_MAX,
  TC_PROVIDER_SUFFIX_MAX: () => TC_PROVIDER_SUFFIX_MAX,
  TC_REFERRAL_ALL_EVENT_VERBS: () => TC_REFERRAL_ALL_EVENT_VERBS,
  TC_REFERRAL_ATTACHMENT_MAX_BYTES: () => TC_REFERRAL_ATTACHMENT_MAX_BYTES,
  TC_REFERRAL_ATTACHMENT_MAX_FILES: () => TC_REFERRAL_ATTACHMENT_MAX_FILES,
  TC_REFERRAL_ATTACHMENT_SOURCES: () => TC_REFERRAL_ATTACHMENT_SOURCES,
  TC_REFERRAL_ATTACHMENT_TYPES: () => TC_REFERRAL_ATTACHMENT_TYPES,
  TC_REFERRAL_CHART_MILESTONES: () => TC_REFERRAL_CHART_MILESTONES,
  TC_REFERRAL_CHART_MILESTONE_LABELS: () => TC_REFERRAL_CHART_MILESTONE_LABELS,
  TC_REFERRAL_CHART_NOTE_EVENT_VERBS: () => TC_REFERRAL_CHART_NOTE_EVENT_VERBS,
  TC_REFERRAL_CHART_NOTE_MAX: () => TC_REFERRAL_CHART_NOTE_MAX,
  TC_REFERRAL_CHIP_LABELS: () => TC_REFERRAL_CHIP_LABELS,
  TC_REFERRAL_CORRESPONDENCE_CHANNELS: () => TC_REFERRAL_CORRESPONDENCE_CHANNELS,
  TC_REFERRAL_CORRESPONDENCE_CHANNEL_LABELS: () => TC_REFERRAL_CORRESPONDENCE_CHANNEL_LABELS,
  TC_REFERRAL_CORRESPONDENCE_DIRECTIONS: () => TC_REFERRAL_CORRESPONDENCE_DIRECTIONS,
  TC_REFERRAL_CORRESPONDENCE_EVENT_VERBS: () => TC_REFERRAL_CORRESPONDENCE_EVENT_VERBS,
  TC_REFERRAL_CORRESPONDENCE_NOTE_MAX: () => TC_REFERRAL_CORRESPONDENCE_NOTE_MAX,
  TC_REFERRAL_CORRESPONDENCE_PARTIES: () => TC_REFERRAL_CORRESPONDENCE_PARTIES,
  TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS: () => TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS,
  TC_REFERRAL_DIRECTORY_FORM_MAX_BYTES: () => TC_REFERRAL_DIRECTORY_FORM_MAX_BYTES,
  TC_REFERRAL_DIRECTORY_FORM_TYPES: () => TC_REFERRAL_DIRECTORY_FORM_TYPES,
  TC_REFERRAL_DOCTOR_NOTE_MAX: () => TC_REFERRAL_DOCTOR_NOTE_MAX,
  TC_REFERRAL_EVENT_VERBS: () => TC_REFERRAL_EVENT_VERBS,
  TC_REFERRAL_FINDINGS_FILE_TYPES: () => TC_REFERRAL_FINDINGS_FILE_TYPES,
  TC_REFERRAL_FINDINGS_MAX_BYTES: () => TC_REFERRAL_FINDINGS_MAX_BYTES,
  TC_REFERRAL_FINDINGS_MAX_FILES: () => TC_REFERRAL_FINDINGS_MAX_FILES,
  TC_REFERRAL_FINDINGS_NOTE_MAX: () => TC_REFERRAL_FINDINGS_NOTE_MAX,
  TC_REFERRAL_FINDINGS_STATUSES: () => TC_REFERRAL_FINDINGS_STATUSES,
  TC_REFERRAL_HUB_GROUPS: () => TC_REFERRAL_HUB_GROUPS,
  TC_REFERRAL_LINK_EVENT_VERBS: () => TC_REFERRAL_LINK_EVENT_VERBS,
  TC_REFERRAL_MARK_SENT_NOTE_MAX: () => TC_REFERRAL_MARK_SENT_NOTE_MAX,
  TC_REFERRAL_PAGE_EVENT_VERBS: () => TC_REFERRAL_PAGE_EVENT_VERBS,
  TC_REFERRAL_PATIENT_REASON_MAX: () => TC_REFERRAL_PATIENT_REASON_MAX,
  TC_REFERRAL_R5B_EVENT_VERBS: () => TC_REFERRAL_R5B_EVENT_VERBS,
  TC_REFERRAL_R5_EVENT_VERBS: () => TC_REFERRAL_R5_EVENT_VERBS,
  TC_REFERRAL_R610_EVENT_VERBS: () => TC_REFERRAL_R610_EVENT_VERBS,
  TC_REFERRAL_R69_EVENT_VERBS: () => TC_REFERRAL_R69_EVENT_VERBS,
  TC_REFERRAL_REQUESTED_ITEMS: () => TC_REFERRAL_REQUESTED_ITEMS,
  TC_REFERRAL_REQUESTED_ITEM_LABELS: () => TC_REFERRAL_REQUESTED_ITEM_LABELS,
  TC_REFERRAL_SECURE_PAGE_CHANNEL: () => TC_REFERRAL_SECURE_PAGE_CHANNEL,
  TC_REFERRAL_SEND_EVENT_VERBS: () => TC_REFERRAL_SEND_EVENT_VERBS,
  TC_REFERRAL_SENT_METHODS: () => TC_REFERRAL_SENT_METHODS,
  TC_REFERRAL_SENT_METHOD_LABELS: () => TC_REFERRAL_SENT_METHOD_LABELS,
  TC_REFERRAL_SIGNOFF_MODES: () => TC_REFERRAL_SIGNOFF_MODES,
  TC_REFERRAL_SOURCE_KINDS_R2: () => TC_REFERRAL_SOURCE_KINDS_R2,
  TC_REFERRAL_STATUS_LABELS: () => TC_REFERRAL_STATUS_LABELS,
  TC_REFERRAL_URGENCY_LABELS: () => TC_REFERRAL_URGENCY_LABELS,
  TC_REFERRAL_VERBAL_VERBS: () => TC_REFERRAL_VERBAL_VERBS,
  TERMINAL_CASE_STATUSES: () => TERMINAL_CASE_STATUSES,
  TcCase: () => TcCase,
  TcCaseEvent: () => TcCaseEvent,
  TcCaseEventDetail: () => TcCaseEventDetail,
  TcCaseItem: () => TcCaseItem,
  TcCasePhase: () => TcCasePhase,
  TcCheckoutAppointmentAnchor: () => TcCheckoutAppointmentAnchor,
  TcCheckoutAppointmentLinkRequest: () => TcCheckoutAppointmentLinkRequest,
  TcCheckoutAppointmentsResponse: () => TcCheckoutAppointmentsResponse,
  TcCheckoutCaseTreatment: () => TcCheckoutCaseTreatment,
  TcCheckoutDismissRequest: () => TcCheckoutDismissRequest,
  TcCheckoutHandoff: () => TcCheckoutHandoff,
  TcCheckoutHygieneMarker: () => TcCheckoutHygieneMarker,
  TcCheckoutItemPriority: () => TcCheckoutItemPriority,
  TcCheckoutManualAddRequest: () => TcCheckoutManualAddRequest,
  TcCheckoutNextVisit: () => TcCheckoutNextVisit,
  TcCheckoutOutcome: () => TcCheckoutOutcome,
  TcCheckoutOutcomeRequest: () => TcCheckoutOutcomeRequest,
  TcCheckoutPanelItem: () => TcCheckoutPanelItem,
  TcCheckoutPipelineStatus: () => TcCheckoutPipelineStatus,
  TcCheckoutPrintDefaults: () => TcCheckoutPrintDefaults,
  TcCheckoutPrintRequest: () => TcCheckoutPrintRequest,
  TcCheckoutPriority: () => TcCheckoutPriority,
  TcCheckoutProcedure: () => TcCheckoutProcedure,
  TcCheckoutQuestion: () => TcCheckoutQuestion,
  TcCheckoutQuestionPost: () => TcCheckoutQuestionPost,
  TcCheckoutQuestionRole: () => TcCheckoutQuestionRole,
  TcCheckoutQuestionThread: () => TcCheckoutQuestionThread,
  TcCheckoutQuestionThreadResponse: () => TcCheckoutQuestionThreadResponse,
  TcCheckoutRecord: () => TcCheckoutRecord,
  TcCheckoutRecordStatus: () => TcCheckoutRecordStatus,
  TcCheckoutReopened: () => TcCheckoutReopened,
  TcCheckoutRouteRequest: () => TcCheckoutRouteRequest,
  TcCheckoutRouteResponse: () => TcCheckoutRouteResponse,
  TcCheckoutScheduleCheck: () => TcCheckoutScheduleCheck,
  TcCheckoutScheduleCheckStatus: () => TcCheckoutScheduleCheckStatus,
  TcCheckoutSnapshot: () => TcCheckoutSnapshot,
  TcCheckoutSource: () => TcCheckoutSource,
  TcCheckoutStatus: () => TcCheckoutStatus,
  TcCheckoutSubmit: () => TcCheckoutSubmit,
  TcCheckoutSubmitResponse: () => TcCheckoutSubmitResponse,
  TcCheckoutSummary: () => TcCheckoutSummary,
  TcCheckoutUpcomingAppointment: () => TcCheckoutUpcomingAppointment,
  TcCheckoutWorkup: () => TcCheckoutWorkup,
  TcCheckoutWorkupMark: () => TcCheckoutWorkupMark,
  TcCheckoutWorkupRequest: () => TcCheckoutWorkupRequest,
  TcCollectAtCheckout: () => TcCollectAtCheckout,
  TcCommunication: () => TcCommunication,
  TcConsult: () => TcConsult,
  TcConsultBlock: () => TcConsultBlock,
  TcConsultContentLibrary: () => TcConsultContentLibrary,
  TcConsultDocument: () => TcConsultDocument,
  TcConsultFinancingChoice: () => TcConsultFinancingChoice,
  TcConsultFinding: () => TcConsultFinding,
  TcConsultSaveRequest: () => TcConsultSaveRequest,
  TcContactConsent: () => TcContactConsent,
  TcEmailIdentityField: () => TcEmailIdentityField,
  TcEmailIdentityFieldState: () => TcEmailIdentityFieldState,
  TcEmailIdentityRequest: () => TcEmailIdentityRequest,
  TcEmailIdentityResponse: () => TcEmailIdentityResponse,
  TcEmailIdentitySource: () => TcEmailIdentitySource,
  TcEmailIdentityStoredField: () => TcEmailIdentityStoredField,
  TcEmailTemplate: () => TcEmailTemplate,
  TcFollowup: () => TcFollowup,
  TcGalleryCase: () => TcGalleryCase,
  TcHygieneIntake: () => TcHygieneIntake,
  TcHygieneMessageCountMap: () => TcHygieneMessageCountMap,
  TcHygieneMessageCounts: () => TcHygieneMessageCounts,
  TcHygieneMessagesAckRequest: () => TcHygieneMessagesAckRequest,
  TcHygieneMessagesAckResponse: () => TcHygieneMessagesAckResponse,
  TcHygieneMessagesResponse: () => TcHygieneMessagesResponse,
  TcIntakeKind: () => TcIntakeKind,
  TcIntakeSourceKey: () => TcIntakeSourceKey,
  TcLegacyUserMapEntry: () => TcLegacyUserMapEntry,
  TcMessage: () => TcMessage,
  TcNotificationEvent: () => TcNotificationEvent,
  TcNotificationLevel: () => TcNotificationLevel,
  TcNotificationMineRequest: () => TcNotificationMineRequest,
  TcNotificationOfficeRequest: () => TcNotificationOfficeRequest,
  TcNotificationPrefRow: () => TcNotificationPrefRow,
  TcNotificationPrefsResponse: () => TcNotificationPrefsResponse,
  TcNotificationSource: () => TcNotificationSource,
  TcNurtureEnrollment: () => TcNurtureEnrollment,
  TcObjection: () => TcObjection,
  TcPlanAcceptConsentApproveRequest: () => TcPlanAcceptConsentApproveRequest,
  TcPlanAcceptConsentSaveRequest: () => TcPlanAcceptConsentSaveRequest,
  TcPlanAcceptConsentState: () => TcPlanAcceptConsentState,
  TcPlanAcceptForm: () => TcPlanAcceptForm,
  TcPlanActivity: () => TcPlanActivity,
  TcPlanChartItem: () => TcPlanChartItem,
  TcPlanPageAcceptanceSummary: () => TcPlanPageAcceptanceSummary,
  TcPlanPageContent: () => TcPlanPageContent,
  TcPlanPagePreviewRequest: () => TcPlanPagePreviewRequest,
  TcPlanPageSendRequest: () => TcPlanPageSendRequest,
  TcPlanPageStatus: () => TcPlanPageStatus,
  TcPlanPageSummary: () => TcPlanPageSummary,
  TcPlanPageVersion: () => TcPlanPageVersion,
  TcPreauthCase: () => TcPreauthCase,
  TcPreauthStartCaseRequest: () => TcPreauthStartCaseRequest,
  TcProviderEntry: () => TcProviderEntry,
  TcProviderImportRequest: () => TcProviderImportRequest,
  TcProviderImportResponse: () => TcProviderImportResponse,
  TcProviderInput: () => TcProviderInput,
  TcProviderListResponse: () => TcProviderListResponse,
  TcReferral: () => TcReferral,
  TcReferralAttachment: () => TcReferralAttachment,
  TcReferralAttachmentSource: () => TcReferralAttachmentSource,
  TcReferralChartMilestone: () => TcReferralChartMilestone,
  TcReferralChartNoteAvailability: () => TcReferralChartNoteAvailability,
  TcReferralChartNoteRecord: () => TcReferralChartNoteRecord,
  TcReferralChartNoteRequest: () => TcReferralChartNoteRequest,
  TcReferralCorrespondenceChannel: () => TcReferralCorrespondenceChannel,
  TcReferralCorrespondenceDirection: () => TcReferralCorrespondenceDirection,
  TcReferralCorrespondenceKind: () => TcReferralCorrespondenceKind,
  TcReferralCorrespondenceParty: () => TcReferralCorrespondenceParty,
  TcReferralCorrespondenceRequest: () => TcReferralCorrespondenceRequest,
  TcReferralCorrespondenceStaffChannel: () => TcReferralCorrespondenceStaffChannel,
  TcReferralCreateRequest: () => TcReferralCreateRequest,
  TcReferralDeclineRequest: () => TcReferralDeclineRequest,
  TcReferralDeleteResponse: () => TcReferralDeleteResponse,
  TcReferralDirectoryEntry: () => TcReferralDirectoryEntry,
  TcReferralDirectoryForm: () => TcReferralDirectoryForm,
  TcReferralDirectoryFormResponse: () => TcReferralDirectoryFormResponse,
  TcReferralDirectoryFormType: () => TcReferralDirectoryFormType,
  TcReferralDirectoryInput: () => TcReferralDirectoryInput,
  TcReferralDoctorEdit: () => TcReferralDoctorEdit,
  TcReferralEmailMissing: () => TcReferralEmailMissing,
  TcReferralEmailUnavailable: () => TcReferralEmailUnavailable,
  TcReferralEvent: () => TcReferralEvent,
  TcReferralEventVerb: () => TcReferralEventVerb,
  TcReferralFieldsEdit: () => TcReferralFieldsEdit,
  TcReferralFindingsReceived: () => TcReferralFindingsReceived,
  TcReferralHubQuery: () => TcReferralHubQuery,
  TcReferralInput: () => TcReferralInput,
  TcReferralLastCorrespondence: () => TcReferralLastCorrespondence,
  TcReferralMarkRequest: () => TcReferralMarkRequest,
  TcReferralMarkSentRequest: () => TcReferralMarkSentRequest,
  TcReferralMoveRequest: () => TcReferralMoveRequest,
  TcReferralPatientEmailOutcome: () => TcReferralPatientEmailOutcome,
  TcReferralPatientEmailRecord: () => TcReferralPatientEmailRecord,
  TcReferralPolicy: () => TcReferralPolicy,
  TcReferralReceived: () => TcReferralReceived,
  TcReferralReopenRequest: () => TcReferralReopenRequest,
  TcReferralRequestedItem: () => TcReferralRequestedItem,
  TcReferralRequestedItems: () => TcReferralRequestedItems,
  TcReferralReturnRequest: () => TcReferralReturnRequest,
  TcReferralSendOutcome: () => TcReferralSendOutcome,
  TcReferralSendRequest: () => TcReferralSendRequest,
  TcReferralSendVerb: () => TcReferralSendVerb,
  TcReferralSentMethod: () => TcReferralSentMethod,
  TcReferralSettingsRequest: () => TcReferralSettingsRequest,
  TcReferralSettingsResponse: () => TcReferralSettingsResponse,
  TcReferralSignoffMode: () => TcReferralSignoffMode,
  TcReferralSignoffModePolicy: () => TcReferralSignoffModePolicy,
  TcReferralSignoffSummary: () => TcReferralSignoffSummary,
  TcReferralSourceKind: () => TcReferralSourceKind,
  TcReferralStatus: () => TcReferralStatus,
  TcReferralTeeth: () => TcReferralTeeth,
  TcReferralUrgency: () => TcReferralUrgency,
  TcReferralVerb: () => TcReferralVerb,
  TcReferralVerbalApproveRequest: () => TcReferralVerbalApproveRequest,
  TcReferralVerbalDeclineRequest: () => TcReferralVerbalDeclineRequest,
  TcReferralVerbalReturnRequest: () => TcReferralVerbalReturnRequest,
  TcReferralViewed: () => TcReferralViewed,
  TcReferralWaitingResponse: () => TcReferralWaitingResponse,
  TcReferralsStatus: () => TcReferralsStatus,
  TcSmileSimulation: () => TcSmileSimulation,
  TextBlock: () => TextBlock,
  UPPER_PRIMARY: () => UPPER_PRIMARY,
  Urgency: () => Urgency,
  Uuid: () => Uuid,
  VoiceHandoffDetail: () => VoiceHandoffDetail,
  ZodError: () => import_zod24.ZodError,
  addBusinessDays: () => addBusinessDays,
  allPresetViolations: () => allPresetViolations,
  amortizeMonthlyCents: () => amortizeMonthlyCents,
  appointmentWhenLabel: () => appointmentWhenLabel,
  assertPresetsWithinCaps: () => assertPresetsWithinCaps,
  attachmentProblem: () => attachmentProblem,
  buildPlanPageContent: () => buildPlanPageContent,
  caseFromRows: () => caseFromRows,
  casePatientPortionCents: () => casePatientPortionCents,
  caseToRows: () => caseToRows,
  cashDiscountCents: () => cashDiscountCents,
  checkoutCollectKey: () => checkoutCollectKey,
  checkoutHasHygieneData: () => checkoutHasHygieneData,
  checkoutItemKey: () => checkoutItemKey,
  checkoutPhaseName: () => checkoutPhaseName,
  checkoutPhaseNames: () => checkoutPhaseNames,
  checkoutPresentKey: () => checkoutPresentKey,
  checkoutPriorityOf: () => checkoutPriorityOf,
  checkoutWorkupProgress: () => checkoutWorkupProgress,
  checkoutWorkupProgressLabel: () => checkoutWorkupProgressLabel,
  communicationToRow: () => communicationToRow,
  composePrintDocument: () => composePrintDocument,
  consultBlockContentHash: () => consultBlockContentHash,
  consultBlockDisplayTitle: () => consultBlockDisplayTitle,
  consultBlockFits: () => consultBlockFits,
  consultBlockTitle: () => consultBlockTitle,
  consultBlocksNeedingApproval: () => consultBlocksNeedingApproval,
  consultEditableFromStored: () => consultEditableFromStored,
  contrastOnWhite: () => contrastOnWhite,
  defaultConsultDocument: () => defaultConsultDocument,
  defaultNextTouchDate: () => defaultNextTouchDate,
  defaultPrintTemplate: () => defaultPrintTemplate,
  effectiveConsultLibrary: () => effectiveConsultLibrary,
  effectivePrintStyling: () => effectivePrintStyling,
  emailBodyText: () => emailBodyText,
  emptyCheckoutSnapshot: () => emptyCheckoutSnapshot,
  emptyCheckoutWorkup: () => emptyCheckoutWorkup,
  escapeHtml: () => escapeHtml,
  fillBlockTokens: () => fillBlockTokens,
  fillMergeTokens: () => fillMergeTokens,
  fillNurtureCopy: () => fillNurtureCopy,
  fillPlaceholders: () => fillPlaceholders,
  fillReferralTemplate: () => fillReferralTemplate,
  financingOptionsCents: () => financingOptionsCents,
  galleryToRow: () => galleryToRow,
  holdingLast: () => holdingLast,
  htmlToPlainText: () => htmlToPlainText,
  hygieneMessagePill: () => hygieneMessagePill,
  hygieneMessagePillLabel: () => hygieneMessagePillLabel,
  intensityFor: () => intensityFor,
  isConsultSectionBuilt: () => isConsultSectionBuilt,
  isContactAttemptDetail: () => isContactAttemptDetail,
  isDefaultStyling: () => isDefaultStyling,
  isHttpsLink: () => isHttpsLink,
  isLibrarySequenceTrack: () => isLibrarySequenceTrack,
  isNotesRevisionDetail: () => isNotesRevisionDetail,
  isOneSentence: () => isOneSentence,
  isOpenCaseStatus: () => isOpenCaseStatus,
  isPrimaryTooth: () => isPrimaryTooth,
  isPrintTemplateType: () => isPrintTemplateType,
  isReferralTemplateKind: () => isReferralTemplateKind,
  isVoiceHandoffDetail: () => isVoiceHandoffDetail,
  itemPatientText: () => itemPatientText,
  keepAskedFor: () => keepAskedFor,
  layoutPrintDocument: () => layoutPrintDocument,
  libraryTemplateId: () => libraryTemplateId,
  nextTouchByCase: () => nextTouchByCase,
  nextTouchState: () => nextTouchState,
  nurtureEmailTextProblem: () => nurtureEmailTextProblem,
  nurtureSchedule: () => nurtureSchedule,
  nurtureTemplateId: () => nurtureTemplateId,
  nurtureTokensIn: () => nurtureTokensIn,
  nurtureTouch: () => nurtureTouch,
  nurtureTrack: () => nurtureTrack,
  odToothText: () => odToothText,
  openQuestionCount: () => openQuestionCount,
  orderConsultBlockKeys: () => orderConsultBlockKeys,
  orderRequestedItems: () => orderRequestedItems,
  ownerInitials: () => ownerInitials,
  paragraphsOf: () => paragraphsOf,
  parseLibraryTemplateId: () => parseLibraryTemplateId,
  pickNextTouch: () => pickNextTouch,
  pickPresentationOptions: () => pickPresentationOptions,
  plainTextProblem: () => plainTextProblem,
  planAcceptConsentHash: () => planAcceptConsentHash,
  planAcceptConsentIsDraft: () => planAcceptConsentIsDraft,
  planAcceptConsentProblem: () => planAcceptConsentProblem,
  planAcceptDeviceLabel: () => planAcceptDeviceLabel,
  planAcceptRefusalSlug: () => planAcceptRefusalSlug,
  planAcceptTimesInOrder: () => planAcceptTimesInOrder,
  planAcceptTimesText: () => planAcceptTimesText,
  planChartNoteText: () => planChartNoteText,
  planPageContentHash: () => planPageContentHash,
  planPageDate: () => planPageDate,
  planPageEscape: () => planPageEscape,
  planPageExpiresAt: () => planPageExpiresAt,
  planPageMoney: () => planPageMoney,
  planPageMonthly: () => planPageMonthly,
  planPageRecipientEdited: () => planPageRecipientEdited,
  planPageRefusalSlug: () => planPageRefusalSlug,
  planPageShell: () => planPageShell,
  planPageStateOf: () => planPageStateOf,
  preauthToRow: () => preauthToRow,
  presetViolations: () => presetViolations,
  primaryToNumber: () => primaryToNumber,
  printDateLabel: () => printDateLabel,
  printNameParts: () => printNameParts,
  printTimeLabel: () => printTimeLabel,
  printableAscii: () => printableAscii,
  providerDisplayName: () => providerDisplayName,
  readBlock: () => readBlock,
  readBlocks: () => readBlocks,
  referralCanLogCorrespondence: () => referralCanLogCorrespondence,
  referralCanReceiveFindings: () => referralCanReceiveFindings,
  referralChartMilestones: () => referralChartMilestones,
  referralChartNoteDraft: () => referralChartNoteDraft,
  referralChartNoteOdSafe: () => referralChartNoteOdSafe,
  referralChipFor: () => referralChipFor,
  referralChipTop: () => referralChipTop,
  referralCorrespondenceLabel: () => referralCorrespondenceLabel,
  referralDateLabel: () => referralDateLabel,
  referralDeleteBlocker: () => referralDeleteBlocker,
  referralEditSummary: () => referralEditSummary,
  referralFindings: () => referralFindings,
  referralFindingsBadge: () => referralFindingsBadge,
  referralHubGroup: () => referralHubGroup,
  referralIsFindingsEvent: () => referralIsFindingsEvent,
  referralLastContactLine: () => referralLastContactLine,
  referralLastCorrespondence: () => referralLastCorrespondence,
  referralLastReturn: () => referralLastReturn,
  referralLastSendProblem: () => referralLastSendProblem,
  referralMarkSentNote: () => referralMarkSentNote,
  referralNextStatus: () => referralNextStatus,
  referralQuiet: () => referralQuiet,
  referralResponseBadges: () => referralResponseBadges,
  referralResponses: () => referralResponses,
  referralReturnedLine: () => referralReturnedLine,
  referralSendBlocker: () => referralSendBlocker,
  referralStatusAge: () => referralStatusAge,
  referralViewed: () => referralViewed,
  referralViewedBadge: () => referralViewedBadge,
  referralViewedDate: () => referralViewedDate,
  relativeLuminance: () => relativeLuminance,
  renderEmail: () => renderEmail,
  renderPlanAcceptRecordDocument: () => renderPlanAcceptRecordDocument,
  renderPlanAcceptSection: () => renderPlanAcceptSection,
  renderPlanPageDocument: () => renderPlanPageDocument,
  resolveNotificationLevel: () => resolveNotificationLevel,
  safeUrl: () => safeUrl,
  samplePrintValues: () => samplePrintValues,
  scheduleCapViolations: () => scheduleCapViolations,
  sha256Hex: () => sha256Hex,
  shippedConsultBlock: () => shippedConsultBlock,
  signoffModeRequiresSignoff: () => signoffModeRequiresSignoff,
  simulationToRow: () => simulationToRow,
  specialistAttachments: () => specialistAttachments,
  staffAttachments: () => staffAttachments,
  teethText: () => teethText,
  templateBody: () => templateBody,
  templateFill: () => templateFill,
  templateToRow: () => templateToRow,
  textWidth: () => textWidth,
  toothLabel: () => toothLabel,
  toothText: () => toothText,
  uncheckedAskedFor: () => uncheckedAskedFor,
  uncheckedConfirmText: () => uncheckedConfirmText,
  unpricedCheckoutPhases: () => unpricedCheckoutPhases,
  userMapEntryToRow: () => userMapEntryToRow,
  validateEmailLibraryAnswers: () => validateEmailLibraryAnswers,
  validatePrintStyling: () => validatePrintStyling,
  validatePrintTemplate: () => validatePrintTemplate,
  validateReferralTemplate: () => validateReferralTemplate,
  verbalDoctorLabel: () => verbalDoctorLabel,
  videoUrlProblem: () => videoUrlProblem,
  wrapToChars: () => wrapToChars,
  wrapToWidth: () => wrapToWidth,
  z: () => import_zod24.z
});
module.exports = __toCommonJS(contract_entry_exports);

// shared/tc/contract.ts
var import_zod6 = __toESM(require_zod(), 1);

// shared/officeKey.ts
var import_zod = __toESM(require_zod(), 1);
var OFFICE_KEY_PATTERN = /^[a-z][a-z0-9_-]{1,31}$/;
var RESERVED_OFFICE_KEYS = Object.freeze(["unknown", "all"]);
var OfficeKeySchema = import_zod.z.string().regex(OFFICE_KEY_PATTERN).refine((v) => !RESERVED_OFFICE_KEYS.includes(v), { message: "not an office key" }).brand();

// shared/tc/emailBlocks.ts
var import_zod2 = __toESM(require_zod(), 1);
var BlockId = import_zod2.z.string().min(1).max(40);
var HexColor = import_zod2.z.string().regex(/^#[0-9a-fA-F]{6}$/, "Must be #rrggbb");
var Align = import_zod2.z.enum(["left", "center", "right"]);
var HeaderBlock = import_zod2.z.object({
  id: BlockId,
  type: import_zod2.z.literal("header"),
  logoUrl: import_zod2.z.string().url().nullable(),
  logoWidth: import_zod2.z.number().min(40).max(320).default(140),
  headline: import_zod2.z.string().max(120).default(""),
  subhead: import_zod2.z.string().max(160).default(""),
  bgColor: HexColor.default("#ffffff"),
  textColor: HexColor.default("#0f172a"),
  align: Align.default("center")
});
var TextBlock = import_zod2.z.object({
  id: BlockId,
  type: import_zod2.z.literal("text"),
  html: import_zod2.z.string().max(2e4).default("<p></p>"),
  // sanitized upstream
  bgColor: HexColor.default("#ffffff"),
  textColor: HexColor.default("#0f172a"),
  fontSize: import_zod2.z.number().min(10).max(28).default(15)
});
var ImageBlock = import_zod2.z.object({
  id: BlockId,
  type: import_zod2.z.literal("image"),
  src: import_zod2.z.string().url(),
  alt: import_zod2.z.string().max(200).default(""),
  width: import_zod2.z.number().min(80).max(600).default(560),
  align: Align.default("center"),
  href: import_zod2.z.string().url().nullable().default(null),
  bgColor: HexColor.default("#ffffff")
});
var ButtonBlock = import_zod2.z.object({
  id: BlockId,
  type: import_zod2.z.literal("button"),
  label: import_zod2.z.string().min(1).max(60).default("Learn more"),
  href: import_zod2.z.string().url(),
  bgColor: HexColor.default("#0ea5b8"),
  textColor: HexColor.default("#ffffff"),
  align: Align.default("center"),
  fullWidth: import_zod2.z.boolean().default(false)
});
var HighlightBlock = import_zod2.z.object({
  id: BlockId,
  type: import_zod2.z.literal("highlight"),
  title: import_zod2.z.string().max(80).default("Your treatment plan"),
  treatment: import_zod2.z.string().max(240).default("{{case.treatmentSummary}}"),
  totalFee: import_zod2.z.string().max(40).default("{{case.totalFee}}"),
  patientOwes: import_zod2.z.string().max(40).default("{{case.patientPortion}}"),
  monthly: import_zod2.z.string().max(40).default("{{case.monthlyPayment}}"),
  showFinancing: import_zod2.z.boolean().default(true),
  accentColor: HexColor.default("#0ea5b8")
});
var SignatureBlock = import_zod2.z.object({
  id: BlockId,
  type: import_zod2.z.literal("signature"),
  source: import_zod2.z.enum(["practice", "doctor", "tc", "custom"]).default("doctor"),
  customText: import_zod2.z.string().max(400).default(""),
  showPhone: import_zod2.z.boolean().default(true),
  showEmail: import_zod2.z.boolean().default(true)
});
var DividerBlock = import_zod2.z.object({
  id: BlockId,
  type: import_zod2.z.literal("divider"),
  color: HexColor.default("#e2e8f0"),
  thickness: import_zod2.z.number().min(1).max(8).default(1),
  spacing: import_zod2.z.number().min(0).max(48).default(16)
});
var FooterBlock = import_zod2.z.object({
  id: BlockId,
  type: import_zod2.z.literal("footer"),
  showAddress: import_zod2.z.boolean().default(true),
  showPhone: import_zod2.z.boolean().default(true),
  fineText: import_zod2.z.string().max(400).default("You are receiving this email because you are a patient of {{practice.name}}."),
  bgColor: HexColor.default("#f8fafc"),
  textColor: HexColor.default("#64748b")
});
var EmailBlock = import_zod2.z.discriminatedUnion("type", [
  HeaderBlock,
  TextBlock,
  ImageBlock,
  ButtonBlock,
  HighlightBlock,
  SignatureBlock,
  DividerBlock,
  FooterBlock
]);
var EmailBlocks = import_zod2.z.array(EmailBlock).min(1).max(40);

// shared/hyg/orthoScreening.ts
var import_zod3 = __toESM(require_zod(), 1);
function enumOf(options) {
  const ids = options.map((o) => o.id);
  return import_zod3.z.enum(ids);
}
var ORTHO_INTEREST_OPTIONS = [
  { id: "yes", label: "Yes" },
  { id: "maybe", label: "Maybe" },
  { id: "not_now", label: "Not now" }
];
var ORTHO_DECIDER_OPTIONS = [
  { id: "patient", label: "Patient decides" },
  { id: "parent", label: "Parent decides" }
];
var ORTHO_CONCERN_OPTIONS = [
  { id: "crowding", label: "Crowding" },
  { id: "spacing", label: "Spacing" },
  { id: "overbite", label: "Overbite" },
  { id: "underbite", label: "Underbite" },
  { id: "crossbite", label: "Crossbite" },
  { id: "open_bite", label: "Open bite" },
  { id: "protrusion", label: "Protrusion" },
  { id: "midline_off", label: "Midline off" },
  { id: "bite_jaw", label: "Bite / jaw" },
  { id: "snoring_airway", label: "Snoring / airway" }
];
var ORTHO_ARCH_OPTIONS = [
  { id: "upper", label: "Upper" },
  { id: "lower", label: "Lower" },
  { id: "comprehensive", label: "Comprehensive (both)" }
];
var ORTHO_MODALITY_OPTIONS = [
  { id: "aligners", label: "Clear aligners" },
  { id: "braces", label: "Traditional braces" },
  { id: "doctor_decides", label: "Doctor to decide" }
];
var ORTHO_MONTH_OPTIONS = [6, 9, 12, 15, 18, 21, 24, 30, 36];
var ORTHO_PHASE_OPTIONS = [
  { id: "phase_1", label: "Phase 1" },
  { id: "phase_2", label: "Phase 2" }
];
var ORTHO_UPPER_APPLIANCE_OPTIONS = [
  { id: "expansion_rpe", label: "Expansion / RPE" },
  { id: "niti_rpe", label: "NiTi RPE" },
  { id: "mda", label: "MDA" },
  { id: "rmd", label: "RMD" },
  { id: "nance", label: "Nance" },
  { id: "reverse_pull_hg", label: "Reverse-pull HG" }
];
var ORTHO_LOWER_APPLIANCE_OPTIONS = [
  { id: "expansion", label: "Expansion" },
  { id: "lip_bumper", label: "Lip bumper" },
  { id: "lingual_3d", label: "3D lingual" },
  { id: "fla", label: "FLA" },
  { id: "rmd", label: "RMD" },
  { id: "mda", label: "MDA" }
];
var ORTHO_MYO_OPTIONS = [
  { id: "not_needed", label: "Not needed" },
  { id: "before", label: "Before" },
  { id: "during", label: "During" },
  { id: "after", label: "After" }
];
var ORTHO_MYO_REASON_OPTIONS = [
  { id: "tongue_thrust", label: "Tongue thrust" },
  { id: "mouth_breathing", label: "Mouth breathing" },
  { id: "low_tongue", label: "Low tongue" },
  { id: "asymmetry", label: "Asymmetry" },
  { id: "airway", label: "Airway" }
];
var ORTHO_AFTER_OPTIONS = [
  { id: "none", label: "None" },
  { id: "peg_laterals", label: "Peg laterals" },
  { id: "anterior_bonding", label: "Anterior bonding" },
  { id: "implants", label: "Implants" },
  { id: "pontic_maryland", label: "Pontic / Maryland" },
  { id: "smile_makeover", label: "Smile makeover" },
  { id: "fmr", label: "FMR" }
];
var ORTHO_RECORD_OPTIONS = [
  { id: "photos", label: "Photos" },
  { id: "pano", label: "Pano" },
  { id: "scan", label: "Scan" },
  { id: "ceph", label: "Ceph" }
];
var ORTHO_BENEFIT_OPTIONS = [
  { id: "has_benefit", label: "Has ortho benefit" },
  { id: "no_benefit", label: "No ortho benefit" },
  { id: "not_sure", label: "Not sure, TC will verify" }
];
var ORTHO_CONSULT_OPTIONS = [
  { id: "in_office", label: "In-office consult" },
  { id: "phone", label: "Phone consult" },
  { id: "tc_to_call", label: "TC to call" }
];
var ORTHO_AFTER_TEETH_MAX = 40;
var ORTHO_NOTE_MAX = 280;
var AFTER_TEETH_PATTERN = /^[0-9A-Ta-t#,\s-]*$/;
var OrthoInterestSchema = enumOf(ORTHO_INTEREST_OPTIONS);
var OrthoDeciderSchema = enumOf(ORTHO_DECIDER_OPTIONS);
var OrthoConcernSchema = enumOf(ORTHO_CONCERN_OPTIONS);
var OrthoArchSchema = enumOf(ORTHO_ARCH_OPTIONS);
var OrthoModalitySchema = enumOf(ORTHO_MODALITY_OPTIONS);
var OrthoPhaseSchema = enumOf(ORTHO_PHASE_OPTIONS);
var OrthoUpperApplianceSchema = enumOf(ORTHO_UPPER_APPLIANCE_OPTIONS);
var OrthoLowerApplianceSchema = enumOf(ORTHO_LOWER_APPLIANCE_OPTIONS);
var OrthoMyoSchema = enumOf(ORTHO_MYO_OPTIONS);
var OrthoMyoReasonSchema = enumOf(ORTHO_MYO_REASON_OPTIONS);
var OrthoAfterSchema = enumOf(ORTHO_AFTER_OPTIONS);
var OrthoRecordSchema = enumOf(ORTHO_RECORD_OPTIONS);
var OrthoBenefitSchema = enumOf(ORTHO_BENEFIT_OPTIONS);
var OrthoConsultSchema = enumOf(ORTHO_CONSULT_OPTIONS);
var OrthoMonthSchema = import_zod3.z.number().int().refine((n) => ORTHO_MONTH_OPTIONS.includes(n), {
  message: `Estimated months must be one of ${ORTHO_MONTH_OPTIONS.join(", ")}`
});
function picks(item, max) {
  return import_zod3.z.array(item).max(max).refine((values) => new Set(values).size === values.length, {
    message: "An option was picked twice"
  }).default([]);
}
var OrthoScreeningSchema = import_zod3.z.object({
  interest: OrthoInterestSchema.nullable().default(null),
  decider: OrthoDeciderSchema.nullable().default(null),
  concerns: picks(OrthoConcernSchema, ORTHO_CONCERN_OPTIONS.length),
  arches: OrthoArchSchema.nullable().default(null),
  modality: OrthoModalitySchema.nullable().default(null),
  months: picks(OrthoMonthSchema, ORTHO_MONTH_OPTIONS.length),
  phase: OrthoPhaseSchema.nullable().default(null),
  upperAppliances: picks(OrthoUpperApplianceSchema, ORTHO_UPPER_APPLIANCE_OPTIONS.length),
  lowerAppliances: picks(OrthoLowerApplianceSchema, ORTHO_LOWER_APPLIANCE_OPTIONS.length),
  myo: OrthoMyoSchema.nullable().default(null),
  myoReasons: picks(OrthoMyoReasonSchema, ORTHO_MYO_REASON_OPTIONS.length),
  afterOrtho: picks(OrthoAfterSchema, ORTHO_AFTER_OPTIONS.length).refine(
    (values) => !values.includes("none") || values.length === 1,
    { message: '"None" cannot be picked with other work after ortho' }
  ),
  afterOrthoTeeth: import_zod3.z.string().max(ORTHO_AFTER_TEETH_MAX).regex(AFTER_TEETH_PATTERN, "Which teeth takes universal tooth numbers only").default(""),
  recordsToday: picks(OrthoRecordSchema, ORTHO_RECORD_OPTIONS.length),
  orthoBenefit: OrthoBenefitSchema.nullable().default(null),
  consult: OrthoConsultSchema.nullable().default(null),
  /** Optional. A local calendar date, never an instant. */
  bookedFor: import_zod3.z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Booked for must be YYYY-MM-DD").nullable().default(null),
  noteForTc: import_zod3.z.string().max(ORTHO_NOTE_MAX).default("")
}).strict();
var AFTER_ORDER = ORTHO_AFTER_OPTIONS.map((o) => o.id);

// shared/hyg/existingTx.ts
var import_zod4 = __toESM(require_zod(), 1);
var EXISTING_TX_CLINICAL = [
  "no_change",
  "worse_urgent",
  "re_evaluate",
  "no_longer_needed"
];
var ExistingTxClinicalSchema = import_zod4.z.enum(EXISTING_TX_CLINICAL);
var EXISTING_TX_PATIENT = [
  "not_discussed",
  "ready_to_schedule",
  "wants_to_wait",
  "see_plan_again",
  "cost_questions",
  "declined"
];
var ExistingTxPatientSchema = import_zod4.z.enum(EXISTING_TX_PATIENT);
var EXISTING_TX_WAIT = ["1_month", "3_months", "6_months", "next_recall"];
var ExistingTxWaitSchema = import_zod4.z.enum(EXISTING_TX_WAIT);
var EXISTING_TX_NOTE_MAX = 500;
var DISPOSITION_FIELDS = {
  clinical: ExistingTxClinicalSchema.nullable(),
  patient: ExistingTxPatientSchema,
  waitTimeframe: ExistingTxWaitSchema.nullable(),
  note: import_zod4.z.string().max(EXISTING_TX_NOTE_MAX).nullable()
};
function waitOnlyWhenWaiting(value, ctx) {
  if (value.waitTimeframe !== null && value.patient !== "wants_to_wait") {
    ctx.addIssue({
      code: import_zod4.z.ZodIssueCode.custom,
      path: ["waitTimeframe"],
      message: "A wait timeframe goes only with \u201CWants to wait\u201D"
    });
  }
}
var ExistingTxDispositionInputSchema = import_zod4.z.object(DISPOSITION_FIELDS).strict().superRefine(waitOnlyWhenWaiting);
var EXISTING_TX_BATCH_MAX = 200;
var ExistingTxBatchEntrySchema = import_zod4.z.object({ procNum: import_zod4.z.number().int().positive(), ...DISPOSITION_FIELDS }).strict().superRefine(waitOnlyWhenWaiting);
var ExistingTxBatchRequestSchema = import_zod4.z.object({ items: import_zod4.z.array(ExistingTxBatchEntrySchema).min(1).max(EXISTING_TX_BATCH_MAX) }).strict().superRefine((value, ctx) => {
  const seen = /* @__PURE__ */ new Set();
  value.items.forEach((item, i) => {
    if (seen.has(item.procNum)) {
      ctx.addIssue({
        code: import_zod4.z.ZodIssueCode.custom,
        path: ["items", i, "procNum"],
        message: "Each procedure may be answered once per request"
      });
    }
    seen.add(item.procNum);
  });
});
var ExistingTxDispositionSchema = import_zod4.z.object({
  clinical: ExistingTxClinicalSchema.nullable(),
  patient: ExistingTxPatientSchema,
  waitTimeframe: ExistingTxWaitSchema.nullable(),
  note: import_zod4.z.string().nullable(),
  updatedBy: import_zod4.z.string(),
  updatedAt: import_zod4.z.string()
});
var ExistingTxLastDiscussedSchema = import_zod4.z.object({
  visitDate: import_zod4.z.string(),
  patient: ExistingTxPatientSchema,
  waitTimeframe: ExistingTxWaitSchema.nullable(),
  clinical: ExistingTxClinicalSchema.nullable()
});
var ExistingTxItemSchema = import_zod4.z.object({
  procNum: import_zod4.z.number().int().positive(),
  code: import_zod4.z.string(),
  description: import_zod4.z.string(),
  /** '' when Open Dental has no tooth on the procedure. */
  tooth: import_zod4.z.string(),
  surface: import_zod4.z.string(),
  /** 'YYYY-MM-DD', or null when Open Dental carries its null date. */
  dateTp: import_zod4.z.string().nullable(),
  /** Open Dental's own priority name, or null when it has none. */
  priorityName: import_zod4.z.string().nullable(),
  /** `isWatchPriority(priorityName)`, computed once on the server. */
  watch: import_zod4.z.boolean(),
  /** On an appointment Open Dental reports as Scheduled. */
  scheduled: import_zod4.z.boolean(),
  /** Null until somebody taps something for this visit. */
  disposition: ExistingTxDispositionSchema.nullable(),
  lastDiscussed: ExistingTxLastDiscussedSchema.nullable()
});
var ExistingTxResponseSchema = import_zod4.z.object({
  success: import_zod4.z.literal(true),
  office: OfficeKeySchema,
  aptNum: import_zod4.z.number().int().positive(),
  /** The visit's note or slip has been sent: the answers are locked. */
  frozen: import_zod4.z.boolean(),
  /** When the server's Open Dental read was taken (it may be cached). */
  readAt: import_zod4.z.string(),
  items: import_zod4.z.array(ExistingTxItemSchema)
});
var ExistingTxSaveResponseSchema = import_zod4.z.object({
  success: import_zod4.z.literal(true),
  office: OfficeKeySchema,
  aptNum: import_zod4.z.number().int().positive(),
  procNum: import_zod4.z.number().int().positive(),
  disposition: ExistingTxDispositionSchema
});
var EXISTING_TX_HANDOFF_MAX = 200;
var ExistingTxHandoffItemSchema = import_zod4.z.object({
  procNum: import_zod4.z.number().int().positive(),
  code: import_zod4.z.string().max(40),
  description: import_zod4.z.string().max(300),
  tooth: import_zod4.z.string().max(40),
  surface: import_zod4.z.string().max(20),
  dateTp: import_zod4.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  priorityName: import_zod4.z.string().max(100).nullable(),
  scheduled: import_zod4.z.boolean(),
  clinical: ExistingTxClinicalSchema.nullable(),
  patient: ExistingTxPatientSchema,
  waitTimeframe: ExistingTxWaitSchema.nullable(),
  note: import_zod4.z.string().max(EXISTING_TX_NOTE_MAX).nullable()
}).strict();

// shared/tc/consultContent.ts
var import_zod5 = __toESM(require_zod(), 1);
var CONSULT_CASE_TYPES = [
  "implant",
  "clear_aligners",
  "crown_bridge",
  "perio",
  "sleep_appliance",
  "general_restorative",
  "smile_makeover"
];
var ConsultCaseType = import_zod5.z.enum(CONSULT_CASE_TYPES);
var CONSULT_CASE_TYPE_LABELS = {
  implant: "Implant",
  clear_aligners: "Clear aligners",
  crown_bridge: "Crown or bridge",
  perio: "Gum health",
  sleep_appliance: "Sleep appliance",
  general_restorative: "Fillings and repairs",
  smile_makeover: "Smile makeover"
};
var CONSULT_BLOCK_KINDS = ["intro", "education", "if_we_wait", "next_steps"];
var ConsultBlockKind = import_zod5.z.enum(CONSULT_BLOCK_KINDS);
var CONSULT_BLOCK_KIND_LABELS = {
  intro: "Welcome",
  education: "About the treatment",
  if_we_wait: "If we wait",
  next_steps: "Next steps"
};
var CONSULT_BLOCK_KIND_MAX = {
  intro: 1,
  education: 1,
  if_we_wait: 4,
  next_steps: 1
};
var CONSULT_BLOCKS_MAX = 7;
var CONSULT_BLOCK_TITLE_MAX = 80;
var CONSULT_BLOCK_BODY_MAX = 1200;
var CONSULT_BLOCK_PARAGRAPHS_MAX = 4;
var CONSULT_BLOCK_PARAGRAPH_MAX = 500;
var CONSULT_WAIT_CONDITION_MAX = 60;
var CONSULT_WAIT_STAGES_MIN = 3;
var CONSULT_WAIT_STAGES_MAX = 4;
var CONSULT_WAIT_STAGE_LABEL_MAX = 40;
var CONSULT_WAIT_STAGE_SENTENCE_MAX = 200;
var CONSULT_VIDEO_URL_MAX = 300;
var CONSULT_PERSONAL_NOTE_MAX = 600;
var CONSULT_CUSTOM_BLOCKS_MAX = 30;
var CONSULT_VIDEO_HOSTS = ["youtube.com", "www.youtube.com", "youtu.be", "vimeo.com", "player.vimeo.com"];
var CONSULT_BLOCK_KEY_PATTERN = /^[a-z][a-z0-9_]{2,47}$/;
var ConsultBlockKey = import_zod5.z.string().regex(CONSULT_BLOCK_KEY_PATTERN, "Not a block key");
var WEB_ADDRESS = /:\/\/|www\.|[a-z0-9-]+\.[a-z]{2,}(?=[/\s:?#,;.!)]|$)/i;
var MARKDOWN_LINE = /(^|\n)[ \t]*(#{1,6}[ \t]|[-*+][ \t]|>|\d+[.)][ \t]|```)/;
var MARKDOWN_INLINE = /\*\*|__|~~|`|\[[^\]\n]*\]\([^)\n]*\)/;
var CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200D\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/;
function plainTextProblem(text) {
  if (CONTROL.test(text)) return "Remove the hidden control characters";
  if (/[<>]/.test(text)) return "Plain text only: remove the < and > characters";
  if (WEB_ADDRESS.test(text)) return "No web addresses in the wording";
  if (MARKDOWN_LINE.test(text) || MARKDOWN_INLINE.test(text)) {
    return "Plain text only: no lists, headings, bold or links (markdown)";
  }
  return null;
}
function oneLine(max, what) {
  return import_zod5.z.string().max(max, `${what}: up to ${max} characters`).superRefine((s, ctx) => {
    if (s.trim() === "") ctx.addIssue({ code: "custom", message: `${what} is empty` });
    else if (/\n/.test(s)) ctx.addIssue({ code: "custom", message: `${what} must be one line` });
    const p = plainTextProblem(s);
    if (p) ctx.addIssue({ code: "custom", message: `${what}: ${p}` });
  });
}
var Body = import_zod5.z.string().max(CONSULT_BLOCK_BODY_MAX, `Wording: up to ${CONSULT_BLOCK_BODY_MAX} characters`).superRefine((s, ctx) => {
  if (s.trim() === "") {
    ctx.addIssue({ code: "custom", message: "Wording is empty" });
    return;
  }
  const p = plainTextProblem(s);
  if (p) ctx.addIssue({ code: "custom", message: `Wording: ${p}` });
  const paragraphs3 = paragraphsOf(s);
  if (paragraphs3.length > CONSULT_BLOCK_PARAGRAPHS_MAX) {
    ctx.addIssue({ code: "custom", message: `Wording: up to ${CONSULT_BLOCK_PARAGRAPHS_MAX} short paragraphs` });
  }
  if (paragraphs3.some((x) => x.length > CONSULT_BLOCK_PARAGRAPH_MAX)) {
    ctx.addIssue({ code: "custom", message: `Wording: each paragraph up to ${CONSULT_BLOCK_PARAGRAPH_MAX} characters` });
  }
});
function paragraphsOf(body) {
  return body.split(/\n[ \t]*\n/).map((p) => p.trim()).filter((p) => p !== "");
}
var ABBREVIATIONS = /\b(?:Dr|Mr|Mrs|Ms|vs)\.|\b(?:e\.g|i\.e)\./gi;
function isOneSentence(raw) {
  const s = raw.trim().replace(ABBREVIATIONS, (m) => m.replace(/\./g, ""));
  return /^[^.!?]*[^.!?\s][.!?]$/.test(s);
}
var OneSentence = oneLine(CONSULT_WAIT_STAGE_SENTENCE_MAX, "Sentence").refine(
  isOneSentence,
  "Sentence: write one plain sentence ending with a full stop"
);
function videoUrlProblem(raw) {
  if (raw.length > CONSULT_VIDEO_URL_MAX) return `Video link: up to ${CONSULT_VIDEO_URL_MAX} characters`;
  if (/[\s\\<>]/.test(raw) || CONTROL.test(raw)) {
    return "Video link: remove spaces, line breaks, backslashes and angle brackets";
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    return "Video link: not a web address";
  }
  if (url.protocol !== "https:") return "Video link: must start with https://";
  if (url.username !== "" || url.password !== "") return "Video link: must not carry a login";
  if (url.port !== "") return "Video link: must not name a port";
  if (!CONSULT_VIDEO_HOSTS.includes(url.hostname)) {
    return "Video link: YouTube or Vimeo only";
  }
  if (url.href !== raw) return "Video link: paste the link exactly as the browser shows it";
  return null;
}
var VideoUrl = import_zod5.z.string().superRefine((s, ctx) => {
  const p = videoUrlProblem(s);
  if (p) ctx.addIssue({ code: "custom", message: p });
});
var ConsultTextBlockFields = {
  title: oneLine(CONSULT_BLOCK_TITLE_MAX, "Title"),
  body: Body
};
var ConsultIntroContent = import_zod5.z.object({ kind: import_zod5.z.literal("intro"), ...ConsultTextBlockFields }).strict();
var ConsultNextStepsContent = import_zod5.z.object({ kind: import_zod5.z.literal("next_steps"), ...ConsultTextBlockFields }).strict();
var ConsultEducationContent = import_zod5.z.object({
  kind: import_zod5.z.literal("education"),
  ...ConsultTextBlockFields,
  /** STORED ONLY in this slice: never embedded, linked or fetched. */
  videoUrl: VideoUrl.nullable()
}).strict();
var ConsultWaitStage = import_zod5.z.object({
  label: oneLine(CONSULT_WAIT_STAGE_LABEL_MAX, "Stage label"),
  sentence: OneSentence
}).strict();
var ConsultIfWeWaitContent = import_zod5.z.object({
  kind: import_zod5.z.literal("if_we_wait"),
  condition: oneLine(CONSULT_WAIT_CONDITION_MAX, "Condition"),
  // Text stages only. An illustration per stage is a later slice; it will
  // sit beside each stage (the patient page leaves room for it).
  stages: import_zod5.z.array(ConsultWaitStage).min(CONSULT_WAIT_STAGES_MIN, `${CONSULT_WAIT_STAGES_MIN} or ${CONSULT_WAIT_STAGES_MAX} stages`).max(CONSULT_WAIT_STAGES_MAX, `${CONSULT_WAIT_STAGES_MIN} or ${CONSULT_WAIT_STAGES_MAX} stages`)
}).strict();
var ConsultBlockContent = import_zod5.z.discriminatedUnion("kind", [
  ConsultIntroContent,
  ConsultEducationContent,
  ConsultIfWeWaitContent,
  ConsultNextStepsContent
]);
var CONSULT_IF_WE_WAIT_NOTE = "This is a general example of how this kind of problem can change over time. It does not describe your own teeth. Your dentist can tell you what they see in your mouth.";
function consultBlockTitle(content) {
  return content.kind === "if_we_wait" ? content.condition : content.title;
}
var ConsultPersonalNote = import_zod5.z.string().max(CONSULT_PERSONAL_NOTE_MAX, `Personal note: up to ${CONSULT_PERSONAL_NOTE_MAX} characters`).superRefine((s, ctx) => {
  const p = plainTextProblem(s);
  if (p) ctx.addIssue({ code: "custom", message: `Personal note: ${p}` });
});
function sha256Hex(input) {
  const K = [
    1116352408,
    1899447441,
    3049323471,
    3921009573,
    961987163,
    1508970993,
    2453635748,
    2870763221,
    3624381080,
    310598401,
    607225278,
    1426881987,
    1925078388,
    2162078206,
    2614888103,
    3248222580,
    3835390401,
    4022224774,
    264347078,
    604807628,
    770255983,
    1249150122,
    1555081692,
    1996064986,
    2554220882,
    2821834349,
    2952996808,
    3210313671,
    3336571891,
    3584528711,
    113926993,
    338241895,
    666307205,
    773529912,
    1294757372,
    1396182291,
    1695183700,
    1986661051,
    2177026350,
    2456956037,
    2730485921,
    2820302411,
    3259730800,
    3345764771,
    3516065817,
    3600352804,
    4094571909,
    275423344,
    430227734,
    506948616,
    659060556,
    883997877,
    958139571,
    1322822218,
    1537002063,
    1747873779,
    1955562222,
    2024104815,
    2227730452,
    2361852424,
    2428436474,
    2756734187,
    3204031479,
    3329325298
  ];
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const total = Math.ceil((bytes.length + 9) / 64) * 64;
  const msg = new Uint8Array(total);
  msg.set(bytes);
  msg[bytes.length] = 128;
  const view = new DataView(msg.buffer);
  view.setUint32(total - 8, Math.floor(bitLen / 4294967296));
  view.setUint32(total - 4, bitLen >>> 0);
  const h = [1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225];
  const w = new Array(64).fill(0);
  const rotr = (x, n) => x >>> n | x << 32 - n;
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a2 = w[i - 15] ?? 0;
      const b2 = w[i - 2] ?? 0;
      const s0 = rotr(a2, 7) ^ rotr(a2, 18) ^ a2 >>> 3;
      const s1 = rotr(b2, 17) ^ rotr(b2, 19) ^ b2 >>> 10;
      w[i] = (w[i - 16] ?? 0) + s0 + (w[i - 7] ?? 0) + s1 >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = e & f ^ ~e & g;
      const t1 = hh + S1 + ch + (K[i] ?? 0) + (w[i] ?? 0) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = a & b ^ a & c ^ b & c;
      const t2 = S0 + maj >>> 0;
      hh = g;
      g = f;
      f = e;
      e = d + t1 >>> 0;
      d = c;
      c = b;
      b = a;
      a = t1 + t2 >>> 0;
    }
    h[0] = (h[0] ?? 0) + a >>> 0;
    h[1] = (h[1] ?? 0) + b >>> 0;
    h[2] = (h[2] ?? 0) + c >>> 0;
    h[3] = (h[3] ?? 0) + d >>> 0;
    h[4] = (h[4] ?? 0) + e >>> 0;
    h[5] = (h[5] ?? 0) + f >>> 0;
    h[6] = (h[6] ?? 0) + g >>> 0;
    h[7] = (h[7] ?? 0) + hh >>> 0;
  }
  return h.map((x) => x.toString(16).padStart(8, "0")).join("");
}
function consultBlockContentHash(content) {
  let canonical;
  switch (content.kind) {
    case "intro":
    case "next_steps":
      canonical = ["v1", content.kind, content.title, content.body];
      break;
    case "education":
      canonical = ["v1", content.kind, content.title, content.body, content.videoUrl];
      break;
    case "if_we_wait":
      canonical = [
        "v1",
        content.kind,
        content.condition,
        content.stages.map((s) => [s.label, s.sentence]),
        CONSULT_IF_WE_WAIT_NOTE
      ];
      break;
  }
  return sha256Hex(JSON.stringify(canonical));
}
function intro(caseType, title, body) {
  return { key: `intro_${caseType}`, caseTypes: [caseType], content: { kind: "intro", title, body } };
}
function edu(caseType, title, body) {
  return { key: `edu_${caseType}`, caseTypes: [caseType], content: { kind: "education", title, body, videoUrl: null } };
}
function next(caseType, title, body) {
  return { key: `next_${caseType}`, caseTypes: [caseType], content: { kind: "next_steps", title, body } };
}
function wait(name, caseTypes, condition, stages) {
  return {
    key: `wait_${name}`,
    caseTypes,
    content: { kind: "if_we_wait", condition, stages: stages.map(([label, sentence]) => ({ label, sentence })) }
  };
}
var THANKS = "Thank you for meeting with us";
var NEXT = "What happens next";
var SHIPPED_CONSULT_BLOCKS = [
  // ── Implant ──
  intro(
    "implant",
    THANKS,
    "We put this page together so you can look over our visit at your own pace. It covers dental implants, an option many people choose to replace a missing tooth.\n\nTake your time. Write down any questions and bring them to us. There are no silly questions, and we are happy to go over anything again."
  ),
  edu(
    "implant",
    "What is a dental implant?",
    "A dental implant is a small post, usually made of titanium, that is placed in the jawbone where a tooth is missing. Over a few months, the bone can grow around the post and hold it firmly.\n\nOnce it has healed, a crown that looks like a natural tooth is attached on top. An implant can often help you chew and smile with more confidence, and it does not lean on the teeth next to it for support.\n\nImplants are not right for everyone. Your dentist looks at your bone, gums and overall health to decide if an implant is a good fit for you."
  ),
  next(
    "implant",
    NEXT,
    "If you decide an implant is right for you, our team can help you schedule the first visit and explain each step along the way. Treatment usually happens over several visits, with time for healing in between.\n\nIf you would like time to think, that is completely fine. Call or message us whenever questions come up."
  ),
  // ── Clear aligners ──
  intro(
    "clear_aligners",
    THANKS,
    "This page sums up our talk about clear aligners, a way to gently move teeth into a new position using a series of clear, removable trays.\n\nLook it over whenever you like, and share it with anyone who helps you make decisions. If anything is unclear, just ask. We are glad to explain it again."
  ),
  edu(
    "clear_aligners",
    "How clear aligners work",
    "Clear aligners are thin plastic trays made to fit your teeth. Each set is shaped a little differently, so wearing them in order can slowly move teeth over time.\n\nAligners are worn most of the day and night. They come out when you eat, drink anything other than water, and brush. Because they are removable, wearing them as directed makes a big difference in how well they work.\n\nAfter teeth move, a retainer is often used to help keep them in their new place. Your dentist can tell you if aligners are a good fit for your teeth."
  ),
  next(
    "clear_aligners",
    NEXT,
    "If you would like to move forward, the next step is often a set of scans or photos so your aligners can be planned. Our team can walk you through the timeline and answer your questions.\n\nIf you need more time, that is fine. Reach out whenever you are ready."
  ),
  // ── Crown or bridge ──
  intro(
    "crown_bridge",
    THANKS,
    "This page goes over what we talked about: protecting or replacing a tooth with a crown or a bridge.\n\nRead it at your own pace. If a question comes up later, write it down and ask us. We want you to feel comfortable with your choice."
  ),
  edu(
    "crown_bridge",
    "Crowns and bridges",
    "A crown is a cap that covers a tooth. It can help protect a tooth that is cracked, worn or weakened by a large filling, and it is shaped and colored to blend in with your other teeth.\n\nA bridge can fill the space left by a missing tooth. It is held in place by crowns on the teeth on each side of the space.\n\nA crown or bridge usually takes one or two visits. Your dentist can explain which choice may suit you and why."
  ),
  next(
    "crown_bridge",
    NEXT,
    "If you are ready to go ahead, our team can help you schedule your visit and explain what to expect that day.\n\nIf you would like to think it over first, that is completely fine. Call or message us with any questions."
  ),
  // ── Gum health ──
  intro(
    "perio",
    THANKS,
    "This page sums up our talk about gum health. Healthy gums help hold your teeth in place, so caring for them is an important part of caring for your smile.\n\nTake your time with it. If something is not clear, ask us. We are happy to go over it again."
  ),
  edu(
    "perio",
    "About gum disease and deep cleaning",
    "Gum disease is an infection of the gums and the bone that support the teeth. It often starts without pain, which is one reason regular checkups matter.\n\nA deep cleaning, sometimes called scaling and root planing, cleans below the gumline, where a regular cleaning does not reach. This can help the gums heal and fit more snugly around the teeth.\n\nAfter treatment, more frequent cleanings are often recommended to help keep the gums healthy. Your dentist and hygienist can explain what they see and what they suggest."
  ),
  next(
    "perio",
    NEXT,
    "If you decide to move forward, our team can help you schedule your treatment visits. Caring for your gums is ongoing, and we are here to help along the way.\n\nIf questions come up first, we are glad to help. Call or message us whenever you like."
  ),
  // ── Sleep appliance ──
  intro(
    "sleep_appliance",
    THANKS,
    "This page goes over our talk about a sleep appliance, a custom mouthpiece worn at night.\n\nLook it over at your own pace, and share it with anyone who helps you decide. If questions come up, write them down and ask us."
  ),
  edu(
    "sleep_appliance",
    "How a sleep appliance works",
    "A sleep appliance is a custom mouthpiece, a little like a sports guard, that is worn while you sleep. Some appliances gently hold the lower jaw slightly forward, which can help keep the airway more open.\n\nFor some people, an appliance can help reduce snoring. It may also be one option for sleep apnea, alongside the care of your physician. Whether it is a good fit depends on what your physician and your dentist find.\n\nIt can take a little time to get used to wearing one. Our team can help adjust it so it feels comfortable."
  ),
  next(
    "sleep_appliance",
    NEXT,
    "If you would like to move forward, the next step is often taking impressions or scans so your appliance can be made to fit. We may also work with your physician.\n\nIf you would like time to think, that is fine. Reach out with any questions."
  ),
  // ── Fillings and repairs ──
  intro(
    "general_restorative",
    THANKS,
    "This page sums up our talk about repairing teeth, such as fillings and other treatment that restores a tooth's shape and strength.\n\nRead it whenever you like. If anything is unclear, just ask. We are glad to explain."
  ),
  edu(
    "general_restorative",
    "About fillings and tooth repairs",
    "When part of a tooth is damaged by decay or wear, it can often be repaired. A filling replaces the damaged part with a material that can be shaped and colored to match the tooth.\n\nSmall problems are usually easier to repair than large ones. Treating a tooth earlier can often mean a simpler visit.\n\nYour dentist can explain what they found and what kind of repair may work best."
  ),
  next(
    "general_restorative",
    NEXT,
    "If you are ready, our team can help you schedule a visit. Many repairs can be done in a single appointment.\n\nIf you would like to think it over or have questions, call or message us whenever you like."
  ),
  // ── Smile makeover ──
  intro(
    "smile_makeover",
    THANKS,
    "This page goes over our talk about ways to change how your smile looks. A smile makeover is planned around your goals, so your thoughts matter most here.\n\nTake your time looking it over. If questions or new ideas come up, bring them to us."
  ),
  edu(
    "smile_makeover",
    "What a smile makeover can include",
    "A smile makeover is a plan that can combine more than one treatment, such as whitening, bonding, veneers, crowns or straightening teeth.\n\nBefore starting, your dentist talks with you about what you would like to change. Photos, scans or a preview may be used to help plan the look together.\n\nEvery smile is different, and results vary from person to person. Your dentist can explain which options may fit your goals."
  ),
  next(
    "smile_makeover",
    NEXT,
    "If you would like to move forward, the next step is often a planning visit to talk through your goals in more detail. Our team can explain the steps and the timeline.\n\nIf you need time to decide, that is perfectly fine. Reach out whenever you are ready."
  ),
  // ── If we wait ──
  wait("cracked_tooth", ["crown_bridge", "general_restorative"], "A cracked tooth", [
    ["Small crack", "A small crack may cause little or no pain at first."],
    ["The crack grows", "Chewing can make a crack slowly grow deeper into the tooth."],
    ["The nerve is reached", "If a crack reaches the nerve, the tooth can become sore and may need a root canal."],
    ["The tooth splits", "A crack that keeps growing can split the tooth, and a split tooth sometimes cannot be saved."]
  ]),
  wait("worn_teeth", ["clear_aligners", "crown_bridge", "general_restorative", "smile_makeover"], "Worn teeth", [
    ["Early wear", "Early wear often makes the edges of teeth look a little flat or uneven."],
    ["Thinner enamel", "As wear goes on, the hard outer layer can get thinner and teeth may feel sensitive."],
    ["Chips and shorter teeth", "Worn teeth can chip more easily and may start to look shorter."],
    ["Bigger repairs", "Heavy wear can lead to larger repairs to rebuild the shape of the teeth."]
  ]),
  wait("missing_tooth", ["implant", "crown_bridge"], "A missing tooth", [
    ["An open space", "Right after a tooth is lost, the space may not seem like a big problem."],
    ["Teeth shift", "Over time, nearby teeth can tip or drift into the open space."],
    ["Bone changes", "The jawbone where the tooth used to be can slowly shrink."],
    ["The bite changes", "Shifting teeth and bone loss can change the bite and make replacing the tooth more involved later."]
  ]),
  wait("decay", ["general_restorative", "crown_bridge"], "Tooth decay", [
    ["Early decay", "Early decay is often small and may not hurt."],
    ["Decay spreads", "Without treatment, decay can spread deeper into the softer layer of the tooth."],
    ["The nerve is reached", "Decay that reaches the nerve can cause pain and may need a root canal."],
    ["Infection or tooth loss", "Deep decay can lead to infection, and a badly damaged tooth sometimes needs to be removed."]
  ]),
  wait("gum_disease", ["perio", "implant"], "Gum disease", [
    ["Inflamed gums", "Gums may look red or puffy and can bleed when brushing."],
    ["Pockets form", "As gum disease goes on, spaces can form between the gums and teeth where germs collect."],
    ["Bone loss", "The bone that supports the teeth can slowly be lost."],
    ["Loose teeth", "With more bone loss, teeth can become loose and may eventually be lost."]
  ]),
  wait("failing_filling", ["general_restorative", "crown_bridge"], "A large filling that is wearing out", [
    ["Small gaps", "Over time, the edges of a large filling can wear and small gaps can form."],
    ["Decay underneath", "Germs can get into these gaps and cause decay under the filling."],
    ["The tooth weakens", "A tooth with a large, worn filling can crack or break more easily."],
    ["Bigger treatment", "Waiting can mean a larger repair, such as a crown or a root canal, is needed later."]
  ]),
  wait("crowding", ["clear_aligners", "smile_makeover"], "Crowded teeth", [
    ["Hard to clean", "Teeth that overlap can be harder to brush and floss well."],
    ["Plaque builds up", "Plaque can build up in tight spots and raise the chance of decay and gum problems."],
    ["Uneven wear", "Crowded teeth can meet unevenly and wear down faster in some spots."],
    ["More crowding", "Crowding can sometimes increase as teeth shift over the years."]
  ])
];
var SHIPPED_CONSULT_TEMPLATES = {
  implant: ["intro_implant", "edu_implant", "wait_missing_tooth", "next_implant"],
  clear_aligners: ["intro_clear_aligners", "edu_clear_aligners", "wait_crowding", "next_clear_aligners"],
  crown_bridge: ["intro_crown_bridge", "edu_crown_bridge", "wait_cracked_tooth", "wait_failing_filling", "next_crown_bridge"],
  perio: ["intro_perio", "edu_perio", "wait_gum_disease", "next_perio"],
  sleep_appliance: ["intro_sleep_appliance", "edu_sleep_appliance", "next_sleep_appliance"],
  general_restorative: [
    "intro_general_restorative",
    "edu_general_restorative",
    "wait_decay",
    "wait_failing_filling",
    "next_general_restorative"
  ],
  smile_makeover: ["intro_smile_makeover", "edu_smile_makeover", "next_smile_makeover"]
};
var SHIPPED_BY_KEY = new Map(SHIPPED_CONSULT_BLOCKS.map((b) => [b.key, b]));
function shippedConsultBlock(key) {
  return SHIPPED_BY_KEY.get(key);
}
var CONSULT_APPROVAL_STATES = ["approved", "not_approved", "outdated"];
var ConsultApprovalState = import_zod5.z.enum(CONSULT_APPROVAL_STATES);
var TcConsultBlock = import_zod5.z.object({
  key: ConsultBlockKey,
  kind: ConsultBlockKind,
  /** "careIn" = one of CareIN's shipped blocks; "custom" = added by this office. */
  source: import_zod5.z.enum(["careIn", "custom"]),
  /** Whose wording `content` is. */
  wording: import_zod5.z.enum(["careIn", "office"]),
  /** Empty only for an office block whose stored case types need attention. */
  caseTypes: import_zod5.z.array(ConsultCaseType),
  /** The wording; null only while `attention` is set (the stored wording fails today's rules). */
  content: ConsultBlockContent.nullable(),
  /** consultBlockContentHash(content): what "Approve as written" approves. Null with `content`. */
  contentHash: import_zod5.z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  /**
   * "This office's wording needs attention": the office's STORED wording no
   * longer passes today's rules. It is never discarded or replaced: it stays
   * in the row, untouched by approve / disable / enable, and the block is
   * not usable until someone fixes it (Edit) or chooses CareIN's wording.
   */
  attention: import_zod5.z.object({
    /** The rule that fails, in plain words. */
    problem: import_zod5.z.string().max(300),
    /** The stored wording as it is (the office's own patient education text). */
    stored: import_zod5.z.unknown()
  }).strict().nullable(),
  approval: ConsultApprovalState,
  approvedBy: import_zod5.z.string().max(320).nullable(),
  approvedAt: import_zod5.z.string().datetime({ offset: true }).nullable(),
  disabled: import_zod5.z.boolean(),
  /** Approved (current wording) and not disabled: a coordinator may use it. */
  usable: import_zod5.z.boolean(),
  /** The office row's version; 0 = the office has not acted on this block. */
  version: import_zod5.z.number().int().min(0),
  updatedBy: import_zod5.z.string().max(320).nullable(),
  updatedAt: import_zod5.z.string().datetime({ offset: true }).nullable()
}).strict();
var TcConsultContentLibrary = import_zod5.z.object({
  blocks: import_zod5.z.array(TcConsultBlock),
  templates: import_zod5.z.record(ConsultCaseType, import_zod5.z.array(ConsultBlockKey)),
  customCount: import_zod5.z.number().int().min(0),
  customMax: import_zod5.z.number().int().min(0),
  /** Blocks that are not disabled and not approved (outdated included). */
  needsApproval: import_zod5.z.number().int().min(0),
  /** The caller holds tc.consult_content (the server's answer; UX only). */
  canEdit: import_zod5.z.boolean()
}).strict();
function storedContent(raw, kind) {
  const parsed = ConsultBlockContent.safeParse(raw);
  if (!parsed.success) return { ok: false, problem: parsed.error.issues[0]?.message ?? "The wording does not pass the content rules" };
  if (parsed.data.kind !== kind) return { ok: false, problem: "The wording is a different kind of block" };
  return { ok: true, content: parsed.data };
}
function approvalOf(row2, hash) {
  if (!row2 || !row2.approved) return "not_approved";
  return row2.approvedHash === hash ? "approved" : "outdated";
}
function effectiveConsultLibrary(rows) {
  const byKey = new Map(rows.map((r) => [r.blockKey, r]));
  const out = [];
  const merge = (key, kind, source, caseTypes, wording, row2, parsed) => {
    const disabled = row2 ? row2.disabled : false;
    const common = {
      key,
      kind,
      source,
      wording,
      caseTypes: [...caseTypes],
      disabled,
      version: row2 ? row2.version : 0,
      updatedBy: row2 ? row2.updatedBy : null,
      updatedAt: row2 ? row2.updatedAt : null
    };
    if (!parsed.ok) {
      out.push({
        ...common,
        content: null,
        contentHash: null,
        attention: { problem: parsed.problem, stored: row2 ? row2.ownContent : null },
        approval: "not_approved",
        approvedBy: null,
        approvedAt: null,
        usable: false
      });
      return;
    }
    const contentHash = consultBlockContentHash(parsed.content);
    const approval = approvalOf(row2, contentHash);
    out.push({
      ...common,
      content: parsed.content,
      contentHash,
      attention: null,
      approval,
      approvedBy: approval === "not_approved" ? null : row2?.approvedBy ?? null,
      approvedAt: approval === "not_approved" ? null : row2?.approvedAt ?? null,
      usable: approval === "approved" && !disabled
    });
  };
  for (const shipped of SHIPPED_CONSULT_BLOCKS) {
    const raw = byKey.get(shipped.key);
    const row2 = raw && raw.source === "shipped" ? raw : void 0;
    const kind = shipped.content.kind;
    if (row2 && row2.ownContent != null) {
      merge(shipped.key, kind, "careIn", shipped.caseTypes, "office", row2, storedContent(row2.ownContent, kind));
    } else {
      merge(shipped.key, kind, "careIn", shipped.caseTypes, "careIn", row2, { ok: true, content: shipped.content });
    }
  }
  const customs = rows.filter((r) => r.source === "custom" && !SHIPPED_BY_KEY.has(r.blockKey)).slice().sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")) || a.blockKey.localeCompare(b.blockKey));
  for (const row2 of customs) {
    const kind = ConsultBlockKind.safeParse(row2.kind);
    if (!kind.success) continue;
    const validTypes = row2.caseTypes.filter((t) => CONSULT_CASE_TYPES.includes(t));
    const parsed = storedContent(row2.ownContent, kind.data);
    const typesOk = validTypes.length > 0 && validTypes.length === row2.caseTypes.length;
    merge(
      row2.blockKey,
      kind.data,
      "custom",
      validTypes,
      "office",
      row2,
      parsed.ok && !typesOk ? { ok: false, problem: "The case types need attention" } : parsed
    );
  }
  const kindOrder = (k) => CONSULT_BLOCK_KINDS.indexOf(k);
  return out.map((b, i) => ({ b, i })).sort((x, y) => kindOrder(x.b.kind) - kindOrder(y.b.kind) || x.i - y.i).map(({ b }) => b);
}
function consultBlockDisplayTitle(b) {
  if (b.content) return consultBlockTitle(b.content);
  const stored = b.attention?.stored;
  if (stored && typeof stored === "object") {
    const o = stored;
    for (const f of ["title", "condition"]) {
      const v = o[f];
      if (typeof v === "string" && v.trim() !== "") return v.slice(0, CONSULT_BLOCK_TITLE_MAX);
    }
  }
  return b.key;
}
function consultEditableFromStored(kind, stored) {
  const o = stored && typeof stored === "object" ? stored : {};
  const str2 = (v) => typeof v === "string" ? v : "";
  switch (kind) {
    case "intro":
    case "next_steps":
      return { kind, title: str2(o.title), body: str2(o.body) };
    case "education":
      return { kind, title: str2(o.title), body: str2(o.body), videoUrl: typeof o.videoUrl === "string" ? o.videoUrl : null };
    case "if_we_wait": {
      const raw = Array.isArray(o.stages) ? o.stages : [];
      const stages = raw.slice(0, CONSULT_WAIT_STAGES_MAX).map((x) => {
        const st = x && typeof x === "object" ? x : {};
        return { label: str2(st.label), sentence: str2(st.sentence) };
      });
      while (stages.length < CONSULT_WAIT_STAGES_MIN) stages.push({ label: "", sentence: "" });
      return { kind, condition: str2(o.condition), stages };
    }
  }
}
function consultBlocksNeedingApproval(blocks) {
  return blocks.filter((b) => !b.disabled && b.approval !== "approved").length;
}
function consultBlockFits(block, caseType) {
  return block.caseTypes.includes(caseType);
}
function templateFill(blocks, templates, caseType) {
  const byKey = new Map(blocks.map((b) => [b.key, b]));
  const out = [];
  const perKind = { intro: 0, education: 0, if_we_wait: 0, next_steps: 0 };
  for (const key of templates[caseType] ?? []) {
    const b = byKey.get(key);
    if (!b || !b.usable || !consultBlockFits(b, caseType) || out.includes(key)) continue;
    if (perKind[b.kind] >= CONSULT_BLOCK_KIND_MAX[b.kind]) continue;
    perKind[b.kind] += 1;
    out.push(key);
  }
  return out;
}
function orderConsultBlockKeys(keys, blocks) {
  const kindOf = new Map(blocks.map((b) => [b.key, b.kind]));
  const rank = (k) => {
    const kind = kindOf.get(k);
    return kind ? CONSULT_BLOCK_KINDS.indexOf(kind) : CONSULT_BLOCK_KINDS.length;
  };
  return keys.map((k, i) => ({ k, i })).sort((a, b) => rank(a.k) - rank(b.k) || a.i - b.i).map(({ k }) => k);
}
var ConsultBlockApproveRequest = import_zod5.z.object({
  baseVersion: import_zod5.z.number().int().min(0),
  /** The contentHash the approver saw; a different current wording is a 409. */
  contentHash: import_zod5.z.string().regex(/^[0-9a-f]{64}$/)
}).strict();
var ConsultBlockSaveRequest = import_zod5.z.object({
  baseVersion: import_zod5.z.number().int().min(0),
  content: ConsultBlockContent,
  /** The office's own blocks only: which case types it fits. */
  caseTypes: import_zod5.z.array(ConsultCaseType).min(1, "Pick at least one case type").max(CONSULT_CASE_TYPES.length).refine((l) => new Set(l).size === l.length, "A case type is listed twice").optional()
}).strict();
var ConsultBlockResetRequest = import_zod5.z.object({ baseVersion: import_zod5.z.number().int().min(0) }).strict();
var ConsultBlockDisableRequest = import_zod5.z.object({ baseVersion: import_zod5.z.number().int().min(0), disabled: import_zod5.z.boolean() }).strict();
var ConsultBlockCreateRequest = import_zod5.z.object({
  content: ConsultBlockContent,
  caseTypes: import_zod5.z.array(ConsultCaseType).min(1, "Pick at least one case type").max(CONSULT_CASE_TYPES.length).refine((l) => new Set(l).size === l.length, "A case type is listed twice")
}).strict();

// shared/tc/contract.ts
var OfficeId = OfficeKeySchema;
var Cents = import_zod6.z.number().int().min(0);
var Uuid = import_zod6.z.string().uuid();
var IsoTimestamp = import_zod6.z.string().datetime({ offset: true });
var IsoDate = import_zod6.z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD");
var ShortText = import_zod6.z.string().max(200);
var LongText = import_zod6.z.string().max(8e3);
var CaseCategory = import_zod6.z.enum([
  "single_tooth",
  "quadrant",
  "implant",
  "full_mouth_rehab",
  "full_arch",
  "cosmetic",
  "ortho"
]);
var CaseStatus = import_zod6.z.enum([
  "hygiene_review",
  "diagnosed",
  "pending_tc",
  "pending_pt",
  "presented",
  "considering",
  "financing_pending",
  "accepted",
  "partially_accepted",
  "scheduled",
  "started",
  "completed",
  "lost",
  "nurture"
]);
var Urgency = import_zod6.z.enum(["high", "medium", "low", "elective"]);
var NurtureCadence = import_zod6.z.enum(["light", "standard", "high_touch"]);
var ContactPreference = import_zod6.z.enum(["phone", "text", "email"]);
var LostReason = import_zod6.z.enum([
  "moved",
  "chose_another_provider",
  "declined_permanently",
  "unresponsive",
  "other"
]);
var ReferralSource = import_zod6.z.enum([
  "google",
  "existing_patient",
  "doctor_referral",
  "social_media",
  "carein_call",
  "walk_in",
  "hygiene",
  "other"
]);
var FollowupKind = import_zod6.z.enum(["followup", "nurture"]);
var FollowupChannel = import_zod6.z.enum(["phone_call", "text", "email", "in_person"]);
var FollowupStatus = import_zod6.z.enum(["pending", "completed", "skipped"]);
var FollowupSource = import_zod6.z.enum(["auto", "manual", "legacy"]);
var NurtureType = import_zod6.z.enum(["check_in", "seasonal", "life_event", "financing"]);
var CaseEventType = import_zod6.z.enum([
  "status_change",
  "follow_up_completed",
  "objection_logged",
  "note_added",
  "case_created",
  "nurture_enrolled",
  "contact_attempt",
  /**
   * A voice call was handed to the TC module (POST /api/tc/cases/from-call).
   * Server-written only — the client-loggable event endpoint cannot emit it.
   * This event IS the durable artifact of the handoff: the voice module prunes
   * call rows on its own schedule, so everything TC needs to show the handoff
   * later (summary text, call id, deep link) is SNAPSHOT into this row. Nothing
   * in TC may dereference a voice-module record.
   */
  "voice_handoff",
  /**
   * Nurture campaigns v1 (item 47). Server-written only. `nurture_enrolled`
   * (above) predates the campaign engine and is reused for a campaign
   * enrollment; these five complete the lifecycle. A touch is QUEUED — a
   * draft was written for a human to approve — never "sent" by the engine.
   */
  "nurture_paused",
  "nurture_resumed",
  "nurture_stopped",
  "nurture_completed",
  "nurture_touch_queued",
  /**
   * AT-0: the long-form case notes box was saved with a different value.
   * Server-written only, by PUT /api/tc/cases/:id — the client-loggable event
   * endpoint cannot emit it. `detail` carries the FULL new text
   * (NotesRevisionDetail): tc_cases.notes stays the current value, these rows
   * are its history. Never a status change — the funnel does not read it.
   */
  "notes_updated"
]);
var PreauthEventType = import_zod6.z.enum(["created", "updated", "status_change", "deleted"]);
var OPEN_CASE_STATUSES = [
  "hygiene_review",
  "diagnosed",
  "pending_tc",
  "pending_pt",
  "presented",
  "considering",
  "financing_pending",
  "nurture"
];
var TERMINAL_CASE_STATUSES = [
  "accepted",
  "partially_accepted",
  "scheduled",
  "started",
  "completed",
  "lost"
];
var PreauthType = import_zod6.z.enum(["treatment", "perio", "manual"]);
var PreauthStatus = import_zod6.z.enum([
  "pending",
  "submitted",
  "in_review",
  "approved",
  "denied",
  "appealing",
  "expired"
]);
var CommunicationStatus = import_zod6.z.enum(["sent", "stubbed", "error"]);
var EmailTemplateCategory = import_zod6.z.enum([
  "consult_confirmation",
  "consult_followup",
  "financing_followup",
  "preauth_approved",
  "unscheduled_treatment",
  "treatment_presentation",
  "general"
]);
var PerioStatus = import_zod6.z.enum([
  "healthy",
  "gingivitis",
  "early_perio",
  "moderate_perio",
  "advanced_perio",
  "unknown"
]);
var RecallType = import_zod6.z.enum(["prophy", "perio_maint", "srp_needed", "d4346", "fmd", "none"]);
var Radiograph = import_zod6.z.enum(["BWX", "PANO", "FMX", "PA", "none"]);
var PatientInterestLevel = import_zod6.z.enum(["hot", "warm", "cold", "unknown"]);
var TcCaseItem = import_zod6.z.object({
  itemId: Uuid,
  legacyItemId: import_zod6.z.string().max(60).nullable(),
  odProcNum: import_zod6.z.number().int().positive().nullable(),
  position: import_zod6.z.number().int().min(0),
  tooth: ShortText,
  procedureName: ShortText.min(1),
  patientDescription: LongText,
  feeCents: Cents,
  insuranceEstCents: Cents,
  patientPortionCents: Cents,
  urgency: Urgency,
  timeEstimate: ShortText,
  benefits: import_zod6.z.array(ShortText).max(20),
  risksOfDelay: import_zod6.z.array(ShortText).max(20),
  expectedOutcome: LongText
});
var TcCasePhase = import_zod6.z.object({
  phaseId: Uuid,
  position: import_zod6.z.number().int().min(0),
  name: ShortText.min(1),
  description: LongText,
  items: import_zod6.z.array(TcCaseItem).max(100)
});
var TcObjection = import_zod6.z.object({
  objectionId: Uuid,
  category: ShortText.min(1),
  note: LongText,
  patientWords: LongText,
  // PHI — verbatim patient speech
  loggedAt: IsoTimestamp
});
var TcFollowup = import_zod6.z.object({
  followupId: Uuid,
  legacyId: import_zod6.z.string().max(60).nullable(),
  kind: FollowupKind,
  dueDate: IsoDate,
  channel: FollowupChannel,
  status: FollowupStatus,
  talkingPoint: LongText,
  // suggestedTalkingPoint | legacy note | nurture scriptTemplate
  outcomeNote: LongText,
  completedAt: IsoTimestamp.nullable(),
  completedBy: ShortText.nullable(),
  // nurture: TC name or 'system'
  source: FollowupSource,
  patientResponded: import_zod6.z.boolean().nullable(),
  // null = not recorded
  nurtureType: NurtureType.nullable(),
  // present iff kind === 'nurture'
  /**
   * Who owns this touch (next-touch slice) — the identity string of the person
   * on the hook, same convention as completedBy / the signed-in actor's email.
   * NULL on every row written before the column existed (legacy and pre-slice
   * rows): shown as "no owner", never guessed from the case's assignedTc.
   * Defaults to null so a payload that predates the field still parses.
   */
  owner: ShortText.nullable().default(null)
});
var ContactAttemptDetail = import_zod6.z.object({
  channel: import_zod6.z.enum(["call", "text", "email"]),
  outcome: import_zod6.z.enum(["reached", "voicemail", "no_answer"])
});
var VoiceHandoffDetail = import_zod6.z.object({
  callUrl: import_zod6.z.string().max(500).nullable(),
  callSummary: LongText.nullable(),
  /** True if the handoff attached to an existing open case, false if it created one. */
  attached: import_zod6.z.boolean()
});
var NotesRevisionDetail = import_zod6.z.object({
  notes: LongText
});
var TcCaseEventDetail = import_zod6.z.union([ContactAttemptDetail, VoiceHandoffDetail, NotesRevisionDetail]);
function isContactAttemptDetail(detail) {
  return detail != null && "channel" in detail;
}
function isVoiceHandoffDetail(detail) {
  return detail != null && "attached" in detail;
}
function isNotesRevisionDetail(detail) {
  return detail != null && "notes" in detail;
}
var TcCaseEvent = import_zod6.z.object({
  eventId: Uuid,
  legacyId: import_zod6.z.string().max(60).nullable(),
  ts: IsoTimestamp,
  type: CaseEventType,
  description: LongText,
  actor: ShortText.nullable(),
  // staff identity — never patient identity
  detail: TcCaseEventDetail.nullable(),
  // typed payload; contact_attempt + voice_handoff use it
  /**
   * Originating external call id for voice_handoff events, null on every other
   * type. Carries a UNIQUE (per tenant) guarantee in the schema — it is the
   * idempotency key that makes a repeated "Send to TC" a no-op instead of a
   * duplicate case. Defaulted so pre-existing construction sites stay valid.
   */
  sourceCallId: import_zod6.z.string().max(200).nullable().default(null)
});
var TcHygieneIntake = import_zod6.z.object({
  /**
   * WHO WAS SIGNED IN. Audit identity, server-stamped from the SSO session —
   * never client-supplied, never edited.
   */
  submittedBy: ShortText.min(1),
  submittedByName: ShortText,
  /**
   * WHO ACTUALLY DID THE HYGIENE VISIT. Clinical attribution, chosen in the
   * intake form (Roles PR B).
   *
   * Separate from submittedBy on purpose. temp@carein.ai is one deliberately
   * shared, rotated account for temp hygienists, so `submittedBy` collapses
   * every temp's work into a single identity — useless for "show me Raegan's
   * handoffs" and worse than useless for a clinical question about a specific
   * visit. This field carries the name the person picked.
   *
   * A NAME SNAPSHOT, not a reference: it is the name as of the visit and does
   * not follow a later roster change, matching how this codebase snapshots
   * patient and provider names elsewhere.
   *
   * Defaulted to '' so every pre-PR-B construction site stays valid; the
   * migration backfills existing rows from submittedByName.
   */
  hygienistName: ShortText.default(""),
  submittedAt: IsoTimestamp,
  operatory: ShortText,
  visitDate: IsoDate.nullable(),
  providerSeen: ShortText,
  chiefConcern: LongText,
  perioStatus: PerioStatus,
  recallType: RecallType,
  radiographs: import_zod6.z.array(Radiograph).max(10),
  intraoralPhotosTaken: import_zod6.z.boolean(),
  areasOfConcern: LongText,
  suspectedTreatment: LongText,
  hygienistRecommendation: LongText,
  insuranceNoted: LongText,
  patientInterestLevel: PatientInterestLevel,
  flagUrgent: import_zod6.z.boolean(),
  /**
   * The hygienist's ortho screening, structured (item 33). NULLABLE and
   * ADDITIVE: every intake before this — and every treatment handoff, which
   * has no screening — is `null`, and renders exactly as it did. Defaulted so
   * every pre-existing construction site (legacy import, voice intake, the
   * treatment handoff) stays valid without naming it.
   *
   * The same object the hygiene slip stores, parsed by the same schema; the
   * text-only `suspectedTreatment` beside it carries the summary line for the
   * surfaces that do not render structure yet.
   */
  orthoScreening: OrthoScreeningSchema.nullable().default(null),
  /**
   * What the hygienist recorded about the patient's EXISTING Open Dental plan
   * at this visit (hygiene Slice 2b): each item's snapshot, both answers, the
   * timeframe and the note. NULLABLE and ADDITIVE, exactly like orthoScreening:
   * every intake before this, and every visit with no plan loaded, is `null`
   * and renders as it always did.
   */
  existingTx: import_zod6.z.array(ExistingTxHandoffItemSchema).max(EXISTING_TX_HANDOFF_MAX).nullable().default(null),
  /**
   * What the front desk takes payment for (checkout v2): the slip's labels, as
   * a checkout snapshot carries them (shared/tc/checkout.ts TcCollectAtCheckout
   * — restated here because that module imports nothing of this one). NULLABLE
   * and ADDITIVE, exactly like existingTx.
   */
  collectAtCheckout: import_zod6.z.array(import_zod6.z.string().min(1).max(200)).max(6).nullable().default(null),
  /**
   * The records the handoff's treatment needs and where each stands (checkout
   * v2) — the list its staged preview showed. Same shape as a checkout
   * snapshot's `records`; NULLABLE and ADDITIVE.
   */
  records: import_zod6.z.array(
    import_zod6.z.object({ record: import_zod6.z.string().min(1).max(120), status: import_zod6.z.enum(["needed", "on_file", "taken_today"]) }).strict()
  ).max(60).nullable().default(null)
});
var TcCase = import_zod6.z.object({
  caseId: Uuid,
  legacyId: import_zod6.z.string().max(60).nullable(),
  officeId: OfficeId,
  // Patient identity (PHI).
  patientName: ShortText.min(1),
  patientAge: import_zod6.z.number().int().min(0).max(130).nullable(),
  phone: ShortText.nullable(),
  email: ShortText.nullable(),
  // legacy data holds '' and non-emails; not z.email() by design
  odPatientId: import_zod6.z.number().int().positive().nullable(),
  // Classification.
  caseType: ShortText,
  category: CaseCategory,
  status: CaseStatus,
  urgency: Urgency,
  doctorName: ShortText,
  // display text (legacy free-text doctor)
  /**
   * Identity of the doctor selected at case entry (hygiene handoff or TC case
   * creation) — same identity convention as assignedTc / tc_legacy_user_map.
   * Null on imported legacy cases (legacy only had free-text doctorName).
   */
  diagnosingProvider: ShortText.nullable(),
  assignedTc: ShortText,
  // legacy slug/name; platform identity via tc_legacy_user_map
  // Value / readiness.
  caseValueCents: Cents,
  readinessScore: import_zod6.z.number().int().min(0).max(100),
  financingStatus: ShortText,
  preferredFinancingProvider: ShortText.nullable(),
  // Discovery / context (PHI).
  decisionMakers: ShortText,
  financialSituation: import_zod6.z.array(ShortText).max(20),
  keyMotivators: import_zod6.z.array(ShortText).max(20),
  contactPreference: ContactPreference.nullable(),
  bestTimeToReach: ShortText,
  notes: LongText,
  referralSource: ReferralSource.nullable(),
  lostReason: LostReason.nullable(),
  // Lifecycle.
  diagnosedDate: IsoDate.nullable(),
  statusChangedAt: IsoTimestamp.nullable(),
  // Nurture scalars (touchpoints are TcFollowup kind='nurture').
  nurtureCadence: NurtureCadence,
  inLongTailMode: import_zod6.z.boolean(),
  nurtureEnrolledAt: IsoTimestamp.nullable(),
  nurturePhaseChangedAt: IsoTimestamp.nullable(),
  nurturePhase1DaysOverride: import_zod6.z.number().int().min(0).max(365).nullable(),
  nurturePhase2DaysOverride: import_zod6.z.number().int().min(0).max(365).nullable(),
  nurtureUnsubscribed: import_zod6.z.boolean(),
  // Children.
  phases: import_zod6.z.array(TcCasePhase).max(20),
  objections: import_zod6.z.array(TcObjection).max(200),
  followups: import_zod6.z.array(TcFollowup).max(500),
  events: import_zod6.z.array(TcCaseEvent).max(2e3),
  hygieneIntake: TcHygieneIntake.nullable()
});
var TcPreauthCase = import_zod6.z.object({
  preauthId: Uuid,
  legacyId: import_zod6.z.string().max(60).nullable(),
  officeId: OfficeId,
  caseId: Uuid.nullable(),
  patientName: ShortText.min(1),
  phone: ShortText.nullable(),
  email: ShortText.nullable(),
  odPatientId: import_zod6.z.number().int().positive().nullable(),
  preauthType: PreauthType,
  description: LongText,
  insuranceCarrier: ShortText,
  status: PreauthStatus,
  doctorName: ShortText,
  createdAt: IsoTimestamp,
  submittedDate: IsoDate.nullable(),
  decisionDate: IsoDate.nullable(),
  referenceNumber: ShortText,
  notes: LongText
});
var TcEmailTemplate = import_zod6.z.object({
  templateId: Uuid,
  legacyId: import_zod6.z.string().max(60).nullable(),
  officeId: OfficeId,
  name: ShortText.min(1),
  category: EmailTemplateCategory,
  subject: import_zod6.z.string().min(1).max(160),
  preheader: import_zod6.z.string().max(160),
  blocks: EmailBlocks,
  isSeed: import_zod6.z.boolean()
});
var TcCommunication = import_zod6.z.object({
  commId: Uuid,
  legacyId: import_zod6.z.string().max(60).nullable(),
  officeId: OfficeId,
  caseId: Uuid.nullable(),
  templateId: Uuid.nullable(),
  templateName: ShortText,
  sender: ShortText.min(1),
  // legacy user slug; platform identity via tc_legacy_user_map
  senderName: ShortText,
  toEmail: ShortText.min(1),
  // PHI
  subject: ShortText,
  // PHI
  status: CommunicationStatus,
  providerMessageId: import_zod6.z.string().max(200).nullable(),
  error: import_zod6.z.string().max(2e3).nullable(),
  sentAt: IsoTimestamp
});
var TcGalleryCase = import_zod6.z.object({
  galleryId: Uuid,
  legacyId: import_zod6.z.string().max(60).nullable(),
  officeId: OfficeId,
  title: ShortText.min(1),
  // PHI — legacy titles embed patient names
  category: ShortText,
  description: LongText,
  doctorName: ShortText,
  beforeBlobKey: ShortText.min(1),
  afterBlobKey: ShortText.min(1),
  createdAt: IsoTimestamp,
  // CB-1: the office keeps the patient's consent on file (teeth only, never
  // faces). Only a marked case may be picked into a consult. Defaults keep
  // rows read before the column existed (and the legacy importer) parseable;
  // the mark is set ONLY by PUT /api/tc/gallery/:id/consent, never by a create.
  consentOnFile: import_zod6.z.boolean().default(false),
  consentBy: ShortText.nullable().default(null),
  consentAt: IsoTimestamp.nullable().default(null),
  // CB-1 (PM ruling): a gallery row saved from a smile simulation (linked by
  // tc_smile_simulations.gallery_id) is an AI picture, not a real result. It
  // is derived on read, never stored, and can never be picked into a consult.
  fromSimulation: import_zod6.z.boolean().default(false)
});
var TcSmileSimulation = import_zod6.z.object({
  simId: Uuid,
  legacyId: import_zod6.z.string().max(60).nullable(),
  officeId: OfficeId,
  caseId: Uuid.nullable(),
  treatmentType: ShortText.min(1),
  // open vocabulary — Beau adds types without migrations
  prompt: LongText,
  originalBlobKey: ShortText.min(1),
  // PHI by reference (face photo)
  resultBlobKey: ShortText.min(1),
  savedToGallery: import_zod6.z.boolean(),
  galleryId: Uuid.nullable(),
  createdBy: ShortText,
  createdAt: IsoTimestamp
});
var LibraryStage = import_zod6.z.object({
  key: import_zod6.z.string().min(1).max(40),
  label: import_zod6.z.string().min(1).max(40),
  color: import_zod6.z.string().min(1).max(64),
  slaWarnDays: import_zod6.z.number().int().min(0).max(365),
  slaCriticalDays: import_zod6.z.number().int().min(0).max(365),
  order: import_zod6.z.number().int().min(0),
  system: import_zod6.z.boolean()
});
var LibraryTag = import_zod6.z.object({
  key: import_zod6.z.string().min(1).max(60),
  label: import_zod6.z.string().min(1).max(80),
  color: import_zod6.z.string().max(64).nullable(),
  archived: import_zod6.z.boolean()
});
var LibraryObjection = import_zod6.z.object({
  key: import_zod6.z.string().min(1).max(40),
  label: import_zod6.z.string().min(1).max(120),
  script: LongText,
  suggestedFollowUpDays: import_zod6.z.number().int().min(0).max(90)
});
var LibraryTreatmentCategory = import_zod6.z.object({
  key: import_zod6.z.string().min(1).max(60),
  label: import_zod6.z.string().min(1).max(80),
  defaultFinancingProviderKey: import_zod6.z.string().max(60).nullable()
});
var LibraryFinancingProvider = import_zod6.z.object({
  key: import_zod6.z.string().min(1).max(60),
  label: import_zod6.z.string().min(1).max(80),
  logo: import_zod6.z.string().max(8),
  color: import_zod6.z.string().min(1).max(64),
  description: LongText,
  terms: import_zod6.z.array(import_zod6.z.number().int().min(1).max(120)).max(20),
  promoTerms: import_zod6.z.array(import_zod6.z.number().int().min(1).max(120)).max(20),
  minAmountCents: Cents,
  promoApr: import_zod6.z.number().min(0).max(100),
  regularApr: import_zod6.z.number().min(0).max(100),
  enabled: import_zod6.z.boolean()
});
var LibraryCrownPricing = import_zod6.z.object({
  economyCents: Cents,
  standardCents: Cents,
  premiumCents: Cents,
  implantCents: Cents
});
var LibraryFinancingConfig = import_zod6.z.object({
  serviceFeeEnabled: import_zod6.z.boolean(),
  serviceFeePercent: import_zod6.z.number().min(0).max(15),
  /**
   * Pay-in-full cash discount — server truth for the legacy hardcoded "5%
   * cash discount" (Slice 4 honesty-debt fix). Defaults keep pre-existing
   * stored sections parseable: disabled until an office turns it on.
   */
  cashDiscountEnabled: import_zod6.z.boolean().default(false),
  cashDiscountPercent: import_zod6.z.number().min(0).max(50).default(5)
});
var LibraryCadenceTier = import_zod6.z.object({
  key: NurtureCadence,
  label: import_zod6.z.string().min(1).max(40),
  intervals: import_zod6.z.array(import_zod6.z.number().int().min(0).max(365)).min(1).max(12)
});
var LibraryCadenceConfig = import_zod6.z.object({
  tiers: import_zod6.z.array(LibraryCadenceTier).length(3),
  thresholds: import_zod6.z.object({
    standardMinCents: Cents,
    highTouchMinCents: Cents
  }),
  highUrgencyFirstDay: import_zod6.z.number().int().min(0).max(30),
  spouseFamilyMinFirstDay: import_zod6.z.number().int().min(0).max(30)
});
var LibraryFinancingSettings = import_zod6.z.object({
  enabledProviders: import_zod6.z.record(import_zod6.z.string().max(60), import_zod6.z.boolean()),
  serviceFeeEnabled: import_zod6.z.boolean(),
  serviceFeePercent: import_zod6.z.number().min(0).max(15),
  providerOverrides: import_zod6.z.record(
    import_zod6.z.string().max(60),
    import_zod6.z.object({
      promoEnabled: import_zod6.z.boolean(),
      promoApr: import_zod6.z.number().min(0).max(100),
      regularApr: import_zod6.z.number().min(0).max(100)
    })
  )
});
var OPPORTUNITIES_WINDOW_MIN_MONTHS = 1;
var OPPORTUNITIES_WINDOW_MAX_MONTHS = 24;
var OPPORTUNITIES_WINDOW_DEFAULT_MONTHS = 18;
var LibraryOpportunitiesConfig = import_zod6.z.object({
  opportunitiesWindowMonths: import_zod6.z.number().int().min(OPPORTUNITIES_WINDOW_MIN_MONTHS).max(OPPORTUNITIES_WINDOW_MAX_MONTHS).default(OPPORTUNITIES_WINDOW_DEFAULT_MONTHS)
});
var NurtureTrackKey = import_zod6.z.enum(["no_show_recovery", "warm_followup", "reactivation", "large_case"]);
var NurtureIntensity = import_zod6.z.enum(["gentle", "standard", "assertive"]);
var NURTURE_DEFAULT_INTENSITY = "standard";
var NurtureTrackConfig = import_zod6.z.object({ intensity: NurtureIntensity }).strict();
var LibraryNurtureConfig = import_zod6.z.object({ tracks: import_zod6.z.partialRecord(NurtureTrackKey, NurtureTrackConfig).default({}) }).strict();
var LibrarySectionSchemas = {
  stages: import_zod6.z.array(LibraryStage).max(50),
  objections: import_zod6.z.array(LibraryObjection).max(100),
  motivators: import_zod6.z.array(LibraryTag).max(100),
  lost_reasons: import_zod6.z.array(LibraryTag).max(100),
  referral_sources: import_zod6.z.array(LibraryTag).max(100),
  treatment_categories: import_zod6.z.array(LibraryTreatmentCategory).max(100),
  financing_providers: import_zod6.z.array(LibraryFinancingProvider).max(50),
  crown_pricing: LibraryCrownPricing,
  financing_config: LibraryFinancingConfig,
  cadence_config: LibraryCadenceConfig,
  financing_settings: LibraryFinancingSettings,
  opportunities_config: LibraryOpportunitiesConfig,
  nurture_config: LibraryNurtureConfig
};
var TcLegacyUserMapEntry = import_zod6.z.object({
  legacyUserId: import_zod6.z.string().min(1).max(40),
  platformEmail: import_zod6.z.string().email(),
  displayName: ShortText,
  legacyRole: ShortText
});
var CONSULT_SECTIONS = [
  "intro",
  "images",
  "found",
  "education",
  "wait",
  "new_smile",
  "patients_like_you",
  "plan",
  "investment",
  "next_step"
];
var ConsultSectionKey = import_zod6.z.enum(CONSULT_SECTIONS);
var CONSULT_SECTIONS_COMING_SOON = ["images", "new_smile"];
var CONSULT_BLOCK_KIND_SECTION = {
  intro: "intro",
  education: "education",
  if_we_wait: "wait",
  next_steps: "next_step"
};
var CONSULT_BLOCK_ONLY_SECTIONS = ["intro", "education", "wait"];
var CONSULT_SECTION_LABELS = {
  intro: "Welcome",
  images: "Your images",
  found: "What we found",
  education: "About your treatment",
  wait: "If we wait",
  new_smile: "Your new smile",
  patients_like_you: "Patients like you",
  plan: "Your plan",
  investment: "Your investment",
  next_step: "Next step"
};
function isConsultSectionBuilt(key) {
  return !CONSULT_SECTIONS_COMING_SOON.includes(key);
}
var CONSULT_DEFAULT_SECTIONS_ON = CONSULT_SECTIONS.filter(
  (k) => isConsultSectionBuilt(k) && !CONSULT_BLOCK_ONLY_SECTIONS.includes(k)
);
var CONSULT_FINDINGS_MAX = 20;
var CONSULT_FINDING_TEXT_MAX = 300;
var CONSULT_GALLERY_PICKS_MAX = 6;
var CONSULT_FINANCING_MAX = 4;
var CONSULT_NEXT_STEP_MAX = 500;
var CONSULT_PRESENTER_NOTES_MAX = 2e3;
var ConsultTooth = import_zod6.z.number().int().refine((t) => t >= 1 && t <= 32 || t >= 101 && t <= 120, "Not a tooth number");
var TcConsultFinding = import_zod6.z.object({
  text: import_zod6.z.string().trim().min(1).max(CONSULT_FINDING_TEXT_MAX),
  teeth: import_zod6.z.array(ConsultTooth).max(32)
}).strict();
var TcConsultFinancingChoice = import_zod6.z.object({
  providerKey: import_zod6.z.string().min(1).max(60),
  termMonths: import_zod6.z.number().int().min(1).max(120)
}).strict();
function noDuplicates(key) {
  return (list) => new Set(list.map(key)).size === list.length;
}
var TcConsultDocumentFields = import_zod6.z.object({
  sectionsOn: import_zod6.z.array(ConsultSectionKey).max(CONSULT_SECTIONS.length).refine(noDuplicates((k) => k), "A section is listed twice").refine((list) => list.every(isConsultSectionBuilt), "A coming-soon section cannot be switched on"),
  findings: import_zod6.z.array(TcConsultFinding).max(CONSULT_FINDINGS_MAX),
  galleryPicks: import_zod6.z.array(Uuid).max(CONSULT_GALLERY_PICKS_MAX).refine(noDuplicates((id) => id), "A gallery case is picked twice"),
  financingChoices: import_zod6.z.array(TcConsultFinancingChoice).max(CONSULT_FINANCING_MAX).refine(
    noDuplicates((c) => `${c.providerKey}|${c.termMonths}`),
    "A financing option is chosen twice"
  ),
  showPayInFull: import_zod6.z.boolean(),
  nextStep: import_zod6.z.string().max(CONSULT_NEXT_STEP_MAX),
  /** PRIVATE to the presenter — never shown to the patient. */
  presenterNotes: import_zod6.z.string().max(CONSULT_PRESENTER_NOTES_MAX),
  /** CB-T: the case type the consult was filled from (null = not picked yet). */
  caseType: ConsultCaseType.nullable(),
  /** CB-T: the coordinator's only typing — shown to the patient. Plain text. */
  personalNote: ConsultPersonalNote,
  /**
   * CB-T: the chosen content blocks, in presenting order. The server checks
   * each is this office's, fits the case type, and is approved and enabled.
   */
  blocks: import_zod6.z.array(ConsultBlockKey).max(CONSULT_BLOCKS_MAX).refine(noDuplicates((k) => k), "A content block is chosen twice")
}).strict();
function consultDocumentRule(d) {
  return d.caseType !== null || d.blocks.length === 0;
}
var CONSULT_DOCUMENT_RULE_ISSUE = { message: "Pick a case type before choosing content blocks", path: ["blocks"] };
var TcConsultDocument = TcConsultDocumentFields.refine(consultDocumentRule, CONSULT_DOCUMENT_RULE_ISSUE);
var TcConsult = TcConsultDocumentFields.extend({
  caseId: Uuid,
  officeId: OfficeId,
  version: import_zod6.z.number().int().min(0),
  createdAt: IsoTimestamp.nullable(),
  createdBy: ShortText.nullable(),
  updatedAt: IsoTimestamp.nullable(),
  updatedBy: ShortText.nullable(),
  /**
   * CB-T: chosen blocks the READ left out because they can no longer be used
   * (no longer approved, disabled, removed, or not fitting the case type). The
   * builder says so; the next save stores the narrowed list. Never stored.
   */
  droppedBlocks: import_zod6.z.array(ConsultBlockKey).max(CONSULT_BLOCKS_MAX).default([])
}).strict().refine(consultDocumentRule, CONSULT_DOCUMENT_RULE_ISSUE);
var TcConsultSaveRequest = TcConsultDocumentFields.extend({
  baseVersion: import_zod6.z.number().int().min(0)
}).strict().refine(consultDocumentRule, CONSULT_DOCUMENT_RULE_ISSUE);
function defaultConsultDocument() {
  return {
    sectionsOn: [...CONSULT_DEFAULT_SECTIONS_ON],
    findings: [],
    galleryPicks: [],
    financingChoices: [],
    showPayInFull: true,
    nextStep: "",
    presenterNotes: "",
    caseType: null,
    personalNote: "",
    blocks: []
  };
}
var TC_CONSULT_ERROR_CODES = [
  "CONSULT_VERSION_CONFLICT",
  // 409 — someone saved since this document was loaded
  "GALLERY_PICK_UNKNOWN",
  // 400 — not a gallery case of THIS office
  "GALLERY_PICK_SIMULATED",
  // 400 — an AI smile simulation, not a real result
  "GALLERY_PICK_NOT_CONSENTED",
  // 400 — the case has no consent on file
  // CB-T — a consult save's content blocks:
  "CONSULT_BLOCK_UNKNOWN",
  // 400 (404 on a content-library route) — not a block of THIS office
  "CONSULT_BLOCK_NOT_APPROVED",
  // 400 — its current wording is not approved (or the approval is outdated)
  "CONSULT_BLOCK_DISABLED",
  // 400 — the office disabled it
  "CONSULT_BLOCK_WRONG_CASE_TYPE",
  // 400 — it does not fit the consult's case type
  "CONSULT_BLOCK_KIND_LIMIT",
  // 400 — too many blocks of one kind (one intro, one education, four if-we-wait, one next steps)
  // CB-T — the content library routes:
  "CONSULT_CONTENT_VERSION_CONFLICT",
  // 409 — the block changed since it was loaded
  "CONSULT_BLOCK_KIND_MISMATCH",
  // 400 — new wording of a different kind than the block
  "CONSULT_BLOCK_NOT_SHIPPED",
  // 400 — "Use CareIN's wording" on the office's own block
  "CONSULT_BLOCK_NOT_CUSTOM",
  // 400 — case types sent for one of CareIN's blocks
  "CONSULT_CUSTOM_BLOCK_CAP",
  // 409 — the office already has CONSULT_CUSTOM_BLOCKS_MAX blocks of its own
  "CONSULT_BLOCK_NEEDS_ATTENTION"
  // 400 — "Approve as written" on office wording that fails today's rules: fix it first
];
var TC_CONSULT_ERROR = {
  CONSULT_VERSION_CONFLICT: "CONSULT_VERSION_CONFLICT",
  GALLERY_PICK_UNKNOWN: "GALLERY_PICK_UNKNOWN",
  GALLERY_PICK_SIMULATED: "GALLERY_PICK_SIMULATED",
  GALLERY_PICK_NOT_CONSENTED: "GALLERY_PICK_NOT_CONSENTED",
  CONSULT_BLOCK_UNKNOWN: "CONSULT_BLOCK_UNKNOWN",
  CONSULT_BLOCK_NOT_APPROVED: "CONSULT_BLOCK_NOT_APPROVED",
  CONSULT_BLOCK_DISABLED: "CONSULT_BLOCK_DISABLED",
  CONSULT_BLOCK_WRONG_CASE_TYPE: "CONSULT_BLOCK_WRONG_CASE_TYPE",
  CONSULT_BLOCK_KIND_LIMIT: "CONSULT_BLOCK_KIND_LIMIT",
  CONSULT_CONTENT_VERSION_CONFLICT: "CONSULT_CONTENT_VERSION_CONFLICT",
  CONSULT_BLOCK_KIND_MISMATCH: "CONSULT_BLOCK_KIND_MISMATCH",
  CONSULT_BLOCK_NOT_SHIPPED: "CONSULT_BLOCK_NOT_SHIPPED",
  CONSULT_BLOCK_NOT_CUSTOM: "CONSULT_BLOCK_NOT_CUSTOM",
  CONSULT_CUSTOM_BLOCK_CAP: "CONSULT_CUSTOM_BLOCK_CAP",
  CONSULT_BLOCK_NEEDS_ATTENTION: "CONSULT_BLOCK_NEEDS_ATTENTION"
};

// shared/tc/rows.ts
function caseToRows(tcCase, newId) {
  const c = tcCase;
  const office = c.officeId;
  const caseRow = {
    case_id: c.caseId,
    legacy_id: c.legacyId,
    office_id: office,
    patient_name: c.patientName,
    patient_age: c.patientAge,
    phone: c.phone,
    email: c.email,
    od_patient_id: c.odPatientId,
    case_type: c.caseType,
    category: c.category,
    status: c.status,
    urgency: c.urgency,
    doctor_name: c.doctorName,
    diagnosing_provider: c.diagnosingProvider,
    assigned_tc: c.assignedTc,
    case_value_cents: c.caseValueCents,
    readiness_score: c.readinessScore,
    financing_status: c.financingStatus,
    preferred_financing_provider: c.preferredFinancingProvider,
    decision_makers: c.decisionMakers,
    financial_situation: c.financialSituation,
    key_motivators: c.keyMotivators,
    contact_preference: c.contactPreference,
    best_time_to_reach: c.bestTimeToReach,
    notes: c.notes,
    referral_source: c.referralSource,
    lost_reason: c.lostReason,
    diagnosed_date: c.diagnosedDate,
    status_changed_at: c.statusChangedAt,
    nurture_cadence: c.nurtureCadence,
    in_long_tail_mode: c.inLongTailMode,
    nurture_enrolled_at: c.nurtureEnrolledAt,
    nurture_phase_changed_at: c.nurturePhaseChangedAt,
    nurture_phase1_days_override: c.nurturePhase1DaysOverride,
    nurture_phase2_days_override: c.nurturePhase2DaysOverride,
    nurture_unsubscribed: c.nurtureUnsubscribed
  };
  const phaseRows = [];
  const itemRows = [];
  for (const p of c.phases) {
    phaseRows.push({
      phase_id: p.phaseId,
      case_id: c.caseId,
      office_id: office,
      position: p.position,
      name: p.name,
      description: p.description
    });
    for (const it of p.items) {
      itemRows.push({
        item_id: it.itemId,
        phase_id: p.phaseId,
        case_id: c.caseId,
        office_id: office,
        position: it.position,
        legacy_item_id: it.legacyItemId,
        od_proc_num: it.odProcNum,
        tooth: it.tooth,
        procedure_name: it.procedureName,
        patient_description: it.patientDescription,
        fee_cents: it.feeCents,
        insurance_est_cents: it.insuranceEstCents,
        patient_portion_cents: it.patientPortionCents,
        urgency: it.urgency,
        time_estimate: it.timeEstimate,
        benefits: it.benefits,
        risks_of_delay: it.risksOfDelay,
        expected_outcome: it.expectedOutcome
      });
    }
  }
  const objectionRows = c.objections.map((o) => ({
    objection_id: o.objectionId,
    case_id: c.caseId,
    office_id: office,
    category: o.category,
    note: o.note,
    patient_words: o.patientWords,
    logged_at: o.loggedAt
  }));
  const followupRows = c.followups.map((f) => ({
    followup_id: f.followupId,
    case_id: c.caseId,
    office_id: office,
    kind: f.kind,
    due_date: f.dueDate,
    channel: f.channel,
    status: f.status,
    talking_point: f.talkingPoint,
    outcome_note: f.outcomeNote,
    completed_at: f.completedAt,
    completed_by: f.completedBy,
    source: f.source,
    patient_responded: f.patientResponded,
    nurture_type: f.nurtureType,
    legacy_id: f.legacyId,
    owner: f.owner
  }));
  const eventRows = c.events.map((e) => ({
    event_id: e.eventId,
    case_id: c.caseId,
    office_id: office,
    ts: e.ts,
    type: e.type,
    description: e.description,
    actor: e.actor,
    detail: e.detail,
    legacy_id: e.legacyId,
    source_call_id: e.sourceCallId
  }));
  const hygieneIntakeRow = c.hygieneIntake ? {
    intake_id: newId(),
    case_id: c.caseId,
    office_id: office,
    submitted_by: c.hygieneIntake.submittedBy,
    submitted_by_name: c.hygieneIntake.submittedByName,
    // Falls back to the signed-in user's display name when the form did not
    // carry a pick, so a row is never attributed to nobody.
    hygienist_name: c.hygieneIntake.hygienistName || c.hygieneIntake.submittedByName,
    submitted_at: c.hygieneIntake.submittedAt,
    operatory: c.hygieneIntake.operatory,
    visit_date: c.hygieneIntake.visitDate,
    provider_seen: c.hygieneIntake.providerSeen,
    chief_concern: c.hygieneIntake.chiefConcern,
    perio_status: c.hygieneIntake.perioStatus,
    recall_type: c.hygieneIntake.recallType,
    radiographs: c.hygieneIntake.radiographs,
    intraoral_photos_taken: c.hygieneIntake.intraoralPhotosTaken,
    areas_of_concern: c.hygieneIntake.areasOfConcern,
    suspected_treatment: c.hygieneIntake.suspectedTreatment,
    hygienist_recommendation: c.hygieneIntake.hygienistRecommendation,
    insurance_noted: c.hygieneIntake.insuranceNoted,
    patient_interest_level: c.hygieneIntake.patientInterestLevel,
    flag_urgent: c.hygieneIntake.flagUrgent,
    ortho_screening: c.hygieneIntake.orthoScreening,
    existing_tx: c.hygieneIntake.existingTx,
    collect_at_checkout: c.hygieneIntake.collectAtCheckout,
    records_needed: c.hygieneIntake.records
  } : null;
  return { caseRow, phaseRows, itemRows, objectionRows, followupRows, eventRows, hygieneIntakeRow };
}
function caseFromRows(rows) {
  const { caseRow, phaseRows, itemRows, objectionRows, followupRows, eventRows, hygieneIntakeRow } = rows;
  const itemsByPhase = /* @__PURE__ */ new Map();
  for (const it of itemRows) {
    const list = itemsByPhase.get(it.phase_id) ?? [];
    list.push(it);
    itemsByPhase.set(it.phase_id, list);
  }
  return TcCase.parse({
    caseId: caseRow.case_id,
    legacyId: caseRow.legacy_id,
    officeId: caseRow.office_id,
    patientName: caseRow.patient_name,
    patientAge: caseRow.patient_age,
    phone: caseRow.phone,
    email: caseRow.email,
    odPatientId: caseRow.od_patient_id,
    caseType: caseRow.case_type,
    category: caseRow.category,
    status: caseRow.status,
    urgency: caseRow.urgency,
    doctorName: caseRow.doctor_name,
    diagnosingProvider: caseRow.diagnosing_provider,
    assignedTc: caseRow.assigned_tc,
    caseValueCents: caseRow.case_value_cents,
    readinessScore: caseRow.readiness_score,
    financingStatus: caseRow.financing_status,
    preferredFinancingProvider: caseRow.preferred_financing_provider,
    decisionMakers: caseRow.decision_makers,
    financialSituation: caseRow.financial_situation,
    keyMotivators: caseRow.key_motivators,
    contactPreference: caseRow.contact_preference,
    bestTimeToReach: caseRow.best_time_to_reach,
    notes: caseRow.notes,
    referralSource: caseRow.referral_source,
    lostReason: caseRow.lost_reason,
    diagnosedDate: caseRow.diagnosed_date,
    statusChangedAt: caseRow.status_changed_at,
    nurtureCadence: caseRow.nurture_cadence,
    inLongTailMode: caseRow.in_long_tail_mode,
    nurtureEnrolledAt: caseRow.nurture_enrolled_at,
    nurturePhaseChangedAt: caseRow.nurture_phase_changed_at,
    nurturePhase1DaysOverride: caseRow.nurture_phase1_days_override,
    nurturePhase2DaysOverride: caseRow.nurture_phase2_days_override,
    nurtureUnsubscribed: caseRow.nurture_unsubscribed,
    phases: [...phaseRows].sort((a, b) => a.position - b.position).map((p) => ({
      phaseId: p.phase_id,
      position: p.position,
      name: p.name,
      description: p.description,
      items: (itemsByPhase.get(p.phase_id) ?? []).sort((a, b) => a.position - b.position).map((it) => ({
        itemId: it.item_id,
        legacyItemId: it.legacy_item_id,
        odProcNum: it.od_proc_num,
        position: it.position,
        tooth: it.tooth,
        procedureName: it.procedure_name,
        patientDescription: it.patient_description,
        feeCents: it.fee_cents,
        insuranceEstCents: it.insurance_est_cents,
        patientPortionCents: it.patient_portion_cents,
        urgency: it.urgency,
        timeEstimate: it.time_estimate,
        benefits: it.benefits,
        risksOfDelay: it.risks_of_delay,
        expectedOutcome: it.expected_outcome
      }))
    })),
    objections: objectionRows.map((o) => ({
      objectionId: o.objection_id,
      category: o.category,
      note: o.note,
      patientWords: o.patient_words,
      loggedAt: o.logged_at
    })),
    followups: followupRows.map((f) => ({
      followupId: f.followup_id,
      legacyId: f.legacy_id,
      kind: f.kind,
      dueDate: f.due_date,
      channel: f.channel,
      status: f.status,
      talkingPoint: f.talking_point,
      outcomeNote: f.outcome_note,
      completedAt: f.completed_at,
      completedBy: f.completed_by,
      source: f.source,
      patientResponded: f.patient_responded,
      nurtureType: f.nurture_type,
      owner: f.owner ?? null
    })),
    events: eventRows.map((e) => ({
      eventId: e.event_id,
      legacyId: e.legacy_id,
      ts: e.ts,
      type: e.type,
      description: e.description,
      actor: e.actor,
      detail: e.detail,
      sourceCallId: e.source_call_id
    })),
    hygieneIntake: hygieneIntakeRow ? {
      submittedBy: hygieneIntakeRow.submitted_by,
      submittedByName: hygieneIntakeRow.submitted_by_name,
      submittedAt: hygieneIntakeRow.submitted_at,
      operatory: hygieneIntakeRow.operatory,
      visitDate: hygieneIntakeRow.visit_date,
      providerSeen: hygieneIntakeRow.provider_seen,
      chiefConcern: hygieneIntakeRow.chief_concern,
      perioStatus: hygieneIntakeRow.perio_status,
      recallType: hygieneIntakeRow.recall_type,
      radiographs: hygieneIntakeRow.radiographs,
      intraoralPhotosTaken: hygieneIntakeRow.intraoral_photos_taken,
      areasOfConcern: hygieneIntakeRow.areas_of_concern,
      suspectedTreatment: hygieneIntakeRow.suspected_treatment,
      hygienistRecommendation: hygieneIntakeRow.hygienist_recommendation,
      insuranceNoted: hygieneIntakeRow.insurance_noted,
      patientInterestLevel: hygieneIntakeRow.patient_interest_level,
      flagUrgent: hygieneIntakeRow.flag_urgent,
      orthoScreening: hygieneIntakeRow.ortho_screening ?? null,
      existingTx: hygieneIntakeRow.existing_tx ?? null,
      collectAtCheckout: hygieneIntakeRow.collect_at_checkout ?? null,
      records: hygieneIntakeRow.records_needed ?? null
    } : null
  });
}
function preauthToRow(p) {
  return {
    preauth_id: p.preauthId,
    legacy_id: p.legacyId,
    office_id: p.officeId,
    case_id: p.caseId,
    patient_name: p.patientName,
    phone: p.phone,
    email: p.email,
    od_patient_id: p.odPatientId,
    preauth_type: p.preauthType,
    description: p.description,
    insurance_carrier: p.insuranceCarrier,
    status: p.status,
    doctor_name: p.doctorName,
    submitted_date: p.submittedDate,
    decision_date: p.decisionDate,
    reference_number: p.referenceNumber,
    notes: p.notes
  };
}
function templateToRow(t) {
  return {
    template_id: t.templateId,
    legacy_id: t.legacyId,
    office_id: t.officeId,
    name: t.name,
    category: t.category,
    subject: t.subject,
    preheader: t.preheader,
    blocks: t.blocks,
    is_seed: t.isSeed
  };
}
function communicationToRow(c) {
  return {
    comm_id: c.commId,
    legacy_id: c.legacyId,
    office_id: c.officeId,
    case_id: c.caseId,
    template_id: c.templateId,
    template_name: c.templateName,
    sender: c.sender,
    sender_name: c.senderName,
    to_email: c.toEmail,
    subject: c.subject,
    status: c.status,
    provider_message_id: c.providerMessageId,
    error: c.error,
    sent_at: c.sentAt
  };
}
function galleryToRow(g) {
  return {
    gallery_id: g.galleryId,
    legacy_id: g.legacyId,
    office_id: g.officeId,
    title: g.title,
    category: g.category,
    description: g.description,
    doctor_name: g.doctorName,
    before_blob_key: g.beforeBlobKey,
    after_blob_key: g.afterBlobKey,
    created_at: g.createdAt
  };
}
function simulationToRow(s) {
  return {
    sim_id: s.simId,
    legacy_id: s.legacyId,
    office_id: s.officeId,
    case_id: s.caseId,
    treatment_type: s.treatmentType,
    prompt: s.prompt,
    original_blob_key: s.originalBlobKey,
    result_blob_key: s.resultBlobKey,
    saved_to_gallery: s.savedToGallery,
    gallery_id: s.galleryId,
    created_by: s.createdBy,
    created_at: s.createdAt
  };
}
function userMapEntryToRow(u) {
  return {
    legacy_user_id: u.legacyUserId,
    platform_email: u.platformEmail,
    display_name: u.displayName,
    legacy_role: u.legacyRole
  };
}

// shared/tc/messaging.ts
var import_zod7 = __toESM(require_zod(), 1);
var IsoTimestamp2 = import_zod7.z.string().datetime({ offset: true });
var MessageDirection = import_zod7.z.enum(["outbound", "inbound"]);
var MessageChannel = import_zod7.z.enum(["sms", "email"]);
var MessageStatus = import_zod7.z.enum([
  "draft",
  "queued",
  "sending",
  "sent",
  "delivered",
  "failed",
  "received",
  "skipped",
  "scheduled"
]);
var SENDABLE_MESSAGE_STATUSES = ["draft"];
var MessageSkipReason = import_zod7.z.enum(["manual", "case_terminal", "opted_out", "stopped_by_user"]);
var ConsentState = import_zod7.z.enum(["opted_in", "opted_out", "unknown"]);
var ConsentSource = import_zod7.z.enum(["od", "stop_keyword", "manual", "unsubscribe_link"]);
var OdTextConsent = import_zod7.z.enum([
  "yes",
  "no",
  "unknown",
  "unavailable",
  "not_linked",
  "not_checked"
]);
var MessageBlockCode = import_zod7.z.enum([
  // consent gate (server-side, fail closed; every one is audited)
  "CONSENT_OPTED_OUT",
  "OD_TEXT_CONSENT_NO",
  "OD_CONSENT_UNAVAILABLE",
  "QUIET_HOURS"
]);
var TcMessage = import_zod7.z.object({
  messageId: Uuid,
  officeId: OfficeId,
  caseId: Uuid.nullable(),
  direction: MessageDirection,
  channel: MessageChannel,
  toAddress: import_zod7.z.string().max(320).nullable(),
  // PHI
  fromAddress: import_zod7.z.string().max(320).nullable(),
  // PHI on inbound
  body: import_zod7.z.string().max(8e3),
  // PHI
  subject: import_zod7.z.string().max(300).nullable(),
  // email only
  templateId: import_zod7.z.string().max(120).nullable(),
  status: MessageStatus,
  provider: import_zod7.z.string().max(60).nullable(),
  providerMessageId: import_zod7.z.string().max(200).nullable(),
  error: import_zod7.z.string().max(2e3).nullable(),
  createdBy: import_zod7.z.string().max(320).nullable(),
  sentBy: import_zod7.z.string().max(320).nullable(),
  createdAt: IsoTimestamp2,
  sentAt: IsoTimestamp2.nullable(),
  /**
   * (item 40) Email only: this draft was built from a template in the email
   * template library, so it is sent with that template's layout (a snapshot
   * taken when the draft was written). Its body text is then a read-only
   * plain-text view of that layout; only the subject can be edited.
   */
  emailTemplated: import_zod7.z.boolean().default(false),
  /**
   * (EL-2c) A library nurture email's planned send time (draft or scheduled),
   * Mon–Fri 09:00–16:00 office time. null for every other message.
   */
  scheduledFor: IsoTimestamp2.nullable().default(null),
  /** (EL-2c) Who approved it word for word, and when. Set exactly while `scheduled`. */
  approvedBy: import_zod7.z.string().max(320).nullable().default(null),
  approvedAt: IsoTimestamp2.nullable().default(null),
  /** (EL-2c) Why it was skipped; null otherwise (and on rows skipped before EL-2c). */
  skipReason: MessageSkipReason.nullable().default(null)
});
var TcContactConsent = import_zod7.z.object({
  consentId: Uuid,
  officeId: OfficeId,
  channel: MessageChannel,
  address: import_zod7.z.string().max(320),
  // PHI
  state: ConsentState,
  source: ConsentSource,
  note: import_zod7.z.string().max(2e3).nullable(),
  updatedBy: import_zod7.z.string().max(320).nullable(),
  updatedAt: IsoTimestamp2
});
var ChannelUnavailableReason = import_zod7.z.enum(["switched_off", "not_configured", "office_not_configured"]);
var ChannelReadiness = import_zod7.z.object({
  channel: MessageChannel,
  /** The case has a usable address for this channel (server-normalized). */
  address: import_zod7.z.string().max(320).nullable(),
  // PHI
  /** Is a provider adapter connected for this channel IN THIS OFFICE? (per office since item 39) */
  adapterEnabled: import_zod7.z.boolean(),
  /** Why not, when adapterEnabled is false; null when connected. (item 39) */
  adapterReason: ChannelUnavailableReason.nullable().default(null),
  consentState: ConsentState,
  odTextConsent: OdTextConsent,
  /** SMS only: inside 21:00–08:00 America/Chicago right now. */
  quietHours: import_zod7.z.boolean(),
  /** The block a Send would hit right now, or null if the gate would pass. */
  blockCode: MessageBlockCode.nullable()
});
var DraftMessageBody = import_zod7.z.object({
  caseId: Uuid,
  channel: MessageChannel,
  body: import_zod7.z.string().trim().min(1).max(8e3).optional(),
  subject: import_zod7.z.string().trim().min(1).max(300).optional(),
  followupId: Uuid.optional(),
  /**
   * (item 40) Email only: build the draft from this email-library template
   * (tc_email_templates, same office). The server snapshots the template's
   * blocks and subject, filled with the patient's first name and the
   * practice's details only. A body sent alongside is refused.
   */
  emailTemplateId: Uuid.optional()
}).strict();
var EditDraftBody = import_zod7.z.object({
  body: import_zod7.z.string().trim().min(1).max(8e3),
  subject: import_zod7.z.string().trim().min(1).max(300).nullable().optional()
}).strict();
var RecordOptOutBody = import_zod7.z.object({
  caseId: Uuid,
  channel: MessageChannel,
  note: import_zod7.z.string().trim().max(2e3).optional()
}).strict();
var RenderEmailBody = import_zod7.z.union([
  import_zod7.z.object({ messageId: Uuid }).strict(),
  import_zod7.z.object({ caseId: Uuid, templateId: Uuid }).strict()
]);
var RenderedEmailResult = import_zod7.z.object({
  subject: import_zod7.z.string().max(300),
  html: import_zod7.z.string(),
  text: import_zod7.z.string()
});
var CommunicationSendBody = import_zod7.z.object({
  caseId: Uuid,
  templateId: Uuid,
  subject: import_zod7.z.string().trim().min(1).max(300).optional()
}).strict();

// shared/tc/emailRender.ts
var EMAIL_MERGE_TOKENS = [
  "patient.firstName",
  "practice.name",
  "practice.phone",
  "practice.address",
  "sender.name",
  "sender.email"
];
var TOKEN_RE = /\{\{\s*([a-zA-Z_][\w.]*)\s*\}\}/g;
function isMergeToken(name) {
  return EMAIL_MERGE_TOKENS.includes(name);
}
function fillMergeTokens(text, values) {
  if (typeof text !== "string" || text === "") return "";
  return text.replace(TOKEN_RE, (_m, name) => {
    if (!isMergeToken(name)) return "";
    const v = values[name];
    return typeof v === "string" ? v : "";
  });
}
function escapeHtml(text) {
  return String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
var HEX_RE = /^#[0-9a-fA-F]{6}$/;
function color(v, fallback) {
  return typeof v === "string" && HEX_RE.test(v) ? v : fallback;
}
function safeUrl(v, allowed = ["https:", "http:"]) {
  if (typeof v !== "string" || v.trim() === "") return null;
  let u;
  try {
    u = new URL(v.trim());
  } catch {
    return null;
  }
  if (!allowed.includes(u.protocol)) return null;
  if (u.username || u.password) return null;
  return u.toString();
}
function num(v, fallback, min, max) {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.round(v)));
}
function str(v, fallback = "", maxLen = 2e4) {
  return typeof v === "string" ? v.slice(0, maxLen) : fallback;
}
function bool(v, fallback) {
  return typeof v === "boolean" ? v : fallback;
}
function align(v, fallback) {
  return v === "left" || v === "center" || v === "right" ? v : fallback;
}
function htmlToPlainText(html) {
  if (typeof html !== "string") return "";
  return html.replace(/<br\s*\/?>/gi, "\n").replace(/<li[^>]*>/gi, "\u2022 ").replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, "\n").replace(/<[^>]*>?/g, "").replace(/&nbsp;/gi, " ").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&amp;/gi, "&").replace(/\n{3,}/g, "\n\n").trim();
}
var SIGNATURE_SOURCE_TEXT = {
  practice: "{{practice.name}}",
  doctor: "{{doctor.name}}",
  tc: "{{sender.name}}"
};
function asRecord(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? v : null;
}
function readBlock(raw, values) {
  const b = asRecord(raw);
  if (!b) return null;
  const fill = (v, max = 2e4) => fillMergeTokens(str(v, "", max), values).trim();
  switch (b.type) {
    case "header": {
      const logoUrl = safeUrl(b.logoUrl);
      const headline = fill(b.headline, 120);
      const subhead = fill(b.subhead, 160);
      if (!logoUrl && !headline && !subhead) return null;
      return {
        type: "header",
        logoUrl,
        logoWidth: num(b.logoWidth, 140, 40, 320),
        headline,
        subhead,
        bgColor: color(b.bgColor, "#ffffff"),
        textColor: color(b.textColor, "#0f172a"),
        align: align(b.align, "center")
      };
    }
    case "text": {
      const text = fillMergeTokens(htmlToPlainText(b.html), values).trim();
      if (!text) return null;
      return {
        type: "text",
        text,
        bgColor: color(b.bgColor, "#ffffff"),
        textColor: color(b.textColor, "#0f172a"),
        fontSize: num(b.fontSize, 15, 10, 28)
      };
    }
    case "image": {
      const src = safeUrl(b.src);
      if (!src) return null;
      return {
        type: "image",
        src,
        alt: fill(b.alt, 200),
        width: num(b.width, 560, 80, 600),
        align: align(b.align, "center"),
        href: safeUrl(b.href),
        bgColor: color(b.bgColor, "#ffffff")
      };
    }
    case "button": {
      const href = safeUrl(b.href, ["https:", "http:", "mailto:", "tel:"]);
      const label = fill(b.label, 60) || "Learn more";
      if (!href) return null;
      return {
        type: "button",
        label,
        href,
        bgColor: color(b.bgColor, "#0ea5b8"),
        textColor: color(b.textColor, "#ffffff"),
        align: align(b.align, "center"),
        fullWidth: bool(b.fullWidth, false)
      };
    }
    case "highlight": {
      const treatment = fill(b.treatment, 240);
      const totalFee = fill(b.totalFee, 40);
      const patientOwes = fill(b.patientOwes, 40);
      const showFinancing = bool(b.showFinancing, true);
      const monthly = showFinancing ? fill(b.monthly, 40) : "";
      if (!treatment && !totalFee && !patientOwes && !monthly) return null;
      return {
        type: "highlight",
        title: fill(b.title, 80),
        treatment,
        totalFee,
        patientOwes,
        monthly,
        showFinancing,
        accentColor: color(b.accentColor, "#0ea5b8")
      };
    }
    case "signature": {
      const source = b.source === "practice" || b.source === "doctor" || b.source === "tc" || b.source === "custom" ? b.source : "doctor";
      const name = source === "custom" ? fill(b.customText, 400) : fillMergeTokens(SIGNATURE_SOURCE_TEXT[source], values).trim();
      const phone = bool(b.showPhone, true) ? fillMergeTokens("{{practice.phone}}", values).trim() : "";
      const email = bool(b.showEmail, true) ? fillMergeTokens("{{sender.email}}", values).trim() : "";
      if (!name && !phone && !email) return null;
      return { type: "signature", name, phone, email };
    }
    case "divider":
      return {
        type: "divider",
        color: color(b.color, "#e2e8f0"),
        thickness: num(b.thickness, 1, 1, 8),
        spacing: num(b.spacing, 16, 0, 48)
      };
    case "footer": {
      const address = bool(b.showAddress, true) ? fillMergeTokens("{{practice.address}}", values).trim() : "";
      const phone = bool(b.showPhone, true) ? fillMergeTokens("{{practice.phone}}", values).trim() : "";
      const fineText = fill(b.fineText, 400);
      if (!address && !phone && !fineText) return null;
      return {
        type: "footer",
        address,
        phone,
        fineText,
        bgColor: color(b.bgColor, "#f8fafc"),
        textColor: color(b.textColor, "#64748b")
      };
    }
    default:
      return null;
  }
}
function readBlocks(raw, values) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw.slice(0, 40)) {
    try {
      const b = readBlock(item, values);
      if (b) out.push(b);
    } catch {
    }
  }
  return out;
}
function fillBlockTokens(raw, values) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).map((item) => {
    const b = asRecord(item);
    if (!b) return item;
    const copy = {};
    for (const [k, v] of Object.entries(b)) {
      copy[k] = typeof v === "string" && k !== "type" && k !== "id" ? fillMergeTokens(v, values) : v;
    }
    return copy;
  });
}
var FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
function lines(text) {
  return escapeHtml(text).replace(/\r?\n/g, "<br>");
}
function paragraphs(text, style) {
  return text.split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p style="margin:0 0 12px 0;${style}">${lines(p)}</p>`).join("");
}
function row(inner, bg, padding, extra = "") {
  return `<tr><td style="background-color:${bg};padding:${padding};${extra}">${inner}</td></tr>`;
}
function blockHtml(b) {
  switch (b.type) {
    case "header": {
      const logo = b.logoUrl ? `<img src="${escapeHtml(b.logoUrl)}" alt="" width="${b.logoWidth}" style="width:${b.logoWidth}px;max-width:100%;display:inline-block;margin-bottom:12px;border:0">` : "";
      const headline = b.headline ? `<div style="font-size:22px;font-weight:700;line-height:1.3;color:${b.textColor}">${lines(b.headline)}</div>` : "";
      const subhead = b.subhead ? `<div style="font-size:14px;margin-top:4px;color:${b.textColor}">${lines(b.subhead)}</div>` : "";
      return row(logo + headline + subhead, b.bgColor, "24px 32px", `text-align:${b.align}`);
    }
    case "text":
      return row(
        paragraphs(b.text, `color:${b.textColor};font-size:${b.fontSize}px;line-height:1.6`),
        b.bgColor,
        "16px 32px"
      );
    case "image": {
      const img = `<img src="${escapeHtml(b.src)}" alt="${escapeHtml(b.alt)}" width="${b.width}" style="width:${b.width}px;max-width:100%;display:inline-block;border:0;border-radius:4px">`;
      const inner = b.href ? `<a href="${escapeHtml(b.href)}">${img}</a>` : img;
      return row(inner, b.bgColor, "12px 32px", `text-align:${b.align}`);
    }
    case "button": {
      const display = b.fullWidth ? "block" : "inline-block";
      const a = `<a href="${escapeHtml(b.href)}" style="display:${display};background-color:${b.bgColor};color:${b.textColor};padding:12px 28px;border-radius:8px;font-size:15px;font-weight:600;text-align:center;text-decoration:none">${escapeHtml(b.label)}</a>`;
      return row(a, "#ffffff", "12px 32px", `text-align:${b.align}`);
    }
    case "highlight": {
      const line2 = (label, value) => value ? `<tr><td style="color:#64748b;font-size:14px;padding:2px 0">${escapeHtml(label)}</td><td style="font-weight:600;font-size:14px;text-align:right;padding:2px 0">${escapeHtml(value)}</td></tr>` : "";
      const inner = `<div style="border:1px solid #e2e8f0;border-left:4px solid ${b.accentColor};border-radius:8px;padding:16px 20px;color:#0f172a">` + (b.title ? `<div style="font-size:13px;font-weight:700;color:${b.accentColor};text-transform:uppercase;letter-spacing:0.04em">${escapeHtml(b.title)}</div>` : "") + (b.treatment ? `<div style="font-size:15px;margin-top:6px">${lines(b.treatment)}</div>` : "") + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px">` + line2("Total fee", b.totalFee) + line2("Your portion", b.patientOwes) + (b.showFinancing ? line2("Est. monthly", b.monthly) : "") + `</table></div>`;
      return row(inner, "#ffffff", "12px 32px");
    }
    case "signature": {
      const inner = (b.name ? `<div style="font-weight:600">${lines(b.name)}</div>` : "") + (b.phone ? `<div style="color:#64748b">${escapeHtml(b.phone)}</div>` : "") + (b.email ? `<div style="color:#64748b">${escapeHtml(b.email)}</div>` : "");
      return row(inner, "#ffffff", "16px 32px", "color:#0f172a;font-size:14px;line-height:1.6");
    }
    case "divider":
      return row(
        `<div style="border-top:${b.thickness}px solid ${b.color};font-size:0;line-height:0">&nbsp;</div>`,
        "#ffffff",
        `${b.spacing}px 32px`
      );
    case "footer": {
      const inner = (b.address ? `<div>${lines(b.address)}</div>` : "") + (b.phone ? `<div>${escapeHtml(b.phone)}</div>` : "") + (b.fineText ? `<div style="margin-top:8px">${lines(b.fineText)}</div>` : "");
      return row(inner, b.bgColor, "20px 32px", `color:${b.textColor};font-size:12px;line-height:1.6;text-align:center`);
    }
  }
}
function blockText(b) {
  switch (b.type) {
    case "header":
      return [b.headline, b.subhead].filter(Boolean).join("\n");
    case "text":
      return b.text;
    case "image":
      return b.alt;
    case "button":
      return `${b.label}: ${b.href}`;
    case "highlight":
      return [
        b.title,
        b.treatment,
        b.totalFee ? `Total fee: ${b.totalFee}` : "",
        b.patientOwes ? `Your portion: ${b.patientOwes}` : "",
        b.monthly ? `Est. monthly: ${b.monthly}` : ""
      ].filter(Boolean).join("\n");
    case "signature":
      return [b.name, b.phone, b.email].filter(Boolean).join("\n");
    case "divider":
      return "";
    case "footer":
      return [b.address, b.phone, b.fineText].filter(Boolean).join("\n");
  }
}
var EMAIL_TEXT_BODY_MAX = 8e3;
var EMAIL_TEXT_BODY_CEILING = 2e4;
var EMAIL_TEXT_ACTIONS_MAX = 3;
function readActions(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const a of raw.slice(0, EMAIL_TEXT_ACTIONS_MAX)) {
    const r = asRecord(a);
    if (!r) continue;
    const label = str(r.label, "", 80).replace(/[\r\n]+/g, " ").trim();
    const href = safeUrl(r.href, ["https:"]);
    if (label && href) out.push({ label, href });
  }
  return out;
}
function actionRow(a) {
  const link = `<a href="${escapeHtml(a.href)}" style="display:inline-block;background-color:#0f172a;color:#ffffff;padding:12px 28px;border-radius:8px;font-size:15px;font-weight:600;text-align:center;text-decoration:none">${escapeHtml(a.label)}</a>`;
  return row(link, "#ffffff", "8px 32px", "text-align:left");
}
function isCodeAudience(f) {
  return f.audience === "code_request" || f.audience === "plan_code_request";
}
function footerReason(f, name) {
  if (!name) return "";
  if (f.audience === "plan_code_request") {
    return `You are receiving this because a code was requested to open a treatment plan from ${name}. If that was not you, you can ignore this email.`;
  }
  if (f.audience === "code_request") {
    return `You are receiving this because a code was requested to open a referral from ${name}. If that was not you, you can ignore this email.`;
  }
  return f.audience === "referral" ? `You are receiving this email because ${name} sent your office a patient referral.` : `You are receiving this email because you are a patient of ${name}.`;
}
function systemFooterHtml(f) {
  const name = str(f.practiceName, "", 200).trim();
  const contact = [str(f.practiceAddress, "", 400).trim(), str(f.practicePhone, "", 60).trim()].filter(Boolean);
  const link = f.unsubscribeUrl ? safeUrl(f.unsubscribeUrl) : null;
  const unsub = link ? `<a href="${escapeHtml(link)}" style="color:#475569;text-decoration:underline">Unsubscribe from these emails</a>` : `<span style="color:#475569;text-decoration:underline">Unsubscribe from these emails</span>`;
  const reason = footerReason(f, name);
  return `<tr><td style="padding:20px 32px;color:#64748b;font-size:12px;line-height:1.6;text-align:center;font-family:${FONT}">` + (reason ? `<div>${escapeHtml(reason)}</div>` : "") + contact.map((c) => `<div>${lines(c)}</div>`).join("") + (isCodeAudience(f) ? "" : `<div style="margin-top:8px">${unsub}</div>`) + `</td></tr>`;
}
function systemFooterText(f) {
  const name = str(f.practiceName, "", 200).trim();
  const parts = [
    footerReason(f, name),
    str(f.practiceAddress, "", 400).trim(),
    str(f.practicePhone, "", 60).trim(),
    isCodeAudience(f) ? "" : f.unsubscribeUrl ? `Unsubscribe: ${f.unsubscribeUrl}` : "Unsubscribe: (link added when sent)"
  ];
  return parts.filter(Boolean).join("\n");
}
function emailBodyText(content, values) {
  const c = asRecord(content);
  const v = asRecord(values) ?? {};
  if (c && c.kind === "blocks") {
    return readBlocks(c.blocks, v).map(blockText).filter(Boolean).join("\n\n");
  }
  if (c && c.kind === "text") return fillMergeTokens(str(c.body, "", 8e3), v).trim();
  return "";
}
function textBodyLimit(maxChars) {
  return typeof maxChars === "number" && Number.isInteger(maxChars) && maxChars > 0 ? Math.min(maxChars, EMAIL_TEXT_BODY_CEILING) : EMAIL_TEXT_BODY_MAX;
}
function renderEmail(input) {
  const values = asRecord(input && input.values) ?? {};
  const footer = asRecord(input && input.footer) ? input.footer : { practiceName: "", unsubscribeUrl: null };
  const subject = fillMergeTokens(str(input && input.subject, "", 300), values).replace(/[\r\n]+/g, " ").trim();
  const preheader = fillMergeTokens(str(input && input.preheader, "", 300), values).replace(/[\r\n]+/g, " ").trim();
  let bodyRows = "";
  let bodyText = "";
  const content = asRecord(input && input.content);
  if (content && content.kind === "blocks") {
    const blocks = readBlocks(content.blocks, values);
    bodyRows = blocks.map(blockHtml).join("");
    bodyText = blocks.map(blockText).filter(Boolean).join("\n\n");
  } else if (content && content.kind === "text") {
    const raw = str(content.body, "", textBodyLimit(content.maxChars));
    const text2 = (content.literal === true ? raw : fillMergeTokens(raw, values)).trim();
    bodyRows = text2 ? row(paragraphs(text2, "color:#0f172a;font-size:15px;line-height:1.6"), "#ffffff", "24px 32px") : "";
    bodyText = text2;
    const actions = readActions(content.actions);
    bodyRows += actions.map(actionRow).join("");
    if (actions.length) bodyText = [bodyText, actions.map((a) => `${a.label}: ${a.href}`).join("\n")].filter(Boolean).join("\n\n");
    const afterRaw = str(content.after, "", textBodyLimit(content.maxChars));
    const after = (content.literal === true ? afterRaw : fillMergeTokens(afterRaw, values)).trim();
    if (after) {
      bodyRows += row(paragraphs(after, "color:#0f172a;font-size:15px;line-height:1.6"), "#ffffff", "16px 32px 24px 32px");
      bodyText = [bodyText, after].filter(Boolean).join("\n\n");
    }
  }
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head><body style="margin:0;padding:0;background-color:#f1f5f9">` + (preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader)}</div>` : "") + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background-color:#ffffff;border-radius:6px;font-family:${FONT}">` + bodyRows + systemFooterHtml(footer) + `</table></td></tr></table></body></html>`;
  const text = [bodyText, systemFooterText(footer)].filter(Boolean).join("\n\n");
  return { subject, html, text };
}

// shared/tc/nurture.ts
var import_zod9 = __toESM(require_zod(), 1);

// shared/tc/emailLibrary.ts
var import_zod8 = __toESM(require_zod(), 1);
var EMAIL_LIBRARY_NEVER_STORED = ["office_name", "office_phone"];
var EMAIL_LIBRARY_YESNO_KEYS = [
  "same_day_crowns",
  "digital_scanner",
  "cbct",
  "laser",
  "surgical_guides",
  "buffered",
  "immediate_implants"
];
var EMAIL_LIBRARY_SELECT_OPTIONS = {
  insurance_mode: ["standard", "in_network", "files_claims", "no_insurance"],
  implant_surgery: ["in_house", "specialist"],
  whitening_type: ["both", "in_office", "take_home"],
  parent_in_room: ["yes", "child_first", "no"],
  sleep_test: ["home_test", "both", "refer"]
};
var EMAIL_LIBRARY_MULTI_OPTIONS = {
  sedation: ["nitrous", "oral", "iv"],
  sedation_kids: ["nitrous", "oral", "iv"],
  new_patient_welcome: [
    "xrays",
    "meet_doctor",
    "tour",
    "coffee",
    "tv",
    "comfort_menu",
    "welcome_gift",
    "same_day_cleaning"
  ],
  schedule_perks: ["early", "lunch", "evening", "friday", "saturday"]
};
var EMAIL_LIBRARY_TEXT_MAX = {
  doctor_name: 120,
  same_day_length: 120,
  amenities: 200,
  financing_partners: 120,
  membership_name: 120,
  aligner_brand: 120
};
var EMAIL_LIBRARY_LINK_KEYS = ["schedule_link"];
var EMAIL_LIBRARY_LINK_MAX = 300;
var EMAIL_LIBRARY_CANCEL_HOURS = { key: "cancel_hours", min: 1, max: 168 };
var EMAIL_LIBRARY_PROCEDURE_IDS = [
  "filling",
  "crown",
  "onlay",
  "root_canal",
  "bridge",
  "extraction",
  "wisdom_teeth",
  "bone_graft",
  "implant",
  "implant_denture",
  "full_arch",
  "denture",
  "partial",
  "reline",
  "deep_cleaning",
  "perio_maintenance",
  "gum_graft",
  "recare",
  "new_patient",
  "night_guard",
  "whitening",
  "veneers",
  "bonding",
  "smile_makeover",
  "aligners",
  "braces",
  "early_ortho",
  "retainer",
  "sleep_appliance",
  "tmj",
  "sealants",
  "pediatric_restorative",
  "space_maintainer",
  "frenectomy",
  "large_case",
  "emergency_followup"
];
var EMAIL_LIBRARY_VARIANTS = ["A", "B", "C"];
var EMAIL_LIBRARY_MERGE_SETTINGS = ["schedule_link", "doctor_name"];
var EMAIL_LIBRARY_RETIRED_SAVED_KEYS = ["review_link"];
var EMAIL_LIBRARY_PREVIEW_SAMPLES = {
  first_name: "Jordan",
  appointment_date: "Tuesday, March 3",
  appointment_time: "9:00 AM"
};
var EMAIL_LIBRARY_ANSWER_KEYS = [
  ...EMAIL_LIBRARY_YESNO_KEYS,
  ...Object.keys(EMAIL_LIBRARY_SELECT_OPTIONS),
  ...Object.keys(EMAIL_LIBRARY_MULTI_OPTIONS),
  ...Object.keys(EMAIL_LIBRARY_TEXT_MAX),
  ...EMAIL_LIBRARY_LINK_KEYS,
  EMAIL_LIBRARY_CANCEL_HOURS.key,
  "services_off"
];
var EMAIL_LIBRARY_ANSWER_CODES = {
  NOT_AN_OBJECT: "EMAIL_LIBRARY_ANSWERS_NOT_OBJECT",
  OFFICE_FIELD: "EMAIL_LIBRARY_OFFICE_FIELD_REFUSED",
  UNKNOWN_KEY: "EMAIL_LIBRARY_UNKNOWN_KEY",
  NOT_BOOLEAN: "EMAIL_LIBRARY_NOT_BOOLEAN",
  BAD_OPTION: "EMAIL_LIBRARY_BAD_OPTION",
  BAD_PROCEDURE: "EMAIL_LIBRARY_BAD_PROCEDURE",
  TEXT_NOT_STRING: "EMAIL_LIBRARY_TEXT_NOT_STRING",
  TEXT_TOO_LONG: "EMAIL_LIBRARY_TEXT_TOO_LONG",
  TEXT_FORBIDDEN_CHARACTER: "EMAIL_LIBRARY_TEXT_FORBIDDEN_CHARACTER",
  CANCEL_HOURS: "EMAIL_LIBRARY_CANCEL_HOURS_INVALID",
  LINK: "EMAIL_LIBRARY_LINK_INVALID"
};
var LINE_SEPARATORS = String.fromCharCode(8232, 8233);
var BIDI_AND_FORMAT = "\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff";
var FORBIDDEN_TEXT = new RegExp(`[{}\\[\\]<>\\x00-\\x1f\\x7f-\\x9f${LINE_SEPARATORS}${BIDI_AND_FORMAT}]`);
var CANCEL_HOURS_SHAPE = /^[1-9][0-9]{0,2}$/;
var textField = (max) => import_zod8.z.string().min(1).max(max).refine((v) => v === v.trim() && !FORBIDDEN_TEXT.test(v));
var linkField = import_zod8.z.string().min(1).max(EMAIL_LIBRARY_LINK_MAX).refine((v) => isHttpsLink(v));
var multiField = (values) => import_zod8.z.array(import_zod8.z.enum(values)).min(1);
var EmailLibraryAnswers = import_zod8.z.object({
  same_day_crowns: import_zod8.z.boolean().optional(),
  digital_scanner: import_zod8.z.boolean().optional(),
  cbct: import_zod8.z.boolean().optional(),
  laser: import_zod8.z.boolean().optional(),
  surgical_guides: import_zod8.z.boolean().optional(),
  buffered: import_zod8.z.boolean().optional(),
  immediate_implants: import_zod8.z.boolean().optional(),
  insurance_mode: import_zod8.z.enum(EMAIL_LIBRARY_SELECT_OPTIONS.insurance_mode).optional(),
  implant_surgery: import_zod8.z.enum(EMAIL_LIBRARY_SELECT_OPTIONS.implant_surgery).optional(),
  whitening_type: import_zod8.z.enum(EMAIL_LIBRARY_SELECT_OPTIONS.whitening_type).optional(),
  parent_in_room: import_zod8.z.enum(EMAIL_LIBRARY_SELECT_OPTIONS.parent_in_room).optional(),
  sleep_test: import_zod8.z.enum(EMAIL_LIBRARY_SELECT_OPTIONS.sleep_test).optional(),
  sedation: multiField(EMAIL_LIBRARY_MULTI_OPTIONS.sedation).optional(),
  sedation_kids: multiField(EMAIL_LIBRARY_MULTI_OPTIONS.sedation_kids).optional(),
  new_patient_welcome: multiField(EMAIL_LIBRARY_MULTI_OPTIONS.new_patient_welcome).optional(),
  schedule_perks: multiField(EMAIL_LIBRARY_MULTI_OPTIONS.schedule_perks).optional(),
  doctor_name: textField(EMAIL_LIBRARY_TEXT_MAX.doctor_name).optional(),
  same_day_length: textField(EMAIL_LIBRARY_TEXT_MAX.same_day_length).optional(),
  amenities: textField(EMAIL_LIBRARY_TEXT_MAX.amenities).optional(),
  financing_partners: textField(EMAIL_LIBRARY_TEXT_MAX.financing_partners).optional(),
  membership_name: textField(EMAIL_LIBRARY_TEXT_MAX.membership_name).optional(),
  aligner_brand: textField(EMAIL_LIBRARY_TEXT_MAX.aligner_brand).optional(),
  schedule_link: linkField.optional(),
  cancel_hours: import_zod8.z.string().refine((v) => CANCEL_HOURS_SHAPE.test(v) && Number(v) >= EMAIL_LIBRARY_CANCEL_HOURS.min && Number(v) <= EMAIL_LIBRARY_CANCEL_HOURS.max).optional(),
  services_off: multiField(EMAIL_LIBRARY_PROCEDURE_IDS).optional()
}).strict();
function isHttpsLink(v) {
  if (v.length === 0 || v.length > EMAIL_LIBRARY_LINK_MAX) return false;
  if (/\s/.test(v) || FORBIDDEN_TEXT.test(v)) return false;
  let url;
  try {
    url = new URL(v);
  } catch {
    return false;
  }
  return url.protocol === "https:" && url.hostname.length > 0;
}
var has = (list, v) => list.includes(v);
var refuse = (code, key, message) => ({
  ok: false,
  code,
  key,
  message
});
function validateEmailLibraryAnswers(raw) {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return refuse(EMAIL_LIBRARY_ANSWER_CODES.NOT_AN_OBJECT, null, "Answers must be an object");
  }
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    if (has(EMAIL_LIBRARY_NEVER_STORED, key)) {
      return refuse(
        EMAIL_LIBRARY_ANSWER_CODES.OFFICE_FIELD,
        key,
        `${key} comes from the office's email identity and cannot be set here`
      );
    }
    if (!has(EMAIL_LIBRARY_ANSWER_KEYS, key)) {
      return refuse(EMAIL_LIBRARY_ANSWER_CODES.UNKNOWN_KEY, key, `${key} is not a question in this library`);
    }
    if (value === void 0 || value === null) continue;
    if (has(EMAIL_LIBRARY_YESNO_KEYS, key)) {
      if (typeof value !== "boolean") return refuse(EMAIL_LIBRARY_ANSWER_CODES.NOT_BOOLEAN, key, `${key} must be yes or no`);
      out[key] = value;
      continue;
    }
    if (key in EMAIL_LIBRARY_SELECT_OPTIONS) {
      const options = EMAIL_LIBRARY_SELECT_OPTIONS[key];
      if (value === "") continue;
      if (typeof value !== "string" || !has(options, value)) {
        return refuse(EMAIL_LIBRARY_ANSWER_CODES.BAD_OPTION, key, `${key} must be one of: ${options.join(", ")}`);
      }
      out[key] = value;
      continue;
    }
    if (key in EMAIL_LIBRARY_MULTI_OPTIONS || key === "services_off") {
      const options = key === "services_off" ? EMAIL_LIBRARY_PROCEDURE_IDS : EMAIL_LIBRARY_MULTI_OPTIONS[key];
      const code = key === "services_off" ? EMAIL_LIBRARY_ANSWER_CODES.BAD_PROCEDURE : EMAIL_LIBRARY_ANSWER_CODES.BAD_OPTION;
      if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || !has(options, v))) {
        return refuse(
          code,
          key,
          key === "services_off" ? "services_off may list only this library's procedures" : `${key} may list only: ${options.join(", ")}`
        );
      }
      const picked = options.filter((o) => value.includes(o));
      if (picked.length > 0) out[key] = picked;
      continue;
    }
    if (typeof value !== "string") return refuse(EMAIL_LIBRARY_ANSWER_CODES.TEXT_NOT_STRING, key, `${key} must be text`);
    const text = value.trim();
    if (text === "") continue;
    if (key === EMAIL_LIBRARY_CANCEL_HOURS.key) {
      const n = Number(text);
      if (!CANCEL_HOURS_SHAPE.test(text) || n < EMAIL_LIBRARY_CANCEL_HOURS.min || n > EMAIL_LIBRARY_CANCEL_HOURS.max) {
        return refuse(
          EMAIL_LIBRARY_ANSWER_CODES.CANCEL_HOURS,
          key,
          `cancel_hours must be a whole number of hours from ${EMAIL_LIBRARY_CANCEL_HOURS.min} to ${EMAIL_LIBRARY_CANCEL_HOURS.max}`
        );
      }
      out[key] = text;
      continue;
    }
    if (has(EMAIL_LIBRARY_LINK_KEYS, key)) {
      if (!isHttpsLink(text)) {
        return refuse(
          EMAIL_LIBRARY_ANSWER_CODES.LINK,
          key,
          `${key} must be a complete https:// link of at most ${EMAIL_LIBRARY_LINK_MAX} characters, with no spaces`
        );
      }
      out[key] = text;
      continue;
    }
    const max = EMAIL_LIBRARY_TEXT_MAX[key];
    if (text.length > max) return refuse(EMAIL_LIBRARY_ANSWER_CODES.TEXT_TOO_LONG, key, `${key} must be at most ${max} characters`);
    if (FORBIDDEN_TEXT.test(text)) {
      return refuse(
        EMAIL_LIBRARY_ANSWER_CODES.TEXT_FORBIDDEN_CHARACTER,
        key,
        `${key} cannot contain line breaks or any of { } [ ] < >`
      );
    }
    out[key] = text;
  }
  const parsed = EmailLibraryAnswers.safeParse(out);
  if (!parsed.success) return refuse(EMAIL_LIBRARY_ANSWER_CODES.UNKNOWN_KEY, null, "Answers did not match the contract");
  return { ok: true, answers: parsed.data };
}
var QuestionOption = import_zod8.z.object({ value: import_zod8.z.string(), label: import_zod8.z.string(), phrase: import_zod8.z.string().optional() }).strict();
var EmailLibraryQuestion = import_zod8.z.object({
  id: import_zod8.z.enum(EMAIL_LIBRARY_ANSWER_KEYS),
  section: import_zod8.z.string(),
  type: import_zod8.z.enum(["text", "yesno", "select", "multi", "procedures"]),
  label: import_zod8.z.string(),
  help: import_zod8.z.string(),
  options: import_zod8.z.array(QuestionOption),
  default: import_zod8.z.union([import_zod8.z.string(), import_zod8.z.null()]),
  show_if: import_zod8.z.union([import_zod8.z.string(), import_zod8.z.null()]),
  placeholder: import_zod8.z.string()
}).strict();
var EmailLibraryProcedure = import_zod8.z.object({ id: import_zod8.z.enum(EMAIL_LIBRARY_PROCEDURE_IDS), name: import_zod8.z.string(), category: import_zod8.z.string(), audience: import_zod8.z.string() }).strict();
var EmailLibraryStage = import_zod8.z.object({
  id: import_zod8.z.string(),
  label: import_zod8.z.string(),
  phase: import_zod8.z.string(),
  use: import_zod8.z.string(),
  /** False when this office's answers switch the stage off (e.g. no insurance → no benefits deadline). */
  inUse: import_zod8.z.boolean()
}).strict();
var EmailLibrarySequence = import_zod8.z.object({
  id: import_zod8.z.string(),
  name: import_zod8.z.string(),
  track: import_zod8.z.string(),
  use: import_zod8.z.string(),
  exit: import_zod8.z.string(),
  steps: import_zod8.z.array(import_zod8.z.object({ stage: import_zod8.z.string(), when: import_zod8.z.string() }).strict())
}).strict();
var EmailLibraryCatalogResponse = import_zod8.z.object({
  success: import_zod8.z.literal(true),
  office: OfficeKeySchema,
  libraryVersion: import_zod8.z.string(),
  /** True since EL-2 (1.3.0 is the doctor-reviewed wording); flips only by PR. While false, nurture cannot start a library enrollment (409 LIBRARY_NOT_APPROVED). */
  clinicallyApproved: import_zod8.z.boolean(),
  status: import_zod8.z.string(),
  rulesOfUse: import_zod8.z.array(import_zod8.z.string()),
  /** The procedures this office provides (after its services_off). */
  procedures: import_zod8.z.array(EmailLibraryProcedure),
  /** Every procedure, for the services_off question. */
  allProcedures: import_zod8.z.array(EmailLibraryProcedure),
  stages: import_zod8.z.array(EmailLibraryStage),
  variants: import_zod8.z.record(import_zod8.z.enum(EMAIL_LIBRARY_VARIANTS), import_zod8.z.string()),
  sequences: import_zod8.z.array(EmailLibrarySequence),
  questions: import_zod8.z.array(EmailLibraryQuestion),
  emailCount: import_zod8.z.number().int().nonnegative()
}).strict();
var EmailLibraryMissingSetting = import_zod8.z.object({ field: import_zod8.z.enum(EMAIL_LIBRARY_MERGE_SETTINGS), stages: import_zod8.z.array(import_zod8.z.string()) }).strict();
var EmailLibraryProfileResponse = import_zod8.z.object({
  success: import_zod8.z.literal(true),
  office: OfficeKeySchema,
  /** False until the office's first save: `answers` is then {} (every default). */
  saved: import_zod8.z.boolean(),
  answers: EmailLibraryAnswers,
  /** The library version the answers were saved against (null until saved). */
  libraryVersion: import_zod8.z.string().nullable(),
  updatedBy: import_zod8.z.string().nullable(),
  updatedAt: import_zod8.z.string().nullable(),
  /** Settings some composed email still prints as a {{token}} (normally none since 1.2.0). */
  missing: import_zod8.z.array(EmailLibraryMissingSetting),
  /** The optional settings this office has left blank (server-computed; the wording works without them). */
  blankOptional: import_zod8.z.array(import_zod8.z.enum(EMAIL_LIBRARY_MERGE_SETTINGS)),
  /** May this viewer save? (admin.all) — UX only; the server enforces it. */
  canEdit: import_zod8.z.boolean()
}).strict();
var EmailLibraryProfilePutRequest = import_zod8.z.object({ answers: import_zod8.z.record(import_zod8.z.string(), import_zod8.z.unknown()) }).strict();
var EmailLibraryPreviewRequest = import_zod8.z.object({
  procedure_id: import_zod8.z.string().min(1).max(64),
  stage: import_zod8.z.string().min(1).max(64),
  variant: import_zod8.z.string().min(1).max(8),
  /** Unsaved answers to preview with; absent = the office's saved answers. */
  answers: import_zod8.z.record(import_zod8.z.string(), import_zod8.z.unknown()).optional()
}).strict();
var EmailLibraryPreviewResponse = import_zod8.z.object({
  success: import_zod8.z.literal(true),
  office: OfficeKeySchema,
  id: import_zod8.z.string(),
  procedureId: import_zod8.z.string(),
  procedureName: import_zod8.z.string(),
  stage: import_zod8.z.string(),
  stageLabel: import_zod8.z.string(),
  variant: import_zod8.z.enum(EMAIL_LIBRARY_VARIANTS),
  tone: import_zod8.z.string(),
  answersSource: import_zod8.z.enum(["saved", "unsaved"]),
  /** Merge fields filled in; any left unresolved stay as their {{token}}. */
  subject: import_zod8.z.string(),
  preheader: import_zod8.z.string(),
  bodyText: import_zod8.z.string(),
  mergeFields: import_zod8.z.array(import_zod8.z.string()),
  /** The merge fields with no value: shown as {{token}}, never blank, never invented. */
  unresolved: import_zod8.z.array(import_zod8.z.string()),
  wordCount: import_zod8.z.number().int().nonnegative(),
  clinicallyApproved: import_zod8.z.boolean()
}).strict();

// shared/tc/nurture.ts
var IsoTimestamp3 = import_zod9.z.string().datetime({ offset: true });
var NurtureEnrollmentStatus = import_zod9.z.enum(["active", "paused", "completed", "stopped"]);
var NURTURE_STOP_CASE_TERMINAL = "case_terminal";
var NURTURE_STOP_OPTED_OUT = "opted_out";
var NurtureConsentHint = import_zod9.z.enum(["opted_out", "email_unsubscribed", "no_address"]);
var NURTURE_CAPS = Object.freeze({
  /** At most this many touches in any rolling 7-day window. */
  maxTouchesPer7Days: 3,
  /** At least this many hours between two touches of one enrollment. */
  minHoursBetweenTouches: 48,
  /** At most this many touches in one enrollment, ever. */
  maxTouchesPerEnrollment: 12
});
var NURTURE_SMS_STOP_SUFFIX = "Reply STOP to opt out.";
function defineTrack(def) {
  return def;
}
var S = "sms";
var E = "email";
var NURTURE_TRACKS = {
  no_show_recovery: defineTrack({
    label: "No-Show Recovery",
    goal: "Reschedule. Warm, zero guilt.",
    enrollment: "manual",
    touches: {
      ns1: {
        channel: S,
        body: "Hi {{firstName}}, we missed you at {{officeName}}! Life happens - reply here or call {{officePhone}} and we'll find a time that works better. Reply STOP to opt out."
      },
      ns2: {
        channel: E,
        subject: "Let's find you a new time",
        body: "Hi {{firstName}}, we missed seeing you! No worries at all \u2014 these things happen. Your spot on our schedule matters to us, so let's get you a new time that actually fits your week. Call {{officePhone}} or just reply to this email and we'll take care of it. \u2014 The team at {{officeName}}",
        cta: "Reschedule my visit"
      },
      ns3: {
        channel: S,
        body: "Hi {{firstName}}, still want to get you back on the books at {{officeName}}. Do mornings or afternoons work better for you? Just reply and we'll handle the rest."
      },
      ns4: {
        channel: E,
        subject: "The door's still open",
        body: "Hi {{firstName}}, we haven't been able to reconnect since your missed visit, so this is our last nudge for a while \u2014 we don't want to crowd your inbox. Whenever you're ready, one call to {{officePhone}} gets you right back in. We'll be here. \u2014 {{officeName}}",
        cta: "Pick a new time"
      }
    },
    presets: {
      gentle: [
        { touch: "ns2", day: 2 },
        { touch: "ns4", day: 9 }
      ],
      standard: [
        { touch: "ns1", day: 1 },
        { touch: "ns2", day: 4 },
        { touch: "ns3", day: 10 }
      ],
      assertive: [
        { touch: "ns1", day: 1 },
        { touch: "ns2", day: 3 },
        { touch: "ns3", day: 6 },
        { touch: "ns4", day: 10 }
      ]
    }
  }),
  warm_followup: defineTrack({
    label: "Warm Follow-Up",
    goal: "Schedule presented treatment while it's fresh.",
    enrollment: "manual",
    touches: {
      wf1: {
        channel: S,
        body: "Hi {{firstName}}, thanks for coming in to {{officeName}}! If any questions came up after your visit, just reply, we're happy to help. Reply STOP to opt out."
      },
      wf2: {
        channel: E,
        subject: "Your plan, in plain English",
        body: "Hi {{firstName}}, it was great seeing you. We know a treatment plan can feel like a lot to take in at the chair, so if anything we discussed deserves a second explanation \u2014 what it involves, why we recommended it, what happens if we wait \u2014 just reply or call {{officePhone}}. No pressure, just answers. \u2014 {{officeName}}",
        cta: "Ask us anything"
      },
      wf3: {
        channel: S,
        body: "Hi {{firstName}}, ready to get your next visit scheduled at {{officeName}}? Do mornings or afternoons usually work better? Reply and we'll find you two options."
      },
      wf4: {
        channel: E,
        subject: "Why sooner beats later",
        body: "Hi {{firstName}}, one thing we see every week: small issues are quick, comfortable, and affordable to handle \u2014 and the same issues, left a year, rarely stay small. Taking care of your plan now usually means less time in the chair and less out of pocket overall. When you're ready, {{officePhone}} is all it takes. \u2014 {{officeName}}",
        cta: "Schedule my visit"
      },
      wf5: {
        channel: E,
        subject: "Let's make it fit your budget",
        body: "Hi {{firstName}}, if cost is part of what's giving you pause, you're not alone \u2014 and we have options. Flexible payment plans, financing, and ways to phase treatment so it works for your budget. Five minutes with our team and you'll know exactly what's possible. \u2014 {{officeName}}",
        cta: "See my options"
      },
      wf6: {
        channel: S,
        body: "Hi {{firstName}}, your plan is still ready and waiting at {{officeName}}. Want us to pull up a couple of times for you? Just reply yes."
      },
      wf7: {
        channel: E,
        subject: "You're in good company",
        body: `Hi {{firstName}}, most of the patients we see felt the same hesitation before getting started \u2014 and the thing we hear most afterward is "I wish I'd done this sooner." Our team's job is to make the whole thing easier than you're expecting. Ready when you are: {{officePhone}}. \u2014 {{officeName}}`,
        cta: "Get started"
      },
      wf8: {
        channel: S,
        body: "Hi {{firstName}}, quick check-in from {{officeName}} - still thinking it over, or any questions we can answer? Reply anytime."
      },
      wf9: {
        channel: E,
        subject: "A note from our team",
        body: "Hi {{firstName}}, no sales pitch today \u2014 just a reminder that we genuinely care about getting you healthy and keeping you that way. Whatever the holdup is (schedule, cost, nerves \u2014 all normal), tell us and we'll work with it. \u2014 Your team at {{officeName}}",
        cta: "Reply to the team"
      },
      wf10: {
        channel: E,
        subject: "We'll quiet down now",
        body: "Hi {{firstName}}, we've sent a few notes about your treatment plan, and we don't want to be a pest \u2014 so we'll check in much less often from here. Your plan stays on file, and whenever you're ready, one call to {{officePhone}} picks it right back up. \u2014 {{officeName}}",
        cta: "I'm ready now"
      }
    },
    presets: {
      gentle: [
        { touch: "wf2", day: 3 },
        { touch: "wf3", day: 10 },
        { touch: "wf5", day: 24 },
        { touch: "wf8", day: 45 }
      ],
      standard: [
        { touch: "wf1", day: 2 },
        { touch: "wf2", day: 5 },
        { touch: "wf3", day: 9 },
        { touch: "wf5", day: 16 },
        { touch: "wf7", day: 30 },
        { touch: "wf8", day: 49 }
      ],
      assertive: [
        { touch: "wf1", day: 1 },
        { touch: "wf2", day: 3 },
        { touch: "wf3", day: 5 },
        { touch: "wf4", day: 8 },
        { touch: "wf6", day: 12 },
        { touch: "wf5", day: 19 },
        { touch: "wf8", day: 26 },
        { touch: "wf7", day: 33 },
        { touch: "wf9", day: 47 },
        { touch: "wf10", day: 56 }
      ]
    }
  }),
  reactivation: defineTrack({
    label: "Reactivation Drip",
    goal: "Re-engage aging plans. Slow, benefit-led.",
    enrollment: "manual",
    touches: {
      ra1: {
        channel: E,
        subject: "Your exam findings are still on file",
        body: "Hi {{firstName}}, it's been a while since we put together your treatment plan, and we wanted you to know it hasn't gone anywhere \u2014 your exam findings are on file and ready whenever you are. One call to {{officePhone}} and we'll pick up right where we left off. \u2014 {{officeName}}",
        cta: "Pick it back up"
      },
      ra2: {
        channel: S,
        body: "Hi {{firstName}}, {{officeName}} here - your treatment plan is still on file with us. Want to pick it back up? Reply or call {{officePhone}}. Reply STOP to opt out."
      },
      ra3: {
        channel: E,
        subject: "Small things don't stay small",
        body: "Hi {{firstName}}, the honest truth about dental care: time is the one thing that makes everything harder to fix. What we found at your last exam was manageable then \u2014 and the sooner we look again, the more likely it still is. A quick visit tells us exactly where things stand. \u2014 {{officeName}}",
        cta: "Book a quick check"
      },
      ra4: {
        channel: E,
        subject: "Don't leave your benefits on the table",
        body: "Hi {{firstName}}, if you have dental insurance, unused benefits typically reset at the end of the year \u2014 money you've already paid for through your premiums. Finishing your treatment plan is one of the smartest ways to actually use them. We're happy to check what you have left: {{officePhone}}. \u2014 {{officeName}}",
        cta: "Check my benefits"
      },
      ra5: {
        channel: S,
        body: "Hi {{firstName}}, we'd love to see you back at {{officeName}}. Getting restarted is one quick call: {{officePhone}}."
      },
      ra6: {
        channel: E,
        subject: "Should we keep your plan active?",
        body: "Hi {{firstName}}, we still have your treatment plan on file, but it's been long enough that some of it may need a fresh look. If you'd like, we'll have the doctor review it and schedule a short visit to update anything that's changed \u2014 so when you start, you're starting from today, not from last year. \u2014 {{officeName}}",
        cta: "Update my plan"
      },
      ra7: {
        channel: E,
        subject: "A lot has gotten easier",
        body: "Hi {{firstName}}, dentistry keeps getting more comfortable \u2014 and so do we. Faster visits, better options, and a team that will meet you wherever you left off, no judgment, no lecture. Come see the difference. \u2014 {{officeName}}",
        cta: "Come back in"
      },
      ra8: {
        channel: E,
        subject: "We'll keep the light on",
        body: "Hi {{firstName}}, this is our last regular note about your treatment plan \u2014 we don't believe in nagging. You'll stay on our books as our patient, and the day you're ready, we're one call away: {{officePhone}}. Take care of yourself. \u2014 {{officeName}}",
        cta: "I'm ready"
      }
    },
    presets: {
      // Beau, 2026-10-13: Appendix A listed ra2@67 (E) and ra5@127 (E), but
      // ra2 and ra5 exist only as SMS copy, and as SMS they stack two texts
      // back to back. Ruling: keep gentle all-email on the same four days,
      // using the approved email touches ra3 and ra4.
      gentle: [
        { touch: "ra1", day: 7 },
        { touch: "ra3", day: 67 },
        { touch: "ra4", day: 127 },
        { touch: "ra6", day: 187 }
      ],
      standard: [
        { touch: "ra1", day: 7 },
        { touch: "ra2", day: 37 },
        { touch: "ra3", day: 67 },
        { touch: "ra4", day: 97 },
        { touch: "ra5", day: 127 },
        { touch: "ra6", day: 157 }
      ],
      assertive: [
        { touch: "ra1", day: 3 },
        { touch: "ra2", day: 17 },
        { touch: "ra3", day: 31 },
        { touch: "ra4", day: 61 },
        { touch: "ra5", day: 91 },
        { touch: "ra7", day: 121 },
        { touch: "ra6", day: 151 },
        { touch: "ra8", day: 181 }
      ]
    }
  }),
  large_case: defineTrack({
    label: "Large Case / Financing",
    goal: "Convert big presented cases. Fewer, higher-touch, value-first.",
    enrollment: "manual",
    touches: {
      lc1: {
        channel: E,
        subject: "The smile you talked about, step by step",
        body: "Hi {{firstName}}, big decisions deserve clear information, so here's the short version of what we discussed: what we'd be doing, in what order, and what it gets you \u2014 function, comfort, and a result you'll see every day in the mirror. If you'd like us to walk through any part again (or all of it), we'll make the time. \u2014 {{officeName}}",
        cta: "Walk me through it"
      },
      lc2: {
        channel: E,
        subject: "Making the investment manageable",
        body: "Hi {{firstName}}, almost no one pays for comprehensive treatment all at once \u2014 and you don't have to either. Between phasing the work, payment plans, and third-party financing, there's usually a monthly number that feels very doable. Let us run the options for your plan specifically: {{officePhone}}. \u2014 {{officeName}}",
        cta: "Show me my options"
      },
      lc3: {
        channel: E,
        subject: "A personal note from Dr. Sparkman",
        body: "Hi {{firstName}}, I wanted to reach out myself. The plan we put together for you is one I'm confident in, and I don't take recommendations of this size lightly \u2014 I recommend what I'd want for my own family. If you have doubts or questions, I'd rather hear them than have you sit with them. Call the office and they'll get us time to talk. \u2014 Dr. Beau Sparkman, {{officeName}}",
        cta: "Set up a time to talk"
      },
      lc4: {
        channel: E,
        subject: "What a finished case looks like",
        body: "Hi {{firstName}}, it's hard to picture the end result from a treatment plan on paper. Patients who've completed treatment like yours tell us the change in how they eat, speak, and smile was worth every step. We'd love to show you what's possible \u2014 come in for a no-pressure conversation. \u2014 {{officeName}}",
        cta: "Show me"
      },
      lc5: {
        channel: E,
        subject: "No rush \u2014 but let's stay in touch",
        body: "Hi {{firstName}}, a plan like yours is a real decision, and we respect that it takes time. We'll stop checking in so often, but your plan stays on file and our door stays open. When you want to talk \u2014 about the treatment, the timing, or the money \u2014 we're at {{officePhone}}. \u2014 {{officeName}}",
        cta: "Let's talk"
      },
      lc6: {
        channel: S,
        body: "Hi {{firstName}}, {{officeName}} here - happy to answer any questions about your treatment plan or go over payment options. Just reply. Reply STOP to opt out."
      },
      lc7: {
        channel: S,
        body: "Hi {{firstName}}, checking in from {{officeName}} - want us to set up a quick, no-pressure chat about your plan? Reply yes and we'll arrange it."
      }
    },
    presets: {
      gentle: [
        { touch: "lc1", day: 5 },
        { touch: "lc2", day: 21 },
        { touch: "lc5", day: 49 }
      ],
      standard: [
        { touch: "lc1", day: 3 },
        { touch: "lc2", day: 10 },
        { touch: "lc3", day: 21 },
        { touch: "lc6", day: 35 },
        { touch: "lc5", day: 56 }
      ],
      assertive: [
        { touch: "lc1", day: 2 },
        { touch: "lc2", day: 6 },
        { touch: "lc3", day: 12 },
        { touch: "lc6", day: 21 },
        { touch: "lc4", day: 30 },
        { touch: "lc7", day: 42 },
        { touch: "lc5", day: 56 }
      ]
    }
  })
};
function nurtureTrack(key) {
  return NURTURE_TRACKS[key];
}
function nurtureSchedule(key, intensity) {
  return nurtureTrack(key).presets[intensity];
}
function nurtureTouch(key, touchKey) {
  const touches = nurtureTrack(key).touches;
  const t = touches[touchKey];
  if (!t) throw new Error(`nurture: track ${key} has no touch ${touchKey}`);
  return t;
}
function nurtureTemplateId(key, touchKey) {
  return `nurture.${key}.${touchKey}`;
}
function presetViolations(key, intensity, tracks = NURTURE_TRACKS) {
  const touchOf = (touchKey) => {
    const touches = tracks[key].touches;
    const t = touches[touchKey];
    if (!t) throw new Error(`nurture: track ${key} has no touch ${touchKey}`);
    return t;
  };
  const steps = tracks[key].presets[intensity];
  const where = `${key}/${intensity}`;
  const out = [];
  out.push(...scheduleCountViolations(where, steps));
  steps.forEach((s, i) => {
    out.push(...stepDayViolations(where, s, i, 1));
    let touch = null;
    try {
      touch = touchOf(s.touch);
    } catch {
      out.push(`${where}: step ${i} names unknown touch ${s.touch}`);
    }
    if (touch) {
      if (!touch.body.trim()) out.push(`${where}: ${s.touch} has no copy`);
      if (touch.channel === "email" && (!touch.subject.trim() || !touch.cta.trim())) {
        out.push(`${where}: ${s.touch} needs a subject and a CTA`);
      }
    }
    if (i > 0) {
      const prev = steps[i - 1];
      out.push(...stepGapViolations(where, prev, s));
      let prevTouch = null;
      try {
        prevTouch = touchOf(prev.touch);
      } catch {
        prevTouch = null;
      }
      if (touch && prevTouch && touch.channel === "sms" && prevTouch.channel === "sms") {
        out.push(`${where}: ${prev.touch} \u2192 ${s.touch} stacks SMS back to back`);
      }
    }
    out.push(...stepWindowViolations(where, steps, s));
  });
  return out;
}
function scheduleCountViolations(where, steps) {
  const out = [];
  if (steps.length === 0) out.push(`${where}: no touches`);
  if (steps.length > NURTURE_CAPS.maxTouchesPerEnrollment) {
    out.push(`${where}: ${steps.length} touches > ${NURTURE_CAPS.maxTouchesPerEnrollment}`);
  }
  return out;
}
function stepDayViolations(where, s, i, minDay) {
  return !Number.isInteger(s.day) || s.day < minDay ? [`${where}: step ${i} day ${s.day} is not a whole day \u2265 ${minDay}`] : [];
}
function stepGapViolations(where, prev, s) {
  const minDays = NURTURE_CAPS.minHoursBetweenTouches / 24;
  return s.day - prev.day < minDays ? [`${where}: ${prev.touch}@${prev.day} \u2192 ${s.touch}@${s.day} is under ${NURTURE_CAPS.minHoursBetweenTouches}h`] : [];
}
function stepWindowViolations(where, steps, s) {
  const inWindow = steps.filter((t) => t.day >= s.day && t.day <= s.day + 6).length;
  return inWindow > NURTURE_CAPS.maxTouchesPer7Days ? [`${where}: ${inWindow} touches in the 7 days from day ${s.day}`] : [];
}
function scheduleCapViolations(where, steps) {
  const out = [];
  out.push(...scheduleCountViolations(where, steps));
  steps.forEach((s, i) => {
    out.push(...stepDayViolations(where, s, i, 0));
    if (i > 0) out.push(...stepGapViolations(where, steps[i - 1], s));
    out.push(...stepWindowViolations(where, steps, s));
  });
  return out;
}
function allPresetViolations(tracks = NURTURE_TRACKS) {
  const out = [];
  for (const key of NurtureTrackKey.options) {
    for (const intensity of NurtureIntensity.options) out.push(...presetViolations(key, intensity, tracks));
  }
  return out;
}
function assertPresetsWithinCaps(tracks = NURTURE_TRACKS) {
  const v = allPresetViolations(tracks);
  if (v.length) {
    throw new Error(`[tcNurture] ${v.length} preset(s) break the hard caps:
  ${v.join("\n  ")}`);
  }
}
function fillNurtureCopy(text, values) {
  return text.replace(/\{\{(firstName|officeName|officePhone)\}\}/g, (_m, k) => values[k]);
}
function nurtureTokensIn(text) {
  return Array.from(text.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g), (m) => m[1]);
}
function intensityFor(config, key) {
  return config?.tracks?.[key]?.intensity ?? NURTURE_DEFAULT_INTENSITY;
}
var LIBRARY_SEQUENCE_TRACKS = [
  "warm_followup",
  "large_case",
  "reactivation",
  "no_show_recovery"
];
function isLibrarySequenceTrack(key) {
  return LIBRARY_SEQUENCE_TRACKS.includes(key);
}
var NurtureLibraryVariant = import_zod9.z.enum(EMAIL_LIBRARY_VARIANTS);
var NURTURE_LIBRARY_PROCEDURE_MAX = 60;
function libraryTemplateId(procedureId, stage, variant) {
  return `library.${procedureId}.${stage}.${variant}`;
}
function parseLibraryTemplateId(templateId) {
  if (!templateId) return null;
  const m = /^library\.([a-z0-9_]+)\.([a-z0-9_]+)\.([A-Z])$/.exec(templateId);
  if (!m) return null;
  const variant = NurtureLibraryVariant.safeParse(m[3]);
  return variant.success ? { procedureId: m[1], stage: m[2], variant: variant.data } : null;
}
var NURTURE_SEND_WINDOW = Object.freeze({
  weekdays: Object.freeze([1, 2, 3, 4, 5]),
  startMinute: 9 * 60,
  endMinute: 16 * 60,
  /** The time of day a step is planned at before the window and caps move it. */
  plannedMinute: 10 * 60
});
var NURTURE_PAUSE_PATIENT_REPLIED = "patient_replied";
var NurtureRescheduleBody = import_zod9.z.object({
  date: import_zod9.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: import_zod9.z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
}).strict();
var NURTURE_SENDER_ACTOR = "system:nurture-sender";
var NURTURE_AUTO_SEND_WINDOW = Object.freeze({
  weekdays: Object.freeze([1, 2, 3, 4, 5]),
  /** First allowed minute (inclusive): 08:00. */
  startMinute: 8 * 60,
  /** First closed minute (exclusive): 17:00. 16:59 sends, 17:00 waits. */
  endMinute: 17 * 60
});
var NURTURE_NEEDS_REVIEW_AFTER_MINUTES = 10;
var NurtureAutoSendOffReason = import_zod9.z.enum([
  "switched_off",
  "killed",
  "nurture_off",
  "email_off",
  "identity_incomplete",
  "unknown"
]);
var NurtureSendProblem = import_zod9.z.enum(["address_changed", "no_case"]);
var NURTURE_AUTO_SEND_ON_NOTE = "Approved campaign emails send by themselves on their scheduled date.";
var NURTURE_AUTOMATIC_SENDING_NOTE = "Scheduled sending is off for this office. Approved emails will NOT send by themselves yet \u2014 they wait until a person sends them.";
var NurtureReviewBody = import_zod9.z.object({
  /** mark_sent: it did go out (checked elsewhere). send_again: back to a draft, to approve or send by hand. */
  action: import_zod9.z.enum(["mark_sent", "send_again"])
}).strict();
var NURTURE_EMAIL_BODY_MAX = 8e3;
var EMAIL_TEXT_FORBIDDEN = new RegExp(
  `[\\x00-\\x09\\x0b-\\x1f\\x7f-\\x9f${String.fromCharCode(8232, 8233)}\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff]`
);
function nurtureEmailTextProblem(text, max = NURTURE_EMAIL_BODY_MAX) {
  if (!text.trim()) return "EMPTY";
  if (text.length > max) return "TOO_LONG";
  if (text.includes("{{")) return "MERGE_TOKEN";
  if (EMAIL_TEXT_FORBIDDEN.test(text)) return "FORBIDDEN_CHARACTER";
  return null;
}
var TcNurtureEnrollment = import_zod9.z.object({
  enrollmentId: Uuid,
  caseId: Uuid,
  officeId: OfficeId,
  trackKey: NurtureTrackKey,
  intensityAtEnroll: NurtureIntensity,
  status: NurtureEnrollmentStatus,
  stopReason: import_zod9.z.string().max(200).nullable(),
  nextTouchIndex: import_zod9.z.number().int().min(0),
  nextTouchDueAt: IsoTimestamp3.nullable(),
  lastTouchAt: IsoTimestamp3.nullable(),
  /** The touch the next draft will be, or null when the schedule is exhausted. */
  nextTouchKey: import_zod9.z.string().max(20).nullable(),
  touchCount: import_zod9.z.number().int().min(0),
  createdBy: import_zod9.z.string().max(320).nullable(),
  createdAt: IsoTimestamp3,
  updatedAt: IsoTimestamp3,
  /** EL-2: the library procedure this enrollment drafts from, or null for the hand-written touches. */
  libraryProcedureId: import_zod9.z.string().max(NURTURE_LIBRARY_PROCEDURE_MAX).nullable(),
  /** EL-2: the library tone, set exactly when libraryProcedureId is. */
  libraryVariant: NurtureLibraryVariant.nullable(),
  /**
   * EL-2: how many touches this enrollment's schedule has — the preset's at
   * its intensity, or the library sequence's (minus any stage its procedure
   * skips). Server-computed, so the strip's "N of M drafted" is never a guess.
   */
  stepCount: import_zod9.z.number().int().min(0),
  /**
   * EL-2c: of this enrollment's emails, how many are approved and waiting
   * ('scheduled'), how many went out (sent, queued or delivered), and how many
   * were skipped. Server-computed from its tc_messages rows.
   */
  approvedCount: import_zod9.z.number().int().min(0).default(0),
  sentCount: import_zod9.z.number().int().min(0).default(0),
  skippedCount: import_zod9.z.number().int().min(0).default(0),
  /** EL-2c: the earliest planned time among its waiting emails (draft or scheduled), or null. */
  nextSendAt: IsoTimestamp3.nullable().default(null)
});
var NurtureTrackUnavailableReason = import_zod9.z.enum([
  "switched_off",
  "case_terminal",
  "already_enrolled",
  "no_address"
]);
var NurtureTrackAvailability = import_zod9.z.object({
  trackKey: NurtureTrackKey,
  label: import_zod9.z.string(),
  goal: import_zod9.z.string(),
  intensity: NurtureIntensity,
  touchCount: import_zod9.z.number().int().min(0),
  channels: import_zod9.z.array(MessageChannel),
  available: import_zod9.z.boolean(),
  reason: NurtureTrackUnavailableReason.nullable(),
  /**
   * EL-2: can this track be started from the patient email library on this
   * case? Computed server-side (the library is doctor-approved, the office's
   * name and phone are set, the case has an email). False for a track the
   * library has no sequence for.
   */
  libraryAvailable: import_zod9.z.boolean(),
  /** Why not, in words the picker shows as-is; null when libraryAvailable. */
  libraryBlockedReason: import_zod9.z.string().max(300).nullable()
});
var NurtureCaseResponse = import_zod9.z.object({
  enabled: import_zod9.z.boolean(),
  enrollments: import_zod9.z.array(TcNurtureEnrollment),
  tracks: import_zod9.z.array(NurtureTrackAvailability),
  /** EL-2d: is the scheduled sender running for this case's office? (the campaign strip says so) */
  automaticSending: import_zod9.z.boolean().default(false),
  automaticSendingReason: NurtureAutoSendOffReason.nullable().default(null)
});
var NurtureEnrollBody = import_zod9.z.object({
  case_id: Uuid,
  track_key: NurtureTrackKey,
  procedure_id: import_zod9.z.string().min(1).max(NURTURE_LIBRARY_PROCEDURE_MAX).optional(),
  variant: NurtureLibraryVariant.optional()
}).strict().refine((b) => b.procedure_id === void 0 === (b.variant === void 0), {
  message: "procedure_id and variant come together: send both, or neither",
  path: ["procedure_id"]
});
var NurtureStopBody = import_zod9.z.object({ reason: import_zod9.z.string().trim().min(1).max(200) }).strict();
var NurtureOutboxDraft = import_zod9.z.object({
  message: TcMessage,
  enrollmentId: Uuid,
  caseId: Uuid,
  patientName: import_zod9.z.string().max(200).nullable(),
  // PHI
  touchKey: import_zod9.z.string().max(20),
  consentBlockedHint: NurtureConsentHint.nullable()
});
var NurtureOutboxGroup = import_zod9.z.object({
  trackKey: NurtureTrackKey,
  label: import_zod9.z.string(),
  drafts: import_zod9.z.array(NurtureOutboxDraft)
});
var NurtureChannelState = import_zod9.z.object({
  channel: MessageChannel,
  enabled: import_zod9.z.boolean(),
  reason: import_zod9.z.enum(["switched_off", "not_configured", "office_not_configured"]).nullable()
});
var NurtureCampaignEmail = import_zod9.z.object({
  message: TcMessage,
  stage: import_zod9.z.string().max(20),
  /** 0-based position in the enrollment's sequence. */
  stepIndex: import_zod9.z.number().int().min(0),
  consentBlockedHint: NurtureConsentHint.nullable(),
  /**
   * EL-2d: the row is stuck in 'sending' — claimed more than
   * NURTURE_NEEDS_REVIEW_AFTER_MINUTES ago with no answer recorded (the
   * process died mid-send). It may or may not have gone out, so it is NEVER
   * re-sent automatically: a person chooses "it went out" or "send it again"
   * (POST /messages/:id/review).
   */
  needsReview: import_zod9.z.boolean().default(false),
  /**
   * EL-2d: why the scheduled sender will not send this APPROVED email as it
   * stands; null when nothing is wrong. Derived at read time from the row and
   * its case — the row itself is left exactly as approved.
   */
  sendProblem: NurtureSendProblem.nullable().default(null)
});
var NURTURE_AUTO_SEND_OFF_REASONS = Object.freeze({
  switched_off: "Scheduled sending is not switched on for this office.",
  killed: "Scheduled sending is switched off for every office right now.",
  nurture_off: "Nurture campaigns are switched off for this office.",
  email_off: "Email sending is not connected for this office.",
  identity_incomplete: "This office's name or phone is not set in Practice info & email identity.",
  unknown: "The scheduled-sending switches could not be read just now."
});
var NURTURE_SEND_PROBLEM_WORDS = Object.freeze({
  address_changed: "The case's email changed after this was approved, so it will not be sent. Skip it, and start the campaign again for the new address.",
  no_case: "This email is no longer attached to a case, so it will not be sent."
});
var NurtureCampaignResponse = import_zod9.z.object({
  enrollment: TcNurtureEnrollment,
  patientName: import_zod9.z.string().max(200).nullable(),
  // PHI
  emails: import_zod9.z.array(NurtureCampaignEmail),
  /** EL-2d: is the scheduled sender running for this office right now? */
  automaticSending: import_zod9.z.boolean(),
  /** EL-2d: why not, when it is not. */
  automaticSendingReason: NurtureAutoSendOffReason.nullable().default(null)
});
var NurtureOutboxCampaign = import_zod9.z.object({
  enrollment: TcNurtureEnrollment,
  patientName: import_zod9.z.string().max(200).nullable(),
  // PHI
  /** How many of its emails still need a person to approve them. */
  needsApproval: import_zod9.z.number().int().min(0),
  /** Its waiting emails (draft or scheduled), earliest planned time first. */
  emails: import_zod9.z.array(NurtureCampaignEmail)
});
var NurtureApproveAllResponse = import_zod9.z.object({
  approved: import_zod9.z.number().int().min(0),
  enrollment: TcNurtureEnrollment
});
var NurtureOutboxResponse = import_zod9.z.object({
  enabled: import_zod9.z.boolean(),
  channels: import_zod9.z.array(NurtureChannelState),
  /** Hand-written campaigns' drafts, grouped by track (item 47). */
  groups: import_zod9.z.array(NurtureOutboxGroup),
  /** EL-2c: library campaigns, grouped per case, sorted by their next planned time. */
  campaigns: import_zod9.z.array(NurtureOutboxCampaign).default([]),
  /** EL-2d: is the scheduled sender running for this office right now? (false = approved emails wait) */
  automaticSending: import_zod9.z.boolean().default(false),
  /** EL-2d: why not, when it is not. */
  automaticSendingReason: NurtureAutoSendOffReason.nullable().default(null)
});
var NurtureConfigResponse = import_zod9.z.object({
  enabled: import_zod9.z.boolean(),
  tracks: import_zod9.z.array(
    import_zod9.z.object({
      trackKey: NurtureTrackKey,
      label: import_zod9.z.string(),
      intensity: NurtureIntensity,
      stored: import_zod9.z.boolean()
    })
  )
});

// shared/tc/checkout.ts
var import_zod11 = __toESM(require_zod(), 1);

// shared/hyg/prescriptions.ts
var import_zod10 = __toESM(require_zod(), 1);
var HYG_RX_NEEDED_MAX = 1e3;
var HYG_PHARMACY_MAX = 200;
var HygPrescriptionsSchema = import_zod10.z.object({
  rxNeeded: import_zod10.z.string().max(HYG_RX_NEEDED_MAX, `Keep prescriptions under ${HYG_RX_NEEDED_MAX} characters`),
  pharmacy: import_zod10.z.string().max(HYG_PHARMACY_MAX, `Keep the pharmacy under ${HYG_PHARMACY_MAX} characters`).refine((v) => !/[\r\n]/.test(v), "The pharmacy is one line")
}).strict();
var EMPTY_HYG_PRESCRIPTIONS = Object.freeze({ rxNeeded: "", pharmacy: "" });
var HygPrescriptionsResponseSchema = import_zod10.z.object({
  success: import_zod10.z.literal(true),
  office: OfficeKeySchema,
  aptNum: import_zod10.z.number().int().positive(),
  prescriptions: HygPrescriptionsSchema
});

// shared/tc/checkout.ts
var TcIntakeKind = import_zod11.z.enum(["hygiene", "ortho", "checkout"]);
var TC_INTAKE_KIND_LABELS = {
  hygiene: "Treatment",
  ortho: "Ortho screening",
  checkout: "Checkout"
};
var TcIntakeSourceKey = import_zod11.z.string().min(8).max(200).regex(/^[A-Za-z0-9:_-]+$/, "a source key is letters, digits, ':', '_' and '-' only");
var TcCheckoutPriority = import_zod11.z.enum(["urgent", "preventative", "cosmetic"]);
var TcCheckoutItemPriority = import_zod11.z.enum(["urgent", "preventative", "cosmetic", "holding"]);
var TC_CHECKOUT_PRIORITY_LABELS = {
  urgent: "Urgent",
  preventative: "Preventative",
  cosmetic: "Cosmetic",
  holding: "Holding"
};
var TC_CHECKOUT_PRIORITY_ORDER = [
  "urgent",
  "preventative",
  "cosmetic"
];
function holdingLast(rows, priorityOf) {
  return [
    ...rows.filter((r) => priorityOf(r) !== "holding"),
    ...rows.filter((r) => priorityOf(r) === "holding")
  ];
}
var TcCheckoutProcedure = import_zod11.z.object({
  /** Universal tooth numbers, or "mouth" for a whole-mouth item. */
  teeth: import_zod11.z.union([import_zod11.z.array(import_zod11.z.number().int()), import_zod11.z.literal("mouth")]),
  code: import_zod11.z.string().min(1).max(60),
  category: import_zod11.z.string().min(1).max(40),
  priority: TcCheckoutItemPriority,
  status: import_zod11.z.string().min(1).max(40),
  surfaces: import_zod11.z.array(import_zod11.z.string().max(4)).max(10),
  /** The hygienist marked this to schedule at the next visit. */
  scheduleNext: import_zod11.z.boolean(),
  note: import_zod11.z.string().max(500),
  /**
   * The routing slip's diagnosis shorthand ("D", "RD", "FX"…), verbatim (CO-1).
   * OPTIONAL and additive: every snapshot stored before CO-1 has no such key
   * and parses as it did. Kept as short strings rather than the hygiene
   * enum, so a code the slip gains later cannot make TC refuse a handoff.
   */
  dx: import_zod11.z.array(import_zod11.z.string().regex(/^[A-Za-z]{1,8}$/)).max(20).optional(),
  /** The hygienist's free-text diagnosis note, when there is one (CO-1). */
  dxNote: import_zod11.z.string().max(500).optional()
}).strict();
var TcCheckoutNextVisit = import_zod11.z.object({
  type: import_zod11.z.string().max(120).nullable(),
  intervalMonths: import_zod11.z.number().int().min(1).max(24).nullable(),
  lengthMin: import_zod11.z.number().int().min(5).max(240).nullable(),
  withDoctor: import_zod11.z.boolean(),
  /** The note's return-to-clinic line, verbatim. */
  rtc: import_zod11.z.string().max(4e3)
}).strict();
var TcCollectAtCheckout = import_zod11.z.array(import_zod11.z.string().min(1).max(200)).max(6);
var TcCheckoutRecordStatus = import_zod11.z.enum(["needed", "on_file", "taken_today"]);
var TC_CHECKOUT_RECORD_STATUS_LABELS = {
  needed: "Needed",
  on_file: "On file",
  taken_today: "Taken today"
};
var TC_CHECKOUT_RECORDS_MAX = 60;
var TC_CHECKOUT_PA_DETAILS_MAX = 1e3;
var TcCheckoutRecord = import_zod11.z.object({ record: import_zod11.z.string().min(1).max(120), status: TcCheckoutRecordStatus }).strict();
var TcCheckoutSnapshot = import_zod11.z.object({
  procedures: import_zod11.z.array(TcCheckoutProcedure).max(100),
  /**
   * The highest priority among the NON-HOLDING procedures; null when there
   * are none (no procedures, or only holding ones).
   */
  priority: TcCheckoutPriority.nullable(),
  nextVisit: TcCheckoutNextVisit,
  /**
   * The clinical note has not reached the chart yet. True on an early
   * "Alert checkout" (the visit Send has not run); the visit Send's update
   * says whether the note landed.
   */
  notesPending: import_zod11.z.boolean(),
  frontDeskNote: import_zod11.z.string().max(4e3),
  financialNote: import_zod11.z.string().max(4e3),
  /**
   * The patient's EXISTING Open Dental plan and what was said about it
   * (hygiene Slice 2b). OPTIONAL and additive: every snapshot stored before
   * this has no such key and parses exactly as it did, and a visit whose plan
   * was never loaded sends none.
   */
  existingTx: import_zod11.z.array(ExistingTxHandoffItemSchema).max(EXISTING_TX_HANDOFF_MAX).optional(),
  /**
   * What to take payment for at the desk (checkout v2): the slip's chips and
   * "Other", as the front desk reads them. OPTIONAL and additive for the same
   * reason as existingTx; absent or empty means nothing to collect.
   */
  collectAtCheckout: TcCollectAtCheckout.optional(),
  /**
   * The records the staged treatment needs and where each stands (checkout
   * v2). OPTIONAL and additive; absent when the treatment needs none.
   */
  records: import_zod11.z.array(TcCheckoutRecord).max(TC_CHECKOUT_RECORDS_MAX).optional(),
  /**
   * What the hygienist noted for the doctor / front desk: the prescription(s)
   * needed and the pharmacy. IN-APP ONLY — never sent to Open Dental.
   * OPTIONAL and additive, like existingTx: absent when neither was filled in.
   */
  prescriptions: HygPrescriptionsSchema.optional(),
  /**
   * The slip's PA details (which PAs, why) — only while PAs is picked under
   * X-rays taken. OPTIONAL and additive, like existingTx: absent when there
   * are none, so a visit without them sends exactly the snapshot it did.
   */
  paDetails: import_zod11.z.string().min(1).max(TC_CHECKOUT_PA_DETAILS_MAX).optional()
}).strict();
var TcCheckoutSubmit = import_zod11.z.object({
  kind: import_zod11.z.literal("checkout"),
  sourceKey: TcIntakeSourceKey,
  final: import_zod11.z.boolean(),
  patientName: import_zod11.z.string().min(1).max(200),
  odPatientId: import_zod11.z.number().int().positive(),
  provider: import_zod11.z.string().max(200),
  providerSeen: import_zod11.z.string().max(200),
  operatory: import_zod11.z.string().max(200),
  visitDate: import_zod11.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  snapshot: TcCheckoutSnapshot
}).strict();
var TcCheckoutStatus = import_zod11.z.enum([
  "open",
  "claimed",
  "scheduled",
  "not_scheduled",
  "nothing_needed",
  "dismissed",
  "expired"
]);
var TC_CHECKOUT_STATUS_LABELS = {
  open: "Waiting",
  claimed: "Claimed",
  scheduled: "Scheduled",
  not_scheduled: "Not scheduled",
  nothing_needed: "Nothing needed",
  dismissed: "Dismissed",
  expired: "Expired"
};
var TC_CHECKOUT_WAITING = ["open", "claimed"];
var TcCheckoutOutcome = import_zod11.z.enum(["scheduled", "not_scheduled", "nothing_needed"]);
var TC_CHECKOUT_OUTCOME_LABELS = {
  scheduled: "Scheduled",
  not_scheduled: "Not scheduled",
  nothing_needed: "Nothing needed"
};
var TcCheckoutWorkupMark = import_zod11.z.object({ by: import_zod11.z.string(), at: import_zod11.z.string() }).strict();
var TcCheckoutKeyedMark = TcCheckoutWorkupMark.extend({ key: import_zod11.z.string() });
var TcCheckoutWorkup = import_zod11.z.object({
  workedUp: import_zod11.z.record(import_zod11.z.string().regex(/^\d{1,3}$/), TcCheckoutKeyedMark).default({}),
  present: import_zod11.z.record(import_zod11.z.string(), TcCheckoutKeyedMark).default({}),
  collected: TcCheckoutKeyedMark.nullable().default(null),
  referrals: TcCheckoutWorkupMark.nullable().default(null)
}).strict();
function checkoutPresentKey(existingTx, group) {
  return JSON.stringify(
    (existingTx ?? []).filter((i) => i.patient === group).map((i) => i.procNum).sort((a, b) => a - b)
  );
}
function checkoutCollectKey(collect) {
  return JSON.stringify(collect ?? []);
}
function emptyCheckoutWorkup() {
  return { workedUp: {}, present: {}, collected: null, referrals: null };
}
var TcCheckoutWorkupRequest = import_zod11.z.discriminatedUnion("section", [
  import_zod11.z.object({ section: import_zod11.z.literal("workup"), index: import_zod11.z.number().int().min(0).max(99), done: import_zod11.z.boolean() }).strict(),
  import_zod11.z.object({ section: import_zod11.z.literal("present"), group: import_zod11.z.string().min(1).max(40), done: import_zod11.z.boolean() }).strict(),
  import_zod11.z.object({ section: import_zod11.z.literal("collect"), done: import_zod11.z.boolean() }).strict(),
  import_zod11.z.object({ section: import_zod11.z.literal("referrals"), done: import_zod11.z.boolean() }).strict()
]);
var TC_CHECKOUT_WORKUP_SECTIONS = ["workup", "present", "collect", "referrals"];
var TC_CHECKOUT_WORKUP_SECTION_LABELS = {
  workup: "Work up in OD",
  present: "Existing treatment to present",
  collect: "Collect payment",
  referrals: "Referrals"
};
function checkoutWorkupProgress(h) {
  const w = h.workup ?? emptyCheckoutWorkup();
  const procs = h.snapshot.procedures;
  const groups = Array.from(new Set((h.snapshot.existingTx ?? []).map((i) => i.patient)));
  const collect = h.snapshot.collectAtCheckout ?? [];
  const sections = [
    {
      section: "workup",
      applies: procs.length > 0,
      done: procs.length > 0 && procs.every((p, i) => w.workedUp[String(i)]?.key === checkoutItemKey(p))
    },
    {
      section: "present",
      applies: groups.length > 0,
      done: groups.length > 0 && groups.every((g) => w.present[g]?.key === checkoutPresentKey(h.snapshot.existingTx, g))
    },
    {
      section: "collect",
      applies: collect.length > 0,
      done: collect.length > 0 && w.collected?.key === checkoutCollectKey(collect)
    },
    { section: "referrals", applies: true, done: w.referrals !== null }
  ];
  const applying = sections.filter((s) => s.applies);
  return { sections, done: applying.filter((s) => s.done).length, total: applying.length };
}
function checkoutWorkupProgressLabel(p) {
  return `${p.done} of ${p.total} ${p.total === 1 ? "section" : "sections"} done`;
}
var TcCheckoutSource = import_zod11.z.enum(["hygiene", "manual", "schedule"]);
function emptyCheckoutSnapshot() {
  return {
    procedures: [],
    priority: null,
    nextVisit: { type: null, intervalMonths: null, lengthMin: null, withDoctor: false, rtc: "" },
    notesPending: false,
    frontDeskNote: "",
    financialNote: ""
  };
}
var TcCheckoutUpcomingAppointment = import_zod11.z.object({
  aptNum: import_zod11.z.number().int().positive(),
  dateTime: import_zod11.z.string(),
  provider: import_zod11.z.string(),
  appointmentType: import_zod11.z.string(),
  operatory: import_zod11.z.string()
});
var TcCheckoutAppointmentAnchor = TcCheckoutUpcomingAppointment.extend({
  linkedBy: import_zod11.z.string().nullable(),
  linkedAt: import_zod11.z.string().nullable()
});
var TcCheckoutAppointmentsResponse = import_zod11.z.object({
  success: import_zod11.z.literal(true),
  appointments: import_zod11.z.array(TcCheckoutUpcomingAppointment)
});
var TcCheckoutAppointmentLinkRequest = import_zod11.z.object({ aptNum: import_zod11.z.number().int().positive().nullable() }).strict();
function appointmentWhenLabel(dateTime) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(dateTime);
  if (!m) return dateTime;
  const [, y, mo, d, hh, mm] = m;
  const day = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  const date = day.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const h = Number(hh);
  const time = `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h < 12 ? "AM" : "PM"}`;
  return `${date}, ${time}`;
}
var TcCheckoutReopened = import_zod11.z.object({
  outcome: TcCheckoutOutcome,
  outcomeBy: import_zod11.z.string().nullable(),
  outcomeAt: import_zod11.z.string().nullable(),
  appointmentNote: import_zod11.z.string().nullable(),
  /** The case that outcome made or moved. The case itself is left as it is. */
  caseId: import_zod11.z.string().uuid().nullable(),
  reopenedAt: import_zod11.z.string(),
  /** CO-4a: the appointment that answer was anchored to, if any. */
  appointment: TcCheckoutAppointmentAnchor.nullable().default(null)
});
var TcCheckoutHandoff = import_zod11.z.object({
  handoffId: import_zod11.z.string().uuid(),
  officeId: OfficeKeySchema,
  odPatientId: import_zod11.z.number().int().positive(),
  patientName: import_zod11.z.string(),
  provider: import_zod11.z.string(),
  providerSeen: import_zod11.z.string(),
  operatory: import_zod11.z.string(),
  visitDate: import_zod11.z.string(),
  snapshot: TcCheckoutSnapshot,
  final: import_zod11.z.boolean(),
  revision: import_zod11.z.number().int().positive(),
  submittedBy: import_zod11.z.string(),
  createdAt: import_zod11.z.string(),
  updatedAt: import_zod11.z.string(),
  // Item 50 — the front desk's side. Defaulted so an item-49 reader still parses.
  status: TcCheckoutStatus.default("open"),
  claimedBy: import_zod11.z.string().nullable().default(null),
  claimedAt: import_zod11.z.string().nullable().default(null),
  dismissedReason: import_zod11.z.string().nullable().default(null),
  dismissedBy: import_zod11.z.string().nullable().default(null),
  dismissedAt: import_zod11.z.string().nullable().default(null),
  outcomeBy: import_zod11.z.string().nullable().default(null),
  outcomeAt: import_zod11.z.string().nullable().default(null),
  appointmentNote: import_zod11.z.string().nullable().default(null),
  caseId: import_zod11.z.string().uuid().nullable().default(null),
  expiredAt: import_zod11.z.string().nullable().default(null),
  /** Always `system:checkout_expiry` when set — the system closed it, not a person. */
  expiredBy: import_zod11.z.string().nullable().default(null),
  /** CO-1. Defaulted so a pre-CO-1 reader and a pre-CO-1 record both parse. */
  workup: TcCheckoutWorkup.default(emptyCheckoutWorkup),
  /**
   * CO-5a. Where the card came from: the hygiene visit, or the front desk's
   * "Add patient". Every record before CO-5a reads as `hygiene`, which is what
   * it was. Who added a manual card is `submittedBy`.
   */
  source: TcCheckoutSource.default("hygiene"),
  /**
   * CO-5a. When a hygiene handoff for the same patient and day arrived after a
   * manual card and merged onto it. Null on a hygiene card, and on a manual
   * card that has no hygiene visit data.
   */
  hygieneMergedAt: import_zod11.z.string().nullable().default(null),
  /**
   * CO-5a fix. Set when a hygiene visit arrived after this card was ANSWERED
   * and reopened it: the answer it had, kept as history. Null otherwise.
   */
  reopenedFrom: TcCheckoutReopened.nullable().default(null),
  /**
   * CO-4a. The Open Dental appointment a Scheduled checkout is anchored to.
   * Null on every other status, on every record before CO-4a, and on a
   * Scheduled checkout marked "Not in Open Dental yet".
   */
  appointment: TcCheckoutAppointmentAnchor.nullable().default(null),
  /**
   * CO-5b. On a `schedule` card, the Open Dental appointment it was made from,
   * as Open Dental described it then. It stays when a hygiene handoff later
   * merges onto the card. Null on every other card.
   */
  scheduleAppointment: TcCheckoutUpcomingAppointment.nullable().default(null)
});
function checkoutHasHygieneData(h) {
  return h.source === "hygiene" || h.hygieneMergedAt !== null;
}
var TcCheckoutScheduleCheckStatus = import_zod11.z.enum(["off", "pending", "ok", "failed"]);
var TcCheckoutScheduleCheck = import_zod11.z.object({
  success: import_zod11.z.literal(true),
  office: OfficeKeySchema,
  status: TcCheckoutScheduleCheckStatus,
  running: import_zod11.z.boolean(),
  lastSuccessAt: import_zod11.z.string().nullable(),
  lastAttemptAt: import_zod11.z.string().nullable(),
  /**
   * Cards made since the server started. Monotonic, so the page reloads its
   * list after ANY read that made cards — even when a later one made none.
   */
  createdTotal: import_zod11.z.number().int().nonnegative().default(0),
  /** Counts from the last read that finished. Never a PatNum or a name. */
  summary: import_zod11.z.object({
    completedNonHygiene: import_zod11.z.number().int().nonnegative(),
    created: import_zod11.z.number().int().nonnegative(),
    alreadyCarded: import_zod11.z.number().int().nonnegative(),
    skippedHygiene: import_zod11.z.number().int().nonnegative(),
    skippedNoPatient: import_zod11.z.number().int().nonnegative(),
    deferred: import_zod11.z.number().int().nonnegative(),
    partial: import_zod11.z.boolean()
  }).nullable()
});
var TcCheckoutManualAddRequest = import_zod11.z.object({ patNum: import_zod11.z.number().int().positive() }).strict();
var TcCheckoutOutcomeRequest = import_zod11.z.object({
  outcome: TcCheckoutOutcome,
  /** Optional, and only meaningful for "Scheduled" ("Tue 9am, Dr. chair"). */
  appointmentNote: import_zod11.z.string().trim().max(500).default(""),
  /**
   * CO-4a, Scheduled only. The AptNum picked from the patient's upcoming
   * appointments, or null / absent for "Not in Open Dental yet". Re-read
   * from Open Dental before anything is stored.
   */
  aptNum: import_zod11.z.number().int().positive().nullable().optional()
}).strict();
var TcCheckoutDismissRequest = import_zod11.z.object({ reason: import_zod11.z.string().trim().min(1).max(500) }).strict();
var TcCheckoutHygieneMarker = import_zod11.z.object({
  unacknowledged: import_zod11.z.number().int().min(0),
  total: import_zod11.z.number().int().min(1),
  /** The newest message's created time (ISO), acknowledged or not. */
  newestAt: import_zod11.z.string(),
  patientName: import_zod11.z.string()
});
var TcCheckoutSummary = import_zod11.z.object({
  success: import_zod11.z.literal(true),
  office: OfficeKeySchema,
  enabled: import_zod11.z.boolean(),
  /** The office's own day, `YYYY-MM-DD`, that "today" means here. */
  today: import_zod11.z.string().nullable(),
  waiting: import_zod11.z.number().int().nonnegative(),
  /** The newest waiting handoff — what an arrival toast names. Null when none. */
  newest: import_zod11.z.object({ handoffId: import_zod11.z.string().uuid(), patientName: import_zod11.z.string(), createdAt: import_zod11.z.string() }).nullable(),
  /**
   * CO-8: handoffId → that waiting card's hygiene-message marker (cards with
   * no message are absent). Counts and the newest message's time — never the
   * words or the author — plus the card's own patient name for the in-app
   * banner line (as `newest` carries it). Absent on a switched-off office.
   */
  hygieneMessages: import_zod11.z.record(import_zod11.z.string(), TcCheckoutHygieneMarker).default({})
});
var TcCheckoutSubmitResponse = import_zod11.z.object({
  success: import_zod11.z.literal(true),
  kind: import_zod11.z.literal("checkout"),
  handoff: TcCheckoutHandoff,
  /** True when the key was already known and nothing new was stored. */
  replayed: import_zod11.z.boolean()
});
function checkoutPriorityOf(procedures) {
  for (const p of TC_CHECKOUT_PRIORITY_ORDER) {
    if (procedures.some((x) => x.priority === p)) return p;
  }
  return null;
}
function checkoutPhaseName(visitDate) {
  return `Hygiene visit ${visitDate ?? ""}`.trim();
}
var CHECKOUT_PHASE_NAME_RE = /^Hygiene visit \d{4}-\d{2}-\d{2}$/;
function unpricedCheckoutPhases(phases) {
  return phases.filter((p) => CHECKOUT_PHASE_NAME_RE.test(p.name) && p.items.some((i) => i.feeCents === 0)).map((p) => p.name);
}
function checkoutPhaseNames(phases) {
  return phases.filter((p) => CHECKOUT_PHASE_NAME_RE.test(p.name)).map((p) => p.name);
}
function checkoutItemKey(p) {
  return JSON.stringify([p.code, p.teeth, p.surfaces]);
}
var TcCheckoutPanelItem = import_zod11.z.object({
  index: import_zod11.z.number().int().nonnegative(),
  procedure: TcCheckoutProcedure,
  /** Set while a CURRENT (non-stale) attestation exists. */
  enteredBy: import_zod11.z.string().nullable(),
  enteredAt: import_zod11.z.string().nullable(),
  /** An attestation exists but was made against an item that has since changed. */
  stale: import_zod11.z.boolean()
});
var TcCheckoutCaseTreatment = import_zod11.z.object({
  success: import_zod11.z.literal(true),
  caseId: import_zod11.z.string().uuid(),
  /** Admin-only: may undo an attestation. */
  canUnattest: import_zod11.z.boolean(),
  visits: import_zod11.z.array(
    import_zod11.z.object({
      handoff: TcCheckoutHandoff,
      items: import_zod11.z.array(TcCheckoutPanelItem),
      /** CO-4a: a Scheduled visit whose case is still open may be (re)linked to an appointment. */
      canLinkAppointment: import_zod11.z.boolean().default(false)
    })
  )
});

// shared/tc/checkoutRouting.ts
var import_zod12 = __toESM(require_zod(), 1);
var IsoDate2 = import_zod12.z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD");
var TC_CHECKOUT_PIPELINE_STATUSES = [
  "diagnosed",
  "pending_tc",
  "pending_pt",
  "presented",
  "considering",
  "financing_pending",
  "nurture"
];
var TcCheckoutPipelineStatus = import_zod12.z.enum(TC_CHECKOUT_PIPELINE_STATUSES);
var TC_CHECKOUT_ROUTE_DESTINATIONS = ["preauth", "pipeline", "followup", "inbox"];
var TC_CHECKOUT_ROUTE_LABELS = {
  preauth: "Pre-auth",
  pipeline: "Pipeline",
  followup: "Follow-up",
  inbox: "TC Inbox"
};
var Words = (max) => import_zod12.z.string().trim().max(max);
var TcCheckoutRouteRequest = import_zod12.z.discriminatedUnion("destination", [
  import_zod12.z.object({
    destination: import_zod12.z.literal("preauth"),
    preauthType: PreauthType.default("treatment"),
    insuranceCarrier: Words(200).default(""),
    /** Absent = the card's staged procedures, one per line. */
    description: Words(8e3).optional(),
    notes: Words(8e3).default("")
  }).strict(),
  import_zod12.z.object({
    destination: import_zod12.z.literal("pipeline"),
    status: TcCheckoutPipelineStatus,
    note: Words(500).default("")
  }).strict(),
  import_zod12.z.object({
    destination: import_zod12.z.literal("followup"),
    dueDate: IsoDate2,
    talkingPoint: import_zod12.z.string().trim().min(1, "A talking point is required").max(8e3),
    channel: FollowupChannel.default("phone_call")
  }).strict(),
  import_zod12.z.object({
    destination: import_zod12.z.literal("inbox"),
    note: Words(500).default("")
  }).strict()
]);
var TcCheckoutRouteResponse = import_zod12.z.object({
  success: import_zod12.z.literal(true),
  destination: import_zod12.z.enum(TC_CHECKOUT_ROUTE_DESTINATIONS),
  handoff: TcCheckoutHandoff,
  /** The case the routing wrote to, or null (a pre-auth for a patient with no case). */
  caseId: import_zod12.z.string().uuid().nullable(),
  url: import_zod12.z.string().nullable(),
  /** True when the routing joined an existing case; false when it made one or used none. */
  attached: import_zod12.z.boolean(),
  preauthId: import_zod12.z.string().uuid().nullable(),
  followupId: import_zod12.z.string().uuid().nullable(),
  /** Pipeline: whether the status actually moved (false = it was already there). */
  statusChanged: import_zod12.z.boolean().nullable(),
  /** True when the routing closed the card (the Inbox). */
  resolved: import_zod12.z.boolean()
});
var CHECKOUT_INBOX_DISMISS_REASON = "Sent to the TC Inbox for a coordinator to claim";
var TcCheckoutQuestionRole = import_zod12.z.enum(["tc", "hygienist"]);
var CHECKOUT_QUESTION_MAX = 2e3;
var TcCheckoutQuestion = import_zod12.z.object({
  questionId: import_zod12.z.string().uuid(),
  handoffId: import_zod12.z.string().uuid(),
  authorEmail: import_zod12.z.string(),
  authorRole: TcCheckoutQuestionRole,
  body: import_zod12.z.string(),
  createdAt: import_zod12.z.string(),
  resolvedAt: import_zod12.z.string().nullable()
});
var TcCheckoutQuestionPost = import_zod12.z.object({ body: import_zod12.z.string().trim().min(1, "Say what you need to ask").max(CHECKOUT_QUESTION_MAX) }).strict();
var TcCheckoutQuestionThread = import_zod12.z.object({
  handoffId: import_zod12.z.string().uuid(),
  open: import_zod12.z.number().int().min(0),
  messages: import_zod12.z.array(TcCheckoutQuestion)
});
var TcCheckoutQuestionThreadResponse = import_zod12.z.object({
  success: import_zod12.z.literal(true),
  thread: TcCheckoutQuestionThread
});
var HygCheckoutQuestionBadge = import_zod12.z.object({
  aptNum: import_zod12.z.number().int().positive(),
  handoffId: import_zod12.z.string().uuid(),
  open: import_zod12.z.number().int().min(0),
  total: import_zod12.z.number().int().min(1)
});
var HygCheckoutQuestionBadgesResponse = import_zod12.z.object({
  success: import_zod12.z.literal(true),
  office: OfficeKeySchema,
  /** False when checkout is switched off for the office: no badges. */
  enabled: import_zod12.z.boolean(),
  badges: import_zod12.z.array(HygCheckoutQuestionBadge)
});
var HygCheckoutThreadResponse = import_zod12.z.object({
  success: import_zod12.z.literal(true),
  office: OfficeKeySchema,
  aptNum: import_zod12.z.number().int().positive(),
  thread: TcCheckoutQuestionThread
});
function openQuestionCount(messages) {
  return messages.filter((m) => m.authorRole === "tc" && m.resolvedAt === null).length;
}

// shared/tc/checkoutMessages.ts
var import_zod13 = __toESM(require_zod(), 1);
var HYG_CHECKOUT_MESSAGE_MAX = 1e3;
var HYG_CHECKOUT_MESSAGE_EMPTY = "Write a message for checkout first";
var HYG_CHECKOUT_MESSAGE_TOO_LONG = `A message to checkout is at most ${HYG_CHECKOUT_MESSAGE_MAX} characters`;
var HygCheckoutMessagePost = import_zod13.z.object({
  body: import_zod13.z.string().trim().min(1, HYG_CHECKOUT_MESSAGE_EMPTY).max(HYG_CHECKOUT_MESSAGE_MAX, HYG_CHECKOUT_MESSAGE_TOO_LONG)
}).strict();
var HygCheckoutMessage = import_zod13.z.object({
  messageId: import_zod13.z.string().uuid(),
  body: import_zod13.z.string(),
  createdAt: import_zod13.z.string(),
  /** The SSO identity that sent it. */
  authorEmail: import_zod13.z.string(),
  /** The office's hygiene roster name for that identity, else the email. */
  authorName: import_zod13.z.string(),
  acknowledgedAt: import_zod13.z.string().nullable(),
  acknowledgedBy: import_zod13.z.string().nullable()
});
var HygCheckoutMessagesResponse = import_zod13.z.object({
  success: import_zod13.z.literal(true),
  office: OfficeKeySchema,
  aptNum: import_zod13.z.number().int().positive(),
  /** False until the patient's checkout card appears (by any origin). */
  cardExists: import_zod13.z.boolean(),
  messages: import_zod13.z.array(HygCheckoutMessage)
});
var TcHygieneMessageCounts = import_zod13.z.object({
  unacknowledged: import_zod13.z.number().int().min(0),
  total: import_zod13.z.number().int().min(1)
});
var TcHygieneMessageCountMap = import_zod13.z.record(import_zod13.z.string(), TcHygieneMessageCounts);
var TcHygieneMessagesResponse = import_zod13.z.object({
  success: import_zod13.z.literal(true),
  messages: import_zod13.z.array(HygCheckoutMessage)
});
var TcHygieneMessagesAckResponse = import_zod13.z.object({
  success: import_zod13.z.literal(true),
  acknowledged: import_zod13.z.number().int().min(0),
  messages: import_zod13.z.array(HygCheckoutMessage)
});
var HYG_CHECKOUT_ACK_MAX = 50;
var TcHygieneMessagesAckRequest = import_zod13.z.object({
  messageIds: import_zod13.z.array(import_zod13.z.string().uuid({ message: "Each message id must be a UUID" })).min(1, { message: "Name at least one message" }).max(HYG_CHECKOUT_ACK_MAX, { message: `Name at most ${HYG_CHECKOUT_ACK_MAX} messages` }).refine((ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length, {
    message: "A message id may appear only once"
  })
}).strict();
function hygieneMessagePillLabel(count) {
  return count > 1 ? `Message from hygiene (${count})` : "Message from hygiene";
}
function hygieneMessagePill(counts) {
  if (!counts || counts.total <= 0) return null;
  if (counts.unacknowledged > 0) return { label: hygieneMessagePillLabel(counts.unacknowledged), unacknowledged: true };
  return { label: hygieneMessagePillLabel(counts.total), unacknowledged: false };
}

// shared/tc/notifications.ts
var import_zod14 = __toESM(require_zod(), 1);
var TcNotificationEvent = import_zod14.z.enum(["checkout_handoff", "referral_signoff"]);
var TC_NOTIFICATION_EVENT_LABELS = {
  checkout_handoff: "A patient is headed to checkout",
  referral_signoff: "A referral is waiting for the doctor's sign-off"
};
var TcNotificationLevel = import_zod14.z.enum(["silent", "banner", "sound_banner"]);
var TC_NOTIFICATION_LEVEL_LABELS = {
  silent: "Badge only",
  banner: "Banner",
  sound_banner: "Sound + banner"
};
var DEFAULT_NOTIFICATION_LEVEL = "banner";
var TcNotificationSource = import_zod14.z.enum(["user", "office", "default"]);
function resolveNotificationLevel(mine, officeDefault) {
  if (mine) return { level: mine, source: "user" };
  if (officeDefault) return { level: officeDefault, source: "office" };
  return { level: DEFAULT_NOTIFICATION_LEVEL, source: "default" };
}
var TcNotificationPrefRow = import_zod14.z.object({
  event: TcNotificationEvent,
  level: TcNotificationLevel,
  source: TcNotificationSource,
  mine: TcNotificationLevel.nullable(),
  officeDefault: TcNotificationLevel.nullable()
});
var TcNotificationPrefsResponse = import_zod14.z.object({
  success: import_zod14.z.literal(true),
  office: OfficeKeySchema,
  /** Whether the caller may change the office default (admin). */
  canEditOffice: import_zod14.z.boolean(),
  events: import_zod14.z.array(TcNotificationPrefRow)
});
var TcNotificationMineRequest = import_zod14.z.object({ level: TcNotificationLevel.nullable() }).strict();
var TcNotificationOfficeRequest = import_zod14.z.object({ level: TcNotificationLevel.nullable() }).strict();

// shared/tc/referrals.ts
var import_zod15 = __toESM(require_zod(), 1);
var TcReferralStatus = import_zod15.z.enum([
  "draft",
  "pending_signoff",
  "approved",
  "sent",
  "acknowledged",
  "patient_seen",
  "closed",
  "declined",
  "cancelled"
]);
var TC_REFERRAL_STATUS_LABELS = {
  draft: "Draft",
  pending_signoff: "Pending Dr. sign-off",
  approved: "Approved",
  sent: "Sent",
  acknowledged: "Acknowledged",
  patient_seen: "Patient seen",
  closed: "Closed",
  declined: "Declined",
  cancelled: "Cancelled"
};
var TcReferralUrgency = import_zod15.z.enum(["routine", "soon", "urgent"]);
var TC_REFERRAL_URGENCY_LABELS = {
  routine: "Routine",
  soon: "Soon",
  urgent: "Urgent"
};
var TC_REFERRAL_ATTACHMENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf"
];
var TC_REFERRAL_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
var TC_REFERRAL_ATTACHMENT_MAX_FILES = 5;
var TC_REFERRAL_ATTACHMENT_SOURCES = ["staff", "specialist_page"];
var TcReferralAttachmentSource = import_zod15.z.enum(TC_REFERRAL_ATTACHMENT_SOURCES);
var TC_REFERRAL_FINDINGS_FILE_TYPES = ["application/pdf", "image/png", "image/jpeg"];
var TC_REFERRAL_FINDINGS_MAX_BYTES = TC_REFERRAL_ATTACHMENT_MAX_BYTES;
var TC_REFERRAL_FINDINGS_MAX_FILES = 5;
var TC_REFERRAL_FINDINGS_NOTE_MAX = 2e3;
var TC_REFERRAL_FINDINGS_STATUSES = ["sent", "acknowledged", "patient_seen"];
var REFERRAL_SPECIALIST_FILES_HEADING = "From the specialist's office";
var REFERRAL_EXTERNAL_FILE_TAG = "External file";
var TC_REFERRAL_DIRECTORY_FORM_TYPES = ["application/pdf", "image/png", "image/jpeg"];
var TcReferralDirectoryFormType = import_zod15.z.enum(TC_REFERRAL_DIRECTORY_FORM_TYPES);
var TC_REFERRAL_DIRECTORY_FORM_MAX_BYTES = TC_REFERRAL_ATTACHMENT_MAX_BYTES;
var TcReferralDirectoryForm = import_zod15.z.object({
  formId: import_zod15.z.string().uuid(),
  version: import_zod15.z.number().int().positive(),
  fileName: import_zod15.z.string(),
  contentType: TcReferralDirectoryFormType,
  sizeBytes: import_zod15.z.number().int().positive(),
  uploadedBy: import_zod15.z.string(),
  uploadedAt: import_zod15.z.string()
});
var TcReferralDirectoryFormResponse = import_zod15.z.object({
  success: import_zod15.z.literal(true),
  form: TcReferralDirectoryForm
});
var TC_REFERRAL_REQUESTED_ITEMS = [
  "pa_xrays",
  "bitewings",
  "panoramic",
  "full_mouth_xrays",
  "cbct",
  "perio_chart",
  "photos",
  "medical_history",
  "medication_list",
  "treatment_plan"
];
var TcReferralRequestedItem = import_zod15.z.enum(TC_REFERRAL_REQUESTED_ITEMS);
var TC_REFERRAL_REQUESTED_ITEM_LABELS = {
  pa_xrays: "PA X-rays",
  bitewings: "Bitewings",
  panoramic: "Panoramic X-ray",
  full_mouth_xrays: "Full-mouth X-rays",
  cbct: "3D scan (CBCT)",
  perio_chart: "Perio charting",
  photos: "Photos",
  medical_history: "Medical history",
  medication_list: "Medication list",
  treatment_plan: "Treatment plan"
};
var REFERRAL_REQUESTED_ITEMS_AUTO_LINE = "Added to every emailed letter automatically from Open Dental: patient phone and email, date of birth, insurance on file.";
var TcReferralRequestedItems = import_zod15.z.array(TcReferralRequestedItem).max(TC_REFERRAL_REQUESTED_ITEMS.length).refine((v) => new Set(v).size === v.length, "Each item may be listed only once");
function orderRequestedItems(keys) {
  const set = new Set(keys);
  return TC_REFERRAL_REQUESTED_ITEMS.filter((k) => set.has(k));
}
function keepAskedFor(confirmed, asked) {
  const askedSet = new Set(asked);
  return orderRequestedItems(confirmed.filter((k) => askedSet.has(k)));
}
function uncheckedAskedFor(asked, confirmed) {
  const ticked = new Set(confirmed);
  return orderRequestedItems(asked.filter((k) => !ticked.has(k)));
}
function uncheckedConfirmText(unchecked) {
  return `Not ticked: ${unchecked.map((k) => TC_REFERRAL_REQUESTED_ITEM_LABELS[k]).join(", ")}. Send anyway?`;
}
var DIRECTORY_EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
var Field = (max) => import_zod15.z.string().trim().max(max);
var TcReferralDirectoryInput = import_zod15.z.object({
  practiceName: import_zod15.z.string().trim().min(1, "Practice name is required").max(200),
  specialistName: Field(200).default(""),
  specialty: Field(120).default(""),
  contactPerson: Field(200).default(""),
  email: Field(200).default("").refine((v) => v === "" || DIRECTORY_EMAIL_RE.test(v), "That email address does not look right"),
  phone: Field(40).default(""),
  fax: Field(40).default(""),
  notes: Field(2e3).default(""),
  preferredFormatNotes: Field(2e3).default(""),
  active: import_zod15.z.boolean().default(true),
  /** RF-2: what this specialist asks for with a referral. */
  requestedItems: TcReferralRequestedItems.default([])
}).strict();
var TcReferralDirectoryEntry = import_zod15.z.object({
  entryId: import_zod15.z.string().uuid(),
  officeId: OfficeKeySchema,
  practiceName: import_zod15.z.string(),
  specialistName: import_zod15.z.string(),
  specialty: import_zod15.z.string(),
  contactPerson: import_zod15.z.string(),
  email: import_zod15.z.string(),
  phone: import_zod15.z.string(),
  fax: import_zod15.z.string(),
  notes: import_zod15.z.string(),
  preferredFormatNotes: import_zod15.z.string(),
  active: import_zod15.z.boolean(),
  /** RF-2: what they ask for, in the fixed order. Defaults to [] for an older server. */
  requestedItems: import_zod15.z.array(TcReferralRequestedItem).default([]),
  createdBy: import_zod15.z.string(),
  createdAt: import_zod15.z.string(),
  updatedBy: import_zod15.z.string(),
  updatedAt: import_zod15.z.string(),
  /**
   * RF-1: the specialist's own blank referral form, current version. Present
   * only when one is on file (absent = none) — on the TC and hygiene directory
   * reads; the sign-off directory does not carry it.
   */
  form: TcReferralDirectoryForm.optional()
});
var TcReferralPolicy = import_zod15.z.object({
  value: import_zod15.z.boolean(),
  source: import_zod15.z.enum(["env", "office", "default"])
});
var TC_REFERRAL_SIGNOFF_MODES = ["doctor", "verbal", "off"];
var TcReferralSignoffMode = import_zod15.z.enum(TC_REFERRAL_SIGNOFF_MODES);
function signoffModeRequiresSignoff(mode) {
  return mode !== "off";
}
var TcReferralSignoffModePolicy = import_zod15.z.object({
  value: TcReferralSignoffMode,
  source: import_zod15.z.enum(["env", "office", "default"])
});
var TcReferralSettingsResponse = import_zod15.z.object({
  success: import_zod15.z.literal(true),
  office: OfficeKeySchema,
  signoffRequired: TcReferralPolicy,
  /** The mode signoffRequired is derived from. Optional only for an older server. */
  signoffMode: TcReferralSignoffModePolicy.optional(),
  autosendOnApproval: TcReferralPolicy,
  /** Admin-only for now: may this user change the two policies? */
  canEdit: import_zod15.z.boolean(),
  updatedBy: import_zod15.z.string().nullable(),
  updatedAt: import_zod15.z.string().nullable()
});
var TcReferralSettingsRequest = import_zod15.z.object({
  /** Legacy: true = 'doctor', false = 'off'. Never together with signoffMode. */
  signoffRequired: import_zod15.z.boolean().optional(),
  signoffMode: TcReferralSignoffMode.optional(),
  autosendOnApproval: import_zod15.z.boolean().optional()
}).strict().refine(
  (v) => v.signoffRequired !== void 0 || v.signoffMode !== void 0 || v.autosendOnApproval !== void 0,
  "Nothing to change"
).refine((v) => v.signoffRequired === void 0 || v.signoffMode === void 0, "Send signoffMode or signoffRequired, not both");
var TcReferralEmailUnavailable = import_zod15.z.enum([
  "switched_off",
  "not_configured",
  "office_not_configured"
]);
var TcReferralEmailMissing = import_zod15.z.enum(["sending_address", "reply_to"]);
var TcReferralsStatus = import_zod15.z.object({
  success: import_zod15.z.literal(true),
  office: OfficeKeySchema,
  enabled: import_zod15.z.boolean(),
  /**
   * R5: referral email. `enabled` is the per-office dark-launch switch
   * (tc_referral_email_enabled) — off means no send UI at all. `unavailable`
   * says why an enabled office still cannot send. Absent from an older server
   * = off. `missing` (R5c) rides only with `office_not_configured` and names
   * which detail; absent = the generic sentence.
   */
  emailSend: import_zod15.z.object({
    enabled: import_zod15.z.boolean(),
    unavailable: TcReferralEmailUnavailable.nullable(),
    missing: import_zod15.z.array(TcReferralEmailMissing).optional()
  }).optional()
});
var TC_REFERRAL_SOURCE_KINDS_R2 = ["case", "checkout", "hyg_visit", "call"];
var TcReferralSourceKind = import_zod15.z.enum([...TC_REFERRAL_SOURCE_KINDS_R2, "manual"]);
var TcReferralTeeth = import_zod15.z.union([
  import_zod15.z.array(import_zod15.z.number().int().min(1).max(32)).max(32),
  import_zod15.z.literal("mouth")
]);
var TcReferralInput = import_zod15.z.object({
  directoryEntryId: import_zod15.z.string().uuid().nullable().default(null),
  referringProvider: import_zod15.z.string().trim().max(200).default(""),
  specialty: import_zod15.z.string().trim().max(120).default(""),
  reason: import_zod15.z.string().trim().min(1, "Say why you are referring").max(2e3),
  teeth: TcReferralTeeth.default([]),
  urgency: TcReferralUrgency.default("routine"),
  narrative: import_zod15.z.string().trim().max(8e3).default(""),
  /**
   * RF-2: which of the chosen specialist's asked-for items are confirmed.
   * The server keeps this only when every key is in that specialist's list
   * at save time (any other key, or any key with no specialist chosen, is a
   * 400). Never sent anywhere.
   */
  requestedItemsConfirmed: TcReferralRequestedItems.optional()
}).strict();
var TcReferralCreateRequest = import_zod15.z.object({
  source: import_zod15.z.union([
    import_zod15.z.object({ caseId: import_zod15.z.string().uuid() }).strict(),
    import_zod15.z.object({ handoffId: import_zod15.z.string().uuid() }).strict(),
    import_zod15.z.object({ patNum: import_zod15.z.number().int().positive() }).strict()
  ]),
  referral: TcReferralInput
}).strict();
var TcReferralDeclineRequest = import_zod15.z.object({ reason: import_zod15.z.string().trim().min(1, "Say why").max(500) }).strict();
var TC_REFERRAL_EVENT_VERBS = [
  "create",
  "edit",
  "doctor_edit",
  "submit",
  "withdraw",
  "cancel",
  "approve",
  "decline",
  "reopen",
  "return",
  "mark_sent",
  "mark_acknowledged",
  "mark_patient_seen",
  "close"
];
var TC_REFERRAL_SEND_EVENT_VERBS = ["send", "send_failed", "send_conflict"];
var TC_REFERRAL_R5_EVENT_VERBS = [...TC_REFERRAL_EVENT_VERBS, ...TC_REFERRAL_SEND_EVENT_VERBS];
var TC_REFERRAL_LINK_EVENT_VERBS = [
  "patient_scheduled",
  "patient_email_sent",
  "patient_email_skipped",
  "patient_email_failed"
];
var REFERRAL_LINK_ACTORS = {
  specialist: "system:specialist-link",
  patient: "system:patient-link"
};
var TC_REFERRAL_R5B_EVENT_VERBS = [...TC_REFERRAL_R5_EVENT_VERBS, ...TC_REFERRAL_LINK_EVENT_VERBS];
var TC_REFERRAL_CORRESPONDENCE_EVENT_VERBS = ["correspondence"];
var TC_REFERRAL_R69_EVENT_VERBS = [...TC_REFERRAL_R5B_EVENT_VERBS, ...TC_REFERRAL_CORRESPONDENCE_EVENT_VERBS];
var TC_REFERRAL_CHART_NOTE_EVENT_VERBS = ["chart_note_written"];
var TC_REFERRAL_R610_EVENT_VERBS = [...TC_REFERRAL_R69_EVENT_VERBS, ...TC_REFERRAL_CHART_NOTE_EVENT_VERBS];
var TC_REFERRAL_PAGE_EVENT_VERBS = ["page_viewed"];
var TC_REFERRAL_ALL_EVENT_VERBS = [...TC_REFERRAL_R610_EVENT_VERBS, ...TC_REFERRAL_PAGE_EVENT_VERBS];
var REFERRAL_PAGE_ACTOR = "system:specialist-page";
var TcReferralEventVerb = import_zod15.z.enum(TC_REFERRAL_ALL_EVENT_VERBS);
var TC_REFERRAL_CORRESPONDENCE_DIRECTIONS = ["to", "from"];
var TC_REFERRAL_CORRESPONDENCE_PARTIES = ["specialist", "patient"];
var TC_REFERRAL_CORRESPONDENCE_CHANNELS = ["phone", "email", "fax", "other"];
var TC_REFERRAL_SECURE_PAGE_CHANNEL = "secure_page";
var TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS = [
  ...TC_REFERRAL_CORRESPONDENCE_CHANNELS,
  TC_REFERRAL_SECURE_PAGE_CHANNEL
];
var TcReferralCorrespondenceDirection = import_zod15.z.enum(TC_REFERRAL_CORRESPONDENCE_DIRECTIONS);
var TcReferralCorrespondenceParty = import_zod15.z.enum(TC_REFERRAL_CORRESPONDENCE_PARTIES);
var TcReferralCorrespondenceChannel = import_zod15.z.enum(TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS);
var TcReferralCorrespondenceStaffChannel = import_zod15.z.enum(TC_REFERRAL_CORRESPONDENCE_CHANNELS);
var TC_REFERRAL_CORRESPONDENCE_CHANNEL_LABELS = {
  phone: "Phone",
  email: "Email",
  fax: "Fax",
  other: "Other",
  secure_page: "Secure page"
};
var TC_REFERRAL_CORRESPONDENCE_NOTE_MAX = 2e3;
var TcReferralCorrespondenceKind = import_zod15.z.object({
  direction: TcReferralCorrespondenceDirection,
  party: TcReferralCorrespondenceParty,
  channel: TcReferralCorrespondenceChannel
});
var TcReferralCorrespondenceRequest = TcReferralCorrespondenceKind.extend({
  // SP-1b: the staff list only — a request naming 'secure_page' is a 400.
  channel: TcReferralCorrespondenceStaffChannel,
  note: import_zod15.z.string().trim().min(1, "Say what was said").max(TC_REFERRAL_CORRESPONDENCE_NOTE_MAX)
}).strict();
var TcReferralLastCorrespondence = TcReferralCorrespondenceKind.extend({
  note: import_zod15.z.string(),
  actor: import_zod15.z.string(),
  at: import_zod15.z.string()
});
var TC_REFERRAL_SENT_METHODS = ["their_website", "fax", "phone", "hand_delivered", "other"];
var TcReferralSentMethod = import_zod15.z.enum(TC_REFERRAL_SENT_METHODS);
var TC_REFERRAL_SENT_METHOD_LABELS = {
  their_website: "Their website",
  fax: "Fax",
  phone: "Phone",
  hand_delivered: "Hand delivered",
  other: "Other"
};
var TC_REFERRAL_CHART_MILESTONES = ["sent", "received", "scheduled", "seen", "declined", "closed"];
var TcReferralChartMilestone = import_zod15.z.enum(TC_REFERRAL_CHART_MILESTONES);
var TC_REFERRAL_CHART_MILESTONE_LABELS = {
  sent: "Referral sent",
  received: "Specialist confirmed receipt",
  scheduled: "Patient scheduled",
  seen: "Patient seen",
  declined: "Referral declined",
  closed: "Referral closed"
};
var TC_REFERRAL_CHART_NOTE_MAX = 2e3;
var TcReferralChartNoteRequest = import_zod15.z.object({
  milestone: TcReferralChartMilestone,
  note: import_zod15.z.string().trim().min(1, "Write the note").max(TC_REFERRAL_CHART_NOTE_MAX)
}).strict();
var TcReferralChartNoteRecord = import_zod15.z.object({
  milestone: TcReferralChartMilestone,
  commLogNum: import_zod15.z.number().int().positive(),
  commType: import_zod15.z.number().int().positive()
});
var TcReferralChartNoteAvailability = import_zod15.z.object({
  available: import_zod15.z.boolean(),
  code: import_zod15.z.string().nullable(),
  reason: import_zod15.z.string().nullable()
});
var TcReferralEvent = import_zod15.z.object({
  eventId: import_zod15.z.string().uuid(),
  fromStatus: TcReferralStatus.nullable(),
  toStatus: TcReferralStatus,
  actor: import_zod15.z.string(),
  at: import_zod15.z.string(),
  note: import_zod15.z.string(),
  /** R6: what happened. null on rows written before R6. */
  verb: TcReferralEventVerb.nullable().optional(),
  /** R6.9: on a `correspondence` row, which way, with whom, how. null otherwise. */
  correspondence: TcReferralCorrespondenceKind.nullable().optional(),
  /** R6.10: on a `chart_note_written` row, the milestone and the commlog. null otherwise. */
  chartNote: TcReferralChartNoteRecord.nullable().optional(),
  /**
   * Verbal sign-off: on an approve / decline / return a tc.full user RECORDED
   * for a doctor, the doctor (provider directory id + the name as it read
   * then). `actor` is the recorder. Absent on every other row.
   */
  verbal: import_zod15.z.object({ providerId: import_zod15.z.string().uuid(), providerName: import_zod15.z.string() }).optional(),
  /** RF-1b: on a `mark_sent` row where staff said how it went. Absent on every other row. */
  sentMethod: TcReferralSentMethod.optional()
});
var TcReferralReceived = import_zod15.z.object({
  at: import_zod15.z.string(),
  via: import_zod15.z.enum(["link", "staff"])
});
var TcReferralPatientEmailRecord = import_zod15.z.object({
  status: import_zod15.z.enum(["sent", "skipped", "failed"]),
  /** The history row's own words ("Patient not emailed: ..."). No address, no PHI. */
  note: import_zod15.z.string(),
  at: import_zod15.z.string()
});
var TcReferralViewed = import_zod15.z.object({ at: import_zod15.z.string() });
var TcReferralFindingsReceived = import_zod15.z.object({ at: import_zod15.z.string() });
var TcReferral = import_zod15.z.object({
  referralId: import_zod15.z.string().uuid(),
  officeId: OfficeKeySchema,
  odPatientId: import_zod15.z.number().int().positive(),
  patientName: import_zod15.z.string(),
  tcCaseId: import_zod15.z.string().uuid().nullable(),
  sourceKind: TcReferralSourceKind,
  sourceRef: import_zod15.z.string(),
  referringProvider: import_zod15.z.string(),
  directoryEntryId: import_zod15.z.string().uuid().nullable(),
  /** The directory entry's current name, for display; null when none is chosen. */
  practiceName: import_zod15.z.string().nullable(),
  specialty: import_zod15.z.string(),
  reason: import_zod15.z.string(),
  teeth: TcReferralTeeth,
  urgency: TcReferralUrgency,
  narrative: import_zod15.z.string(),
  status: TcReferralStatus,
  statusChangedAt: import_zod15.z.string(),
  statusChangedBy: import_zod15.z.string(),
  createdBy: import_zod15.z.string(),
  createdAt: import_zod15.z.string(),
  updatedAt: import_zod15.z.string(),
  /** Only on the detail read. */
  events: import_zod15.z.array(TcReferralEvent).optional(),
  /** R6: the doctor's own note, written at sign-off. null when none. */
  doctorNote: import_zod15.z.string().nullable().optional(),
  /**
   * The reason in plain words, for the PATIENT's email only (see
   * TC_REFERRAL_PATIENT_REASON_MAX). null when none was written.
   */
  patientReason: import_zod15.z.string().nullable().optional(),
  /** R6: only on the hub list — how many files are attached. */
  attachmentCount: import_zod15.z.number().int().nonnegative().optional(),
  /**
   * R6: set while a draft's latest STATUS MOVE is the doctor's `return` — the
   * question the submitter must answer. null otherwise. On list and detail reads.
   */
  returned: import_zod15.z.object({ note: import_zod15.z.string(), actor: import_zod15.z.string(), at: import_zod15.z.string() }).nullable().optional(),
  /**
   * R5: the chosen specialist's email as the directory holds it NOW, when it is
   * a usable address; null when there is none. On list and detail reads. The
   * send always re-reads the directory row; this is only for the button.
   */
  specialistEmail: import_zod15.z.string().nullable().optional(),
  /**
   * R5: while it is approved, the last email attempt that did not end in
   * `sent` — a failure (retry allowed) or a conflict (the email went out but
   * the referral was not marked sent; no retry). null otherwise.
   */
  sendProblem: import_zod15.z.object({ kind: import_zod15.z.enum(["failed", "conflict"]), note: import_zod15.z.string(), actor: import_zod15.z.string(), at: import_zod15.z.string() }).nullable().optional(),
  /**
   * R5b: the appointment date the specialist's office or the patient gave from
   * the link in their email ("YYYY-MM-DD"), the latest one given. null when
   * nobody gave a date. The history row says who and when.
   */
  scheduledDate: import_zod15.z.string().nullable().optional(),
  /**
   * The specialist confirmed receipt since the referral was last sent: the
   * `mark_acknowledged` move, from their email link (`via: "link"`) or marked
   * by staff (`via: "staff"`). null when nobody has. On list reads.
   */
  received: TcReferralReceived.nullable().optional(),
  /**
   * What happened to the patient's notification email after the latest send:
   * sent, skipped (the note names why), or failed. null when none was
   * recorded. On list reads.
   */
  patientEmail: TcReferralPatientEmailRecord.nullable().optional(),
  /**
   * SP-1a: the specialist opened the secure referral page (after the emailed
   * code) since the referral was last sent — the first such view. null when
   * nobody has. On list reads.
   */
  viewed: TcReferralViewed.nullable().optional(),
  /**
   * SP-1b: the specialist sent findings through the secure page since the
   * referral was last sent — the latest submission. null when none. On list
   * reads.
   */
  findings: TcReferralFindingsReceived.nullable().optional(),
  /**
   * R6.9: the latest correspondence staff logged (whatever the status since).
   * null when none was logged. On list reads.
   */
  lastCorrespondence: TcReferralLastCorrespondence.nullable().optional(),
  /**
   * R6.10: the chosen directory entry's specialist name, for the drafted chart
   * notes. null when none is chosen or the entry names nobody. Detail read only.
   */
  specialistName: import_zod15.z.string().nullable().optional(),
  /** R6.10: can this office's charts take a referral note right now? Detail read only. */
  chartNotes: TcReferralChartNoteAvailability.optional(),
  /**
   * RF-1c: sent, and nothing has come back for REFERRAL_QUIET_DAYS or more
   * (see referralQuiet). Derived on every list read; nothing stores it and
   * nothing is sent because of it. Absent = not quiet.
   */
  quiet: import_zod15.z.object({ since: import_zod15.z.string(), days: import_zod15.z.number().int().nonnegative() }).optional(),
  /**
   * RF-2: what the chosen specialist asks for, read LIVE from their directory
   * entry ([] when none is chosen), and which of those were confirmed when the
   * referral was last saved (from the row). On list, detail, sign-off and
   * hygiene-visit reads. Default [] for an older server.
   */
  requestedItems: import_zod15.z.array(TcReferralRequestedItem).default([]),
  requestedItemsConfirmed: import_zod15.z.array(TcReferralRequestedItem).default([])
});
var REFERRAL_QUIET_DAYS = 7;
var REFERRAL_QUIET_CHIP = "No reply 7+ days";
var REFERRAL_QUIET_IGNORED_VERBS = [
  "patient_email_sent",
  "patient_email_skipped",
  "patient_email_failed",
  "chart_note_written",
  // SP-1a: a view of the secure page is not a reply.
  "page_viewed"
];
function referralQuiet(r, events, now) {
  if (r.status !== "sent") return null;
  let since = Date.parse(r.statusChangedAt);
  if (Number.isNaN(since)) return null;
  const ignored = REFERRAL_QUIET_IGNORED_VERBS;
  for (const e of events ?? []) {
    if (e.verb && ignored.includes(e.verb)) continue;
    const t = Date.parse(e.at);
    if (!Number.isNaN(t) && t > since) since = t;
  }
  const days = Math.floor((now.getTime() - since) / 864e5);
  return days >= REFERRAL_QUIET_DAYS ? { since: new Date(since).toISOString(), days } : null;
}
var TcReferralWaitingResponse = import_zod15.z.object({
  success: import_zod15.z.literal(true),
  office: OfficeKeySchema,
  referrals: import_zod15.z.array(TcReferral)
});
var TcReferralVerb = import_zod15.z.enum([
  "submit",
  "withdraw",
  "cancel",
  "approve",
  "decline",
  "reopen",
  "return",
  "mark_sent",
  "mark_acknowledged",
  "mark_patient_seen",
  "close"
]);
var TcReferralSendVerb = import_zod15.z.literal("send");
var REFERRAL_CANCELLABLE_STATUSES = [
  "draft",
  "pending_signoff",
  "approved",
  "sent",
  "acknowledged",
  "patient_seen"
];
var REFERRAL_DELETE_BLOCKING_EVENT_VERBS = [
  "send",
  "send_failed",
  "send_conflict",
  "mark_sent",
  "patient_scheduled",
  "patient_email_sent",
  "patient_email_skipped",
  "patient_email_failed",
  "correspondence",
  "chart_note_written"
  // SP-1a: `page_viewed` is not listed because it cannot be the reason — a view
  // exists only after a `send`, which is listed above.
];
function referralDeleteBlocker(status, events) {
  if (status !== "draft") return "not_draft";
  const blocking = REFERRAL_DELETE_BLOCKING_EVENT_VERBS;
  if ((events ?? []).some((e) => e.verb != null && blocking.includes(e.verb))) return "has_history";
  return null;
}
var TcReferralMoveRequest = import_zod15.z.object({ note: import_zod15.z.string().trim().max(300).optional() }).strict();
var TcReferralDeleteResponse = import_zod15.z.object({
  success: import_zod15.z.literal(true),
  referralId: import_zod15.z.string().uuid(),
  /** Attachment files removed from storage. */
  filesRemoved: import_zod15.z.number().int().nonnegative(),
  /** Files storage did not confirm removing (left behind; no row points at them). */
  filesLeft: import_zod15.z.number().int().nonnegative()
});
function referralNextStatus(from, verb, opts) {
  switch (verb) {
    // R5: only from approved, and only once ACS has accepted the email. The
    // same edge as mark_sent; the event's verb says which one happened.
    case "send":
      return from === "approved" ? "sent" : null;
    case "submit":
      return from === "draft" ? opts.signoffRequired ? "pending_signoff" : "approved" : null;
    case "withdraw":
      return from === "pending_signoff" ? "draft" : null;
    // Manual moves (referral-manual-moves): a referral can be cancelled at any
    // point before it is finished — after it went out too, when the patient
    // or the specialist calls it off. Never from closed / declined / cancelled.
    case "cancel":
      return REFERRAL_CANCELLABLE_STATUSES.includes(from) ? "cancelled" : null;
    case "approve":
      return from === "pending_signoff" ? "approved" : null;
    case "decline":
      return from === "pending_signoff" ? "declined" : null;
    // Back to sign-off even when this office does not require it: an approved
    // referral that changes is re-read by a doctor before it goes anywhere.
    case "reopen":
      return from === "approved" ? "pending_signoff" : null;
    case "return":
      return from === "pending_signoff" ? "draft" : null;
    case "mark_sent":
      return from === "approved" ? "sent" : null;
    case "mark_acknowledged":
      return from === "sent" ? "acknowledged" : null;
    case "mark_patient_seen":
      return from === "acknowledged" ? "patient_seen" : null;
    case "close":
      return from === "patient_seen" ? "closed" : null;
  }
}
var REFERRAL_EDITABLE_STATUSES = ["draft"];
var REFERRAL_FIELD_EDITABLE_STATUSES = ["draft", "pending_signoff"];
var REFERRAL_DOCTOR_EDITABLE_STATUSES = ["pending_signoff"];
var TC_REFERRAL_DOCTOR_NOTE_MAX = 4e3;
var TC_REFERRAL_PATIENT_REASON_MAX = 200;
var fieldShape = {
  directoryEntryId: import_zod15.z.string().uuid().nullable().optional(),
  /** Provider directory: a pick from the office's list, or "Other" free text. */
  referringProvider: import_zod15.z.string().trim().max(200).optional(),
  urgency: TcReferralUrgency.optional(),
  reason: import_zod15.z.string().trim().min(1, "Say why you are referring").max(2e3).optional(),
  teeth: TcReferralTeeth.optional(),
  patientReason: import_zod15.z.string().trim().max(TC_REFERRAL_PATIENT_REASON_MAX, `Keep the reason in plain words under ${TC_REFERRAL_PATIENT_REASON_MAX} characters`).nullable().optional()
};
var hasAnyField = (v) => Object.values(v).some((x) => x !== void 0);
var TcReferralFieldsEdit = import_zod15.z.object(fieldShape).strict().refine(hasAnyField, "Nothing to change");
var TcReferralDoctorEdit = import_zod15.z.object({
  ...fieldShape,
  doctorNote: import_zod15.z.string().trim().max(TC_REFERRAL_DOCTOR_NOTE_MAX).nullable().optional()
}).strict().refine(hasAnyField, "Nothing to change");
var TcReferralReopenRequest = import_zod15.z.object({ fields: TcReferralFieldsEdit.optional() }).strict();
var TcReferralReturnRequest = import_zod15.z.object({ comment: import_zod15.z.string().trim().min(1, "Say what you need").max(1e3) }).strict();
var VerbalProvider = { providerId: import_zod15.z.string().uuid("Pick the doctor who gave the OK") };
var TcReferralVerbalApproveRequest = import_zod15.z.object({ ...VerbalProvider, note: import_zod15.z.string().trim().max(500).optional() }).strict();
var TcReferralVerbalDeclineRequest = TcReferralDeclineRequest.extend(VerbalProvider).strict();
var TcReferralVerbalReturnRequest = TcReferralReturnRequest.extend(VerbalProvider).strict();
var TC_REFERRAL_VERBAL_VERBS = ["approve", "decline", "return"];
function verbalDoctorLabel(providerName) {
  const n = providerName.trim();
  return /^dr\.?\s/i.test(n) ? n : `Dr. ${n}`;
}
var TC_REFERRAL_MARK_SENT_NOTE_MAX = 300;
var TcReferralMarkSentRequest = import_zod15.z.object({
  method: TcReferralSentMethod.optional(),
  how: import_zod15.z.string().trim().max(TC_REFERRAL_MARK_SENT_NOTE_MAX).optional()
}).strict().refine((v) => v.method !== void 0 || (v.how ?? "") !== "", { message: "Say how it was sent", path: ["how"] });
function referralMarkSentNote(body) {
  const how = (body.how ?? "").trim();
  if (!body.method) return `Sent outside the app: ${how}`;
  const label = TC_REFERRAL_SENT_METHOD_LABELS[body.method];
  return how ? `Sent outside the app (${label}): ${how}` : `Sent outside the app (${label})`;
}
var TcReferralMarkRequest = import_zod15.z.object({ note: import_zod15.z.string().trim().max(300).optional() }).strict();
var TC_REFERRAL_HUB_GROUPS = [
  { key: "drafts", label: "Drafts", statuses: ["draft"] },
  { key: "signoff", label: "Awaiting sign-off", statuses: ["pending_signoff"] },
  { key: "ready", label: "Ready to send", statuses: ["approved"] },
  { key: "sent", label: "Sent", statuses: ["sent", "acknowledged"] },
  { key: "seen", label: "Patient seen", statuses: ["patient_seen"] },
  { key: "done", label: "Closed / declined / cancelled", statuses: ["closed", "declined", "cancelled"] }
];
function referralHubGroup(status) {
  const g = TC_REFERRAL_HUB_GROUPS.find((x) => x.statuses.includes(status));
  return g ? g.key : "done";
}
var TcReferralHubQuery = import_zod15.z.object({
  status: TcReferralStatus.optional(),
  directoryEntryId: import_zod15.z.string().uuid().optional(),
  sourceKind: TcReferralSourceKind.optional(),
  /** Only referrals that have sat in their status at least this many days. */
  minAgeDays: import_zod15.z.coerce.number().int().min(0).max(3650).optional()
}).strict();
function referralStatusAge(status, statusChangedAt, now) {
  const ms = now.getTime() - new Date(statusChangedAt).getTime();
  const days = Math.max(0, Math.floor(ms / 864e5));
  const where = {
    draft: "draft",
    pending_signoff: "in sign-off",
    approved: "ready",
    sent: "sent",
    acknowledged: "acknowledged",
    patient_seen: "seen",
    closed: "closed",
    declined: "declined",
    cancelled: "cancelled"
  };
  return `${where[status]} ${days < 1 ? "<1d" : `${days}d`}`;
}
var REFERRAL_MARK_LABELS = {
  mark_sent: "Mark sent outside the app",
  mark_acknowledged: "Specialist acknowledged (outside the app)",
  mark_patient_seen: "Patient seen by specialist",
  close: "Close referral"
};
function referralLastReturn(events) {
  const moves = (events ?? []).filter(isStatusMove);
  const last = moves[moves.length - 1];
  if (!last || last.verb !== "return") return null;
  return { note: last.note, actor: last.actor, at: last.at };
}
var NON_MOVE_VERBS = [
  "create",
  "edit",
  "doctor_edit",
  "send_failed",
  "send_conflict",
  ...TC_REFERRAL_LINK_EVENT_VERBS,
  // R6.9: a logged contact; the status stays where it is.
  ...TC_REFERRAL_CORRESPONDENCE_EVENT_VERBS,
  // R6.10: a chart note written; the status stays where it is.
  ...TC_REFERRAL_CHART_NOTE_EVENT_VERBS,
  // SP-1a: the specialist viewed the secure page; the status stays where it is.
  ...TC_REFERRAL_PAGE_EVENT_VERBS
];
function isStatusMove(e) {
  return !e.verb || !NON_MOVE_VERBS.includes(e.verb);
}
function referralLastSendProblem(events) {
  const list = events ?? [];
  let start = 0;
  for (let i = 0; i < list.length; i += 1) if (isStatusMove(list[i])) start = i + 1;
  const since = list.slice(start);
  const conflict = [...since].reverse().find((e) => e.verb === "send_conflict");
  if (conflict) return { kind: "conflict", note: conflict.note, actor: conflict.actor, at: conflict.at };
  const failed = [...since].reverse().find((e) => e.verb === "send_failed");
  if (failed) return { kind: "failed", note: failed.note, actor: failed.actor, at: failed.at };
  return null;
}
var SENT_VERBS = ["send", "mark_sent"];
function referralResponses(events) {
  const list = events ?? [];
  let start = 0;
  list.forEach((e, i) => {
    const intoSent = e.verb ? SENT_VERBS.includes(e.verb) : e.toStatus === "sent" && e.fromStatus !== "sent";
    if (intoSent) start = i;
  });
  const since = list.slice(start).reverse();
  const ack = since.find(
    (e) => e.verb ? e.verb === "mark_acknowledged" : e.toStatus === "acknowledged" && e.fromStatus === "sent"
  );
  const mail = since.find(
    (e) => e.verb === "patient_email_sent" || e.verb === "patient_email_skipped" || e.verb === "patient_email_failed"
  );
  return {
    received: ack ? { at: ack.at, via: ack.actor === REFERRAL_LINK_ACTORS.specialist ? "link" : "staff" } : null,
    patientEmail: mail ? {
      status: mail.verb === "patient_email_sent" ? "sent" : mail.verb === "patient_email_skipped" ? "skipped" : "failed",
      note: mail.note,
      at: mail.at
    } : null
  };
}
function referralViewed(events) {
  const list = events ?? [];
  let start = 0;
  list.forEach((e, i) => {
    const intoSent = e.verb ? SENT_VERBS.includes(e.verb) : e.toStatus === "sent" && e.fromStatus !== "sent";
    if (intoSent) start = i;
  });
  const view = list.slice(start).find((e) => e.verb === "page_viewed");
  return view ? { at: view.at } : null;
}
function referralIsFindingsEvent(e) {
  return e.verb === "correspondence" && e.correspondence?.channel === TC_REFERRAL_SECURE_PAGE_CHANNEL;
}
function referralFindings(events) {
  const list = events ?? [];
  let start = 0;
  list.forEach((e, i) => {
    const intoSent = e.verb ? SENT_VERBS.includes(e.verb) : e.toStatus === "sent" && e.fromStatus !== "sent";
    if (intoSent) start = i;
  });
  const last = [...list.slice(start)].reverse().find(referralIsFindingsEvent);
  return last ? { at: last.at } : null;
}
function referralCanReceiveFindings(status) {
  return TC_REFERRAL_FINDINGS_STATUSES.includes(status);
}
var REFERRAL_CORRESPONDENCE_STATUSES = TcReferralStatus.options.filter(
  (s) => s !== "draft"
);
function referralCanLogCorrespondence(status) {
  return REFERRAL_CORRESPONDENCE_STATUSES.includes(status);
}
function referralLastCorrespondence(events) {
  const last = [...events ?? []].reverse().find((e) => e.verb === "correspondence" && e.correspondence);
  if (!last || !last.correspondence) return null;
  return { ...last.correspondence, note: last.note, actor: last.actor, at: last.at };
}
var CORRESPONDENCE_CHANNEL_NOUNS = {
  phone: "Phone call",
  email: "Email",
  fax: "Fax",
  other: "Contact",
  secure_page: TC_REFERRAL_CORRESPONDENCE_CHANNEL_LABELS.secure_page
};
var REFERRAL_FINDINGS_LABEL = `From specialist \xB7 ${TC_REFERRAL_CORRESPONDENCE_CHANNEL_LABELS.secure_page}`;
var CORRESPONDENCE_PARTY_WORDS = {
  specialist: "specialist's office",
  patient: "the patient"
};
function referralCorrespondenceLabel(k) {
  if (k.channel === TC_REFERRAL_SECURE_PAGE_CHANNEL) return REFERRAL_FINDINGS_LABEL;
  return `${CORRESPONDENCE_CHANNEL_NOUNS[k.channel]} ${k.direction} ${CORRESPONDENCE_PARTY_WORDS[k.party]}`;
}
function referralLastContactLine(last, timeZone) {
  if (!last) return null;
  const d = new Date(last.at);
  const day = Number.isNaN(d.getTime()) ? last.at : d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...timeZone ? { timeZone } : {} });
  if (last.channel === TC_REFERRAL_SECURE_PAGE_CHANNEL) return `Last contact: ${REFERRAL_FINDINGS_LABEL}, ${day}`;
  return `Last contact: ${last.channel} ${last.direction} ${last.party}, ${day}`;
}
function referralDateLabel(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
}
var OD_SAFE_REPLACEMENTS = {
  "\u2018": "'",
  "\u2019": "'",
  "\u201A": "'",
  "\u201B": "'",
  "\u2032": "'",
  "\u201C": '"',
  "\u201D": '"',
  "\u201E": '"',
  "\u201F": '"',
  "\u2033": '"',
  "\xAB": '"',
  "\xBB": '"',
  "\u2013": "-",
  "\u2014": "--",
  "\u2015": "--",
  "\u2026": "...",
  "\u2022": "-",
  "\xB7": "-",
  "\xA0": " ",
  "\u2007": " ",
  "\u2009": " ",
  "\u202F": " ",
  "\u200B": ""
};
var OD_SAFE_PATTERN = new RegExp(`[${Object.keys(OD_SAFE_REPLACEMENTS).join("")}]`, "g");
function referralChartNoteOdSafe(text) {
  return text.replace(OD_SAFE_PATTERN, (ch) => OD_SAFE_REPLACEMENTS[ch] ?? ch);
}
var CHART_MILESTONE_EVENTS = {
  sent: { verbs: ["send", "mark_sent"], legacy: (e) => e.toStatus === "sent" && e.fromStatus !== "sent" },
  received: { verbs: ["mark_acknowledged"], legacy: (e) => e.toStatus === "acknowledged" && e.fromStatus === "sent" },
  scheduled: { verbs: ["patient_scheduled"], legacy: null },
  seen: { verbs: ["mark_patient_seen"], legacy: (e) => e.toStatus === "patient_seen" && e.fromStatus !== "patient_seen" },
  declined: { verbs: ["decline"], legacy: (e) => e.toStatus === "declined" && e.fromStatus !== "declined" },
  closed: { verbs: ["close"], legacy: (e) => e.toStatus === "closed" && e.fromStatus !== "closed" }
};
function referralChartMilestones(events) {
  const list = events ?? [];
  const out = [];
  for (const milestone of TC_REFERRAL_CHART_MILESTONES) {
    const rule = CHART_MILESTONE_EVENTS[milestone];
    const reached = [...list].reverse().find((e) => e.verb ? rule.verbs.includes(e.verb) : rule.legacy !== null && rule.legacy(e));
    if (!reached) continue;
    const note = list.find((e) => e.verb === "chart_note_written" && e.chartNote?.milestone === milestone);
    out.push({
      milestone,
      at: reached.at,
      eventNote: reached.note,
      written: note && note.chartNote ? { at: note.at, actor: note.actor, commLogNum: note.chartNote.commLogNum, note: note.note } : null
    });
  }
  return out;
}
function referralSpecialistPhrase(r) {
  const name = (r.specialistName ?? "").trim();
  const practice = (r.practiceName ?? "").trim();
  if (name && practice) return `${name} at ${practice}`;
  if (name || practice) return name || practice;
  const specialty = r.specialty.trim().toLowerCase();
  if (!specialty) return "the specialist";
  return `${/^[aeiou]/.test(specialty) ? "an" : "a"} ${specialty} specialist`;
}
function referralReasonClause(r) {
  const reason = r.reason.trim().replace(/[.\s]+$/, "");
  return reason ? ` for ${reason.charAt(0).toLowerCase()}${reason.slice(1)}` : "";
}
function referralNoteClause(note) {
  const n = note.trim().replace(/[.\s]+$/, "");
  return n ? `: ${n}.` : ".";
}
function referralChartNoteDraft(milestone, facts, eventNote = "") {
  const who = referralSpecialistPhrase(facts);
  const Who = who.charAt(0).toUpperCase() + who.slice(1);
  const reason = referralReasonClause(facts);
  const date = facts.scheduledDate ? referralDateLabel(facts.scheduledDate) : null;
  const text = {
    sent: `Referral sent to ${who}${reason}.`,
    received: `${Who} confirmed receipt of the referral${reason}.`,
    scheduled: `Patient scheduled with ${who}${date ? ` on ${date}` : " (no date given)"}.`,
    seen: `Patient seen by ${who}${reason}.`,
    declined: `Referral to ${who} declined by the doctor${referralNoteClause(eventNote)}`,
    closed: `Referral to ${who} closed${referralNoteClause(eventNote)}`
  }[milestone];
  return referralChartNoteOdSafe(text);
}
function referralViewedDate(at) {
  const t = Date.parse(at);
  if (Number.isNaN(t)) return at;
  return new Date(t).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" });
}
function referralResponseBadges(r) {
  const received = r.received ?? null;
  const mail = r.patientEmail ?? null;
  return {
    received: received ? "Received" : null,
    receivedTitle: received ? received.via === "link" ? "The specialist's office confirmed it from the email link" : "Marked received by staff" : null,
    scheduled: r.scheduledDate ? `Patient scheduled ${referralDateLabel(r.scheduledDate)}` : null,
    patientEmail: mail ? mail.status === "sent" ? "Patient emailed." : mail.note : null
  };
}
function referralViewedBadge(r) {
  return r.viewed ? `Viewed ${referralViewedDate(r.viewed.at)}` : null;
}
function referralFindingsBadge(r) {
  return r.findings ? `Findings received ${referralViewedDate(r.findings.at)}` : null;
}
function referralReturnedLine(returned) {
  return returned ? `Returned by Dr. \u2014 ${returned.note}` : null;
}
function referralEditSummary(before, change) {
  const out = [];
  if (change.directoryEntryId !== void 0 && change.directoryEntryId !== before.directoryEntryId) out.push("specialist");
  if (change.referringProvider !== void 0 && change.referringProvider !== (before.referringProvider ?? "")) {
    out.push("referring provider");
  }
  if (change.urgency !== void 0 && change.urgency !== before.urgency) {
    out.push(`how soon (${TC_REFERRAL_URGENCY_LABELS[before.urgency]} \u2192 ${TC_REFERRAL_URGENCY_LABELS[change.urgency]})`);
  }
  if (change.reason !== void 0 && change.reason !== before.reason) out.push("reason");
  if (change.teeth !== void 0 && JSON.stringify(change.teeth) !== JSON.stringify(before.teeth)) out.push("teeth");
  if (change.doctorNote !== void 0 && (change.doctorNote || null) !== (before.doctorNote ?? null)) {
    out.push("doctor's note");
  }
  if (change.patientReason !== void 0 && (change.patientReason || null) !== (before.patientReason ?? null)) {
    out.push("reason in plain words");
  }
  return out;
}
var TC_REFERRAL_CHIP_LABELS = {
  none: "None",
  staged: "Staged",
  pending_signoff: "Pending Dr. sign-off",
  approved: "Approved",
  sent: TC_REFERRAL_STATUS_LABELS.sent,
  acknowledged: TC_REFERRAL_STATUS_LABELS.acknowledged,
  patient_seen: TC_REFERRAL_STATUS_LABELS.patient_seen,
  closed: TC_REFERRAL_STATUS_LABELS.closed,
  declined: "Declined"
};
function referralChipTop(referrals) {
  const live = referrals.filter((r) => r.status !== "cancelled").sort((a, b) => a.createdAt < b.createdAt ? 1 : -1);
  const top = live[0];
  if (!top || top.status === "cancelled") return null;
  return { chip: top.status === "draft" ? "staged" : top.status, referral: top };
}
function referralChipFor(referrals) {
  return referralChipTop(referrals)?.chip ?? "none";
}
var REFERRAL_READY_TO_SEND_COPY = "Ready to send \u2014 sending ships in a later update.";
var TcReferralSendRequest = import_zod15.z.object({}).strict();
var TcReferralPatientEmailOutcome = import_zod15.z.object({
  status: import_zod15.z.enum(["sent", "skipped", "failed"]),
  message: import_zod15.z.string()
});
var TcReferralSendOutcome = import_zod15.z.object({
  status: import_zod15.z.enum(["sent", "failed", "conflict", "skipped"]),
  /** The honest sentence: why it failed, or where it went. */
  message: import_zod15.z.string(),
  code: import_zod15.z.string().nullable(),
  /** R5b: only on a `sent` outcome. Absent from an older server. */
  patientEmail: TcReferralPatientEmailOutcome.optional()
});
var REFERRAL_READY_TO_EMAIL_COPY = "Approved \u2014 ready to email to the specialist.";
var REFERRAL_NO_EMAIL_COPY = "No email on file \u2014 add it in Settings \u2192 Referrals, or mark sent outside the app";
var REFERRAL_EMAIL_UNAVAILABLE_COPY = {
  switched_off: "Email sending is switched off for the practice right now.",
  not_configured: "Email sending is not connected yet.",
  office_not_configured: "This office has no referral sending address set up yet."
};
var REFERRAL_EMAIL_MISSING_COPY = {
  reply_to: "This office has no reply-to address for referral email yet \u2014 an admin or office manager can set one in Settings \u2192 Email identity.",
  sending_address: "This office has no referral sending address set up yet (the platform sets that up)."
};
function unavailableCopy(email) {
  const missing = email.missing;
  if (email.unavailable !== "office_not_configured" || !missing || missing.length === 0) {
    return REFERRAL_EMAIL_UNAVAILABLE_COPY[email.unavailable];
  }
  return TcReferralEmailMissing.options.filter((k) => missing.includes(k)).map((k) => REFERRAL_EMAIL_MISSING_COPY[k]).join(" ");
}
function referralSendBlocker(r, email) {
  if (r.status !== "approved") return "Only an approved referral can be emailed.";
  if (!email || !email.enabled) return "Referral email is not switched on for this office.";
  if (r.sendProblem && r.sendProblem.kind === "conflict") {
    return "This referral was already emailed but could not be marked sent. Check with the specialist, then mark it sent.";
  }
  if (email.unavailable) return unavailableCopy({ unavailable: email.unavailable, missing: email.missing });
  if (!r.specialistEmail) return REFERRAL_NO_EMAIL_COPY;
  return null;
}
var TcReferralSignoffSummary = import_zod15.z.object({
  success: import_zod15.z.literal(true),
  office: OfficeKeySchema,
  enabled: import_zod15.z.boolean(),
  waiting: import_zod15.z.number().int().nonnegative(),
  newest: import_zod15.z.object({ referralId: import_zod15.z.string().uuid(), patientName: import_zod15.z.string(), at: import_zod15.z.string() }).nullable()
});
var TcReferralAttachment = import_zod15.z.object({
  attachmentId: import_zod15.z.string().uuid(),
  referralId: import_zod15.z.string().uuid(),
  fileName: import_zod15.z.string(),
  contentType: import_zod15.z.enum(TC_REFERRAL_ATTACHMENT_TYPES),
  sizeBytes: import_zod15.z.number().int().positive(),
  uploadedBy: import_zod15.z.string(),
  uploadedAt: import_zod15.z.string(),
  /**
   * SP-1b: 'specialist_page' = sent by the specialist from the secure page —
   * an EXTERNAL file, only ever downloaded (never opened inline). Absent on
   * an older answer = 'staff'.
   */
  source: TcReferralAttachmentSource.default("staff")
});
function staffAttachments(files) {
  return files.filter((f) => (f.source ?? "staff") === "staff");
}
function specialistAttachments(files) {
  return files.filter((f) => f.source === "specialist_page");
}
var REFERRAL_ATTACHMENT_HINT = "Press Win+Shift+S to snip the X-ray, then drag it here.";
function attachmentProblem(file, alreadyChosen) {
  if (alreadyChosen >= TC_REFERRAL_ATTACHMENT_MAX_FILES) {
    return `A referral can carry at most ${TC_REFERRAL_ATTACHMENT_MAX_FILES} files.`;
  }
  if (!TC_REFERRAL_ATTACHMENT_TYPES.includes(file.type)) {
    return `${file.name || "That file"} isn't an image or a PDF.`;
  }
  if (file.size <= 0) return `${file.name || "That file"} is empty.`;
  if (file.size > TC_REFERRAL_ATTACHMENT_MAX_BYTES) {
    return `${file.name || "That file"} is larger than ${TC_REFERRAL_ATTACHMENT_MAX_BYTES / 1024 / 1024} MB.`;
  }
  return null;
}

// shared/tc/emailIdentity.ts
var import_zod16 = __toESM(require_zod(), 1);
var EMAIL_IDENTITY_LIMITS = {
  replyTo: 254,
  practiceName: 120,
  practicePhone: 40,
  practiceAddress: 300,
  referralBcc: 254
};
var TC_EMAIL_IDENTITY_ADDRESS = "practiceAddress";
var TC_EMAIL_IDENTITY_ADDRESS_LABEL = "Practice address";
var TcEmailIdentityField = import_zod16.z.enum(["replyTo", "practiceName", "practicePhone"]);
var TcEmailIdentityStoredField = import_zod16.z.enum([
  ...TcEmailIdentityField.options,
  TC_EMAIL_IDENTITY_ADDRESS,
  "referralBcc"
]);
var TC_EMAIL_IDENTITY_FIELD_LABELS = {
  replyTo: "Reply-to address",
  practiceName: "Practice name",
  practicePhone: "Practice phone"
};
var TcEmailIdentitySource = import_zod16.z.enum(["stored", "env", "none"]);
var TcEmailIdentityFieldState = import_zod16.z.object({
  /** What an email sent right now would use, or null. */
  value: import_zod16.z.string().nullable(),
  source: TcEmailIdentitySource,
  /** The value saved in the app for this office, or null when none is. */
  stored: import_zod16.z.string().nullable(),
  /** The app setting's value (the fallback), or null when unset or unusable. */
  fallback: import_zod16.z.string().nullable(),
  /** The NAME of that app setting, e.g. ACS_EMAIL_REPLY_TO_ROLAND. */
  fallbackSetting: import_zod16.z.string()
});
var TcEmailIdentityResponse = import_zod16.z.object({
  success: import_zod16.z.literal(true),
  office: OfficeKeySchema,
  fields: import_zod16.z.object({
    replyTo: TcEmailIdentityFieldState,
    practiceName: TcEmailIdentityFieldState,
    practicePhone: TcEmailIdentityFieldState,
    /** Setup polish. Absent from an older server = the address is not editable here. */
    practiceAddress: TcEmailIdentityFieldState.optional()
  }),
  /**
   * R6.3: the address every referral letter from this office is blind-copied
   * to, or null for no copy. Saved here only (no app-setting fallback). Absent
   * from an older server = no copy.
   */
  referralBcc: import_zod16.z.string().nullable().optional(),
  /** Read-only: managed by the platform, bound to the verified sending domain. */
  from: import_zod16.z.object({
    /** The sender a patient email uses (this office's own, else the shared one). */
    patientEmail: import_zod16.z.string().nullable(),
    /** The sender a referral letter uses (this office's own only). */
    referral: import_zod16.z.string().nullable()
  }),
  /** False when the saved values could not be read since boot (env answers). */
  policyKnown: import_zod16.z.boolean(),
  updatedAt: import_zod16.z.string().nullable(),
  updatedBy: import_zod16.z.string().nullable()
});
var SINGLE_LINE = /^[^\u0000-\u001f\u007f]*$/;
function line(max) {
  return import_zod16.z.string().trim().min(1).max(max).regex(SINGLE_LINE, "must be a single line of plain text");
}
var MULTI_LINE = /^[^\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]*$/;
var ONE_ADDRESS = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
var TcEmailIdentityRequest = import_zod16.z.object({
  replyTo: line(EMAIL_IDENTITY_LIMITS.replyTo).regex(ONE_ADDRESS, "must be one plain email address").nullable(),
  practiceName: line(EMAIL_IDENTITY_LIMITS.practiceName).nullable(),
  practicePhone: line(EMAIL_IDENTITY_LIMITS.practicePhone).nullable(),
  referralBcc: line(EMAIL_IDENTITY_LIMITS.referralBcc).regex(ONE_ADDRESS, "must be one plain email address").nullable().optional(),
  // Setup polish: optional; absent = unchanged, null = back to the app setting.
  practiceAddress: import_zod16.z.string().trim().min(1).max(EMAIL_IDENTITY_LIMITS.practiceAddress).regex(MULTI_LINE, "must be plain text").nullable().optional()
}).strict();

// shared/tc/providers.ts
var import_zod17 = __toESM(require_zod(), 1);
var TC_PROVIDER_NAME_MAX = 200;
var TC_PROVIDER_SUFFIX_MAX = 40;
var TcProviderInput = import_zod17.z.object({
  name: import_zod17.z.string().trim().min(1, "Name is required").max(TC_PROVIDER_NAME_MAX),
  /** "DDS", "DMD", "RDH" — printed after the name. Optional. */
  credentialSuffix: import_zod17.z.string().trim().max(TC_PROVIDER_SUFFIX_MAX).default(""),
  active: import_zod17.z.boolean().default(true)
}).strict();
var TcProviderEntry = import_zod17.z.object({
  providerId: import_zod17.z.string().uuid(),
  officeId: OfficeKeySchema,
  name: import_zod17.z.string(),
  credentialSuffix: import_zod17.z.string(),
  active: import_zod17.z.boolean(),
  /** Open Dental's ProvNum when the row came from an import; null when added by hand. */
  odProvNum: import_zod17.z.number().int().positive().nullable(),
  createdBy: import_zod17.z.string(),
  createdAt: import_zod17.z.string(),
  updatedBy: import_zod17.z.string(),
  updatedAt: import_zod17.z.string()
});
var TcProviderListResponse = import_zod17.z.object({
  success: import_zod17.z.literal(true),
  entries: import_zod17.z.array(TcProviderEntry),
  canEdit: import_zod17.z.boolean().optional()
});
var TcProviderImportRequest = import_zod17.z.object({}).strict();
var TcProviderImportResponse = import_zod17.z.object({
  success: import_zod17.z.literal(true),
  added: import_zod17.z.number().int().nonnegative(),
  updated: import_zod17.z.number().int().nonnegative(),
  unchanged: import_zod17.z.number().int().nonnegative(),
  skippedHidden: import_zod17.z.number().int().nonnegative(),
  skippedHygienists: import_zod17.z.number().int().nonnegative(),
  skippedNoName: import_zod17.z.number().int().nonnegative(),
  entries: import_zod17.z.array(TcProviderEntry)
});
function providerDisplayName(p) {
  const name = p.name.trim();
  const suffix = p.credentialSuffix.trim();
  return suffix ? `${name}, ${suffix}` : name;
}
var TcPreauthStartCaseRequest = import_zod17.z.object({}).strict();

// shared/tc/printTemplates.ts
var import_zod19 = __toESM(require_zod(), 1);

// shared/tc/printStyling.ts
var import_zod18 = __toESM(require_zod(), 1);
var PRINT_FONT_FACES = {
  helvetica: {
    file: null,
    postscriptName: "Helvetica",
    cssFamily: "Helvetica, Arial, sans-serif",
    cssWeight: 400,
    widths: [
      278,
      278,
      355,
      556,
      556,
      889,
      667,
      191,
      333,
      333,
      389,
      584,
      278,
      333,
      278,
      278,
      556,
      556,
      556,
      556,
      556,
      556,
      556,
      556,
      556,
      556,
      278,
      278,
      584,
      584,
      584,
      556,
      1015,
      667,
      667,
      722,
      722,
      667,
      611,
      778,
      722,
      278,
      500,
      667,
      556,
      833,
      722,
      778,
      667,
      778,
      722,
      667,
      611,
      722,
      667,
      944,
      667,
      667,
      611,
      278,
      278,
      278,
      469,
      556,
      333,
      556,
      556,
      500,
      556,
      556,
      278,
      556,
      556,
      222,
      222,
      500,
      222,
      833,
      556,
      556,
      556,
      556,
      333,
      500,
      278,
      556,
      500,
      722,
      500,
      500,
      500,
      334,
      260,
      334,
      584
    ]
  },
  helvetica_bold: {
    file: null,
    postscriptName: "Helvetica-Bold",
    cssFamily: "Helvetica, Arial, sans-serif",
    cssWeight: 700,
    widths: [
      278,
      333,
      474,
      556,
      556,
      889,
      722,
      238,
      333,
      333,
      389,
      584,
      278,
      333,
      278,
      278,
      556,
      556,
      556,
      556,
      556,
      556,
      556,
      556,
      556,
      556,
      333,
      333,
      584,
      584,
      584,
      611,
      975,
      722,
      722,
      722,
      722,
      667,
      611,
      778,
      722,
      278,
      556,
      722,
      611,
      833,
      722,
      778,
      667,
      778,
      722,
      667,
      611,
      722,
      667,
      944,
      667,
      667,
      611,
      333,
      278,
      333,
      584,
      556,
      333,
      556,
      611,
      556,
      611,
      556,
      333,
      611,
      611,
      278,
      278,
      556,
      278,
      889,
      611,
      611,
      611,
      611,
      389,
      556,
      333,
      611,
      556,
      778,
      556,
      556,
      500,
      389,
      280,
      389,
      584
    ]
  },
  lato_regular: {
    file: "Lato-Regular.ttf",
    postscriptName: "Lato-Regular",
    cssFamily: '"CareIN Print Lato Regular"',
    cssWeight: 400,
    widths: [
      256,
      269,
      371,
      580,
      580,
      802,
      712,
      204,
      267,
      267,
      425,
      580,
      227,
      372,
      236,
      452,
      580,
      580,
      580,
      580,
      580,
      580,
      580,
      580,
      580,
      580,
      250,
      262,
      580,
      580,
      580,
      448,
      837,
      677,
      647,
      668,
      761,
      578,
      566,
      731,
      764,
      280,
      423,
      663,
      514,
      929,
      764,
      801,
      601,
      801,
      627,
      543,
      591,
      736,
      677,
      1036,
      649,
      624,
      602,
      306,
      452,
      306,
      580,
      459,
      400,
      497,
      560,
      478,
      560,
      528,
      351,
      520,
      558,
      240,
      240,
      508,
      236,
      823,
      558,
      567,
      561,
      560,
      364,
      433,
      359,
      558,
      516,
      786,
      498,
      516,
      452,
      301,
      251,
      301,
      580
    ]
  },
  lato_bold: {
    file: "Lato-Bold.ttf",
    postscriptName: "Lato-Bold",
    cssFamily: '"CareIN Print Lato Bold"',
    cssWeight: 400,
    widths: [
      243,
      281,
      396,
      580,
      580,
      820,
      724,
      212,
      275,
      275,
      425,
      580,
      234,
      373,
      238,
      466,
      580,
      580,
      580,
      580,
      580,
      580,
      580,
      580,
      580,
      580,
      258,
      271,
      580,
      580,
      580,
      460,
      844,
      695,
      659,
      662,
      761,
      575,
      566,
      726,
      771,
      297,
      430,
      686,
      520,
      945,
      771,
      808,
      619,
      808,
      643,
      549,
      600,
      743,
      695,
      1051,
      671,
      648,
      606,
      314,
      466,
      314,
      580,
      467,
      400,
      508,
      568,
      482,
      568,
      534,
      359,
      528,
      564,
      254,
      254,
      535,
      249,
      838,
      564,
      575,
      568,
      568,
      373,
      440,
      372,
      564,
      528,
      803,
      522,
      528,
      460,
      306,
      261,
      306,
      580
    ]
  },
  pt_serif_regular: {
    file: "PT_Serif-Web-Regular.ttf",
    postscriptName: "PTSerif-Regular",
    cssFamily: '"CareIN Print PT Serif Regular"',
    cssWeight: 400,
    widths: [
      243,
      327,
      380,
      533,
      533,
      807,
      869,
      222,
      343,
      343,
      465,
      533,
      283,
      425,
      279,
      344,
      533,
      533,
      533,
      533,
      533,
      533,
      533,
      533,
      533,
      533,
      327,
      332,
      533,
      533,
      533,
      473,
      1064,
      683,
      615,
      644,
      708,
      582,
      544,
      688,
      728,
      352,
      341,
      646,
      549,
      867,
      732,
      740,
      596,
      740,
      637,
      536,
      619,
      672,
      684,
      934,
      670,
      644,
      610,
      307,
      382,
      307,
      500,
      410,
      328,
      505,
      545,
      466,
      555,
      503,
      342,
      526,
      587,
      301,
      288,
      516,
      301,
      863,
      594,
      553,
      566,
      548,
      384,
      433,
      371,
      574,
      507,
      728,
      519,
      505,
      488,
      348,
      237,
      348,
      530
    ]
  },
  pt_serif_bold: {
    file: "PT_Serif-Web-Bold.ttf",
    postscriptName: "PTSerif-Bold",
    cssFamily: '"CareIN Print PT Serif Bold"',
    cssWeight: 400,
    widths: [
      270,
      344,
      416,
      565,
      565,
      848,
      896,
      240,
      375,
      375,
      463,
      565,
      306,
      414,
      296,
      344,
      565,
      565,
      565,
      565,
      565,
      565,
      565,
      565,
      565,
      565,
      343,
      348,
      565,
      565,
      565,
      486,
      1064,
      729,
      649,
      652,
      736,
      604,
      575,
      709,
      769,
      372,
      365,
      710,
      583,
      930,
      758,
      754,
      640,
      754,
      697,
      558,
      667,
      715,
      734,
      1033,
      728,
      698,
      634,
      324,
      382,
      324,
      498,
      410,
      351,
      557,
      588,
      484,
      599,
      537,
      372,
      564,
      640,
      332,
      320,
      583,
      332,
      924,
      644,
      594,
      609,
      589,
      431,
      452,
      399,
      622,
      539,
      784,
      560,
      528,
      516,
      354,
      235,
      354,
      530
    ]
  },
  pt_sans_regular: {
    file: "PT_Sans-Web-Regular.ttf",
    postscriptName: "PTSans-Regular",
    cssFamily: '"CareIN Print PT Sans Regular"',
    cssWeight: 400,
    widths: [
      267,
      305,
      335,
      545,
      545,
      773,
      814,
      218,
      280,
      280,
      351,
      505,
      225,
      360,
      214,
      354,
      545,
      545,
      545,
      545,
      545,
      545,
      545,
      545,
      545,
      545,
      219,
      256,
      505,
      505,
      505,
      436,
      1064,
      585,
      584,
      571,
      654,
      536,
      517,
      612,
      672,
      291,
      291,
      610,
      517,
      791,
      673,
      684,
      559,
      684,
      595,
      531,
      555,
      652,
      568,
      828,
      618,
      558,
      545,
      304,
      380,
      304,
      500,
      408,
      280,
      496,
      540,
      451,
      538,
      508,
      319,
      537,
      547,
      268,
      267,
      479,
      292,
      812,
      547,
      536,
      541,
      537,
      340,
      421,
      339,
      539,
      482,
      735,
      515,
      466,
      447,
      346,
      238,
      346,
      505
    ]
  },
  crimson_regular: {
    file: "CrimsonText-Regular.ttf",
    postscriptName: "CrimsonText-Regular",
    cssFamily: '"CareIN Print Crimson Text Regular"',
    cssWeight: 400,
    widths: [
      224,
      273,
      340,
      465,
      479,
      664,
      655,
      182,
      315,
      314,
      434,
      568,
      233,
      366,
      228,
      414,
      504,
      369,
      473,
      448,
      473,
      474,
      473,
      472,
      473,
      473,
      228,
      238,
      522,
      558,
      522,
      357,
      800,
      668,
      578,
      641,
      705,
      558,
      538,
      698,
      690,
      311,
      314,
      677,
      555,
      889,
      704,
      711,
      532,
      707,
      645,
      479,
      653,
      702,
      692,
      1051,
      672,
      634,
      586,
      353,
      420,
      353,
      435,
      457,
      184,
      413,
      487,
      396,
      485,
      420,
      294,
      463,
      518,
      275,
      258,
      484,
      245,
      781,
      530,
      498,
      499,
      478,
      371,
      351,
      307,
      505,
      481,
      717,
      456,
      443,
      404,
      316,
      258,
      317,
      563
    ]
  },
  crimson_bold: {
    file: "CrimsonText-Bold.ttf",
    postscriptName: "CrimsonText-Bold",
    cssFamily: '"CareIN Print Crimson Text Bold"',
    cssWeight: 400,
    widths: [
      204,
      188,
      315,
      462,
      453,
      645,
      685,
      195,
      302,
      302,
      406,
      520,
      214,
      317,
      199,
      415,
      503,
      374,
      464,
      445,
      480,
      438,
      449,
      459,
      453,
      442,
      197,
      210,
      453,
      518,
      456,
      342,
      763,
      703,
      591,
      623,
      707,
      584,
      540,
      688,
      710,
      338,
      361,
      703,
      584,
      886,
      759,
      687,
      559,
      713,
      666,
      472,
      649,
      716,
      712,
      1068,
      750,
      653,
      620,
      303,
      403,
      303,
      379,
      517,
      241,
      475,
      551,
      441,
      541,
      450,
      371,
      474,
      577,
      319,
      298,
      605,
      326,
      867,
      591,
      511,
      554,
      504,
      454,
      383,
      356,
      585,
      583,
      859,
      591,
      531,
      420,
      320,
      152,
      320,
      557
    ]
  }
};
var PRINT_FONT_FILES = Object.values(PRINT_FONT_FACES).map((f) => f.file).filter((f) => f !== null);
var PRINT_FONT_PAIRS = {
  standard: { label: "Standard \u2014 Helvetica (as printed today)", heading: "helvetica_bold", body: "helvetica" },
  modern: { label: "Modern \u2014 Lato", heading: "lato_bold", body: "lato_regular" },
  traditional: { label: "Traditional \u2014 PT Serif", heading: "pt_serif_bold", body: "pt_serif_regular" },
  serif_sans: { label: "Serif headings, clean text \u2014 PT Serif + PT Sans", heading: "pt_serif_bold", body: "pt_sans_regular" },
  book: { label: "Book \u2014 Crimson Text", heading: "crimson_bold", body: "crimson_regular" }
};
var PRINT_LAYOUTS = {
  classic_letterhead: { label: "Classic letterhead", hint: "Letterhead at the top left, everything left-aligned (as printed today)" },
  centered_formal: { label: "Centered formal", hint: "Letterhead, heading and signature centered" },
  compact_card: { label: "Compact card", hint: "Name and contact details on one band, tighter spacing, a framed page" }
};
var PRINT_LOGO_PLACEMENTS = { left: "Left", center: "Center", right: "Right" };
var PRINT_LOGO_SIZES = { small: { label: "Small", box: 48 }, medium: { label: "Medium", box: 72 } };
var keysOf = (o) => Object.keys(o);
var PrintStyling = import_zod18.z.object({
  accentColor: import_zod18.z.string().regex(/^#[0-9a-f]{6}$/),
  fontPair: import_zod18.z.enum(keysOf(PRINT_FONT_PAIRS)),
  logoPlacement: import_zod18.z.enum(keysOf(PRINT_LOGO_PLACEMENTS)),
  logoSize: import_zod18.z.enum(keysOf(PRINT_LOGO_SIZES)),
  layout: import_zod18.z.enum(keysOf(PRINT_LAYOUTS))
}).strict();
var PRINT_STYLING_DEFAULTS = Object.freeze({
  accentColor: "#000000",
  fontPair: "standard",
  logoPlacement: "left",
  logoSize: "medium",
  layout: "classic_letterhead"
});
var STYLING_KEYS = Object.keys(PRINT_STYLING_DEFAULTS);
function isDefaultStyling(s) {
  return STYLING_KEYS.every((k) => s[k] === PRINT_STYLING_DEFAULTS[k]);
}
var ACCENT_MIN_CONTRAST = 4.5;
function relativeLuminance(hex) {
  const n = (i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * n(1) + 0.7152 * n(3) + 0.0722 * n(5);
}
function contrastOnWhite(hex) {
  return 1.05 / (relativeLuminance(hex) + 0.05);
}
var OPTION_SETS = {
  fontPair: PRINT_FONT_PAIRS,
  logoPlacement: PRINT_LOGO_PLACEMENTS,
  logoSize: PRINT_LOGO_SIZES,
  layout: PRINT_LAYOUTS
};
function validatePrintStyling(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, problems: [{ code: "PRINT_STYLE_NOT_AN_OBJECT", field: null, message: "Styling must be an object of the five style settings." }] };
  }
  const obj = raw;
  const problems = [];
  for (const key of Object.keys(obj)) {
    if (!STYLING_KEYS.includes(key)) {
      problems.push({ code: "PRINT_STYLE_UNKNOWN_KEY", field: key, message: `"${key}" is not a style setting. Settings: ${STYLING_KEYS.join(", ")}.` });
    }
  }
  for (const key of STYLING_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      problems.push({ code: "PRINT_STYLE_MISSING_KEY", field: key, message: `The style setting "${key}" is missing.` });
    }
  }
  const color2 = obj.accentColor;
  if (Object.prototype.hasOwnProperty.call(obj, "accentColor")) {
    if (typeof color2 !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color2)) {
      problems.push({ code: "PRINT_STYLE_INVALID_COLOR", field: "accentColor", message: `The accent colour must be a hex colour like #1f4e79 (got ${JSON.stringify(color2)}).` });
    } else {
      const ratio = contrastOnWhite(color2.toLowerCase());
      if (ratio < ACCENT_MIN_CONTRAST) {
        problems.push({
          code: "PRINT_STYLE_ACCENT_TOO_LIGHT",
          field: "accentColor",
          message: `${color2.toLowerCase()} is too light to read on white paper (${ratio.toFixed(2)} : 1; at least ${ACCENT_MIN_CONTRAST} : 1 is needed). Choose a darker colour.`
        });
      }
    }
  }
  for (const [key, options] of Object.entries(OPTION_SETS)) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
    const v = obj[key];
    if (typeof v !== "string" || !Object.prototype.hasOwnProperty.call(options, v)) {
      problems.push({ code: "PRINT_STYLE_UNKNOWN_OPTION", field: key, message: `${JSON.stringify(v)} is not an option for ${key}. Options: ${Object.keys(options).join(", ")}.` });
    }
  }
  if (problems.length > 0) return { ok: false, problems };
  const parsed = PrintStyling.safeParse({ ...obj, accentColor: color2.toLowerCase() });
  if (!parsed.success) {
    return { ok: false, problems: [{ code: "PRINT_STYLE_NOT_AN_OBJECT", field: null, message: "Styling is not valid." }] };
  }
  return { ok: true, styling: parsed.data };
}
function effectivePrintStyling(stored) {
  if (stored === null || stored === void 0) return { ...PRINT_STYLING_DEFAULTS };
  const v = validatePrintStyling(stored);
  return v.ok ? v.styling : { ...PRINT_STYLING_DEFAULTS };
}
var TRANSLITERATE = /* @__PURE__ */ new Map([
  ["\u2014", "-"],
  ["\u2013", "-"],
  ["\xB7", "-"],
  ["\u2019", "'"],
  ["\u2018", "'"],
  ["\u201C", '"'],
  ["\u201D", '"'],
  ["\u2026", "..."],
  ["\xBD", "1/2"],
  ["\xA0", " "]
]);
function printableAscii(value) {
  let out = "";
  for (const ch of String(value)) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 32 && code <= 126) {
      out += ch;
      continue;
    }
    const mapped = TRANSLITERATE.get(ch);
    out += mapped !== void 0 ? mapped : "?";
  }
  return out;
}
function textWidth(face, size, text) {
  const widths = PRINT_FONT_FACES[face].widths;
  let units = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    units += c >= 32 && c <= 126 ? widths[c - 32] : widths[31];
  }
  return units * size / 1e3;
}
function wrapToChars(line2, width) {
  const safe = printableAscii(line2);
  if (safe.length <= width) return [safe];
  const out = [];
  let rest = safe;
  while (rest.length > width) {
    let cut = rest.lastIndexOf(" ", width);
    if (cut <= 0) cut = width;
    out.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest.length > 0) out.push(rest);
  return out;
}
function wrapToWidth(line2, face, size, maxWidth) {
  const safe = printableAscii(line2);
  if (textWidth(face, size, safe) <= maxWidth) return [safe];
  const out = [];
  let current = "";
  const pushLongWord = (word) => {
    let piece = "";
    for (const ch of word) {
      if (piece !== "" && textWidth(face, size, piece + ch) > maxWidth) {
        out.push(piece);
        piece = "";
      }
      piece += ch;
    }
    return piece;
  };
  for (const word of safe.split(" ").filter((w) => w !== "")) {
    const candidate = current === "" ? word : `${current} ${word}`;
    if (textWidth(face, size, candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current !== "") out.push(current);
    current = textWidth(face, size, word) <= maxWidth ? word : pushLongWord(word);
  }
  if (current !== "") out.push(current);
  return out.length > 0 ? out : [""];
}
var PRINT_PAGE = { width: 612, height: 792, margin: 54 };
var PLANS = {
  classic_letterhead: {
    letterhead: "left",
    heading: "left",
    signature: "left",
    frame: false,
    nameSize: 14,
    smallSize: 10,
    headingSize: 16,
    bodySize: 11,
    leading: 15,
    afterRule: 34,
    afterHeading: 30,
    paragraphGap: 8
  },
  centered_formal: {
    letterhead: "center",
    heading: "center",
    signature: "center",
    frame: false,
    nameSize: 14,
    smallSize: 10,
    headingSize: 16,
    bodySize: 11,
    leading: 15,
    afterRule: 34,
    afterHeading: 30,
    paragraphGap: 8
  },
  compact_card: {
    letterhead: "split",
    heading: "left",
    signature: "left",
    frame: true,
    nameSize: 13,
    smallSize: 10,
    headingSize: 14,
    bodySize: 11,
    leading: 14,
    afterRule: 24,
    afterHeading: 22,
    paragraphGap: 6
  }
};
var FRAME_INSET = 36;
var LOGO_GAP = 14;
var SIGNATURE_RULE = 252;
var LEGACY_BODY_CHARS = 88;
function layoutPrintDocument(doc, styling, logo) {
  const plan = PLANS[styling.layout];
  const pair = PRINT_FONT_PAIRS[styling.fontPair];
  const faces = { body: pair.body, heading: pair.heading };
  const legacy = styling.fontPair === "standard" && styling.layout === "classic_letterhead";
  const accent = styling.accentColor === PRINT_STYLING_DEFAULTS.accentColor ? null : styling.accentColor;
  const { width: W, height: H, margin: M } = PRINT_PAGE;
  const L = M;
  const R = W - M;
  const pages = [[]];
  let ops = pages[0];
  if (plan.frame) ops.push({ kind: "frame", x: FRAME_INSET, y: FRAME_INSET, w: W - 2 * FRAME_INSET, h: H - 2 * FRAME_INSET });
  let y = H - M;
  const width = (slot, size, t) => textWidth(faces[slot], size, t);
  const wrap = (slot, size, line2, room2, legacyChars) => legacy ? wrapToChars(line2, legacyChars) : wrapToWidth(line2, faces[slot], size, room2);
  const xFor = (align2, left, right, w) => align2 === "left" ? left : align2 === "right" ? right - w : (left + right) / 2 - w / 2;
  let blockBottom = y;
  let textTop = y;
  let area = { left: L, right: R };
  if (logo) {
    const box = PRINT_LOGO_SIZES[styling.logoSize].box;
    const scale = Math.min(box / logo.width, box / logo.height);
    const w = logo.width * scale;
    const h = logo.height * scale;
    const x = styling.logoPlacement === "left" ? L : styling.logoPlacement === "right" ? R - w : W / 2 - w / 2;
    ops.push({ kind: "image", x, y: y - h, w, h });
    blockBottom = y - h;
    if (styling.logoPlacement === "center") {
      textTop = y - h - 10;
    } else if (plan.letterhead === "center") {
      area = { left: L + w + LOGO_GAP, right: R - w - LOGO_GAP };
    } else if (styling.logoPlacement === "left") {
      area = { left: L + w + LOGO_GAP, right: R };
    } else {
      area = { left: L, right: R - w - LOGO_GAP };
    }
  }
  const room = area.right - area.left;
  const name = doc.letterhead.name;
  const contact = [...doc.letterhead.addressLines, doc.letterhead.phone].filter(Boolean);
  if (plan.letterhead === "split") {
    const half = room / 2 - 6;
    let ny = textTop - plan.nameSize;
    let lastName = null;
    if (name) {
      for (const row2 of wrap("heading", plan.nameSize, name, half, 0)) {
        ops.push({ kind: "text", role: "letterhead", slot: "heading", size: plan.nameSize, x: area.left, y: ny, text: row2, color: accent });
        lastName = ny;
        ny -= plan.nameSize + 2;
      }
    }
    let cy = textTop - plan.smallSize;
    let lastContact = null;
    for (const line2 of contact) {
      for (const row2 of wrap("body", plan.smallSize, line2, half, 0)) {
        const w = width("body", plan.smallSize, row2);
        ops.push({ kind: "text", role: "letterhead", slot: "body", size: plan.smallSize, x: area.right - w, y: cy, text: row2, color: accent });
        lastContact = cy;
        cy -= plan.smallSize + 3;
      }
    }
    const lows = [lastName, lastContact].filter((v) => v !== null);
    const lowest = lows.length > 0 ? Math.min(...lows) - 3 : textTop - plan.nameSize + plan.smallSize;
    blockBottom = Math.min(blockBottom, lowest);
  } else {
    const align2 = plan.letterhead === "center" ? "center" : "left";
    let ty = textTop - plan.nameSize;
    if (name) {
      for (const row2 of wrap("heading", plan.nameSize, name, room, Math.floor(room / (plan.nameSize * 0.65)))) {
        const x = legacy ? area.left : xFor(align2, area.left, area.right, width("heading", plan.nameSize, row2));
        ops.push({ kind: "text", role: "letterhead", slot: "heading", size: plan.nameSize, x, y: ty, text: row2, color: accent });
        ty -= plan.nameSize + 2;
      }
      ty += plan.nameSize + 2 - (plan.smallSize + 6);
    }
    for (const line2 of contact) {
      for (const row2 of wrap("body", plan.smallSize, line2, room, Math.floor(room / (plan.smallSize * 0.56)))) {
        const x = legacy ? area.left : xFor(align2, area.left, area.right, width("body", plan.smallSize, row2));
        ops.push({ kind: "text", role: "letterhead", slot: "body", size: plan.smallSize, x, y: ty, text: row2, color: accent });
        ty -= plan.smallSize + 3;
      }
    }
    blockBottom = Math.min(blockBottom, ty + plan.smallSize);
  }
  y = blockBottom - 10;
  ops.push({ kind: "rule", role: "letterhead", x1: L, x2: R, y, color: accent });
  y -= plan.afterRule;
  if (doc.heading) {
    if (legacy) {
      ops.push({ kind: "text", role: "heading", slot: "heading", size: plan.headingSize, x: L, y, text: printableAscii(doc.heading), color: null });
      y -= plan.afterHeading;
    } else {
      const rows = wrapToWidth(doc.heading, faces.heading, plan.headingSize, R - L);
      rows.forEach((row2, i) => {
        const x = xFor(plan.heading, L, R, width("heading", plan.headingSize, row2));
        ops.push({ kind: "text", role: "heading", slot: "heading", size: plan.headingSize, x, y, text: row2, color: null });
        y -= i === rows.length - 1 ? plan.afterHeading : plan.headingSize + 4;
      });
    }
  }
  const newPage = () => {
    ops = [];
    pages.push(ops);
    if (plan.frame) ops.push({ kind: "frame", x: FRAME_INSET, y: FRAME_INSET, w: W - 2 * FRAME_INSET, h: H - 2 * FRAME_INSET });
    y = H - M - plan.bodySize;
  };
  for (const para of doc.paragraphs) {
    for (const line2 of para) {
      const rows = line2.trim() === "" ? [""] : wrap("body", plan.bodySize, line2, R - L, LEGACY_BODY_CHARS);
      for (const row2 of rows) {
        if (y < M + plan.bodySize) newPage();
        if (row2) ops.push({ kind: "text", role: "body", slot: "body", size: plan.bodySize, x: L, y, text: row2, color: null });
        y -= plan.leading;
      }
    }
    y -= plan.paragraphGap;
  }
  if (doc.signatureLine) {
    if (y < M + 60) newPage();
    y -= 36;
    const x1 = plan.signature === "center" ? W / 2 - SIGNATURE_RULE / 2 : L;
    ops.push({ kind: "rule", role: "signature", x1, x2: x1 + SIGNATURE_RULE, y, color: null });
    y -= 14;
    for (const row2 of wrap("body", plan.smallSize, doc.signatureLine, SIGNATURE_RULE, 60)) {
      const x = legacy ? L : xFor(plan.signature, x1, x1 + SIGNATURE_RULE, width("body", plan.smallSize, row2));
      ops.push({ kind: "text", role: "signature", slot: "body", size: plan.smallSize, x, y, text: row2, color: null });
      y -= plan.smallSize + 3;
    }
  }
  return { styling, faces, pages };
}
var PrintStylingSaveRequest = import_zod18.z.object({ styling: import_zod18.z.unknown() }).strict();

// shared/tc/printTemplates.ts
var PRINT_PLACEHOLDERS = [
  "patient_first_name",
  "patient_full_name",
  "date_seen",
  "time_seen_range",
  "next_appointment_date",
  "next_appointment_time",
  "office_name",
  "office_address",
  "office_phone",
  "provider_name"
];
var PRINT_PLACEHOLDER_LABELS = {
  patient_first_name: "Patient first name",
  patient_full_name: "Patient full name",
  date_seen: "Date seen",
  time_seen_range: "Time seen",
  next_appointment_date: "Next appointment date",
  next_appointment_time: "Next appointment time",
  office_name: "Office name",
  office_address: "Office address",
  office_phone: "Office phone",
  provider_name: "Provider name"
};
var PRINT_BLANK = "__________";
var PRINT_TEMPLATE_TYPES = {
  excuse: {
    label: "School / work excuse",
    heading: "School / Work Excuse",
    body: [
      "To whom it may concern,",
      "",
      "{{patient_full_name}} was seen in our office on {{date_seen}} ({{time_seen_range}}) for a dental appointment. Please excuse their absence from school or work for this time.",
      "",
      "If you have any questions, please call us at {{office_phone}}."
    ].join("\n"),
    signatureLine: "{{provider_name}}, {{office_name}}"
  },
  appointment_card: {
    label: "Appointment card",
    heading: "Your Next Appointment",
    body: [
      "{{patient_first_name}}, we look forward to seeing you again.",
      "",
      "{{next_appointment_date}} at {{next_appointment_time}}",
      "",
      "{{office_name}}",
      "{{office_address}}",
      "{{office_phone}}",
      "",
      "If you need to reschedule, please call us at least 24 hours ahead."
    ].join("\n"),
    signatureLine: ""
  }
};
var PRINT_TEMPLATE_TYPE_KEYS = Object.keys(PRINT_TEMPLATE_TYPES);
var PrintTemplateTypeSchema = import_zod19.z.enum(PRINT_TEMPLATE_TYPE_KEYS);
function isPrintTemplateType(value) {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(PRINT_TEMPLATE_TYPES, value);
}
var PrintTemplateFields = import_zod19.z.object({
  heading: import_zod19.z.string().trim().max(120),
  letterheadName: import_zod19.z.string().trim().max(120),
  letterheadAddress: import_zod19.z.string().trim().max(300),
  letterheadPhone: import_zod19.z.string().trim().max(40),
  body: import_zod19.z.string().max(4e3),
  signatureLine: import_zod19.z.string().trim().max(200)
}).strict();
function defaultPrintTemplate(type, prefill) {
  const d = PRINT_TEMPLATE_TYPES[type];
  return {
    heading: d.heading,
    letterheadName: prefill.name,
    letterheadAddress: prefill.address,
    letterheadPhone: prefill.phone,
    body: d.body,
    signatureLine: d.signatureLine
  };
}
var TOKEN = /\{\{\s*([^{}]*?)\s*\}\}/g;
var FIELD_NAMES = {
  heading: "the heading",
  letterheadName: "the letterhead name",
  letterheadAddress: "the letterhead address",
  letterheadPhone: "the letterhead phone",
  body: "the body",
  signatureLine: "the signature line"
};
var PLACEHOLDER_FIELDS = ["body", "signatureLine"];
function validatePrintTemplate(t) {
  const problems = [];
  for (const field of Object.keys(FIELD_NAMES)) {
    const text = t[field];
    const allowed = PLACEHOLDER_FIELDS.includes(field);
    for (const m of Array.from(text.matchAll(TOKEN))) {
      const name = m[1];
      if (!allowed) {
        problems.push({
          field,
          code: "PRINT_TEMPLATE_PLACEHOLDER_NOT_ALLOWED_HERE",
          token: m[0],
          message: `Placeholders can go only in the body and the signature line, not in ${FIELD_NAMES[field]} (found ${m[0]}).`
        });
      } else if (!PRINT_PLACEHOLDERS.includes(name)) {
        problems.push({
          field,
          code: "PRINT_TEMPLATE_UNKNOWN_PLACEHOLDER",
          token: m[0],
          message: `${m[0]} in ${FIELD_NAMES[field]} is not on the placeholder menu. Insert placeholders with the picker.`
        });
      }
    }
    const rest = text.replace(TOKEN, "");
    if (rest.includes("{{") || rest.includes("}}")) {
      problems.push({
        field,
        code: "PRINT_TEMPLATE_MALFORMED_PLACEHOLDER",
        message: `${FIELD_NAMES[field][0].toUpperCase()}${FIELD_NAMES[field].slice(1)} has a "{{" or "}}" that is not part of a placeholder.`
      });
    }
  }
  return problems;
}
function fillPlaceholders(text, values) {
  return text.replace(TOKEN, (whole, name) => {
    if (!PRINT_PLACEHOLDERS.includes(name)) return whole;
    const v = values[name];
    return typeof v === "string" && v.trim() !== "" ? v.trim() : PRINT_BLANK;
  });
}
function composePrintDocument(t, values) {
  const body = fillPlaceholders(t.body.replace(/\r\n?/g, "\n"), values);
  const paragraphs3 = body.split(/\n\s*\n/).map((p) => p.split("\n").map((l) => l.trimEnd())).filter((lines2) => lines2.some((l) => l.trim() !== ""));
  const signature = fillPlaceholders(t.signatureLine, values).trim();
  return {
    letterhead: {
      name: t.letterheadName.trim(),
      addressLines: t.letterheadAddress.split(/\r?\n/).map((l) => l.trim()).filter(Boolean),
      phone: t.letterheadPhone.trim()
    },
    heading: t.heading.trim(),
    paragraphs: paragraphs3,
    signatureLine: signature === "" ? null : signature
  };
}
function samplePrintValues(t) {
  return {
    patient_first_name: "Sample",
    patient_full_name: "Sample Patient",
    date_seen: "January 2, 2026",
    time_seen_range: "9:00 AM - 10:00 AM",
    next_appointment_date: "Tuesday, July 7, 2026",
    next_appointment_time: "9:00 AM",
    office_name: t.letterheadName.trim(),
    office_address: t.letterheadAddress.replace(/\r?\n/g, ", ").trim(),
    office_phone: t.letterheadPhone.trim(),
    provider_name: "Dr. Sample Provider"
  };
}
var PrintTemplateState = import_zod19.z.object({
  type: PrintTemplateTypeSchema,
  label: import_zod19.z.string(),
  /** False: nobody has saved one; this is the shipped default. */
  stored: import_zod19.z.boolean(),
  fields: PrintTemplateFields,
  logo: import_zod19.z.object({ present: import_zod19.z.boolean(), contentType: import_zod19.z.string().nullable() }),
  /** CO-3b: how it prints — the saved styling, or the defaults (today's printout). */
  styling: PrintStyling.default({ ...PRINT_STYLING_DEFAULTS }),
  /** CO-3b: false — no styling saved; it prints exactly as before CO-3b. */
  styled: import_zod19.z.boolean().default(false),
  updatedBy: import_zod19.z.string().nullable(),
  updatedAt: import_zod19.z.string().nullable()
});
var PrintTemplatesResponse = import_zod19.z.object({
  success: import_zod19.z.literal(true),
  office: OfficeKeySchema,
  prefill: import_zod19.z.object({ name: import_zod19.z.string(), address: import_zod19.z.string(), phone: import_zod19.z.string() }),
  templates: import_zod19.z.array(PrintTemplateState),
  /** False: logo upload is refused here until the storage container exists. */
  logoStorageConfigured: import_zod19.z.boolean()
});
var PrintTemplateSaveResponse = import_zod19.z.object({ success: import_zod19.z.literal(true), template: PrintTemplateState });
var PrintEditableValues = import_zod19.z.object({
  timeSeenRange: import_zod19.z.string().trim().max(80).default(""),
  nextAppointmentDate: import_zod19.z.string().trim().max(80).default(""),
  nextAppointmentTime: import_zod19.z.string().trim().max(40).default("")
}).strict();
var TcCheckoutPrintRequest = PrintEditableValues.extend({ templateType: PrintTemplateTypeSchema }).strict();
var TcCheckoutPrintDefaults = import_zod19.z.object({
  success: import_zod19.z.literal(true),
  templates: import_zod19.z.array(import_zod19.z.object({ type: PrintTemplateTypeSchema, label: import_zod19.z.string() })),
  /** Server-derived, shown read-only: the card's own patient, day and provider, and the office. */
  fixed: import_zod19.z.object({ patientFullName: import_zod19.z.string(), dateSeen: import_zod19.z.string(), providerName: import_zod19.z.string(), officeName: import_zod19.z.string() }),
  /** Pre-filled where known, editable before generating. */
  editable: import_zod19.z.object({ timeSeenRange: import_zod19.z.string(), nextAppointmentDate: import_zod19.z.string(), nextAppointmentTime: import_zod19.z.string() })
});
function printNameParts(stored) {
  const s = stored.trim();
  const m = /^([^,]+),\s*(.+)$/.exec(s);
  if (!m) return { first: s.split(/\s+/)[0] ?? s, full: s };
  const last = m[1].trim();
  const first = m[2].trim();
  return { first, full: `${first} ${last}` };
}
function printDateLabel(isoDay, { weekday = false } = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDay);
  if (!m) return isoDay;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString("en-US", {
    ...weekday ? { weekday: "long" } : {},
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC"
  });
}
function printTimeLabel(dateTime) {
  const m = /[ T](\d{2}):(\d{2})/.exec(dateTime);
  if (!m) return "";
  const h = Number(m[1]);
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

// shared/tc/referralTemplates.ts
var import_zod20 = __toESM(require_zod(), 1);
var REFERRAL_TEMPLATE_PLACEHOLDERS = [
  "specialist_name",
  "specialty",
  "referring_provider",
  "teeth",
  "reason"
];
var REFERRAL_TEMPLATE_PLACEHOLDER_LABELS = {
  specialist_name: "Specialist",
  specialty: "Specialty",
  referring_provider: "Referring provider",
  teeth: "Teeth",
  reason: "Reason"
};
var REFERRAL_TEMPLATE_BLANK = "____";
var REFERRAL_TEMPLATE_BODY_MAX = 2e3;
var REFERRAL_TEMPLATE_KINDS = ["specialist_message", "correspondence_note"];
var ReferralTemplateKind = import_zod20.z.enum(REFERRAL_TEMPLATE_KINDS);
var REFERRAL_TEMPLATE_KIND_LABELS = {
  specialist_message: {
    title: "Message to the specialist",
    help: "Prefills \u201CNotes for the specialist\u201D when someone starts or edits a referral. It goes into the referral letter."
  },
  correspondence_note: {
    title: "Correspondence note",
    help: "Prefills the note in \u201CLog correspondence\u201D on a referral."
  }
};
function isReferralTemplateKind(value) {
  return typeof value === "string" && REFERRAL_TEMPLATE_KINDS.includes(value);
}
var TOKEN2 = /\{([a-z][a-z_]*)\}/g;
function validateReferralTemplate(body) {
  const problems = [];
  for (const m of Array.from(body.matchAll(TOKEN2))) {
    if (!REFERRAL_TEMPLATE_PLACEHOLDERS.includes(m[1])) {
      problems.push({
        code: "REFERRAL_TEMPLATE_UNKNOWN_PLACEHOLDER",
        token: m[0],
        message: `${m[0]} is not on the placeholder menu. Insert placeholders with the buttons.`
      });
    }
  }
  const rest = body.replace(TOKEN2, "");
  if (rest.includes("{") || rest.includes("}")) {
    problems.push({
      code: "REFERRAL_TEMPLATE_MALFORMED_PLACEHOLDER",
      message: 'The text has a "{" or "}" that is not part of a placeholder.'
    });
  }
  return problems;
}
function fillReferralTemplate(body, values) {
  return body.replace(TOKEN2, (whole, name) => {
    if (!REFERRAL_TEMPLATE_PLACEHOLDERS.includes(name)) return whole;
    const v = values[name];
    return typeof v === "string" && v.trim() !== "" ? v.trim() : REFERRAL_TEMPLATE_BLANK;
  });
}
var REFERRAL_TEMPLATE_SAMPLE_VALUES = {
  specialist_name: "Dr. Sample Specialist",
  specialty: "Endodontics",
  referring_provider: "Dr. Sample Provider",
  teeth: "#3, #14",
  reason: "Evaluate for root canal therapy"
};
var ReferralTemplateState = import_zod20.z.object({
  kind: ReferralTemplateKind,
  body: import_zod20.z.string(),
  updatedBy: import_zod20.z.string().nullable(),
  updatedAt: import_zod20.z.string().nullable()
});
var ReferralTemplatesResponse = import_zod20.z.object({
  success: import_zod20.z.literal(true),
  office: OfficeKeySchema,
  /** May this user change them? (Settings only; the same rule as the referral policies.) */
  canEdit: import_zod20.z.boolean(),
  templates: import_zod20.z.array(ReferralTemplateState)
});
var ReferralTemplateSaveRequest = import_zod20.z.object({
  body: import_zod20.z.string().max(REFERRAL_TEMPLATE_BODY_MAX, `Keep a template under ${REFERRAL_TEMPLATE_BODY_MAX} characters`)
}).strict();
var ReferralTemplateSaveResponse = import_zod20.z.object({ success: import_zod20.z.literal(true), template: ReferralTemplateState });
function templateBody(templates, kind) {
  return templates?.find((t) => t.kind === kind)?.body ?? "";
}

// shared/tc/nextTouch.ts
var import_zod21 = __toESM(require_zod(), 1);
var OPEN = new Set(OPEN_CASE_STATUSES);
function isOpenCaseStatus(status) {
  return OPEN.has(status);
}
function pickNextTouch(followups) {
  let best = null;
  for (const f of followups) {
    if (f.status !== "pending") continue;
    if (best === null || f.dueDate < best.dueDate || f.dueDate === best.dueDate && f.followupId < best.followupId) {
      best = f;
    }
  }
  return best;
}
function nextTouchByCase(followups) {
  const grouped = /* @__PURE__ */ new Map();
  for (const f of followups) {
    const list = grouped.get(f.caseId);
    if (list) list.push(f);
    else grouped.set(f.caseId, [f]);
  }
  const out = /* @__PURE__ */ new Map();
  grouped.forEach((list, caseId) => {
    const picked = pickNextTouch(list);
    if (picked) out.set(caseId, picked);
  });
  return out;
}
function nextTouchState(dueDate, today) {
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  return "upcoming";
}
function parseIsoDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}
function formatIsoDate(d) {
  return d.toISOString().slice(0, 10);
}
function addBusinessDays(iso, n) {
  const d = parseIsoDate(iso);
  let left = n;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) left -= 1;
  }
  return formatIsoDate(d);
}
function defaultNextTouchDate(today) {
  return addBusinessDays(today, 2);
}
function ownerInitials(owner) {
  const raw = (owner ?? "").trim();
  if (raw === "") return "?";
  const base = raw.includes("@") ? raw.slice(0, raw.indexOf("@")) : raw;
  const parts = base.split(/[\s._-]+/).filter((p) => p !== "");
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0] ?? "").slice(0, 2).toUpperCase();
  const first = parts[0] ?? "";
  const last = parts[parts.length - 1] ?? "";
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}
var NextTouchInput = import_zod21.z.object({
  dueDate: import_zod21.z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD"),
  owner: import_zod21.z.string().trim().min(1, "An owner is required").max(200),
  channel: FollowupChannel.default("phone_call"),
  talkingPoint: import_zod21.z.string().max(8e3).default("")
}).strict();
var NEXT_TOUCH_REQUIRED = "NEXT_TOUCH_REQUIRED";

// shared/tc/planMoney.ts
function amortizeMonthlyCents(principalCents, aprPct, months) {
  if (months <= 0 || principalCents <= 0) return 0;
  const r = aprPct / 100 / 12;
  if (r === 0) return Math.round(principalCents / months);
  const p = Math.round(principalCents);
  const m = p * (r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
  return Math.round(m);
}
function effectiveApr(provider, isPromo, settings) {
  const override = settings?.providerOverrides[provider.key];
  if (isPromo) {
    if (override && !override.promoEnabled) return override.regularApr;
    return override?.promoApr ?? provider.promoApr;
  }
  return override?.regularApr ?? provider.regularApr;
}
function providerEnabled(provider, settings) {
  if (!provider.enabled) return false;
  if (settings && provider.key in settings.enabledProviders) {
    return settings.enabledProviders[provider.key] === true;
  }
  return true;
}
function financingOptionsCents(patientPortionCents, providers, settings) {
  const options = [];
  for (const p of providers) {
    if (!providerEnabled(p, settings)) continue;
    const promoDisabled = settings?.providerOverrides[p.key]?.promoEnabled === false;
    const seen = /* @__PURE__ */ new Set();
    const push = (months, isPromo) => {
      if (months <= 0 || seen.has(months)) return;
      seen.add(months);
      const apr = effectiveApr(p, isPromo, settings);
      const monthlyCents = amortizeMonthlyCents(patientPortionCents, apr, months);
      const totalCents = monthlyCents * months;
      options.push({
        providerKey: p.key,
        providerLabel: p.label,
        months,
        apr,
        isPromo,
        monthlyCents,
        totalCents,
        interestCents: Math.max(0, totalCents - Math.round(patientPortionCents)),
        eligible: patientPortionCents >= p.minAmountCents,
        minAmountCents: p.minAmountCents
      });
    };
    if (!promoDisabled) for (const months of p.promoTerms) push(months, true);
    for (const months of p.terms) push(months, false);
  }
  return options;
}
function cashDiscountCents(patientPortionCents, config) {
  const rounded = Math.round(patientPortionCents);
  if (!config?.cashDiscountEnabled) {
    return { enabled: false, percent: 0, discountedCents: rounded, savingsCents: 0 };
  }
  const savingsCents = Math.round(rounded * config.cashDiscountPercent / 100);
  return {
    enabled: true,
    percent: config.cashDiscountPercent,
    discountedCents: rounded - savingsCents,
    savingsCents
  };
}
function casePatientPortionCents(c) {
  const itemized = c.phases.reduce(
    (sum, p) => sum + p.items.reduce((s, i) => s + i.patientPortionCents, 0),
    0
  );
  return itemized > 0 ? itemized : c.caseValueCents;
}
function pickPresentationOptions(options) {
  return options.filter((o) => o.eligible && o.monthlyCents > 0).sort((a, b) => {
    if (a.isPromo !== b.isPromo) return a.isPromo ? -1 : 1;
    return a.monthlyCents - b.monthlyCents;
  }).slice(0, 4);
}
function itemPatientText(item) {
  const desc = item.patientDescription.trim();
  return desc || item.procedureName;
}

// shared/tc/planPage.ts
var import_zod22 = __toESM(require_zod(), 1);
var PLAN_PAGE_EXPIRY_DAYS_DEFAULT = 30;
var PLAN_PAGE_EXPIRY_DAYS_MIN = 7;
var PLAN_PAGE_EXPIRY_DAYS_MAX = 90;
var PLAN_PAGE_EXPIRY_CHOICES = [7, 14, 30, 60, 90];
var PLAN_PAGE_HISTORY_MAX = 10;
var PLAN_PAGE_PUBLIC_PATH = "/api/webhooks/plan-page";
var PLAN_PAGE_ESTIMATE_NOTE = "These figures are estimates, not a guarantee of insurance payment. Your insurance decides what it pays.";
var PLAN_PAGE_VIDEO_NOTE = "The video opens on {host}, outside this page.";
var PLAN_PAGE_PRESENTS_FROM = ["hygiene_review", "diagnosed", "pending_tc", "pending_pt"];
var PLAN_PAGE_STATES = ["live", "expired", "revoked", "superseded"];
var PlanPageState = import_zod22.z.enum(PLAN_PAGE_STATES);
var PLAN_PAGE_REVOKE_REASONS = ["revoked", "superseded"];
var PlanPageRevokeReason = import_zod22.z.enum(PLAN_PAGE_REVOKE_REASONS);
var TC_PLAN_PAGE_ERROR_CODES = [
  "PLAN_PAGE_DISABLED",
  // 409 — the office's tc_plan_page_enabled switch is off
  "PLAN_PAGE_NO_CONSULT",
  // 400 — the consult was never saved
  "PLAN_PAGE_CONSULT_CHANGED",
  // 409 — the consult was saved since the panel loaded it (preview again)
  "PLAN_PAGE_BLOCK_UNUSABLE",
  // 400 — a chosen content block is no longer usable
  "PLAN_PAGE_GALLERY_UNUSABLE",
  // 400 — a picked gallery case is no longer presentable
  "PLAN_PAGE_UNPRICED_ITEM",
  // 400 — the plan has an item with no fee
  "PLAN_PAGE_FINANCING_UNAVAILABLE",
  // 400 — a chosen monthly option is no longer offered
  "PLAN_PAGE_NO_EMAIL",
  // 400 — no usable patient email address
  "PLAN_PAGE_EMAIL_OPTED_OUT",
  // 409 — the address unsubscribed from the office's email
  "PLAN_PAGE_EMAIL_UNAVAILABLE",
  // 503 — email cannot go out from this office right now
  "PLAN_PAGE_EMAIL_FAILED",
  // 502 — the email service did not take it; nothing was saved
  // CB-P1 fix round 1:
  "RECIPIENT_CONFIRM_REQUIRED",
  // 409 — the address differs from the case's; confirm it (confirmRecipient: true)
  "PLAN_CHANGED_SINCE_PREVIEW"
  // 409 — what a send would freeze is not what was previewed; preview again
];
var TC_PLAN_PAGE_ERROR = {
  PLAN_PAGE_DISABLED: "PLAN_PAGE_DISABLED",
  PLAN_PAGE_NO_CONSULT: "PLAN_PAGE_NO_CONSULT",
  PLAN_PAGE_CONSULT_CHANGED: "PLAN_PAGE_CONSULT_CHANGED",
  PLAN_PAGE_BLOCK_UNUSABLE: "PLAN_PAGE_BLOCK_UNUSABLE",
  PLAN_PAGE_GALLERY_UNUSABLE: "PLAN_PAGE_GALLERY_UNUSABLE",
  PLAN_PAGE_UNPRICED_ITEM: "PLAN_PAGE_UNPRICED_ITEM",
  PLAN_PAGE_FINANCING_UNAVAILABLE: "PLAN_PAGE_FINANCING_UNAVAILABLE",
  PLAN_PAGE_NO_EMAIL: "PLAN_PAGE_NO_EMAIL",
  PLAN_PAGE_EMAIL_OPTED_OUT: "PLAN_PAGE_EMAIL_OPTED_OUT",
  PLAN_PAGE_EMAIL_UNAVAILABLE: "PLAN_PAGE_EMAIL_UNAVAILABLE",
  PLAN_PAGE_EMAIL_FAILED: "PLAN_PAGE_EMAIL_FAILED",
  RECIPIENT_CONFIRM_REQUIRED: "RECIPIENT_CONFIRM_REQUIRED",
  PLAN_CHANGED_SINCE_PREVIEW: "PLAN_CHANGED_SINCE_PREVIEW"
};
function planPageRefusalSlug(code) {
  return code.toLowerCase().replace(/^plan_page_/, "");
}
var Text = (max) => import_zod22.z.string().max(max);
var NonNegInt = import_zod22.z.number().int().min(0);
var Iso = import_zod22.z.string().datetime({ offset: true });
var Uuid2 = import_zod22.z.string().uuid();
var PlanTextBlock = import_zod22.z.object({
  title: Text(200),
  paragraphs: import_zod22.z.array(Text(1200)).max(8)
}).strict();
var PlanVideo = import_zod22.z.object({
  url: Text(300).refine((u) => videoUrlProblem(u) === null, "Not an allowed video link"),
  host: Text(60)
}).strict();
var PlanWaitBlock = import_zod22.z.object({
  condition: Text(100),
  stages: import_zod22.z.array(import_zod22.z.object({ label: Text(60), sentence: Text(300) }).strict()).max(4),
  note: Text(400)
}).strict();
var PlanLine = import_zod22.z.object({
  text: Text(2e3),
  tooth: Text(60),
  feeCents: NonNegInt,
  insuranceEstCents: NonNegInt,
  patientPortionCents: NonNegInt
}).strict();
var PlanOption = import_zod22.z.object({
  providerLabel: Text(80),
  months: import_zod22.z.number().int().min(1).max(120),
  apr: import_zod22.z.number().min(0).max(100),
  isPromo: import_zod22.z.boolean(),
  monthlyCents: NonNegInt
}).strict();
var TcPlanPageContent = import_zod22.z.object({
  schemaVersion: import_zod22.z.literal(1),
  office: import_zod22.z.object({ name: Text(200), phone: Text(60).nullable() }).strict(),
  personalNote: Text(CONSULT_PERSONAL_NOTE_MAX),
  welcome: PlanTextBlock.nullable(),
  education: PlanTextBlock.extend({ video: PlanVideo.nullable() }).strict().nullable(),
  plan: import_zod22.z.object({
    phases: import_zod22.z.array(import_zod22.z.object({ name: Text(200), lines: import_zod22.z.array(PlanLine).max(100) }).strict()).max(50),
    totals: import_zod22.z.object({ feeCents: NonNegInt, insuranceEstCents: NonNegInt, patientPortionCents: NonNegInt }).strict()
  }).strict().nullable(),
  investment: import_zod22.z.object({
    patientPortionCents: NonNegInt,
    options: import_zod22.z.array(PlanOption).max(CONSULT_FINANCING_MAX),
    payInFull: import_zod22.z.object({ cents: NonNegInt, savingsCents: NonNegInt, discountPercent: import_zod22.z.number().min(0).max(100) }).strict().nullable()
  }).strict().nullable(),
  ifWeWait: import_zod22.z.array(PlanWaitBlock).max(CONSULT_BLOCKS_MAX),
  gallery: import_zod22.z.array(import_zod22.z.object({ galleryId: Uuid2, category: Text(200), description: Text(4e3) }).strict()).max(CONSULT_GALLERY_PICKS_MAX),
  nextSteps: import_zod22.z.object({ block: PlanTextBlock.nullable(), line: Text(CONSULT_NEXT_STEP_MAX) }).strict().nullable(),
  /** The estimate (and the link) is valid until this instant. */
  expiresAt: Iso
}).strict();
function refuse2(code, error) {
  return { ok: false, code, error };
}
function videoOf(raw) {
  if (!raw || videoUrlProblem(raw) !== null) return null;
  let host;
  try {
    host = new URL(raw).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!CONSULT_VIDEO_HOSTS.includes(host)) return null;
  return { url: raw, host: host.includes("vimeo") ? "Vimeo" : "YouTube" };
}
function buildPlanPageContent(input) {
  const consult = input.consult;
  if (!consult || consult.version < 1) {
    return refuse2("PLAN_PAGE_NO_CONSULT", "Save the consult in the builder before sending it to the patient.");
  }
  const on = new Set(consult.sectionsOn);
  const byKey = new Map(input.library.map((b) => [b.key, b]));
  const chosen = [];
  for (const key of consult.blocks) {
    const b = byKey.get(key);
    const fits = b && consult.caseType ? consultBlockFits(b, consult.caseType) : false;
    if (!b || !b.usable || !b.content || !fits) {
      return refuse2(
        "PLAN_PAGE_BLOCK_UNUSABLE",
        "A content block in this consult can no longer be used (its wording is not approved, it was disabled, or it does not fit the case type). Open the builder, swap or remove it, then send."
      );
    }
    chosen.push(b);
  }
  const blocksOf = (kind) => chosen.filter((b) => b.kind === kind);
  const textBlock = (b) => {
    if (!b || !b.content || b.content.kind === "if_we_wait") return null;
    return { title: b.content.title, paragraphs: paragraphsOf(b.content.body) };
  };
  const phases = input.tcCase.phases;
  const showsMoney = on.has("plan") || on.has("investment");
  if (showsMoney && phases.some((p) => p.items.some((i) => i.feeCents === 0))) {
    return refuse2(
      "PLAN_PAGE_UNPRICED_ITEM",
      "The plan has a procedure with no fee. Price every procedure on the case (or switch off Your plan and Your investment), then send."
    );
  }
  let gallery = [];
  if (on.has("patients_like_you")) {
    const found = new Map(input.gallery.map((g) => [g.galleryId, g]));
    for (const id of consult.galleryPicks) {
      const g = found.get(id);
      if (!g || !g.presentable) {
        return refuse2(
          "PLAN_PAGE_GALLERY_UNUSABLE",
          "A picked before-and-after case can no longer be shown (consent was removed, or it was deleted). Open Patients like you, remove it, then send."
        );
      }
    }
    gallery = consult.galleryPicks.map((id) => {
      const g = found.get(id);
      return { galleryId: id, category: g.category, description: g.description };
    });
  }
  let investment = null;
  if (on.has("investment")) {
    const portion = casePatientPortionCents(input.tcCase);
    const all = financingOptionsCents(portion, input.financing.providers, input.financing.settings);
    const options = [];
    for (const c of consult.financingChoices) {
      const o = all.find((x) => x.providerKey === c.providerKey && x.months === c.termMonths);
      if (!o || !o.eligible || o.monthlyCents <= 0) {
        return refuse2(
          "PLAN_PAGE_FINANCING_UNAVAILABLE",
          "A chosen monthly option is no longer offered for this amount. Open Your investment, choose again, then send."
        );
      }
      options.push({
        providerLabel: o.providerLabel,
        months: o.months,
        apr: o.apr,
        isPromo: o.isPromo,
        monthlyCents: o.monthlyCents
      });
    }
    options.sort((a, b) => a.isPromo !== b.isPromo ? a.isPromo ? -1 : 1 : a.monthlyCents - b.monthlyCents);
    const cash = cashDiscountCents(portion, input.financing.config);
    investment = {
      patientPortionCents: Math.max(0, Math.round(portion)),
      options,
      payInFull: consult.showPayInFull ? { cents: cash.discountedCents, savingsCents: cash.savingsCents, discountPercent: cash.percent } : null
    };
  }
  let plan = null;
  if (on.has("plan")) {
    const outPhases = phases.filter((p) => p.items.length > 0).map((p) => ({
      name: p.name,
      lines: p.items.map((i) => ({
        text: itemPatientText(i),
        tooth: i.tooth,
        feeCents: i.feeCents,
        insuranceEstCents: i.insuranceEstCents,
        patientPortionCents: i.patientPortionCents
      }))
    }));
    const sum = (f) => outPhases.reduce((s, p) => s + p.lines.reduce((t, l) => t + f(l), 0), 0);
    plan = {
      phases: outPhases,
      totals: {
        feeCents: sum((l) => l.feeCents),
        insuranceEstCents: sum((l) => l.insuranceEstCents),
        patientPortionCents: sum((l) => l.patientPortionCents)
      }
    };
  }
  const edu2 = blocksOf("education")[0];
  const education = on.has("education") && edu2 && edu2.content && edu2.content.kind === "education" ? {
    title: edu2.content.title,
    paragraphs: paragraphsOf(edu2.content.body),
    video: videoOf(edu2.content.videoUrl)
  } : null;
  const ifWeWait = on.has("wait") ? blocksOf("if_we_wait").flatMap(
    (b) => b.content && b.content.kind === "if_we_wait" ? [
      {
        condition: b.content.condition,
        stages: b.content.stages.map((s) => ({ label: s.label, sentence: s.sentence })),
        note: CONSULT_IF_WE_WAIT_NOTE
      }
    ] : []
  ) : [];
  const nextBlock = on.has("next_step") ? textBlock(blocksOf("next_steps")[0]) : null;
  const nextLine = on.has("next_step") ? consult.nextStep.trim() : "";
  const content = {
    schemaVersion: 1,
    office: { name: input.office.name, phone: input.office.phone },
    personalNote: consult.personalNote.trim(),
    welcome: on.has("intro") ? textBlock(blocksOf("intro")[0]) : null,
    education,
    plan,
    investment,
    ifWeWait,
    gallery,
    nextSteps: nextBlock || nextLine ? { block: nextBlock, line: nextLine } : null,
    expiresAt: input.expiresAt
  };
  return { ok: true, content: TcPlanPageContent.parse(content) };
}
function planPageEscape(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
var esc = planPageEscape;
var usdExact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
var usdWhole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
function planPageMoney(cents) {
  return usdExact.format(Math.round(cents) / 100);
}
function planPageMonthly(cents) {
  return usdWhole.format(Math.round(cents) / 100);
}
function planPageDate(iso) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Date(t).toLocaleDateString("en-US", {
    timeZone: "America/Chicago",
    month: "long",
    day: "numeric",
    year: "numeric"
  });
}
var PLAN_PAGE_CSS = '*{box-sizing:border-box}body{margin:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#0f172a;font-size:16px;line-height:1.55;overflow-wrap:anywhere}main{max-width:640px;margin:0 auto;padding:20px 16px 40px;background:#fff;min-height:100vh}@media (min-width:680px){main{margin:32px auto;border-radius:12px;min-height:0;padding:32px}}h1{font-size:24px;line-height:1.25;margin:4px 0 16px}h2{font-size:19px;margin:0 0 10px}h3{font-size:16px;margin:16px 0 6px}p{margin:0 0 12px}section{margin:0 0 24px;padding:0 0 4px}.office{color:#475569;font-size:14px;margin:0}.note{background:#f8fafc;border-left:4px solid #0f766e;border-radius:6px;padding:12px 14px;white-space:pre-wrap}.muted{color:#475569;font-size:14px}.lines{list-style:none;padding:0;margin:0}.lines li{border:1px solid #e2e8f0;border-radius:8px;padding:12px;margin:0 0 10px}.line-name{font-weight:600;margin:0 0 6px}.tooth{font-weight:400;color:#475569;font-size:14px}.money{display:grid;grid-template-columns:1fr auto;gap:2px 12px;font-size:14px;margin:0}.money dt{color:#475569}.money dd{margin:0;text-align:right}.money .yours{font-weight:700;color:#0f172a}.totals{border-top:2px solid #0f172a;padding-top:10px}.headline{font-size:34px;font-weight:800;line-height:1.15;margin:4px 0 4px;color:#0f766e}.options{list-style:none;padding:0;margin:8px 0 12px}.options li{border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin:0 0 8px}.total{font-size:18px;font-weight:700;margin:12px 0 6px}.payfull{border:2px solid #16a34a;border-radius:8px;padding:10px 12px;margin:10px 0}.stages{padding-left:20px;margin:0 0 8px}.stages li{margin:0 0 6px}.pair{margin:0 0 18px}.imgs{display:grid;grid-template-columns:1fr 1fr;gap:8px}.imgs img,.ph{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:6px;background:#e2e8f0;display:block}.ph{display:flex;align-items:center;justify-content:center;color:#475569;font-size:13px;text-align:center;padding:6px}.cap{font-size:13px;color:#475569;margin:4px 0 0}.valid{border-top:1px solid #e2e8f0;padding-top:16px}a{color:#1d4ed8}label{display:block;font-size:15px;margin:0 0 6px}input[type=text]{font-size:20px;letter-spacing:4px;padding:10px;width:100%;max-width:220px;margin:0 0 14px;border:1px solid #cbd5e1;border-radius:6px}button{font-size:16px;padding:12px 20px;border:0;border-radius:8px;background:#0f172a;color:#fff;cursor:pointer;width:100%;max-width:320px}button.secondary{background:#e2e8f0;color:#0f172a}form{margin:0 0 14px}.err{color:#b91c1c}.ok{color:#166534}footer{margin-top:28px;font-size:12px;color:#64748b}';
function planPageShell(title, inner) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title><style>${PLAN_PAGE_CSS}</style></head><body><main>${inner}</main></body></html>`;
}
function paragraphs2(list) {
  return list.map((p) => `<p>${esc(p)}</p>`).join("");
}
function telHref(phone) {
  const digits = phone.replace(/[^\d+]/g, "");
  return digits.replace(/\D/g, "").length >= 7 ? `tel:${digits}` : null;
}
function renderPlanPageDocument(content, { imageSrc, after = "" }) {
  const c = content;
  const parts = [];
  parts.push(
    `<header><p class="office">${esc(c.office.name)}</p><h1>Your treatment plan</h1></header>`
  );
  if (c.personalNote) parts.push(`<section class="note" data-section="note">${esc(c.personalNote)}</section>`);
  if (c.welcome) {
    parts.push(`<section data-section="welcome"><h2>${esc(c.welcome.title)}</h2>${paragraphs2(c.welcome.paragraphs)}</section>`);
  }
  if (c.education) {
    const v = c.education.video;
    parts.push(
      `<section data-section="education"><h2>About your treatment</h2><h3>${esc(c.education.title)}</h3>${paragraphs2(c.education.paragraphs)}` + // The schema already refuses any other link; the renderer re-checks, so
      // it can never emit a non-allow-listed href whatever it is handed.
      (v && videoUrlProblem(v.url) === null ? `<p><a href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">Watch a short video on ${esc(v.host)}</a></p><p class="muted">${esc(PLAN_PAGE_VIDEO_NOTE.replace("{host}", v.host))}</p>` : "") + "</section>"
    );
  }
  if (c.plan) {
    const phases = c.plan.phases.map(
      (p) => `<h3>${esc(p.name)}</h3><ul class="lines">` + p.lines.map(
        (l) => `<li><p class="line-name">${esc(l.text)}${l.tooth ? ` <span class="tooth">(tooth ${esc(l.tooth)})</span>` : ""}</p><dl class="money"><dt>Fee</dt><dd>${esc(planPageMoney(l.feeCents))}</dd><dt>Insurance estimate</dt><dd>${esc(planPageMoney(l.insuranceEstCents))}</dd><dt class="yours">Your portion</dt><dd class="yours">${esc(planPageMoney(l.patientPortionCents))}</dd></dl></li>`
      ).join("") + "</ul>"
    ).join("");
    const t = c.plan.totals;
    parts.push(
      `<section data-section="plan"><h2>Your plan</h2>` + (c.plan.phases.length ? phases : '<p class="muted">We will go over your plan together.</p>') + `<dl class="money totals"><dt>Total fees</dt><dd>${esc(planPageMoney(t.feeCents))}</dd><dt>Insurance estimate</dt><dd>${esc(planPageMoney(t.insuranceEstCents))}</dd><dt class="yours">Your portion</dt><dd class="yours">${esc(planPageMoney(t.patientPortionCents))}</dd></dl></section>`
    );
  }
  if (c.investment) {
    const inv = c.investment;
    const [first, ...rest] = inv.options;
    const termOf = (o) => `${o.months} months with ${o.providerLabel} \xB7 ${o.apr === 0 ? "0% interest" : `${o.apr}% APR`}`;
    parts.push(
      `<section data-section="investment"><h2>Your investment</h2>` + (first ? `<p class="headline">about ${esc(planPageMonthly(first.monthlyCents))}/month</p><p class="muted">${esc(termOf(first))}</p>` + (rest.length ? `<ul class="options">${rest.map((o) => `<li>about ${esc(planPageMonthly(o.monthlyCents))}/month \xB7 ${esc(termOf(o))}</li>`).join("")}</ul>` : "") : "") + `<p class="total">Total for your plan: ${esc(planPageMoney(inv.patientPortionCents))}</p>` + (inv.payInFull ? `<p class="payfull">Pay in full: <strong>${esc(planPageMoney(inv.payInFull.cents))}</strong>` + (inv.payInFull.savingsCents > 0 ? ` \xB7 you save ${esc(planPageMoney(inv.payInFull.savingsCents))}` : "") + "</p>" : "") + `<p class="muted">${esc(PLAN_PAGE_ESTIMATE_NOTE)}</p></section>`
    );
  }
  if (c.ifWeWait.length) {
    parts.push(
      `<section data-section="wait"><h2>If we wait</h2>` + c.ifWeWait.map(
        (w) => `<h3>${esc(w.condition)}</h3><ol class="stages">${w.stages.map((s) => `<li><strong>${esc(s.label)}.</strong> ${esc(s.sentence)}</li>`).join("")}</ol><p class="muted">${esc(w.note)}</p>`
      ).join("") + "</section>"
    );
  }
  if (c.gallery.length) {
    const img = (id, side) => {
      const src = imageSrc(id, side);
      const label = side === "before" ? "Before" : "After";
      return src ? `<img src="${esc(src)}" alt="${label}" loading="lazy">` : `<div class="ph" role="img" aria-label="${label} photo">${label} photo</div>`;
    };
    parts.push(
      `<section data-section="gallery"><h2>Patients like you</h2>` + c.gallery.map(
        (g) => `<figure class="pair"><div class="imgs">${img(g.galleryId, "before")}${img(g.galleryId, "after")}</div><figcaption class="cap">${esc([g.category, g.description].filter(Boolean).join(" \u2014 "))}</figcaption></figure>`
      ).join("") + "</section>"
    );
  }
  if (c.nextSteps) {
    const n = c.nextSteps;
    parts.push(
      `<section data-section="next"><h2>Next steps</h2>` + (n.block ? `<h3>${esc(n.block.title)}</h3>${paragraphs2(n.block.paragraphs)}` : "") + (n.line ? `<p>${esc(n.line)}</p>` : "") + "</section>"
    );
  }
  const tel = c.office.phone ? telHref(c.office.phone) : null;
  parts.push(
    `<section class="valid" data-section="valid"><p>This estimate is valid until ${esc(planPageDate(c.expiresAt))}.</p>` + (c.office.phone ? `<p>Questions? Call ${esc(c.office.name)} at ${tel ? `<a href="${esc(tel)}">${esc(c.office.phone)}</a>` : esc(c.office.phone)}.</p>` : "") + "</section>"
  );
  parts.push(after);
  return planPageShell(`Your treatment plan \u2014 ${c.office.name}`, parts.join(""));
}
var ContentHash = import_zod22.z.string().regex(/^[0-9a-f]{64}$/, "Not a content hash");
var TcPlanPageSendRequest = import_zod22.z.object({
  recipient: import_zod22.z.string().trim().min(3).max(320),
  expiryDays: import_zod22.z.number().int().min(PLAN_PAGE_EXPIRY_DAYS_MIN).max(PLAN_PAGE_EXPIRY_DAYS_MAX),
  consultVersion: import_zod22.z.number().int().min(1),
  previewHash: ContentHash,
  confirmRecipient: import_zod22.z.boolean().optional()
}).strict();
var TcPlanPagePreviewRequest = import_zod22.z.object({
  expiryDays: import_zod22.z.number().int().min(PLAN_PAGE_EXPIRY_DAYS_MIN).max(PLAN_PAGE_EXPIRY_DAYS_MAX),
  consultVersion: import_zod22.z.number().int().min(1)
}).strict();
var TcPlanPageSummary = import_zod22.z.object({
  pageId: Uuid2,
  version: import_zod22.z.number().int().min(1),
  recipient: Text(320),
  sentAt: Iso,
  sentBy: Text(320),
  expiresAt: Iso,
  revokedAt: Iso.nullable(),
  revokedBy: Text(320).nullable(),
  revokeReason: PlanPageRevokeReason.nullable(),
  firstViewedAt: Iso.nullable(),
  lastViewedAt: Iso.nullable(),
  viewCount: NonNegInt,
  state: PlanPageState
}).strict();
var PLAN_ACCEPT_TIMES = ["mornings", "afternoons", "early_week", "late_week"];
var PlanAcceptTime = import_zod22.z.enum(PLAN_ACCEPT_TIMES);
var PLAN_ACCEPT_TIME_LABELS = {
  mornings: "Mornings",
  afternoons: "Afternoons",
  early_week: "Early in the week",
  late_week: "Later in the week"
};
var TcPlanPageAcceptanceSummary = import_zod22.z.object({
  acceptanceId: Uuid2,
  version: import_zod22.z.number().int().min(1),
  acceptedAt: Iso,
  typedName: Text(120),
  deviceLabel: Text(80),
  preferredTimes: import_zod22.z.array(PlanAcceptTime).max(PLAN_ACCEPT_TIMES.length),
  note: Text(300),
  consentVersion: import_zod22.z.number().int().min(1),
  /** The status the case was in when the patient accepted. */
  caseStatusBefore: Text(40),
  /** Did the acceptance move the case to Accepted (false: it was already past it, or terminal). */
  caseMoved: import_zod22.z.boolean()
}).strict();
var PLAN_CHART_EVENTS = ["sent", "accepted"];
var PlanChartEvent = import_zod22.z.enum(PLAN_CHART_EVENTS);
var TcPlanChartItem = import_zod22.z.object({
  itemId: import_zod22.z.string().regex(/^case_event:[0-9a-f-]{36}$/),
  /** Already written to the Open Dental chart through Log to chart. */
  onChart: import_zod22.z.boolean()
}).strict();
var TcPlanPageVersion = TcPlanPageSummary.extend({
  acceptance: TcPlanPageAcceptanceSummary.nullable(),
  chartItems: import_zod22.z.object({ sent: TcPlanChartItem.nullable(), accepted: TcPlanChartItem.nullable() }).strict()
}).strict();
var TcPlanPageStatus = import_zod22.z.object({
  enabled: import_zod22.z.boolean(),
  /**
   * (CB-A) Whether "Accept this plan" is offered on this office's pages: the
   * tc_plan_accept_enabled switch, and approved financial-consent wording.
   */
  accept: import_zod22.z.object({ enabled: import_zod22.z.boolean(), consentApproved: import_zod22.z.boolean() }).strict(),
  pages: import_zod22.z.array(TcPlanPageVersion).max(PLAN_PAGE_HISTORY_MAX)
}).strict();
function canonicalJson(v) {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v;
    return `{${Object.keys(o).filter((k) => o[k] !== void 0).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}
function planPageContentHash(content) {
  const { expiresAt: _expiresAt, ...shown } = content;
  return sha256Hex(canonicalJson(shown));
}
function planPageRecipientEdited(typed, onFile) {
  return typed.trim().toLowerCase() !== String(onFile ?? "").trim().toLowerCase();
}
function planPageStateOf(row2, now) {
  if (row2.revokeReason) return row2.revokeReason;
  return Date.parse(row2.expiresAt) > now.getTime() ? "live" : "expired";
}
function planPageExpiresAt(at, days) {
  return new Date(at.getTime() + days * 24 * 60 * 60 * 1e3).toISOString();
}

// shared/tc/planAccept.ts
var import_zod23 = __toESM(require_zod(), 1);
var esc2 = planPageEscape;
var PLAN_ACCEPT_CONSENT_MAX = 4e3;
var PLAN_ACCEPT_NAME_MIN = 2;
var PLAN_ACCEPT_NAME_MAX = 120;
var PLAN_ACCEPT_NOTE_MAX = 300;
var PLAN_ACCEPT_DRAFT_MARKER = "[DRAFT - NOT APPROVED]";
var PLAN_ACCEPT_DRAFT_CONSENT = `${PLAN_ACCEPT_DRAFT_MARKER} Replace this text with your office's own approved financial consent before turning on online acceptance.

I have read this treatment plan and its estimate. I understand the figures are an estimate, not a guarantee of insurance payment, and that I am responsible for any amount my insurance does not pay. I understand the plan may change if my dentist finds something new, and that the office will review any change with me first.`;
var PLAN_ACCEPT_MOVES_FROM = [
  "hygiene_review",
  "diagnosed",
  "pending_tc",
  "pending_pt",
  "presented",
  "considering",
  "nurture"
];
var PLAN_ACCEPT_NO_FOLLOWUP = ["scheduled", "started", "completed"];
var TC_PLAN_ACCEPT_ERROR_CODES = [
  "PLAN_ACCEPT_CONSENT_CONFLICT",
  // 409 — the wording was saved since this was opened
  "PLAN_ACCEPT_CONSENT_INVALID",
  // 400 — the wording is empty, too long or not plain text
  "PLAN_ACCEPT_CONSENT_DRAFT",
  // 400 — the shipped placeholder cannot be approved
  "PLAN_ACCEPT_CONSENT_CHANGED",
  // 409 — what was approved is not what is stored now
  "PLAN_ACCEPT_NOT_ACCEPTED"
  // 404 on the record route (no acceptance on that version); 409 on the chart-item route
];
function planAcceptRefusalSlug(code) {
  return code.toLowerCase();
}
function planAcceptConsentHash(text) {
  return sha256Hex(`plan-accept-consent:v1
${text}`);
}
function planAcceptConsentProblem(text) {
  if (text.trim() === "") return "The wording is empty";
  if (text.length > PLAN_ACCEPT_CONSENT_MAX) return `The wording is longer than ${PLAN_ACCEPT_CONSENT_MAX} characters`;
  return plainTextProblem(text);
}
function draftNormal(text) {
  return text.toLowerCase().replace(/[\u2018\u2019\u02BC]/g, "'").replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D-]/g, "-").replace(/\s+/g, " ").replace(/ ?- ?/g, "-").trim();
}
var DRAFT_BODY = draftNormal("Replace this text with your office's own approved financial consent");
var DRAFT_MARKER_NORMAL = draftNormal(PLAN_ACCEPT_DRAFT_MARKER);
function planAcceptConsentIsDraft(text) {
  const n = draftNormal(text);
  return n.includes(DRAFT_MARKER_NORMAL) || n.includes(DRAFT_BODY);
}
var TcPlanAcceptConsentSaveRequest = import_zod23.z.object({
  text: import_zod23.z.string().max(PLAN_ACCEPT_CONSENT_MAX),
  baseVersion: import_zod23.z.number().int().min(0)
}).strict();
var TcPlanAcceptConsentApproveRequest = import_zod23.z.object({
  version: import_zod23.z.number().int().min(1),
  contentHash: import_zod23.z.string().regex(/^[0-9a-f]{64}$/)
}).strict();
var TcPlanAcceptConsentState = import_zod23.z.object({
  /** The stored wording, or the draft placeholder when the office has saved none. */
  text: import_zod23.z.string().max(PLAN_ACCEPT_CONSENT_MAX),
  /** 0 = nothing saved yet (the text is the placeholder). */
  version: import_zod23.z.number().int().min(0),
  contentHash: import_zod23.z.string().regex(/^[0-9a-f]{64}$/),
  approved: import_zod23.z.boolean(),
  approvedBy: import_zod23.z.string().max(320).nullable(),
  approvedAt: import_zod23.z.string().nullable(),
  updatedBy: import_zod23.z.string().max(320).nullable(),
  updatedAt: import_zod23.z.string().nullable(),
  isPlaceholder: import_zod23.z.boolean(),
  /** The office's tc_plan_accept_enabled switch. */
  acceptEnabled: import_zod23.z.boolean(),
  /** May this person edit and approve it (tc.consult_content). */
  canEdit: import_zod23.z.boolean()
}).strict();
var Many = import_zod23.z.preprocess((v) => v === void 0 ? [] : Array.isArray(v) ? v : [v], import_zod23.z.array(PlanAcceptTime).max(PLAN_ACCEPT_TIMES.length));
var PERSON_TEXT_FORBIDDEN = /[<>\u0000-\u001F\u007F-\u009F\u200B-\u200D\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/;
function personText(min, max) {
  return import_zod23.z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(
    import_zod23.z.string().min(min).max(max).refine((s) => !PERSON_TEXT_FORBIDDEN.test(s), "Plain text only")
  );
}
var TcPlanAcceptForm = import_zod23.z.object({
  t: import_zod23.z.string().min(1).max(200),
  csrf: import_zod23.z.string().min(1).max(200),
  consent: import_zod23.z.string().regex(/^[0-9a-f]{64}$/),
  agree: import_zod23.z.literal("yes"),
  name: personText(PLAN_ACCEPT_NAME_MIN, PLAN_ACCEPT_NAME_MAX),
  times: Many,
  note: import_zod23.z.preprocess((v) => v === void 0 ? "" : v, personText(0, PLAN_ACCEPT_NOTE_MAX))
}).strict();
function planAcceptTimesInOrder(times) {
  return PLAN_ACCEPT_TIMES.filter((t) => times.includes(t));
}
function planAcceptTimesText(times) {
  const ordered = planAcceptTimesInOrder(times);
  return ordered.length ? ordered.map((t) => PLAN_ACCEPT_TIME_LABELS[t]).join(", ") : "No preference given";
}
function planAcceptDeviceLabel(userAgent) {
  const ua = String(userAgent ?? "").slice(0, 512);
  const device = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Macintosh|Mac OS X/.test(ua) ? "Mac" : /Linux|CrOS/.test(ua) ? "Linux" : "Other device";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\/|FxiOS/.test(ua) ? "Firefox" : /Chrome\/|CriOS/.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other browser";
  return `${device} \xB7 ${browser}`;
}
var ACCEPT_CSS = "<style>.accept{border:2px solid #0f766e;border-radius:10px;padding:16px;margin:0 0 24px}.accept .consent{white-space:pre-wrap;background:#f8fafc;border-radius:6px;padding:10px 12px;font-size:14px}.accept .check{display:flex;gap:10px;align-items:flex-start;margin:0 0 12px}.accept .check input{width:22px;height:22px;margin:2px 0 0;flex:none}.accept input.name{font-size:17px;letter-spacing:normal;max-width:none}.accept fieldset{border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin:0 0 12px}.accept legend{font-weight:600;font-size:15px;padding:0 4px}.accept textarea{width:100%;font:inherit;font-size:15px;padding:8px;border:1px solid #cbd5e1;border-radius:6px;min-height:70px}.accept .thanks{font-size:18px;font-weight:600;color:#166534}</style>";
function renderPlanAcceptSection(input) {
  if (input.kind === "accepted") {
    return ACCEPT_CSS + `<section class="accept" data-section="accept" id="accept"><h2>Thank you</h2><p class="thanks">You accepted this treatment plan.</p><p>We received it on ${esc2(planPageDate(input.acceptedAt))}. The office will call you to schedule your appointment.</p></section>`;
  }
  const v = input.values ?? { name: "", times: [], note: "" };
  const box = (t) => `<label class="check"><input type="checkbox" name="times" value="${esc2(t)}"${v.times.includes(t) ? " checked" : ""}><span>${esc2(PLAN_ACCEPT_TIME_LABELS[t])}</span></label>`;
  return ACCEPT_CSS + '<section class="accept" data-section="accept" id="accept"><h2>Accept this plan</h2>' + (input.error ? `<p class="err" role="alert">${esc2(input.error)}</p>` : "") + `<form method="post" action="${PLAN_PAGE_PUBLIC_PATH}/p/accept"><input type="hidden" name="t" value="${esc2(input.token)}"><input type="hidden" name="csrf" value="${esc2(input.csrf)}"><input type="hidden" name="consent" value="${esc2(input.consentHash)}"><p class="consent">${esc2(input.consentText)}</p><label class="check"><input type="checkbox" name="agree" value="yes" required><span>I accept this treatment plan and estimate</span></label><label for="accept-name">Your full name</label><input type="text" class="name" id="accept-name" name="name" autocomplete="name" minlength="${PLAN_ACCEPT_NAME_MIN}" maxlength="${PLAN_ACCEPT_NAME_MAX}" required value="${esc2(v.name)}"><fieldset><legend>Request my appointment (optional)</legend><p class="muted">When suits you best?</p>` + PLAN_ACCEPT_TIMES.map(box).join("") + `<label for="accept-note">Anything the office should know? (optional)</label><textarea id="accept-note" name="note" maxlength="${PLAN_ACCEPT_NOTE_MAX}">${esc2(v.note)}</textarea></fieldset><button type="submit">Accept this plan</button></form><p class="muted">Accepting does not book an appointment. The office will call you to schedule.</p></section>`;
}
var PLAN_ACCEPT_RECORD_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";
function stamp(iso) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Date(t).toLocaleString("en-US", {
    timeZone: "America/Chicago",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}
function renderPlanAcceptRecordDocument(r) {
  const record = `<section data-section="acceptance" style="border-top:2px solid #0f172a;padding-top:16px"><h2>Accepted plan record</h2><dl class="money"><dt>Plan version</dt><dd>${esc2(r.version)}</dd><dt>Sent</dt><dd>${esc2(stamp(r.sentAt))}</dd><dt>Accepted</dt><dd>${esc2(stamp(r.acceptedAt))}</dd><dt>Typed full name</dt><dd>${esc2(r.typedName)}</dd><dt>Device</dt><dd>${esc2(r.deviceLabel)}</dd><dt>Preferred times</dt><dd>${esc2(planAcceptTimesText(r.preferredTimes))}</dd></dl>` + (r.note ? `<h3>Note from the patient</h3><p class="note">${esc2(r.note)}</p>` : "") + `<h3>Financial consent shown (wording version ${esc2(r.consentVersion)})</h3><p class="note">${esc2(r.consentText)}</p><p class="muted">The patient ticked "I accept this treatment plan and estimate" and typed their full name.</p><p class="muted">Consent wording fingerprint: ${esc2(r.consentHash)}</p><p class="muted">To save a copy, use your browser's Print and choose Save as PDF.</p></section>`;
  const doc = renderPlanPageDocument(r.content, { imageSrc: () => null, after: record });
  return doc.replace(
    '<meta charset="utf-8">',
    `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${esc2(PLAN_ACCEPT_RECORD_CSP)}">`
  );
}
function planChartNoteText(event, facts) {
  if (event === "sent") {
    return `Treatment plan sent to the patient by secure email link (plan version ${facts.version}) on ${stamp(facts.at)}.` + (facts.expiresAt ? ` Estimate valid until ${planPageDate(facts.expiresAt)}.` : "");
  }
  return `Patient accepted the treatment plan and estimate online (plan version ${facts.version}) on ${stamp(facts.at)}, after reading the office's financial consent (typed signature on file in CareIN). Preferred appointment times: ${planAcceptTimesText(facts.preferredTimes ?? [])}. The accepted plan record is in CareIN.`;
}
var PLAN_ACTIVITY_KINDS = ["viewed", "accepted"];
var PlanActivityKind = import_zod23.z.enum(PLAN_ACTIVITY_KINDS);
var PLAN_ACTIVITY_WINDOW_HOURS = 24;
var PLAN_ACTIVITY_MAX = 40;
var TcPlanActivity = import_zod23.z.object({
  enabled: import_zod23.z.boolean(),
  events: import_zod23.z.array(
    import_zod23.z.object({
      kind: PlanActivityKind,
      pageId: import_zod23.z.string().uuid(),
      caseId: import_zod23.z.string().uuid(),
      version: import_zod23.z.number().int().min(1),
      at: import_zod23.z.string()
    }).strict()
  ).max(PLAN_ACTIVITY_MAX)
}).strict();
var PLAN_ALERT_TITLE = "CareIN";
var PLAN_ALERT_VIEWED_BODY = "A patient opened their treatment plan";
var PLAN_ALERT_ACCEPTED_BODY = "A patient accepted their treatment plan";

// ../backend/tc/contract.entry.ts
var import_zod24 = __toESM(require_zod());

// shared/hyg/teeth.ts
var UPPER_PRIMARY = "ABCDEFGHIJ".split("");
var LOWER_PRIMARY = "TSRQPONMLK".split("");
var PRIMARY_OFFSET = 100;
var PRIMARY_LETTERS = [...UPPER_PRIMARY, ...LOWER_PRIMARY];
function isPrimaryTooth(tooth) {
  return tooth > PRIMARY_OFFSET && tooth <= PRIMARY_OFFSET + PRIMARY_LETTERS.length;
}
function toothLabel(tooth) {
  if (tooth > PRIMARY_OFFSET) {
    return PRIMARY_LETTERS[tooth - PRIMARY_OFFSET - 1] ?? String(tooth);
  }
  return String(tooth);
}
function primaryToNumber(letter) {
  return PRIMARY_OFFSET + PRIMARY_LETTERS.indexOf(letter) + 1;
}
function toothText(tooth) {
  return isPrimaryTooth(tooth) ? toothLabel(tooth) : `#${toothLabel(tooth)}`;
}
function teethText(teeth) {
  return teeth.map(toothText).join(", ");
}
function odToothText(tooth) {
  const t = tooth.trim();
  if (t === "") return "";
  if (/^[A-T]$/.test(t)) return t;
  return `#${t}`;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ACCENT_MIN_CONTRAST,
  ButtonBlock,
  CHECKOUT_INBOX_DISMISS_REASON,
  CHECKOUT_PHASE_NAME_RE,
  CHECKOUT_QUESTION_MAX,
  CONSULT_APPROVAL_STATES,
  CONSULT_BLOCKS_MAX,
  CONSULT_BLOCK_BODY_MAX,
  CONSULT_BLOCK_KEY_PATTERN,
  CONSULT_BLOCK_KINDS,
  CONSULT_BLOCK_KIND_LABELS,
  CONSULT_BLOCK_KIND_MAX,
  CONSULT_BLOCK_KIND_SECTION,
  CONSULT_BLOCK_ONLY_SECTIONS,
  CONSULT_BLOCK_PARAGRAPHS_MAX,
  CONSULT_BLOCK_PARAGRAPH_MAX,
  CONSULT_BLOCK_TITLE_MAX,
  CONSULT_CASE_TYPES,
  CONSULT_CASE_TYPE_LABELS,
  CONSULT_CUSTOM_BLOCKS_MAX,
  CONSULT_DEFAULT_SECTIONS_ON,
  CONSULT_FINANCING_MAX,
  CONSULT_FINDINGS_MAX,
  CONSULT_FINDING_TEXT_MAX,
  CONSULT_GALLERY_PICKS_MAX,
  CONSULT_IF_WE_WAIT_NOTE,
  CONSULT_NEXT_STEP_MAX,
  CONSULT_PERSONAL_NOTE_MAX,
  CONSULT_PRESENTER_NOTES_MAX,
  CONSULT_SECTIONS,
  CONSULT_SECTIONS_COMING_SOON,
  CONSULT_SECTION_LABELS,
  CONSULT_VIDEO_HOSTS,
  CONSULT_VIDEO_URL_MAX,
  CONSULT_WAIT_CONDITION_MAX,
  CONSULT_WAIT_STAGES_MAX,
  CONSULT_WAIT_STAGES_MIN,
  CONSULT_WAIT_STAGE_LABEL_MAX,
  CONSULT_WAIT_STAGE_SENTENCE_MAX,
  CaseCategory,
  CaseEventType,
  CaseStatus,
  Cents,
  ChannelReadiness,
  ChannelUnavailableReason,
  CommunicationSendBody,
  CommunicationStatus,
  ConsentSource,
  ConsentState,
  ConsultApprovalState,
  ConsultBlockApproveRequest,
  ConsultBlockContent,
  ConsultBlockCreateRequest,
  ConsultBlockDisableRequest,
  ConsultBlockKey,
  ConsultBlockKind,
  ConsultBlockResetRequest,
  ConsultBlockSaveRequest,
  ConsultCaseType,
  ConsultEducationContent,
  ConsultIfWeWaitContent,
  ConsultIntroContent,
  ConsultNextStepsContent,
  ConsultPersonalNote,
  ConsultSectionKey,
  ConsultTextBlockFields,
  ConsultTooth,
  ConsultWaitStage,
  ContactAttemptDetail,
  ContactPreference,
  DEFAULT_NOTIFICATION_LEVEL,
  DIRECTORY_EMAIL_RE,
  DividerBlock,
  DraftMessageBody,
  EMAIL_IDENTITY_LIMITS,
  EMAIL_LIBRARY_ANSWER_CODES,
  EMAIL_LIBRARY_ANSWER_KEYS,
  EMAIL_LIBRARY_CANCEL_HOURS,
  EMAIL_LIBRARY_LINK_KEYS,
  EMAIL_LIBRARY_LINK_MAX,
  EMAIL_LIBRARY_MERGE_SETTINGS,
  EMAIL_LIBRARY_MULTI_OPTIONS,
  EMAIL_LIBRARY_NEVER_STORED,
  EMAIL_LIBRARY_PREVIEW_SAMPLES,
  EMAIL_LIBRARY_PROCEDURE_IDS,
  EMAIL_LIBRARY_RETIRED_SAVED_KEYS,
  EMAIL_LIBRARY_SELECT_OPTIONS,
  EMAIL_LIBRARY_TEXT_MAX,
  EMAIL_LIBRARY_VARIANTS,
  EMAIL_LIBRARY_YESNO_KEYS,
  EMAIL_MERGE_TOKENS,
  EMAIL_TEXT_ACTIONS_MAX,
  EMAIL_TEXT_BODY_CEILING,
  EMAIL_TEXT_BODY_MAX,
  EditDraftBody,
  EmailBlock,
  EmailBlocks,
  EmailLibraryAnswers,
  EmailLibraryCatalogResponse,
  EmailLibraryMissingSetting,
  EmailLibraryPreviewRequest,
  EmailLibraryPreviewResponse,
  EmailLibraryProcedure,
  EmailLibraryProfilePutRequest,
  EmailLibraryProfileResponse,
  EmailLibraryQuestion,
  EmailLibrarySequence,
  EmailLibraryStage,
  EmailTemplateCategory,
  FollowupChannel,
  FollowupKind,
  FollowupSource,
  FollowupStatus,
  FooterBlock,
  HYG_CHECKOUT_ACK_MAX,
  HYG_CHECKOUT_MESSAGE_EMPTY,
  HYG_CHECKOUT_MESSAGE_MAX,
  HYG_CHECKOUT_MESSAGE_TOO_LONG,
  HeaderBlock,
  HighlightBlock,
  HygCheckoutMessage,
  HygCheckoutMessagePost,
  HygCheckoutMessagesResponse,
  HygCheckoutQuestionBadge,
  HygCheckoutQuestionBadgesResponse,
  HygCheckoutThreadResponse,
  ImageBlock,
  LIBRARY_SEQUENCE_TRACKS,
  LOWER_PRIMARY,
  LibraryCadenceConfig,
  LibraryCadenceTier,
  LibraryCrownPricing,
  LibraryFinancingConfig,
  LibraryFinancingProvider,
  LibraryFinancingSettings,
  LibraryNurtureConfig,
  LibraryObjection,
  LibraryOpportunitiesConfig,
  LibrarySectionSchemas,
  LibraryStage,
  LibraryTag,
  LibraryTreatmentCategory,
  LostReason,
  MessageBlockCode,
  MessageChannel,
  MessageDirection,
  MessageSkipReason,
  MessageStatus,
  NEXT_TOUCH_REQUIRED,
  NURTURE_AUTOMATIC_SENDING_NOTE,
  NURTURE_AUTO_SEND_OFF_REASONS,
  NURTURE_AUTO_SEND_ON_NOTE,
  NURTURE_AUTO_SEND_WINDOW,
  NURTURE_CAPS,
  NURTURE_DEFAULT_INTENSITY,
  NURTURE_EMAIL_BODY_MAX,
  NURTURE_LIBRARY_PROCEDURE_MAX,
  NURTURE_NEEDS_REVIEW_AFTER_MINUTES,
  NURTURE_PAUSE_PATIENT_REPLIED,
  NURTURE_SENDER_ACTOR,
  NURTURE_SEND_PROBLEM_WORDS,
  NURTURE_SEND_WINDOW,
  NURTURE_SMS_STOP_SUFFIX,
  NURTURE_STOP_CASE_TERMINAL,
  NURTURE_STOP_OPTED_OUT,
  NURTURE_TRACKS,
  NextTouchInput,
  NotesRevisionDetail,
  NurtureApproveAllResponse,
  NurtureAutoSendOffReason,
  NurtureCadence,
  NurtureCampaignEmail,
  NurtureCampaignResponse,
  NurtureCaseResponse,
  NurtureChannelState,
  NurtureConfigResponse,
  NurtureConsentHint,
  NurtureEnrollBody,
  NurtureEnrollmentStatus,
  NurtureIntensity,
  NurtureLibraryVariant,
  NurtureOutboxCampaign,
  NurtureOutboxDraft,
  NurtureOutboxGroup,
  NurtureOutboxResponse,
  NurtureRescheduleBody,
  NurtureReviewBody,
  NurtureSendProblem,
  NurtureStopBody,
  NurtureTrackAvailability,
  NurtureTrackConfig,
  NurtureTrackKey,
  NurtureTrackUnavailableReason,
  NurtureType,
  OPEN_CASE_STATUSES,
  OPPORTUNITIES_WINDOW_DEFAULT_MONTHS,
  OPPORTUNITIES_WINDOW_MAX_MONTHS,
  OPPORTUNITIES_WINDOW_MIN_MONTHS,
  OdTextConsent,
  OfficeId,
  PLAN_ACCEPT_CONSENT_MAX,
  PLAN_ACCEPT_DRAFT_CONSENT,
  PLAN_ACCEPT_DRAFT_MARKER,
  PLAN_ACCEPT_MOVES_FROM,
  PLAN_ACCEPT_NAME_MAX,
  PLAN_ACCEPT_NAME_MIN,
  PLAN_ACCEPT_NOTE_MAX,
  PLAN_ACCEPT_NO_FOLLOWUP,
  PLAN_ACCEPT_RECORD_CSP,
  PLAN_ACCEPT_TIMES,
  PLAN_ACCEPT_TIME_LABELS,
  PLAN_ACTIVITY_KINDS,
  PLAN_ACTIVITY_MAX,
  PLAN_ACTIVITY_WINDOW_HOURS,
  PLAN_ALERT_ACCEPTED_BODY,
  PLAN_ALERT_TITLE,
  PLAN_ALERT_VIEWED_BODY,
  PLAN_CHART_EVENTS,
  PLAN_PAGE_CSS,
  PLAN_PAGE_ESTIMATE_NOTE,
  PLAN_PAGE_EXPIRY_CHOICES,
  PLAN_PAGE_EXPIRY_DAYS_DEFAULT,
  PLAN_PAGE_EXPIRY_DAYS_MAX,
  PLAN_PAGE_EXPIRY_DAYS_MIN,
  PLAN_PAGE_HISTORY_MAX,
  PLAN_PAGE_PRESENTS_FROM,
  PLAN_PAGE_PUBLIC_PATH,
  PLAN_PAGE_REVOKE_REASONS,
  PLAN_PAGE_STATES,
  PLAN_PAGE_VIDEO_NOTE,
  PRIMARY_OFFSET,
  PRINT_BLANK,
  PRINT_FONT_FACES,
  PRINT_FONT_FILES,
  PRINT_FONT_PAIRS,
  PRINT_LAYOUTS,
  PRINT_LOGO_PLACEMENTS,
  PRINT_LOGO_SIZES,
  PRINT_PAGE,
  PRINT_PLACEHOLDERS,
  PRINT_PLACEHOLDER_LABELS,
  PRINT_STYLING_DEFAULTS,
  PRINT_TEMPLATE_TYPES,
  PRINT_TEMPLATE_TYPE_KEYS,
  PatientInterestLevel,
  PerioStatus,
  PlanAcceptTime,
  PlanActivityKind,
  PlanChartEvent,
  PlanPageRevokeReason,
  PlanPageState,
  PreauthEventType,
  PreauthStatus,
  PreauthType,
  PrintEditableValues,
  PrintStyling,
  PrintStylingSaveRequest,
  PrintTemplateFields,
  PrintTemplateSaveResponse,
  PrintTemplateState,
  PrintTemplateTypeSchema,
  PrintTemplatesResponse,
  REFERRAL_ATTACHMENT_HINT,
  REFERRAL_CANCELLABLE_STATUSES,
  REFERRAL_CORRESPONDENCE_STATUSES,
  REFERRAL_DELETE_BLOCKING_EVENT_VERBS,
  REFERRAL_DOCTOR_EDITABLE_STATUSES,
  REFERRAL_EDITABLE_STATUSES,
  REFERRAL_EMAIL_MISSING_COPY,
  REFERRAL_EMAIL_UNAVAILABLE_COPY,
  REFERRAL_EXTERNAL_FILE_TAG,
  REFERRAL_FIELD_EDITABLE_STATUSES,
  REFERRAL_FINDINGS_LABEL,
  REFERRAL_LINK_ACTORS,
  REFERRAL_MARK_LABELS,
  REFERRAL_NO_EMAIL_COPY,
  REFERRAL_PAGE_ACTOR,
  REFERRAL_QUIET_CHIP,
  REFERRAL_QUIET_DAYS,
  REFERRAL_QUIET_IGNORED_VERBS,
  REFERRAL_READY_TO_EMAIL_COPY,
  REFERRAL_READY_TO_SEND_COPY,
  REFERRAL_REQUESTED_ITEMS_AUTO_LINE,
  REFERRAL_SPECIALIST_FILES_HEADING,
  REFERRAL_TEMPLATE_BLANK,
  REFERRAL_TEMPLATE_BODY_MAX,
  REFERRAL_TEMPLATE_KINDS,
  REFERRAL_TEMPLATE_KIND_LABELS,
  REFERRAL_TEMPLATE_PLACEHOLDERS,
  REFERRAL_TEMPLATE_PLACEHOLDER_LABELS,
  REFERRAL_TEMPLATE_SAMPLE_VALUES,
  Radiograph,
  RecallType,
  RecordOptOutBody,
  ReferralSource,
  ReferralTemplateKind,
  ReferralTemplateSaveRequest,
  ReferralTemplateSaveResponse,
  ReferralTemplateState,
  ReferralTemplatesResponse,
  RenderEmailBody,
  RenderedEmailResult,
  SENDABLE_MESSAGE_STATUSES,
  SHIPPED_CONSULT_BLOCKS,
  SHIPPED_CONSULT_TEMPLATES,
  SIGNATURE_SOURCE_TEXT,
  SignatureBlock,
  TC_CHECKOUT_OUTCOME_LABELS,
  TC_CHECKOUT_PA_DETAILS_MAX,
  TC_CHECKOUT_PIPELINE_STATUSES,
  TC_CHECKOUT_PRIORITY_LABELS,
  TC_CHECKOUT_PRIORITY_ORDER,
  TC_CHECKOUT_RECORDS_MAX,
  TC_CHECKOUT_RECORD_STATUS_LABELS,
  TC_CHECKOUT_ROUTE_DESTINATIONS,
  TC_CHECKOUT_ROUTE_LABELS,
  TC_CHECKOUT_STATUS_LABELS,
  TC_CHECKOUT_WAITING,
  TC_CHECKOUT_WORKUP_SECTIONS,
  TC_CHECKOUT_WORKUP_SECTION_LABELS,
  TC_CONSULT_ERROR,
  TC_CONSULT_ERROR_CODES,
  TC_EMAIL_IDENTITY_ADDRESS,
  TC_EMAIL_IDENTITY_ADDRESS_LABEL,
  TC_EMAIL_IDENTITY_FIELD_LABELS,
  TC_INTAKE_KIND_LABELS,
  TC_NOTIFICATION_EVENT_LABELS,
  TC_NOTIFICATION_LEVEL_LABELS,
  TC_PLAN_ACCEPT_ERROR_CODES,
  TC_PLAN_PAGE_ERROR,
  TC_PLAN_PAGE_ERROR_CODES,
  TC_PROVIDER_NAME_MAX,
  TC_PROVIDER_SUFFIX_MAX,
  TC_REFERRAL_ALL_EVENT_VERBS,
  TC_REFERRAL_ATTACHMENT_MAX_BYTES,
  TC_REFERRAL_ATTACHMENT_MAX_FILES,
  TC_REFERRAL_ATTACHMENT_SOURCES,
  TC_REFERRAL_ATTACHMENT_TYPES,
  TC_REFERRAL_CHART_MILESTONES,
  TC_REFERRAL_CHART_MILESTONE_LABELS,
  TC_REFERRAL_CHART_NOTE_EVENT_VERBS,
  TC_REFERRAL_CHART_NOTE_MAX,
  TC_REFERRAL_CHIP_LABELS,
  TC_REFERRAL_CORRESPONDENCE_CHANNELS,
  TC_REFERRAL_CORRESPONDENCE_CHANNEL_LABELS,
  TC_REFERRAL_CORRESPONDENCE_DIRECTIONS,
  TC_REFERRAL_CORRESPONDENCE_EVENT_VERBS,
  TC_REFERRAL_CORRESPONDENCE_NOTE_MAX,
  TC_REFERRAL_CORRESPONDENCE_PARTIES,
  TC_REFERRAL_CORRESPONDENCE_RECORDED_CHANNELS,
  TC_REFERRAL_DIRECTORY_FORM_MAX_BYTES,
  TC_REFERRAL_DIRECTORY_FORM_TYPES,
  TC_REFERRAL_DOCTOR_NOTE_MAX,
  TC_REFERRAL_EVENT_VERBS,
  TC_REFERRAL_FINDINGS_FILE_TYPES,
  TC_REFERRAL_FINDINGS_MAX_BYTES,
  TC_REFERRAL_FINDINGS_MAX_FILES,
  TC_REFERRAL_FINDINGS_NOTE_MAX,
  TC_REFERRAL_FINDINGS_STATUSES,
  TC_REFERRAL_HUB_GROUPS,
  TC_REFERRAL_LINK_EVENT_VERBS,
  TC_REFERRAL_MARK_SENT_NOTE_MAX,
  TC_REFERRAL_PAGE_EVENT_VERBS,
  TC_REFERRAL_PATIENT_REASON_MAX,
  TC_REFERRAL_R5B_EVENT_VERBS,
  TC_REFERRAL_R5_EVENT_VERBS,
  TC_REFERRAL_R610_EVENT_VERBS,
  TC_REFERRAL_R69_EVENT_VERBS,
  TC_REFERRAL_REQUESTED_ITEMS,
  TC_REFERRAL_REQUESTED_ITEM_LABELS,
  TC_REFERRAL_SECURE_PAGE_CHANNEL,
  TC_REFERRAL_SEND_EVENT_VERBS,
  TC_REFERRAL_SENT_METHODS,
  TC_REFERRAL_SENT_METHOD_LABELS,
  TC_REFERRAL_SIGNOFF_MODES,
  TC_REFERRAL_SOURCE_KINDS_R2,
  TC_REFERRAL_STATUS_LABELS,
  TC_REFERRAL_URGENCY_LABELS,
  TC_REFERRAL_VERBAL_VERBS,
  TERMINAL_CASE_STATUSES,
  TcCase,
  TcCaseEvent,
  TcCaseEventDetail,
  TcCaseItem,
  TcCasePhase,
  TcCheckoutAppointmentAnchor,
  TcCheckoutAppointmentLinkRequest,
  TcCheckoutAppointmentsResponse,
  TcCheckoutCaseTreatment,
  TcCheckoutDismissRequest,
  TcCheckoutHandoff,
  TcCheckoutHygieneMarker,
  TcCheckoutItemPriority,
  TcCheckoutManualAddRequest,
  TcCheckoutNextVisit,
  TcCheckoutOutcome,
  TcCheckoutOutcomeRequest,
  TcCheckoutPanelItem,
  TcCheckoutPipelineStatus,
  TcCheckoutPrintDefaults,
  TcCheckoutPrintRequest,
  TcCheckoutPriority,
  TcCheckoutProcedure,
  TcCheckoutQuestion,
  TcCheckoutQuestionPost,
  TcCheckoutQuestionRole,
  TcCheckoutQuestionThread,
  TcCheckoutQuestionThreadResponse,
  TcCheckoutRecord,
  TcCheckoutRecordStatus,
  TcCheckoutReopened,
  TcCheckoutRouteRequest,
  TcCheckoutRouteResponse,
  TcCheckoutScheduleCheck,
  TcCheckoutScheduleCheckStatus,
  TcCheckoutSnapshot,
  TcCheckoutSource,
  TcCheckoutStatus,
  TcCheckoutSubmit,
  TcCheckoutSubmitResponse,
  TcCheckoutSummary,
  TcCheckoutUpcomingAppointment,
  TcCheckoutWorkup,
  TcCheckoutWorkupMark,
  TcCheckoutWorkupRequest,
  TcCollectAtCheckout,
  TcCommunication,
  TcConsult,
  TcConsultBlock,
  TcConsultContentLibrary,
  TcConsultDocument,
  TcConsultFinancingChoice,
  TcConsultFinding,
  TcConsultSaveRequest,
  TcContactConsent,
  TcEmailIdentityField,
  TcEmailIdentityFieldState,
  TcEmailIdentityRequest,
  TcEmailIdentityResponse,
  TcEmailIdentitySource,
  TcEmailIdentityStoredField,
  TcEmailTemplate,
  TcFollowup,
  TcGalleryCase,
  TcHygieneIntake,
  TcHygieneMessageCountMap,
  TcHygieneMessageCounts,
  TcHygieneMessagesAckRequest,
  TcHygieneMessagesAckResponse,
  TcHygieneMessagesResponse,
  TcIntakeKind,
  TcIntakeSourceKey,
  TcLegacyUserMapEntry,
  TcMessage,
  TcNotificationEvent,
  TcNotificationLevel,
  TcNotificationMineRequest,
  TcNotificationOfficeRequest,
  TcNotificationPrefRow,
  TcNotificationPrefsResponse,
  TcNotificationSource,
  TcNurtureEnrollment,
  TcObjection,
  TcPlanAcceptConsentApproveRequest,
  TcPlanAcceptConsentSaveRequest,
  TcPlanAcceptConsentState,
  TcPlanAcceptForm,
  TcPlanActivity,
  TcPlanChartItem,
  TcPlanPageAcceptanceSummary,
  TcPlanPageContent,
  TcPlanPagePreviewRequest,
  TcPlanPageSendRequest,
  TcPlanPageStatus,
  TcPlanPageSummary,
  TcPlanPageVersion,
  TcPreauthCase,
  TcPreauthStartCaseRequest,
  TcProviderEntry,
  TcProviderImportRequest,
  TcProviderImportResponse,
  TcProviderInput,
  TcProviderListResponse,
  TcReferral,
  TcReferralAttachment,
  TcReferralAttachmentSource,
  TcReferralChartMilestone,
  TcReferralChartNoteAvailability,
  TcReferralChartNoteRecord,
  TcReferralChartNoteRequest,
  TcReferralCorrespondenceChannel,
  TcReferralCorrespondenceDirection,
  TcReferralCorrespondenceKind,
  TcReferralCorrespondenceParty,
  TcReferralCorrespondenceRequest,
  TcReferralCorrespondenceStaffChannel,
  TcReferralCreateRequest,
  TcReferralDeclineRequest,
  TcReferralDeleteResponse,
  TcReferralDirectoryEntry,
  TcReferralDirectoryForm,
  TcReferralDirectoryFormResponse,
  TcReferralDirectoryFormType,
  TcReferralDirectoryInput,
  TcReferralDoctorEdit,
  TcReferralEmailMissing,
  TcReferralEmailUnavailable,
  TcReferralEvent,
  TcReferralEventVerb,
  TcReferralFieldsEdit,
  TcReferralFindingsReceived,
  TcReferralHubQuery,
  TcReferralInput,
  TcReferralLastCorrespondence,
  TcReferralMarkRequest,
  TcReferralMarkSentRequest,
  TcReferralMoveRequest,
  TcReferralPatientEmailOutcome,
  TcReferralPatientEmailRecord,
  TcReferralPolicy,
  TcReferralReceived,
  TcReferralReopenRequest,
  TcReferralRequestedItem,
  TcReferralRequestedItems,
  TcReferralReturnRequest,
  TcReferralSendOutcome,
  TcReferralSendRequest,
  TcReferralSendVerb,
  TcReferralSentMethod,
  TcReferralSettingsRequest,
  TcReferralSettingsResponse,
  TcReferralSignoffMode,
  TcReferralSignoffModePolicy,
  TcReferralSignoffSummary,
  TcReferralSourceKind,
  TcReferralStatus,
  TcReferralTeeth,
  TcReferralUrgency,
  TcReferralVerb,
  TcReferralVerbalApproveRequest,
  TcReferralVerbalDeclineRequest,
  TcReferralVerbalReturnRequest,
  TcReferralViewed,
  TcReferralWaitingResponse,
  TcReferralsStatus,
  TcSmileSimulation,
  TextBlock,
  UPPER_PRIMARY,
  Urgency,
  Uuid,
  VoiceHandoffDetail,
  ZodError,
  addBusinessDays,
  allPresetViolations,
  amortizeMonthlyCents,
  appointmentWhenLabel,
  assertPresetsWithinCaps,
  attachmentProblem,
  buildPlanPageContent,
  caseFromRows,
  casePatientPortionCents,
  caseToRows,
  cashDiscountCents,
  checkoutCollectKey,
  checkoutHasHygieneData,
  checkoutItemKey,
  checkoutPhaseName,
  checkoutPhaseNames,
  checkoutPresentKey,
  checkoutPriorityOf,
  checkoutWorkupProgress,
  checkoutWorkupProgressLabel,
  communicationToRow,
  composePrintDocument,
  consultBlockContentHash,
  consultBlockDisplayTitle,
  consultBlockFits,
  consultBlockTitle,
  consultBlocksNeedingApproval,
  consultEditableFromStored,
  contrastOnWhite,
  defaultConsultDocument,
  defaultNextTouchDate,
  defaultPrintTemplate,
  effectiveConsultLibrary,
  effectivePrintStyling,
  emailBodyText,
  emptyCheckoutSnapshot,
  emptyCheckoutWorkup,
  escapeHtml,
  fillBlockTokens,
  fillMergeTokens,
  fillNurtureCopy,
  fillPlaceholders,
  fillReferralTemplate,
  financingOptionsCents,
  galleryToRow,
  holdingLast,
  htmlToPlainText,
  hygieneMessagePill,
  hygieneMessagePillLabel,
  intensityFor,
  isConsultSectionBuilt,
  isContactAttemptDetail,
  isDefaultStyling,
  isHttpsLink,
  isLibrarySequenceTrack,
  isNotesRevisionDetail,
  isOneSentence,
  isOpenCaseStatus,
  isPrimaryTooth,
  isPrintTemplateType,
  isReferralTemplateKind,
  isVoiceHandoffDetail,
  itemPatientText,
  keepAskedFor,
  layoutPrintDocument,
  libraryTemplateId,
  nextTouchByCase,
  nextTouchState,
  nurtureEmailTextProblem,
  nurtureSchedule,
  nurtureTemplateId,
  nurtureTokensIn,
  nurtureTouch,
  nurtureTrack,
  odToothText,
  openQuestionCount,
  orderConsultBlockKeys,
  orderRequestedItems,
  ownerInitials,
  paragraphsOf,
  parseLibraryTemplateId,
  pickNextTouch,
  pickPresentationOptions,
  plainTextProblem,
  planAcceptConsentHash,
  planAcceptConsentIsDraft,
  planAcceptConsentProblem,
  planAcceptDeviceLabel,
  planAcceptRefusalSlug,
  planAcceptTimesInOrder,
  planAcceptTimesText,
  planChartNoteText,
  planPageContentHash,
  planPageDate,
  planPageEscape,
  planPageExpiresAt,
  planPageMoney,
  planPageMonthly,
  planPageRecipientEdited,
  planPageRefusalSlug,
  planPageShell,
  planPageStateOf,
  preauthToRow,
  presetViolations,
  primaryToNumber,
  printDateLabel,
  printNameParts,
  printTimeLabel,
  printableAscii,
  providerDisplayName,
  readBlock,
  readBlocks,
  referralCanLogCorrespondence,
  referralCanReceiveFindings,
  referralChartMilestones,
  referralChartNoteDraft,
  referralChartNoteOdSafe,
  referralChipFor,
  referralChipTop,
  referralCorrespondenceLabel,
  referralDateLabel,
  referralDeleteBlocker,
  referralEditSummary,
  referralFindings,
  referralFindingsBadge,
  referralHubGroup,
  referralIsFindingsEvent,
  referralLastContactLine,
  referralLastCorrespondence,
  referralLastReturn,
  referralLastSendProblem,
  referralMarkSentNote,
  referralNextStatus,
  referralQuiet,
  referralResponseBadges,
  referralResponses,
  referralReturnedLine,
  referralSendBlocker,
  referralStatusAge,
  referralViewed,
  referralViewedBadge,
  referralViewedDate,
  relativeLuminance,
  renderEmail,
  renderPlanAcceptRecordDocument,
  renderPlanAcceptSection,
  renderPlanPageDocument,
  resolveNotificationLevel,
  safeUrl,
  samplePrintValues,
  scheduleCapViolations,
  sha256Hex,
  shippedConsultBlock,
  signoffModeRequiresSignoff,
  simulationToRow,
  specialistAttachments,
  staffAttachments,
  teethText,
  templateBody,
  templateFill,
  templateToRow,
  textWidth,
  toothLabel,
  toothText,
  uncheckedAskedFor,
  uncheckedConfirmText,
  unpricedCheckoutPhases,
  userMapEntryToRow,
  validateEmailLibraryAnswers,
  validatePrintStyling,
  validatePrintTemplate,
  validateReferralTemplate,
  verbalDoctorLabel,
  videoUrlProblem,
  wrapToChars,
  wrapToWidth,
  z
});
