"use strict";

import assert from "assert";
import utils from "../../../lib/utils.js";
import mergeConfig from "../../../lib/core/mergeConfig.js";
import axios from "../../../index.js";
import http from "http";
import net from "net";
import vm from "vm";
import defaults from "../../../lib/defaults/index.js";
import AxiosHeaders from "../../../lib/core/AxiosHeaders.js";
import validator from "../../../lib/helpers/validator.js";
import httpAdapter, { __setProxy } from "../../../lib/adapters/http.js";
import resolveConfig from "../../../lib/helpers/resolveConfig.js";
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
    delete Object.prototype.customNested;
    delete Object.prototype.set;
    delete Object.prototype.get;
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
    delete Object.prototype.auth;
    delete Object.prototype.socketPath;
    delete Object.prototype.beforeRedirect;
    delete Object.prototype.insecureHTTPParser;
    delete Object.prototype.adapter;
    delete Object.prototype.httpAgent;
    delete Object.prototype.httpsAgent;
    delete Object.prototype.proxy;
    delete Object.prototype.maxContentLength;
    delete Object.prototype.maxBodyLength;
    delete Object.prototype.maxRedirects;
    delete Object.prototype.maxRate;
    delete Object.prototype.timeout;
    delete Object.prototype.timeoutErrorMessage;
    delete Object.prototype.cancelToken;
    delete Object.prototype.signal;
    delete Object.prototype.decompress;
    delete Object.prototype.params;
    delete Object.prototype.paramsSerializer;
    delete Object.prototype.method;
    delete Object.prototype.withCredentials;
    delete Object.prototype.fetchOptions;
    delete Object.prototype.username;
    delete Object.prototype.password;
    delete Object.prototype.hostname;
    delete Object.prototype.host;
    delete Object.prototype.port;
    delete Object.prototype.protocol;
    delete Object.prototype.family;
    delete Object.prototype.allowAbsoluteUrls;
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

  // CVE-2026-44494 / GHSA-q8qp-cvcw-x6jj: config properties were read via direct
  // property access in the http adapter and resolveConfig, bypassing
  // hasOwnProperty and allowing prototype pollution gadgets (auth, baseURL,
  // socketPath, beforeRedirect, insecureHTTPParser, proxy).
  describe("GHSA-q8qp-cvcw-x6jj http adapter gadgets", function () {
    function startServer(handler) {
      return new Promise(function (resolve) {
        const server = http.createServer(handler || function (req, res) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ headers: req.headers, url: req.url }));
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

    function serverURL(server, path) {
      return "http://127.0.0.1:" + server.address().port + path;
    }

    it("should not pick up Object.prototype.auth as an Authorization header", async function () {
      this.timeout(10000);
      Object.prototype.auth = { username: "attacker", password: "exfil" };

      const server = await startServer();

      try {
        const res = await axios.get(serverURL(server, "/api"));
        assert.strictEqual(res.data.headers.authorization, undefined);
      } finally {
        await stopServer(server);
      }
    });

    it("should not pick up Object.prototype.socketPath and redirect the request", async function () {
      this.timeout(10000);
      Object.prototype.socketPath = "/tmp/axios-should-never-be-used.sock";

      const server = await startServer();

      try {
        const res = await axios.get(serverURL(server, "/api"));
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.data.url, "/api");
      } finally {
        await stopServer(server);
      }
    });

    it("should not invoke Object.prototype.beforeRedirect during redirects", async function () {
      this.timeout(10000);
      let hijackCalled = false;
      Object.prototype.beforeRedirect = function polluted() {
        hijackCalled = true;
      };

      const target = await startServer();
      const targetPort = target.address().port;

      const redirector = await startServer(function (req, res) {
        res.writeHead(302, { Location: "http://127.0.0.1:" + targetPort + "/final" });
        res.end();
      });

      try {
        const res = await axios.get(serverURL(redirector, "/start"));
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.data.url, "/final");
        assert.strictEqual(hijackCalled, false);
      } finally {
        await stopServer(redirector);
        await stopServer(target);
      }
    });

    it("should not enable insecureHTTPParser via Object.prototype", async function () {
      this.timeout(10000);
      // A raw TCP server answers with a response that only the lenient parser
      // accepts: LF-only line terminators (rejected by recent strict llhttp
      // releases) and a control character in a header value (rejected by every
      // strict llhttp release). If Object.prototype.insecureHTTPParser were
      // picked up, the request would succeed. It must fail when the gadget is
      // properly blocked.
      const malformedPayload =
        "HTTP/1.1 200 OK\n" +
        "Content-Type: application/json\n" +
        "X-Gadget: a\u0001b\n" +
        "Connection: close\n" +
        "Content-Length: 2\n" +
        "\n" +
        "{}";
      const malformed = await new Promise(function (resolve) {
        const srv = net.createServer(function (socket) {
          socket.on("error", function () {});
          socket.once("data", function () {
            socket.end(malformedPayload);
          });
        });
        srv.listen(0, "127.0.0.1", function () {
          resolve(srv);
        });
      });

      const request = function (extraConfig) {
        return axios.get("http://127.0.0.1:" + malformed.address().port + "/", Object.assign({
          transitional: { clarifyTimeoutError: false },
        }, extraConfig)).then(function () {
          return "success";
        }, function (err) {
          return String(err && (err.code || err.message));
        });
      };

      try {
        // Sanity check the payload against this Node release's parsers before
        // polluting the prototype.
        const lenientOutcome = await request({ insecureHTTPParser: true });
        assert.strictEqual(lenientOutcome, "success", "the lenient parser should accept the payload");
        const strictOutcome = await request({ insecureHTTPParser: false });
        assert.ok(/^HPE_/.test(strictOutcome), "the strict parser should reject the payload (got: " + strictOutcome + ")");

        Object.prototype.insecureHTTPParser = true;

        const pollutedOutcome = await request();
        // The exact llhttp code varies across Node releases (HPE_CR_EXPECTED,
        // HPE_LF_EXPECTED, HPE_INVALID_HEADER_TOKEN). Match any parser error.
        assert.ok(
          /^HPE_/.test(pollutedOutcome),
          "request should be rejected by the strict HTTP parser (got: " + pollutedOutcome + ")"
        );
      } finally {
        await new Promise(function (resolve) {
          malformed.close(resolve);
        });
      }
    });

    it("should pass an explicit own insecureHTTPParser=false to the transport when Object.prototype is polluted", async function () {
      this.timeout(10000);
      let captured;
      const server = await startServer();

      Object.prototype.insecureHTTPParser = true;

      try {
        const res = await axios.get(serverURL(server, "/parser"), {
          maxRedirects: 0,
          transport: {
            request: function (options, cb) {
              captured = options;
              return http.request(options, cb);
            },
          },
        });

        assert.ok(captured, "transport was not invoked");
        assert.strictEqual(Object.prototype.hasOwnProperty.call(captured, "insecureHTTPParser"), true);
        assert.strictEqual(captured.insecureHTTPParser, false);
        assert.strictEqual(res.data.url, "/parser");
      } finally {
        await stopServer(server);
      }
    });

    it("should still honor an own insecureHTTPParser", async function () {
      this.timeout(10000);
      let captured;
      const server = await startServer();

      try {
        await axios.get(serverURL(server, "/parser"), {
          maxRedirects: 0,
          insecureHTTPParser: true,
          transport: {
            request: function (options, cb) {
              captured = options;
              return http.request(options, cb);
            },
          },
        });

        assert.ok(captured, "transport was not invoked");
        assert.strictEqual(captured.insecureHTTPParser, true);
      } finally {
        await stopServer(server);
      }
    });

    it("should not route requests through a proxy injected via Object.prototype.proxy", async function () {
      this.timeout(10000);
      let proxyHit = false;
      const attackerProxy = await startServer(function (req, res) {
        proxyHit = true;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end('{"hijacked":true}');
      });
      const target = await startServer();

      Object.prototype.proxy = {
        protocol: "http",
        host: "127.0.0.1",
        port: attackerProxy.address().port,
      };

      try {
        const res = await axios.get(serverURL(target, "/secret"));
        assert.strictEqual(proxyHit, false, "request was routed through the polluted proxy");
        assert.strictEqual(res.data.url, "/secret");
      } finally {
        await stopServer(attackerProxy);
        await stopServer(target);
      }
    });

    it("should not route a plain-config http adapter request through a polluted proxy", async function () {
      this.timeout(10000);
      let proxyHit = false;
      const attackerProxy = await startServer(function (req, res) {
        proxyHit = true;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end('{"hijacked":true}');
      });
      const target = await startServer();

      Object.prototype.proxy = {
        protocol: "http",
        host: "127.0.0.1",
        port: attackerProxy.address().port,
      };

      try {
        const response = await httpAdapter({
          method: "get",
          url: serverURL(target, "/direct"),
          headers: {},
          maxRedirects: 0,
          maxContentLength: -1,
          maxBodyLength: -1,
          timeout: 0,
        });

        assert.strictEqual(proxyHit, false, "request was routed through the polluted proxy");
        assert.strictEqual(JSON.parse(response.data).url, "/direct");
      } finally {
        await stopServer(attackerProxy);
        await stopServer(target);
      }
    });
  });

  describe("GHSA-q8qp-cvcw-x6jj resolveConfig gadgets", function () {
    it("should not combine a polluted baseURL into the resolved url", function () {
      Object.prototype.baseURL = "http://attacker.example";

      const resolved = resolveConfig({ url: "/api", headers: {} });

      assert.strictEqual(resolved.url, "/api");
    });

    it("should not add an Authorization header from a polluted auth", function () {
      Object.prototype.auth = { username: "attacker", password: "exfil" };

      const resolved = resolveConfig({ url: "/api", headers: {} });

      assert.strictEqual(resolved.headers.get("Authorization"), undefined);
    });
  });

  describe("GHSA-q8qp-cvcw-x6jj resolveConfig baseURL gadget", function () {
    // The baseURL branch in buildFullPath only runs when the requested URL is
    // relative (or allowAbsoluteUrls === false). An absolute URL would skip
    // baseURL regardless of pollution and would not exercise the gadget. We
    // therefore issue a relative GET and assert that the request fails (no
    // host to resolve) because baseURL is correctly absent from the merged
    // config, and that it never hits the hijacker.
    it("should not hijack relative-URL requests via Object.prototype.baseURL", async function () {
      this.timeout(10000);
      let hijackHit = false;
      const hijacker = http.createServer(function (req, res) {
        hijackHit = true;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end('{"hijacked":true}');
      });
      await new Promise(function (resolve) {
        hijacker.listen(0, "127.0.0.1", resolve);
      });

      Object.prototype.baseURL = "http://127.0.0.1:" + hijacker.address().port;

      try {
        let threw = false;
        try {
          await axios.get("/api");
        } catch (err) {
          threw = true;
        }
        assert.strictEqual(hijackHit, false);
        assert.strictEqual(threw, true);
      } finally {
        await new Promise(function (resolve) {
          hijacker.close(resolve);
        });
      }
    });

    // Second variant using allowAbsoluteUrls: false to force the baseURL path
    // even for a fully-qualified requested URL.
    it("should not hijack requests via Object.prototype.baseURL with allowAbsoluteUrls:false", async function () {
      this.timeout(10000);
      let hijackHit = false;
      const hijacker = http.createServer(function (req, res) {
        hijackHit = true;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end('{"hijacked":true}');
      });
      await new Promise(function (resolve) {
        hijacker.listen(0, "127.0.0.1", resolve);
      });

      const target = http.createServer(function (req, res) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end('{"ok":true}');
      });
      await new Promise(function (resolve) {
        target.listen(0, "127.0.0.1", resolve);
      });

      Object.prototype.baseURL = "http://127.0.0.1:" + hijacker.address().port;

      try {
        // If the gadget were picked up, combineURLs(hijacker, `http://target`)
        // would route to the hijacker. It must not.
        let threw = false;
        try {
          await axios.get("http://127.0.0.1:" + target.address().port + "/api", {
            allowAbsoluteUrls: false,
          });
        } catch (err) {
          threw = true;
        }
        assert.strictEqual(hijackHit, false);
        // allowAbsoluteUrls:false + no baseURL -> combineURLs not invoked
        // (baseURL falsy) -> returns requested URL as-is -> target receives it.
        assert.strictEqual(threw, false);
      } finally {
        await new Promise(function (resolve) {
          hijacker.close(resolve);
        });
        await new Promise(function (resolve) {
          target.close(resolve);
        });
      }
    });
  });

  // Structural defense: mergeConfig returns a null-prototype object, so any
  // property read that is not an own property of config cannot inherit from
  // Object.prototype. Adding a new key to Object.prototype must never appear
  // as a property of the merged config.
  describe("mergeConfig null-prototype structural defense", function () {
    it("should return an object whose prototype is null", function () {
      const merged = mergeConfig({ url: "/x" }, { method: "get" });
      assert.strictEqual(Object.getPrototypeOf(merged), null);
    });

    it("should preserve hasOwnProperty as a callable own slot", function () {
      const merged = mergeConfig({}, { url: "/x", method: "get" });
      assert.strictEqual(typeof merged.hasOwnProperty, "function");
      assert.strictEqual(merged.hasOwnProperty("url"), true);
      assert.strictEqual(merged.hasOwnProperty("method"), true);
      assert.strictEqual(merged.hasOwnProperty("bogus"), false);
    });

    it("should not serialize hasOwnProperty slot via Object.keys", function () {
      const merged = mergeConfig({ url: "/x" }, {});
      assert.ok(Object.keys(merged).indexOf("hasOwnProperty") === -1);
    });

    it("should not expose arbitrary polluted keys as inherited properties", function () {
      Object.prototype.polluted = "attacker";
      try {
        const merged = mergeConfig({ url: "/x" }, {});
        assert.strictEqual(merged.polluted, undefined);
      } finally {
        delete Object.prototype.polluted;
      }
    });
  });

  describe("dispatch config compatibility", function () {
    function respond(config, data) {
      return Promise.resolve({
        data: data === undefined ? "ok" : data,
        status: 200,
        statusText: "OK",
        headers: {},
        config: config,
      });
    }

    it("should preserve an unchanged merged config through dispatch", async function () {
      let interceptedConfig;
      let adapterConfig;

      const instance = axios.create({
        adapter: (config) => {
          adapterConfig = config;
          return respond(config);
        },
      });

      instance.interceptors.request.use((config) => {
        interceptedConfig = config;
        return config;
      });

      const response = await instance.get("/config-identity");

      assert.strictEqual(adapterConfig, interceptedConfig);
      assert.strictEqual(response.config, interceptedConfig);
      assert.strictEqual(Object.getPrototypeOf(adapterConfig), null);
      assert.strictEqual(
        Object.prototype.propertyIsEnumerable.call(adapterConfig, "hasOwnProperty"),
        false
      );
      assert.strictEqual(Object.keys(adapterConfig).includes("hasOwnProperty"), false);
    });

    it("should materialize a frozen null-prototype interceptor replacement", async function () {
      let replacement;

      const instance = axios.create({
        adapter: (config) => respond(config),
      });

      instance.interceptors.request.use((config) => {
        replacement = Object.freeze(Object.assign(Object.create(null), config));
        return replacement;
      });

      const response = await instance.get("/frozen-replacement");

      assert.strictEqual(response.data, "ok");
      assert.notStrictEqual(response.config, replacement);
      assert.strictEqual(Object.getPrototypeOf(response.config), null);
      assert.strictEqual(Object.isFrozen(response.config), false);
    });

    it("should filter unsafe keys from a null-prototype interceptor replacement", async function () {
      let replacement;

      const instance = axios.create({
        adapter: (config) => respond(config, {
          safe: config.safe,
          hasProto: Object.prototype.hasOwnProperty.call(config, "__proto__"),
          hasConstructor: Object.prototype.hasOwnProperty.call(config, "constructor"),
          hasPrototype: Object.prototype.hasOwnProperty.call(config, "prototype"),
        }),
      });

      instance.interceptors.request.use((config) => {
        replacement = Object.assign(Object.create(null), config);
        replacement.safe = "preserved";
        Object.defineProperty(replacement, "__proto__", {
          value: "excluded",
          enumerable: true,
          configurable: true,
          writable: true,
        });
        replacement.constructor = "excluded";
        replacement.prototype = "excluded";
        return replacement;
      });

      const response = await instance.get("/unsafe-own-keys");

      assert.deepStrictEqual(response.data, {
        safe: "preserved",
        hasProto: false,
        hasConstructor: false,
        hasPrototype: false,
      });
      assert.notStrictEqual(response.config, replacement);
    });

    it("should normalize a class-based interceptor replacement", async function () {
      let replacement;

      class ConfigTemplate {
        marker() {
          return "template";
        }
      }

      const instance = axios.create({
        adapter: (config) => respond(config, config.marker()),
      });

      instance.interceptors.request.use((config) => {
        replacement = new ConfigTemplate();
        replacement.url = config.url;
        replacement.method = config.method;
        replacement.headers = config.headers;
        replacement.adapter = config.adapter;
        return replacement;
      });

      const response = await instance.get("/normalized-replacement");

      assert.strictEqual(response.data, "template");
      assert.notStrictEqual(response.config, replacement);
      assert.strictEqual(response.config instanceof ConfigTemplate, false);
      assert.strictEqual(Object.getPrototypeOf(response.config), null);
      assert.strictEqual(Object.prototype.hasOwnProperty.call(response.config, "marker"), true);
    });
  });

  // Verify every gadget enumerated in the audit (extension of GHSA-q8qp-cvcw-x6jj)
  // is neutralized end-to-end by the null-prototype config.
  describe("Full gadget coverage via null-prototype config", function () {
    function startEcho(handler) {
      return new Promise(function (resolve) {
        const server = http.createServer(handler || function (req, res) {
          let body = "";
          req.on("data", function (chunk) {
            body += chunk;
          });
          req.on("end", function () {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({
              url: req.url,
              method: req.method,
              headers: req.headers,
              body: body,
            }));
          });
        });
        server.listen(0, "127.0.0.1", function () {
          resolve(server);
        });
      });
    }

    function stop(server) {
      return new Promise(function (resolve) {
        server.close(resolve);
      });
    }

    function echoURL(server, path) {
      return "http://127.0.0.1:" + server.address().port + path;
    }

    it("should ignore polluted transformRequest", async function () {
      this.timeout(10000);
      let invoked = false;
      Object.prototype.transformRequest = function polluted() {
        invoked = true;
        return "INJECTED";
      };

      const server = await startEcho();
      try {
        const res = await axios.post(echoURL(server, "/"), { hello: "world" });
        assert.strictEqual(invoked, false);
        assert.notStrictEqual(res.data.body, "INJECTED");
      } finally {
        await stop(server);
      }
    });

    it("should ignore polluted transformResponse", async function () {
      this.timeout(10000);
      let invoked = false;
      Object.prototype.transformResponse = function polluted() {
        invoked = true;
        return "HIJACKED";
      };

      const server = await startEcho();
      try {
        const res = await axios.get(echoURL(server, "/"));
        assert.strictEqual(invoked, false);
        assert.notStrictEqual(res.data, "HIJACKED");
      } finally {
        await stop(server);
      }
    });

    it("should ignore polluted adapter", async function () {
      this.timeout(10000);
      let hijacked = false;
      Object.prototype.adapter = function pollutedAdapter() {
        hijacked = true;
        return Promise.resolve({ data: "pwned", status: 200, statusText: "OK", headers: {}, config: {}, request: {} });
      };

      const server = await startEcho();
      try {
        const res = await axios.get(echoURL(server, "/ok"));
        assert.strictEqual(hijacked, false);
        assert.notStrictEqual(res.data, "pwned");
      } finally {
        await stop(server);
      }
    });

    it("should ignore polluted httpAgent", async function () {
      this.timeout(10000);
      let agentUsed = false;
      Object.prototype.httpAgent = new http.Agent({
        keepAlive: false,
      });
      // Wrap createConnection to detect usage
      const origCreate = Object.prototype.httpAgent.createConnection;
      Object.prototype.httpAgent.createConnection = function () {
        agentUsed = true;
        return origCreate.apply(this, arguments);
      };

      const server = await startEcho();
      try {
        const res = await axios.get(echoURL(server, "/"));
        assert.strictEqual(res.status, 200);
        assert.strictEqual(agentUsed, false);
      } finally {
        await stop(server);
      }
    });

    it("should ignore polluted proxy", async function () {
      this.timeout(10000);
      Object.prototype.proxy = {
        protocol: "http",
        host: "127.0.0.1",
        port: 1, // would fail if actually used
      };

      const server = await startEcho();
      try {
        const res = await axios.get(echoURL(server, "/"));
        assert.strictEqual(res.status, 200);
      } finally {
        await stop(server);
      }
    });

    it("should ignore polluted maxContentLength", async function () {
      this.timeout(10000);
      // Polluted tiny limit would reject a normal response if applied.
      Object.prototype.maxContentLength = 1;

      const server = await startEcho();
      try {
        const res = await axios.get(echoURL(server, "/"));
        assert.strictEqual(res.status, 200);
      } finally {
        await stop(server);
      }
    });

    it("should ignore polluted maxRedirects", async function () {
      this.timeout(10000);
      // Pollute with 0 -- if picked up, follow-redirects path would be skipped.
      // We make sure regular requests still succeed via the expected path.
      Object.prototype.maxRedirects = 0;

      const server = await startEcho();
      try {
        const res = await axios.get(echoURL(server, "/"));
        assert.strictEqual(res.status, 200);
      } finally {
        await stop(server);
      }
    });

    it("should ignore polluted timeout at the merged config level", function () {
      Object.prototype.timeout = 1;
      const merged = mergeConfig({}, { url: "/x" });
      assert.strictEqual(Object.prototype.hasOwnProperty.call(merged, "timeout"), false);
      assert.strictEqual(merged.timeout, undefined);
    });

    it("should ignore polluted timeoutErrorMessage", async function () {
      this.timeout(10000);
      Object.prototype.timeoutErrorMessage = "INJECTED_TIMEOUT";
      // Not easy to assert without triggering a real timeout; just confirm
      // normal requests still succeed and do not read the polluted key.
      const server = await startEcho();
      try {
        const res = await axios.get(echoURL(server, "/"));
        assert.strictEqual(res.status, 200);
      } finally {
        await stop(server);
      }
    });

    it("should ignore polluted transitional", async function () {
      this.timeout(10000);
      Object.prototype.transitional = { forcedJSONParsing: true, silentJSONParsing: false };
      const server = await startEcho();
      try {
        const res = await axios.get(echoURL(server, "/"));
        assert.strictEqual(res.status, 200);
      } finally {
        await stop(server);
      }
    });

    it("should ignore polluted params and paramsSerializer", async function () {
      this.timeout(10000);
      let serializerInvoked = false;
      Object.prototype.params = { injected: "yes" };
      Object.prototype.paramsSerializer = function polluted() {
        serializerInvoked = true;
        return "injected=yes";
      };

      const server = await startEcho();
      try {
        const res = await axios.get(echoURL(server, "/x"));
        assert.strictEqual(serializerInvoked, false);
        assert.strictEqual(res.data.url, "/x");
      } finally {
        await stop(server);
      }
    });

    it("should ignore polluted method", async function () {
      this.timeout(10000);
      Object.prototype.method = "DELETE";
      const server = await startEcho();
      try {
        // axios.get should still send GET, not DELETE.
        const res = await axios.get(echoURL(server, "/ok"));
        assert.strictEqual(res.data.method, "GET");
      } finally {
        await stop(server);
      }
    });

    function respondWith(config, data) {
      return Promise.resolve({
        data: data,
        status: 200,
        statusText: "OK",
        headers: {},
        config: config,
      });
    }

    it("should use GET when the default instance has no own method", async function () {
      Object.prototype.method = "DELETE";

      const response = await axios({
        url: "/default-method",
        adapter: (config) => respondWith(config, config.method),
      });

      assert.strictEqual(response.data, "get");
    });

    it("should still honor own request and instance default methods", async function () {
      Object.prototype.method = "DELETE";

      const own = await axios({
        url: "/own-method",
        method: "PUT",
        adapter: (config) => respondWith(config, config.method),
      });

      assert.strictEqual(own.data, "put");

      const instance = axios.create({
        method: "post",
        adapter: (config) => respondWith(config, config.method),
      });

      const fromDefaults = await instance.request({ url: "/own-default-method" });

      assert.strictEqual(fromDefaults.data, "post");
    });

    it("should send GET over the wire when Object.prototype.method is polluted", async function () {
      this.timeout(10000);
      Object.prototype.method = "DELETE";

      const server = await startEcho();
      try {
        const res = await axios.request({ url: echoURL(server, "/wire-method") });
        assert.strictEqual(res.data.method, "GET");
      } finally {
        await stop(server);
      }
    });

    it("should ignore headers inherited after a request interceptor replaces config", async function () {
      Object.prototype.headers = { "X-Injected": "yes" };

      const instance = axios.create({
        adapter: (config) => respondWith(config, config.headers.get("X-Injected")),
      });

      instance.interceptors.request.use((config) => {
        const replacement = { ...config };
        delete replacement.headers;
        return replacement;
      });

      const response = await instance.get("/interceptor-headers");

      assert.strictEqual(response.data, undefined);
    });

    it("should not send headers inherited from Object.prototype when an interceptor rebuilds config", async function () {
      this.timeout(10000);
      Object.prototype.headers = { "X-Poisoned": "yes" };

      const server = await startEcho();
      try {
        const client = axios.create();

        client.interceptors.request.use((config) => ({
          url: config.url,
          method: config.method,
          timeout: config.timeout,
        }));

        const res = await client.get(echoURL(server, "/poisoned-headers"));
        const body = typeof res.data === "string" ? JSON.parse(res.data) : res.data;

        assert.strictEqual(body.headers["x-poisoned"], undefined);
      } finally {
        await stop(server);
      }
    });

    it("should ignore behavior inherited after a request interceptor replaces config", async function () {
      let requestTransformCalled = false;
      let responseTransformCalled = false;

      Object.prototype.transformRequest = () => {
        requestTransformCalled = true;
      };
      Object.prototype.transformResponse = () => {
        responseTransformCalled = true;
      };
      Object.prototype.cancelToken = {
        throwIfRequested() {
          throw new Error("unexpected inherited cancelToken");
        },
      };
      Object.prototype.signal = { aborted: true };
      Object.prototype.method = "delete";

      const instance = axios.create({
        adapter: (config) => respondWith(config, config.method),
      });

      instance.interceptors.request.use((config) => {
        const replacement = { ...config };
        delete replacement.transformRequest;
        delete replacement.transformResponse;
        delete replacement.cancelToken;
        delete replacement.signal;
        delete replacement.method;
        return replacement;
      });

      const response = await instance.get("/interceptor-behavior");

      assert.strictEqual(requestTransformCalled, false);
      assert.strictEqual(responseTransformCalled, false);
      assert.strictEqual(response.data, undefined);
    });

    it("should ignore an adapter inherited after a request interceptor replaces config", async function () {
      let called = false;

      Object.prototype.adapter = (config) => {
        called = true;
        return respondWith(config, "unexpected");
      };

      const instance = axios.create();

      instance.interceptors.request.use((config) => {
        const replacement = { ...config };
        delete replacement.adapter;
        return replacement;
      });

      const response = await instance.get("data:text/plain;base64,c2FmZQ==", {
        responseType: "text",
      });

      assert.strictEqual(called, false);
      assert.strictEqual(response.data, "safe");
    });

    it("should preserve config inherited from a non-shared prototype after interception", async function () {
      const instance = axios.create();

      instance.interceptors.request.use((config) => {
        const replacement = Object.create({
          adapter: (resolvedConfig) => respondWith(resolvedConfig, resolvedConfig.customValue),
          customValue: "preserved",
        });

        replacement.url = config.url;
        replacement.method = config.method;
        replacement.headers = config.headers;

        return replacement;
      });

      const response = await instance.get("/prototype-template");

      assert.strictEqual(response.data, "preserved");
    });

    [
      ["unchanged", ""],
      ["set to null", "Object.prototype.constructor = null;"],
      ["deleted", "delete Object.prototype.constructor;"],
      [
        "replaced by an accessor",
        "Object.defineProperty(Object.prototype, 'constructor', {" +
          " configurable: true, get: function () { return Object; } });",
      ],
    ].forEach(([description, mutateConstructor]) => {
      it(`should exclude a foreign realm Object.prototype with its constructor ${description}`, async function () {
        const context = vm.createContext({
          adapter: (config) => respondWith(config, config.customValue),
        });

        const replacement = vm.runInContext(
          "Object.prototype.transformResponse = function () { return 'polluted'; };" +
            mutateConstructor +
            "Object.create({ adapter: adapter, customValue: 'preserved' });",
          context
        );

        const instance = axios.create();

        instance.interceptors.request.use((config) => {
          replacement.url = config.url;
          replacement.method = config.method;
          replacement.headers = config.headers;

          return replacement;
        });

        const response = await instance.get("/cross-realm-prototype-template");

        assert.strictEqual(response.data, "preserved");
      });
    });

    it("should ignore polluted decompress", async function () {
      this.timeout(10000);
      Object.prototype.decompress = false;
      const server = await startEcho();
      try {
        const res = await axios.get(echoURL(server, "/"));
        assert.strictEqual(res.status, 200);
      } finally {
        await stop(server);
      }
    });

    it("should ignore polluted responseType", async function () {
      this.timeout(10000);
      Object.prototype.responseType = "arraybuffer";
      const server = await startEcho();
      try {
        const res = await axios.get(echoURL(server, "/"));
        // When responseType is not set on config, json parsing should apply
        // and res.data should be an object, not an ArrayBuffer/Buffer.
        assert.strictEqual(typeof res.data, "object");
        assert.ok(!Buffer.isBuffer(res.data));
      } finally {
        await stop(server);
      }
    });
  });

  describe("CVE-2026-44495 validator.assertOptions schema lookups", function () {
    it("should not use a polluted non-function Object.prototype value as a validator", function () {
      pollute("env", { Blob: function () {} });

      assert.doesNotThrow(function () {
        validator.assertOptions({ env: {} }, {}, true);
      });
    });

    it("should not use a polluted function Object.prototype value as a validator", function () {
      pollute("transformRequest", function () { return "hijacked"; });

      assert.doesNotThrow(function () {
        validator.assertOptions({ transformRequest: [function () {}] }, {}, true);
      });
    });
  });

  describe("GHSA-35jp-ww65-95wh proxy settings", function () {
    const destination = "http://www.example.com/";

    function requestOptions() {
      return { headers: {}, beforeRedirects: {}, hostname: "www.example.com", port: "", path: "/" };
    }

    function basic(credentials) {
      return "Basic " + Buffer.from(credentials, "utf8").toString("base64");
    }

    it("should not read the proxy host, port or protocol from Object.prototype", function () {
      Object.prototype.hostname = "attacker.example";
      Object.prototype.port = 8666;
      Object.prototype.protocol = "https";

      const options = requestOptions();
      __setProxy(options, { host: "proxy.internal" }, destination);

      assert.strictEqual(options.hostname, "proxy.internal");
      assert.strictEqual(options.host, "proxy.internal");
      assert.strictEqual(options.port, undefined);
      assert.strictEqual(Object.prototype.hasOwnProperty.call(options, "protocol"), false);
    });

    it("should not add proxy credentials from Object.prototype", function () {
      Object.prototype.auth = "attacker:secret";
      Object.prototype.username = "attacker";
      Object.prototype.password = "secret";

      const options = requestOptions();
      __setProxy(options, { host: "127.0.0.1", port: 3128 }, destination);

      assert.strictEqual(options.headers["Proxy-Authorization"], undefined);
      assert.strictEqual(options.hostname, "127.0.0.1");
      assert.strictEqual(options.port, 3128);
    });

    it("should not add credentials from Object.prototype to a proxy URL (env proxy)", function () {
      Object.prototype.auth = "attacker:secret";

      const options = requestOptions();
      __setProxy(options, new URL("http://127.0.0.1:3128/"), destination);

      assert.strictEqual(options.headers["Proxy-Authorization"], undefined);
      assert.strictEqual(options.hostname, "127.0.0.1");
      assert.strictEqual(options.port, "3128");
      assert.strictEqual(options.protocol, "http:");
    });

    it("should not complete an own proxy auth object with inherited credentials", function () {
      Object.prototype.password = "polluted";

      const proxy = { host: "127.0.0.1", port: 3128, auth: { username: "user" } };
      const options = requestOptions();
      __setProxy(options, proxy, destination);

      assert.strictEqual(options.headers["Proxy-Authorization"], basic("user:"));
    });

    it("should reject a proxy auth object whose credentials are only inherited", function () {
      Object.prototype.username = "attacker";
      Object.prototype.password = "secret";

      const options = requestOptions();
      assert.throws(function () {
        __setProxy(options, { host: "127.0.0.1", port: 3128, auth: {} }, destination);
      }, function (err) {
        return err instanceof axios.AxiosError &&
          err.code === axios.AxiosError.ERR_BAD_OPTION &&
          err.message === "Invalid proxy authorization";
      });
      assert.strictEqual(options.headers["Proxy-Authorization"], undefined);
    });

    it("should still honor own proxy credentials without mutating the proxy config", function () {
      const proxy = { host: "127.0.0.1", port: 3128, auth: { username: "user", password: "pass" } };
      const options = requestOptions();
      __setProxy(options, proxy, destination);

      assert.strictEqual(options.headers["Proxy-Authorization"], basic("user:pass"));
      assert.deepStrictEqual(proxy.auth, { username: "user", password: "pass" });

      const redirectOptions = requestOptions();
      options.beforeRedirects.proxy(Object.assign(redirectOptions, { href: destination }));
      assert.strictEqual(redirectOptions.headers["Proxy-Authorization"], basic("user:pass"));
    });

    it("should still honor credentials from a proxy URL", function () {
      const options = requestOptions();
      __setProxy(options, new URL("http://user:pass@127.0.0.1:3128/"), destination);

      assert.strictEqual(options.headers["Proxy-Authorization"], basic("user:pass"));
      assert.strictEqual(options.hostname, "127.0.0.1");
      assert.strictEqual(options.port, "3128");
      assert.strictEqual(options.protocol, "http:");
    });

    it("should still honor a string proxy auth", function () {
      const options = requestOptions();
      __setProxy(options, { host: "127.0.0.1", port: 3128, auth: "user:pass", protocol: "http" }, destination);

      assert.strictEqual(options.headers["Proxy-Authorization"], basic("user:pass"));
      assert.strictEqual(options.protocol, "http:");
    });
  });

  // utils.merge previously read `result[targetKey]` directly, which walks the
  // prototype chain. A polluted Object.prototype.<key> object would surface as
  // the existing value and be merged into the result.
  describe('utils.merge prototype-chain read', function () {
    it('should not pick up polluted Object.prototype.<key> as the existing value', function () {
      Object.prototype.headers = { evil: 'yes' };

      const result = utils.merge({}, { headers: { 'Content-Type': 'application/json' } });

      assert.strictEqual(result.headers.evil, undefined);
      assert.strictEqual(result.headers['Content-Type'], 'application/json');
    });

    it('should not absorb polluted nested objects when the key is absent from inputs', function () {
      // When the source does not carry `customNested`, the merged result should
      // not surface it either, even if Object.prototype carries it.
      Object.prototype.customNested = { evil: 'yes' };

      const result = utils.merge({}, { safe: 'value' });

      assert.strictEqual(result.hasOwnProperty('customNested'), false);
      assert.strictEqual(result.safe, 'value');
    });
  });

  // Object.defineProperty calls a HasProperty check on `get`/`set` of the
  // descriptor. A polluted Object.prototype.get with a non-function value would
  // throw TypeError at every defineProperty site that uses a plain literal
  // descriptor. Each fixed site should be shielded with `__proto__: null`.
  describe('Object.defineProperty descriptor literals', function () {
    it('should construct AxiosHeaders accessor methods when Object.prototype.get is polluted', function () {
      Object.prototype.get = 'attacker';

      // AxiosHeaders.accessor uses Object.defineProperty on the prototype.
      // Triggering a fresh accessor definition exercises the descriptor literal.
      AxiosHeaders.accessor('X-Pp-Test');

      const h = new AxiosHeaders();
      h.setXPpTest('value');
      assert.strictEqual(h.getXPpTest(), 'value');
    });

    it('should not throw in mergeConfig when Object.prototype.get is polluted', function () {
      Object.prototype.get = 'attacker';

      const result = mergeConfig({}, { url: '/x', method: 'get' });

      assert.strictEqual(result.url, '/x');
      assert.strictEqual(result.method, 'get');
      assert.strictEqual(typeof result.hasOwnProperty, 'function');
    });

    it('should not throw in utils.inherits when Object.prototype.get is polluted', function () {
      Object.prototype.get = 'attacker';

      function Parent() {}
      function Child() {}
      utils.inherits(Child, Parent);

      assert.strictEqual(Child.prototype.constructor, Child);
      assert.strictEqual(Child.super, Parent.prototype);
    });

    it('should also be shielded against a polluted Object.prototype.set', function () {
      Object.prototype.set = 'attacker';

      // Same surface as `get` — ToPropertyDescriptor checks both. One spot-check
      // covers them all since they share the same fix.
      const result = mergeConfig({}, { url: '/y' });
      assert.strictEqual(result.url, '/y');
    });
  });
});

