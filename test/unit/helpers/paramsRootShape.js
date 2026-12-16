import assert from 'assert';
import fs from 'fs';
import vm from 'vm';
import axios from '../../../index.js';
import utils from '../../../lib/utils.js';
import AxiosError from '../../../lib/core/AxiosError.js';
import assertParamsDepth from '../../../lib/helpers/assertParamsDepth.js';

function Params(value) {
  this.filter = value;
}

function nested(depth) {
  let value = {leaf: 'value'};
  while (depth--) value = {next: value};
  return value;
}

// The helper is an ES module; evaluate the same source as a classic script so it
// can run in a fresh context where WeakMap/Map are unavailable.
function legacyValidatorSource() {
  const source = fs.readFileSync(new URL('../../../lib/helpers/assertParamsDepth.js', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace('export default function assertParamsDepth', 'module.exports = function assertParamsDepth');

  if (source.indexOf('module.exports = function assertParamsDepth') === -1) {
    throw new Error('Unable to load assertParamsDepth for the legacy runtime');
  }

  return source;
}

function legacyValidator(mapImplementation, metrics) {
  const sandbox = {
    module: {exports: {}},
    WeakMap: undefined,
    Map: mapImplementation,
    metrics: metrics || {scanned: 0, maxScan: 0},
    utils,
    AxiosError
  };
  const instrument = [
    'var originalIndexOf = Array.prototype.indexOf;',
    'Array.prototype.indexOf = function() {',
    '  metrics.scanned += this.length;',
    '  metrics.maxScan = Math.max(metrics.maxScan, this.length);',
    '  return originalIndexOf.apply(this, arguments);',
    '};'
  ].join('\n');
  vm.runInNewContext(instrument + '\n' + legacyValidatorSource(), sandbox);
  return sandbox.module.exports;
}

describe('parameter root shapes', function () {
  ['request', 'get', 'post', 'postForm'].forEach(function (method) {
    it('checks custom object roots through ' + method, function () {
      const params = new Params(nested(150));
      const config = {
        params: params,
        adapter: function () { throw new Error('adapter should not run'); }
      };
      let request;
      assert.doesNotThrow(function () {
        request = method === 'request' ? axios.request(config) :
          method === 'get' ? axios.get('/resource', config) :
            axios[method]('/resource', {}, config);
      });
      return assert.rejects(request, function (error) {
        return error.code === 'ERR_BAD_OPTION_VALUE' && !(error instanceof RangeError);
      });
    });
  });

  it('serializes supported custom object roots', function () {
    const params = new Params({name: 'value'});
    assert.strictEqual(axios.getUri({url: '/resource', params: params}),
      '/resource?filter[name]=value');
    assert.deepStrictEqual(params.filter, {name: 'value'});
  });

  it('leaves nested custom values opaque to the default serializer', function () {
    const opaque = new Params(nested(150));
    opaque.toString = function () { return 'opaque'; };
    assert.strictEqual(axios.getUri({url: '/resource', params: new Params(opaque)}),
      '/resource?filter=opaque');
  });

  it('validates parameter roots without identity maps', function () {
    const validate = legacyValidator();
    assert.doesNotThrow(function () { validate(undefined); });
    assert.doesNotThrow(function () { validate(new Params({name: 'value'})); });
    assert.doesNotThrow(function () { validate(new Params(nested(99))); });
    assert.throws(function () { validate(new Params(nested(150))); }, function (error) {
      return error.code === 'ERR_BAD_OPTION_VALUE';
    });
    const circular = {};
    circular.next = circular;
    assert.throws(function () { validate(new Params(circular)); }, function (error) {
      return error.code === 'ERR_BAD_OPTION_VALUE';
    });
    const array = [];
    array.push({back: array});
    assert.throws(function () { validate(new Params(array)); }, function (error) {
      return error.code === 'ERR_BAD_OPTION_VALUE';
    });
  });

  it('uses an available Map when WeakMap is absent', function () {
    let stored = 0;
    function TrackingMap() {
      this.entries = new Map();
    }
    TrackingMap.prototype.has = function (value) { return this.entries.has(value); };
    TrackingMap.prototype.get = function (value) { return this.entries.get(value); };
    TrackingMap.prototype.set = function (value, depth) {
      stored++;
      this.entries.set(value, depth);
    };
    const shared = Object.freeze({name: 'value'});
    const validate = legacyValidator(TrackingMap);
    assert.doesNotThrow(function () {
      validate(new Params(Object.freeze({first: shared, second: shared})));
    });
    assert.strictEqual(stored, 3);
  });

  it('keeps fallback identity scans bounded as frozen params grow wider', function () {
    function measure(width) {
      const metrics = {scanned: 0, maxScan: 0};
      const fields = {};
      for (let i = 0; i < width; i++) {
        fields['field' + i] = Object.freeze({name: 'value'});
      }
      Object.freeze(fields);
      const params = Object.freeze(new Params(fields));
      assert.doesNotThrow(function () { legacyValidator(undefined, metrics)(params); });
      assert.strictEqual(Object.keys(fields).length, width);
      assert.strictEqual(Object.getOwnPropertyNames(params).join(','), 'filter');
      assert.strictEqual(Object.isFrozen(fields.field0), true);
      return metrics;
    }
    const smaller = measure(256);
    const larger = measure(512);
    assert.ok(smaller.maxScan < 256);
    assert.strictEqual(larger.maxScan, smaller.maxScan);
    assert.ok(larger.scanned < smaller.scanned * 2.6);
  });

  it('reuses recently completed shared subgraphs without identity maps', function () {
    let reads = 0;
    let value = Object.freeze({leaf: 'value'});
    for (let i = 0; i < 8; i++) {
      value = (function (child) {
        const parent = {right: child};
        Object.defineProperty(parent, 'left', {
          enumerable: true,
          get: function () {
            reads++;
            return child;
          }
        });
        return Object.freeze(parent);
      })(value);
    }
    assert.doesNotThrow(function () { legacyValidator()(Object.freeze(new Params(value))); });
    assert.strictEqual(reads, 8);
  });

  it('rechecks a shared object when reached at a greater depth', function () {
    const shared = Object.freeze(nested(99));
    const root = {deeper: {value: shared}, shallow: shared};
    assert.throws(function () { legacyValidator()(root); }, function (error) {
      return error.code === 'ERR_BAD_OPTION_VALUE';
    });
  });

  it('keeps nested custom values opaque without identity maps', function () {
    const opaque = new Params(nested(150));
    opaque.toString = function () { return 'opaque'; };
    assert.doesNotThrow(function () { legacyValidator()(new Params(opaque)); });
  });
});

describe('parameter array fields', function () {
  function validate(params) {
    assertParamsDepth(params);
    legacyValidator()(params);
  }

  it('ignores named and noncanonical metadata on root and nested arrays', function () {
    const array = ['value'];
    ['metadata', '01', '1.0', '1e0', '-1', '4294967295'].forEach(function (key) {
      Object.defineProperty(array, key, {
        enumerable: true,
        get: function () { throw new Error('Array metadata should not be read'); }
      });
    });
    array.deep = nested(150);
    array.circular = array;
    assert.doesNotThrow(function () { validate(array); validate(new Params(array)); });
    assert.strictEqual(axios.getUri({url: '/resource', params: array}), '/resource?0=value');
    assert.strictEqual(axios.getUri({url: '/resource', params: new Params(array)}),
      '/resource?filter[]=value');
  });

  it('includes hidden numeric slots while preserving holes', function () {
    const array = new Array(4);
    Object.defineProperty(array, '2', {value: {name: 'value'}, enumerable: false});
    assert.doesNotThrow(function () { validate(array); validate(new Params(array)); });
    assert.strictEqual(axios.getUri({url: '/resource', params: array}), '/resource?2[name]=value');
    assert.strictEqual(axios.getUri({url: '/resource', params: new Params(array)}),
      '/resource?filter[2][name]=value');
    assert.strictEqual(Object.prototype.hasOwnProperty.call(array, '0'), false);
    assert.strictEqual(Object.getOwnPropertyDescriptor(array, '2').enumerable, false);
  });

  it('reads inherited numeric slots through the original array', function () {
    const parent = Object.create(Array.prototype);
    const array = new Array(3);
    Object.defineProperty(parent, '1', {
      get: function () {
        assert.strictEqual(this, array);
        return {name: 'value'};
      }
    });
    Object.setPrototypeOf(array, parent);
    assert.doesNotThrow(function () { validate(array); validate(new Params(array)); });
    assert.strictEqual(axios.getUri({url: '/resource', params: array}), '/resource?1[name]=value');
    assert.strictEqual(axios.getUri({url: '/resource', params: new Params(array)}),
      '/resource?filter[1][name]=value');
  });

  it('honors own slots that shadow inherited values', function () {
    const parent = Object.create(Array.prototype);
    Object.defineProperty(parent, '0', {
      get: function () { throw new Error('Shadowed array slot should not be read'); }
    });
    const array = new Array(2);
    Object.setPrototypeOf(array, parent);
    Object.defineProperty(array, '0', {value: undefined});
    assert.doesNotThrow(function () { validate(array); validate(new Params(array)); });
    assert.strictEqual(axios.getUri({url: '/resource', params: array}), '/resource');
  });

  ['hidden', 'inherited'].forEach(function (kind) {
    it('checks depth and cycles in ' + kind + ' numeric slots', function () {
      [assertParamsDepth, legacyValidator()].forEach(function (check) {
        const array = new Array(2);
        const owner = kind === 'hidden' ? array : Object.create(Array.prototype);
        if (kind === 'inherited') Object.setPrototypeOf(array, owner);
        Object.defineProperty(owner, '1', {value: nested(150), configurable: true});
        [array, new Params(array)].forEach(function (params) {
          assert.throws(function () { check(params); }, function (error) {
            return error.code === 'ERR_BAD_OPTION_VALUE';
          });
        });
        Object.defineProperty(owner, '1', {value: array, configurable: true});
        assert.throws(function () { check(array); }, function (error) {
          return error.code === 'ERR_BAD_OPTION_VALUE';
        });
      });
    });
  });

  it('supports sparse arrays with a longer local prototype chain', function () {
    let parent = Array.prototype;
    for (let i = 0; i < 32; i++) parent = Object.create(parent);
    Object.defineProperty(parent, '15', {value: {name: 'value'}});
    const array = new Array(64);
    Object.setPrototypeOf(array, parent);
    Object.freeze(array);
    assert.doesNotThrow(function () { validate(array); });
    assert.strictEqual(Object.getPrototypeOf(array), parent);
    assert.strictEqual(Object.getOwnPropertyNames(array).join(','), 'length');
  });

  it('stops a repeated virtual prototype without walking indefinitely', function () {
    let calls = 0;
    const array = new Proxy([], {
      getPrototypeOf: function () {
        calls++;
        return array;
      }
    });
    assert.throws(function () { assertParamsDepth(array); }, function (error) {
      return error.code === 'ERR_BAD_OPTION_VALUE';
    });
    assert.ok(calls < 10);
  });
});
