"use strict";

import assert from "assert";
import utils from "../../../lib/utils.js";
import mergeConfig from "../../../lib/core/mergeConfig.js";
import axios from "../../../index.js";
import settle from "../../../lib/core/settle.js";

describe("Prototype Pollution Protection", function () {
  afterEach(function () {
    // Clean up any pollution that might have occurred
    delete Object.prototype.polluted;
    delete Object.prototype.validateStatus;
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
});