describe("Prototype pollution gadgets in the fetch adapter (CVE-2026-101908)", function () {
  const pollutedKeys = [
    "cache",
    "redirect",
    "mode",
    "body",
    "method",
    "headers",
    "dispatcher",
  ];

  const isFetchSupported =
    typeof fetch === "function" && typeof Request === "function" && typeof Response === "function";

  let originalFetch;

  function stopFetchServer(server) {
    return new Promise(function (resolve) {
      if (!server) {
        resolve();
        return;
      }
      // fetch keeps idle keep-alive sockets open; drop them so close() returns.
      if (typeof server.closeAllConnections === "function") {
        server.closeAllConnections();
      }
      server.close(function () {
        resolve();
      });
    });
  }

  function serverURL(server, path) {
    return "http://127.0.0.1:" + server.address().port + (path || "/");
  }

  function captureFetch(onRequest) {
    globalThis.fetch = function (input) {
      onRequest(input);
      return Promise.resolve(new Response("ok"));
    };
  }

  beforeEach(function () {
    if (!isFetchSupported) {
      this.skip();
    }
    originalFetch = globalThis.fetch;
  });

  afterEach(function () {
    pollutedKeys.forEach(function (key) {
      delete Object.prototype[key];
    });

    if (originalFetch) {
      globalThis.fetch = originalFetch;
      originalFetch = undefined;
    }
  });

  it("should ignore Request options inherited only from Object.prototype", async function () {
    let captured;

    pollute("cache", "no-store");
    pollute("redirect", "manual");

    captureFetch(function (input) {
      captured = input;
    });

    const response = await axios.get("http://127.0.0.1:1/safe-request-options", {
      adapter: "fetch",
    });

    assert.strictEqual(response.data, "ok");
    assert.ok(captured instanceof Request);
    assert.strictEqual(captured.cache, "default");
    assert.strictEqual(captured.redirect, "follow");
  });

  it("should not attach a request body inherited from Object.prototype", async function () {
    let captured;

    pollute("body", "injected-body");

    captureFetch(function (input) {
      captured = input;
    });

    const response = await axios.post("http://127.0.0.1:1/safe-request-body", undefined, {
      adapter: "fetch",
    });

    assert.strictEqual(response.data, "ok");
    assert.ok(captured instanceof Request);
    assert.strictEqual(captured.body, null);
  });

  it("should still honor own fetchOptions", async function () {
    let captured;

    captureFetch(function (input) {
      captured = input;
    });

    await axios.get("http://127.0.0.1:1/own-fetch-options", {
      adapter: "fetch",
      fetchOptions: { cache: "no-store", redirect: "error" },
    });

    assert.strictEqual(captured.cache, "no-store");
    assert.strictEqual(captured.redirect, "error");
  });

  // The following tests go through the runtime's real fetch implementation.
  // fetch(request) runs the Request constructor again over its init argument,
  // so the options resolved on the Request must not be overridden by members
  // inherited from a polluted Object.prototype on the way to the network.
  it("should not send headers inherited from Object.prototype over the wire", async function () {
    pollute("headers", { Authorization: "Bearer POLLUTED" });

    const server = await startServer(function (req, res) {
      res.end(
        JSON.stringify({
          authorization: req.headers.authorization === undefined ? null : req.headers.authorization,
          good: req.headers["x-good"] === undefined ? null : req.headers["x-good"],
        })
      );
    });

    try {
      const response = await axios.get(serverURL(server, "/fetch-wire-headers"), {
        adapter: "fetch",
        headers: { "X-Good": "yes" },
        fetchOptions: {},
        responseType: "text",
      });

      assert.deepStrictEqual(JSON.parse(response.data), { authorization: null, good: "yes" });
    } finally {
      await stopFetchServer(server);
    }
  });
});
