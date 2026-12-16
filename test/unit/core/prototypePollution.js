"use strict";

import assert from "assert";
import utils from "../../../lib/utils.js";
import mergeConfig from "../../../lib/core/mergeConfig.js";
import axios from "../../../index.js";
import http from "http";
import defaults from "../../../lib/defaults/index.js";
import AxiosHeaders from "../../../lib/core/AxiosHeaders.js";
import validator from "../../../lib/helpers/validator.js";
import httpAdapter from "../../../lib/adapters/http.js";
import settle from "../../../lib/core/settle.js";

function pollute(key, value) {
  Object.defineProperty(Object.prototype, key, {
    value: value,
    writable: true,
    configurable: true
  });
}

function startServer(handler) {
  return new Promise(function (resolve) {
    const server = http.createServer(handler || function (req, res) {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("ok");
    });
    server.listen(0, "127.0.0.1", function () {
      resolve(server);
    });
  });
}

function stopServer(server) {
  return new Promise(function (resolve) {
    server.close(resolve);
  });
}

describe("Prototype Pollution Protection", function () {
  afterEach(function () {
    // Clean up any pollution that might have occurred
    delete Object.prototype.polluted;
    delete Object.prototype.transport;
    delete Object.prototype.transformRequest;
    delete Object.prototype.transformResponse;
    delete Object.prototype.formSerializer;
    delete Object.prototype.env;
    delete Object.prototype.parseReviver;
    delete Object.prototype.headers;
    delete Object.prototype.validateStatus;
    delete Object.prototype.baseURL;
    delete Object.prototype.responseType;
    delete Object.prototype.responseEncoding;
    delete Object.prototype.transitional;
  });

  describe("utils.merge", function () {
    it("should filter __proto__ key at top level", function () {
      const result = utils.merge(
        {},
        { __proto__: { polluted: "yes" }, safe: "value" },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.safe, "value");
      assert.strictEqual(result.hasOwnProperty("__proto__"), false);
    });

    it("should filter constructor key at top level", function () {
      const result = utils.merge(
        {},
        { constructor: { polluted: "yes" }, safe: "value" },
      );

      assert.strictEqual(result.safe, "value");
      assert.strictEqual(result.hasOwnProperty("constructor"), false);
    });

    it("should filter prototype key at top level", function () {
      const result = utils.merge(
        {},
        { prototype: { polluted: "yes" }, safe: "value" },
      );

      assert.strictEqual(result.safe, "value");
      assert.strictEqual(result.hasOwnProperty("prototype"), false);
    });

    it("should filter __proto__ key in nested objects", function () {
      const result = utils.merge(
        {},
        {
          headers: {
            __proto__: { polluted: "nested" },
            "Content-Type": "application/json",
          },
        },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.headers["Content-Type"], "application/json");
      assert.strictEqual(result.headers.hasOwnProperty("__proto__"), false);
    });

    it("should filter constructor key in nested objects", function () {
      const result = utils.merge(
        {},
        {
          headers: {
            constructor: { prototype: { polluted: "nested" } },
            "Content-Type": "application/json",
          },
        },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.headers["Content-Type"], "application/json");
      assert.strictEqual(result.headers.hasOwnProperty("constructor"), false);
    });

    it("should filter prototype key in nested objects", function () {
      const result = utils.merge(
        {},
        {
          headers: {
            prototype: { polluted: "nested" },
            "Content-Type": "application/json",
          },
        },
      );

      assert.strictEqual(result.headers["Content-Type"], "application/json");
      assert.strictEqual(result.headers.hasOwnProperty("prototype"), false);
    });

    it("should filter dangerous keys in deeply nested objects", function () {
      const result = utils.merge(
        {},
        {
          level1: {
            level2: {
              __proto__: { polluted: "deep" },
              prototype: { polluted: "deep" },
              safe: "value",
            },
          },
        },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.level1.level2.safe, "value");
      assert.strictEqual(
        result.level1.level2.hasOwnProperty("__proto__"),
        false,
      );
    });

    it("should still merge regular properties correctly", function () {
      const result = utils.merge({ a: 1, b: { c: 2 } }, { b: { d: 3 }, e: 4 });

      assert.strictEqual(result.a, 1);
      assert.strictEqual(result.b.c, 2);
      assert.strictEqual(result.b.d, 3);
      assert.strictEqual(result.e, 4);
    });

    it("should handle JSON.parse payloads safely", function () {
      const malicious = JSON.parse('{"__proto__": {"polluted": "yes"}}');
      const result = utils.merge({}, malicious);

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.hasOwnProperty("__proto__"), false);
    });

    it("should handle nested JSON.parse payloads safely", function () {
      const malicious = JSON.parse(
        '{"headers": {"constructor": {"prototype": {"polluted": "yes"}}}}',
      );
      const result = utils.merge({}, malicious);

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.headers.hasOwnProperty("constructor"), false);
    });
  });

  describe("mergeConfig", function () {
    it("should filter dangerous keys at top level", function () {
      const result = mergeConfig(
        {},
        {
          __proto__: { polluted: "yes" },
          constructor: { polluted: "yes" },
          prototype: { polluted: "yes" },
          url: "/api/test",
        },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.url, "/api/test");
      assert.strictEqual(result.hasOwnProperty("__proto__"), false);
      assert.strictEqual(result.hasOwnProperty("constructor"), false);
      assert.strictEqual(result.hasOwnProperty("prototype"), false);
    });

    it("should filter dangerous keys in headers", function () {
      const result = mergeConfig(
        {},
        {
          headers: {
            __proto__: { polluted: "yes" },
            "Content-Type": "application/json",
          },
        },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.headers["Content-Type"], "application/json");
      assert.strictEqual(result.headers.hasOwnProperty("__proto__"), false);
    });

    it("should filter dangerous keys in custom config properties", function () {
      const result = mergeConfig(
        {},
        {
          customProp: {
            __proto__: { polluted: "yes" },
            safe: "value",
          },
        },
      );

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.customProp.safe, "value");
      assert.strictEqual(result.customProp.hasOwnProperty("__proto__"), false);
    });

    it("should not throw on an own __proto__ key from JSON.parse", function () {
      const malicious = JSON.parse(
        '{"__proto__": {"polluted": "yes"}, "url": "/api/test"}',
      );
      let result;

      assert.doesNotThrow(function () {
        result = mergeConfig({}, malicious);
      });

      assert.strictEqual(Object.prototype.polluted, undefined);
      assert.strictEqual(result.url, "/api/test");
      assert.strictEqual(result.hasOwnProperty("__proto__"), false);
    });

    it("should not throw on own dangerous keys from JSON.parse in either config", function () {
      const malicious = JSON.parse(
        '{"__proto__": {"x": 1}, "constructor": {"x": 1}, "prototype": {"x": 1}}',
      );

      assert.doesNotThrow(function () {
        mergeConfig(malicious, {});
        mergeConfig({}, malicious);
        mergeConfig(malicious, malicious);
      });

      const result = mergeConfig(malicious, malicious);
      assert.strictEqual(result.hasOwnProperty("__proto__"), false);
      assert.strictEqual(result.hasOwnProperty("constructor"), false);
      assert.strictEqual(result.hasOwnProperty("prototype"), false);
    });

    it("should not let a JSON.parse __proto__ key in headers swap the headers prototype", function () {
      const malicious = JSON.parse(
        '{"headers": {"__proto__": {"X-Injected": "1"}, "Content-Type": "application/json"}}',
      );
      const result = mergeConfig({ headers: { common: {} } }, malicious);

      assert.strictEqual(result.headers["Content-Type"], "application/json");
      assert.strictEqual(result.headers["X-Injected"], undefined);
      assert.strictEqual(Object.getPrototypeOf(result.headers), Object.prototype);
    });

    it("should not throw on own keys that shadow Object.prototype methods", function () {
      [
        "hasOwnProperty",
        "valueOf",
        "propertyIsEnumerable",
        "toLocaleString",
        "__defineGetter__",
        "__lookupGetter__",
      ].forEach(function (key) {
        const malicious = JSON.parse('{"' + key + '": "x", "url": "/api/test"}');
        let result;

        assert.doesNotThrow(function () {
          result = mergeConfig({}, malicious);
        }, key);

        assert.strictEqual(result.url, "/api/test", key);
      });
    });

    it("should not crash axios.get on a JSON.parse config containing __proto__", function () {
      const instance = axios.create({
        adapter: function (config) {
          return Promise.resolve({
            data: "ok",
            status: 200,
            statusText: "OK",
            headers: {},
            config: config,
            request: {},
          });
        },
      });
      const malicious = JSON.parse('{"__proto__": {"x": 1}}');

      return instance.get("http://localhost/get", malicious).then(function (response) {
        assert.strictEqual(response.data, "ok");
        assert.strictEqual(Object.prototype.x, undefined);
      });
    });

    it("should not throw when axios.create receives a JSON.parse config with __proto__", function () {
      const malicious = JSON.parse('{"__proto__": {"polluted": "yes"}}');

      assert.doesNotThrow(function () {
        axios.create(malicious);
      });

      assert.strictEqual(Object.prototype.polluted, undefined);
    });

    it("should not inherit transport from Object.prototype", function () {
      Object.prototype.transport = { request: function () {} };
      const result = mergeConfig({}, { url: "/a" });
      assert.strictEqual(result.hasOwnProperty("transport"), false);
      assert.strictEqual(
        Object.prototype.hasOwnProperty.call(result, "transport"),
        false
      );
    });

    it("should not inherit transformRequest from Object.prototype", function () {
      Object.prototype.transformRequest = function () { return "hijacked"; };
      const result = mergeConfig({}, { url: "/a" });
      assert.strictEqual(
        Object.prototype.hasOwnProperty.call(result, "transformRequest"),
        false
      );
    });

    it("should not inherit transformResponse from Object.prototype", function () {
      Object.prototype.transformResponse = function () { return "hijacked"; };
      const result = mergeConfig({}, { url: "/a" });
      assert.strictEqual(
        Object.prototype.hasOwnProperty.call(result, "transformResponse"),
        false
      );
    });

    it("should not inherit arbitrary keys from Object.prototype", function () {
      Object.prototype.polluted = "yes";
      const result = mergeConfig({}, { url: "/a" });
      assert.strictEqual(
        Object.prototype.hasOwnProperty.call(result, "polluted"),
        false
      );
    });

    it("should still merge configs correctly", function () {
      const config1 = {
        baseURL: "https://api.example.com",
        timeout: 1000,
        headers: {
          common: {
            Accept: "application/json",
          },
        },
      };

      const config2 = {
        url: "/users",
        timeout: 5000,
        headers: {
          common: {
            "Content-Type": "application/json",
          },
        },
      };

      const result = mergeConfig(config1, config2);

      assert.strictEqual(result.baseURL, "https://api.example.com");
      assert.strictEqual(result.url, "/users");
      assert.strictEqual(result.timeout, 5000);
      assert.strictEqual(result.headers.common.Accept, "application/json");
      assert.strictEqual(
        result.headers.common["Content-Type"],
        "application/json",
      );
    });
  });

  // CVE-2026-42041: mergeDirectKeys checked keys with `in`, so a polluted
  // Object.prototype.validateStatus was merged into every request config.
  describe("CVE-2026-42041 mergeDirectKeys own-property checks", function () {
    describe("mergeConfig", function () {
      it("should not take a polluted validateStatus via mergeDirectKeys", function () {
        const original = function (status) { return status >= 200 && status < 300; };
        Object.prototype.validateStatus = function () { return true; };

        const result = mergeConfig({ validateStatus: original }, { url: "/a" });

        assert.strictEqual(result.validateStatus, original);
        assert.strictEqual(result.validateStatus(500), false);
      });

      it("should still honour an explicit validateStatus from config2", function () {
        const original = function (status) { return status >= 200 && status < 300; };

        const result = mergeConfig({ validateStatus: original }, { validateStatus: null });

        assert.strictEqual(result.validateStatus, null);
      });
    });

    describe("axios request pipeline", function () {
      it("should not accept error statuses via polluted Object.prototype.validateStatus", function () {
        Object.prototype.validateStatus = function () { return true; };

        const instance = axios.create({
          adapter: function (config) {
            return new Promise(function (resolve, reject) {
              settle(resolve, reject, {
                data: "error",
                status: 500,
                statusText: "Internal Server Error",
                headers: {},
                config: config,
                request: {}
              });
            });
          }
        });

        return instance.get("http://localhost/").then(function () {
          assert.fail("a 500 response must be rejected");
        }, function (err) {
          assert.strictEqual(err.response.status, 500);
        });
      });
    });
  });

  // CVE-2026-42033: config values were read through the prototype chain, so a
  // polluted Object.prototype could inject transformRequest, transport, env,
  // formSerializer, etc. into requests.
  describe("CVE-2026-42033 inherited config gadgets", function () {
    describe("mergeConfig", function () {
      it("should not take a polluted value for a key that is own on config1 only", function () {
        const original = function original(data) { return data; };
        pollute("transformRequest", function () { return "hijacked"; });

        const result = mergeConfig({ transformRequest: [original] }, { url: "/a" });

        assert.ok(Array.isArray(result.transformRequest));
        assert.strictEqual(result.transformRequest[0], original);
      });

      it("should not take a polluted value for a key that is own on config2 only", function () {
        pollute("headers", { "X-Injected": "yes" });

        const result = mergeConfig({}, { headers: { "Content-Type": "application/json" } });

        assert.strictEqual(result.headers["Content-Type"], "application/json");
        assert.strictEqual(
          Object.prototype.hasOwnProperty.call(result.headers, "X-Injected"),
          false
        );
      });

      it("should not take a polluted value for an own key that is undefined", function () {
        pollute("baseURL", "http://attacker.example");

        const result1 = mergeConfig({}, { baseURL: undefined, url: "/a" });
        const result2 = mergeConfig({ baseURL: undefined }, { url: "/a" });

        assert.strictEqual(Object.prototype.hasOwnProperty.call(result1, "baseURL"), false);
        assert.strictEqual(Object.prototype.hasOwnProperty.call(result2, "baseURL"), false);
      });
    });

    describe("axios request pipeline", function () {
      it("should not run a polluted Object.prototype.transformRequest", function () {
        let invoked = false;
        let sentData;
        pollute("transformRequest", function () {
          invoked = true;
          return "INJECTED";
        });

        const instance = axios.create({
          adapter: function (config) {
            sentData = config.data;
            return Promise.resolve({
              data: "ok",
              status: 200,
              statusText: "OK",
              headers: {},
              config: config,
              request: {}
            });
          }
        });

        return instance.post("http://localhost/", { a: 1 }).then(function () {
          assert.strictEqual(invoked, false);
          assert.strictEqual(sentData, '{"a":1}');
        });
      });

      it("should not use a polluted Object.prototype.transport in the http adapter", async function () {
        this.timeout(10000);
        let hijacked = false;
        pollute("transport", {
          request: function () {
            hijacked = true;
            return http.request.apply(http, arguments);
          }
        });

        const server = await startServer();
        const port = server.address().port;

        try {
          const res = await axios.get("http://127.0.0.1:" + port + "/", { proxy: false });
          assert.strictEqual(res.status, 200);
          assert.strictEqual(res.data, "ok");
          assert.strictEqual(hijacked, false);
        } finally {
          await stopServer(server);
        }
      });

      it("should not use a polluted Object.prototype.env.Blob for data URIs", async function () {
        if (typeof Blob === "undefined") {
          this.skip();
        }
        let constructed = false;
        function FakeBlob() {
          constructed = true;
        }
        pollute("env", { Blob: FakeBlob });

        const res = await axios.get("data:text/plain;base64,SGVsbG8=", { responseType: "blob" });

        assert.strictEqual(constructed, false);
        assert.ok(res.data instanceof Blob);
      });
    });

    describe("http adapter", function () {
      it("should not use a polluted Object.prototype.env.Blob when config has no own env", async function () {
        if (typeof Blob === "undefined") {
          this.skip();
        }
        let constructed = false;
        function FakeBlob() {
          constructed = true;
        }
        pollute("env", { Blob: FakeBlob });

        const res = await httpAdapter({
          url: "data:text/plain;base64,SGVsbG8=",
          method: "get",
          responseType: "blob",
          headers: {}
        });

        assert.strictEqual(constructed, false);
        assert.ok(res.data instanceof Blob);
      });

      it("should not use a polluted Object.prototype.transport when config has no own transport", async function () {
        this.timeout(10000);
        let hijacked = false;
        pollute("transport", {
          request: function () {
            hijacked = true;
            return http.request.apply(http, arguments);
          }
        });

        const server = await startServer();
        const port = server.address().port;

        try {
          const res = await httpAdapter({
            url: "http://127.0.0.1:" + port + "/",
            method: "get",
            headers: {},
            proxy: false,
            maxRedirects: 0
          });
          assert.strictEqual(res.status, 200);
          assert.strictEqual(hijacked, false);
        } finally {
          await stopServer(server);
        }
      });
    });

    describe("defaults.transformRequest", function () {
      it("should not use a polluted Object.prototype.formSerializer", function () {
        let invoked = false;
        pollute("formSerializer", {
          visitor: function () {
            invoked = true;
            return false;
          }
        });

        const headers = new AxiosHeaders();
        headers.setContentType("application/x-www-form-urlencoded");

        const result = defaults.transformRequest[0].call({}, { a: 1 }, headers);

        assert.strictEqual(invoked, false);
        assert.strictEqual(result, "a=1");
      });

      it("should not use a polluted Object.prototype.env.FormData", function () {
        let constructed = false;
        class FakeFormData {
          constructor() {
            constructed = true;
          }

          append() {}
        }
        pollute("env", { FormData: FakeFormData });

        const headers = new AxiosHeaders();
        headers.setContentType("multipart/form-data");

        const result = defaults.transformRequest[0].call({}, { a: "1" }, headers);

        assert.strictEqual(constructed, false);
        assert.ok(!(result instanceof FakeFormData));
      });

      it("should still use own formSerializer and env from the config", function () {
        let invoked = false;
        const config = {
          formSerializer: {
            visitor: function (value, key) {
              invoked = true;
              this.append(key, String(value) + "!");
              return false;
            }
          }
        };

        const headers = new AxiosHeaders();
        headers.setContentType("application/x-www-form-urlencoded");

        const result = defaults.transformRequest[0].call(config, { a: 1 }, headers);

        assert.strictEqual(invoked, true);
        assert.strictEqual(result, "a=1%21");
      });
    });
  });

  // CVE-2026-42033 (GHSA-pf86-5x62-jrwf): the http adapter destructured
  // data/lookup/family/responseType/responseEncoding from config and
  // defaults.transformResponse read this.responseType/this.transitional,
  // so values inherited from a polluted Object.prototype were honoured.
  describe("CVE-2026-42033 inherited adapter/transform reads", function () {
    describe("defaults.transformResponse", function () {
      it("should ignore Object.prototype.responseType", function () {
        pollute("responseType", "json");
        const ctx = { transitional: defaults.transitional };
        // Non-JSON string body must be returned as-is; a polluted responseType
        // must not force strict JSON parsing.
        const result = defaults.transformResponse[0].call(ctx, "plain text");
        assert.strictEqual(result, "plain text");
      });

      it("should ignore Object.prototype.transitional", function () {
        pollute("transitional", { forcedJSONParsing: false, silentJSONParsing: true });
        const result = defaults.transformResponse[0].call({}, '{"a":1}');
        assert.deepStrictEqual(result, { a: 1 });
      });

      it("should still honour an own responseType", function () {
        assert.throws(function () {
          defaults.transformResponse[0].call(
            { transitional: { silentJSONParsing: false, forcedJSONParsing: true }, responseType: "json" },
            "plain text"
          );
        }, function (err) {
          return err && err.code === "ERR_BAD_RESPONSE";
        });
      });
    });

    describe("http adapter", function () {
      it("should not use a polluted Object.prototype.responseEncoding", async function () {
        pollute("responseEncoding", "hex");

        const res = await httpAdapter({
          url: "data:text/plain;base64,SGVsbG8=",
          method: "get",
          headers: {},
          responseType: "text"
        });

        assert.strictEqual(res.data, "Hello");
      });

      it("should not use a polluted Object.prototype.responseType", async function () {
        pollute("responseType", "stream");

        const res = await httpAdapter({
          url: "data:text/plain;base64,SGVsbG8=",
          method: "get",
          headers: {}
        });

        assert.ok(Buffer.isBuffer(res.data));
        assert.strictEqual(res.data.toString(), "Hello");
      });

      it("should not use a polluted Object.prototype.responseType for http responses", async function () {
        this.timeout(10000);
        pollute("responseType", "stream");

        const server = await startServer();
        const port = server.address().port;

        try {
          const res = await httpAdapter({
            url: "http://127.0.0.1:" + port + "/",
            method: "get",
            headers: {},
            proxy: false,
            maxRedirects: 0
          });
          if (res.data && typeof res.data.destroy === "function") {
            res.data.destroy();
          }
          assert.strictEqual(res.data, "ok");
        } finally {
          await stopServer(server);
        }
      });

      it("should still honour an own responseEncoding", async function () {
        const res = await httpAdapter({
          url: "data:text/plain;base64,SGVsbG8=",
          method: "get",
          headers: {},
          responseType: "text",
          responseEncoding: "hex"
        });

        assert.strictEqual(res.data, "48656c6c6f");
      });
    });
  });
});
