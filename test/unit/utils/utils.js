import assert from 'assert';
import utils from '../../../lib/utils.js';
import FormData from 'form-data';
import stream from 'stream';
import vm from 'vm';

describe('utils', function (){
  it('should validate Stream', function () {
    assert.strictEqual(utils.isStream(new stream.Readable()),true);
    assert.strictEqual(utils.isStream({ foo: 'bar' }),false);
  });

  it('should validate Buffer', function () {
    assert.strictEqual(utils.isBuffer(Buffer.from('a')),true);
    assert.strictEqual(utils.isBuffer(null),false);
    assert.strictEqual(utils.isBuffer(undefined),false);
  });

  describe('utils::isFormData', function () {
    it('should detect the FormData instance provided by the `form-data` package', function () {
      [1, 'str', {}, new RegExp()].forEach(function (thing) {
        assert.equal(utils.isFormData(thing), false);
      });
      assert.equal(utils.isFormData(new FormData()), true);
    });

    it('should not call toString method on built-in objects instances', () => {
      const buf = Buffer.from('123');

      buf.toString = () => assert.fail('should not be called');

      assert.equal(utils.isFormData(buf), false);
    });

    it('should not call toString method on built-in objects instances, even if append method exists', () => {
      const buf = Buffer.from('123');

      buf.append = () => {};

      buf.toString = () => assert.fail('should not be called');

      assert.equal(utils.isFormData(buf), false);
    });

    it('should detect custom FormData instances by toStringTag signature and append method presence', () => {
      class FormData {
        append(){

        }

        get [Symbol.toStringTag]() {
          return 'FormData';
        }
      }
      assert.equal(utils.isFormData(new FormData()), true);
    });

    describe('prototype pollution (GHSA-6chq-wfr3-2hj9)', () => {
      const toStringTagSym = Symbol.toStringTag;

      function pollute() {
        Object.prototype[toStringTagSym] = 'FormData';
        Object.prototype.append = () => {};
        Object.prototype.getHeaders = () => ({'x-injected': 'attacker'});
      }

      function cleanup() {
        delete Object.prototype.append;
        delete Object.prototype.getHeaders;
        delete Object.prototype[toStringTagSym];
      }

      it('should not detect plain objects as FormData when Object.prototype is polluted', () => {
        try {
          pollute();
          assert.strictEqual(utils.isFormData({}), false);
          assert.strictEqual(utils.isFormData({userId: 42}), false);
          assert.strictEqual(utils.isFormData(Object.create(null)), false);
        } finally {
          cleanup();
        }
      });

      it('should still detect real FormData instances when Object.prototype is polluted', () => {
        try {
          pollute();
          assert.strictEqual(utils.isFormData(new FormData()), true);
        } finally {
          cleanup();
        }
      });
    });
  });

  describe('toJSON', function (){
    it('should convert to a plain object without circular references', function () {
      const obj= {a: [0]}
      const source = {x:1, y:2, obj};
      source.circular1 = source;
      obj.a[1] = obj;

      assert.deepStrictEqual(utils.toJSONObject(source), {
        x: 1, y:2, obj: {a: [0]}
      });
    });

    it('should use objects with defined toJSON method without rebuilding', function () {
      const objProp = {};
      const obj= {objProp, toJSON(){
        return {ok: 1}
      }};
      const source = {x:1, y:2, obj};

      const jsonObject = utils.toJSONObject(source);

      assert.strictEqual(jsonObject.obj.objProp, objProp);
      assert.strictEqual(JSON.stringify(jsonObject), JSON.stringify({x: 1, y:2, obj: {ok: 1}}))
    });
  });

  describe('prototype pollution safe checks', function () {
    it('should ignore inherited symbol properties when validating plain Object', function () {
      try {
        Object.prototype[Symbol.iterator] = function* () {
          yield ['x-injected', 'yes'];
        };
        Object.prototype[Symbol.toStringTag] = 'Custom';

        assert.strictEqual(utils.isPlainObject({}), true);
        assert.strictEqual(utils.isPlainObject([]), false);
        assert.strictEqual(utils.isPlainObject({
          [Symbol.iterator]: function* () {
            yield ['x-own', 'yes'];
          }
        }), false);
        assert.strictEqual(utils.isPlainObject({
          [Symbol.toStringTag]: 'Custom'
        }), false);
      } finally {
        delete Object.prototype[Symbol.iterator];
        delete Object.prototype[Symbol.toStringTag];
      }
    });

    it('should ignore an iterator inherited from a terminal null-prototype boundary', function () {
      // A terminal application template is indistinguishable from a mutated
      // foreign Object.prototype, so its inherited members fail closed.
      const proto = Object.create(null);
      proto[Symbol.iterator] = function* () {
        yield ['x', '1'];
      };

      const value = Object.create(proto);

      assert.strictEqual(utils.isPlainObject(value), true);
      assert.strictEqual(utils.isSafeIterable(value), false);
    });

    it('should not read polluted Object.prototype iterator accessors for safe iterable checks', function () {
      let accessed = false;

      try {
        Object.defineProperty(Object.prototype, Symbol.iterator, {
          configurable: true,
          get() {
            accessed = true;
            throw new Error('polluted iterator accessor');
          }
        });

        assert.strictEqual(utils.isSafeIterable({}), false);
        assert.strictEqual(accessed, false);
      } finally {
        delete Object.prototype[Symbol.iterator];
      }
    });

    it('should stop safe prototype-chain reads on cyclic Proxy prototypes', function () {
      let calls = 0;
      let proxy;
      proxy = new Proxy({}, {
        getPrototypeOf() {
          calls += 1;
          if (calls > 5) {
            throw new Error('cycled');
          }
          return proxy;
        }
      });

      assert.strictEqual(utils.hasOwnInPrototypeChain(proxy, 'missing'), false);
      assert.strictEqual(utils.getSafeProp(proxy, 'missing'), undefined);
      assert.ok(calls <= 2);
    });

    it('should stop safe prototype flattening on cyclic Proxy prototypes', function () {
      let calls = 0;
      let proxy;
      proxy = new Proxy({}, {
        getPrototypeOf() {
          calls += 1;
          if (calls > 1) {
            throw new Error('cycled');
          }
          return proxy;
        }
      });

      assert.deepStrictEqual(Object.keys(utils.toSafeFlatObject(proxy)), []);
      assert.strictEqual(calls, 1);
    });

    it('should preserve null-prototype sources but exclude terminal templates', function () {
      const root = Object.create(null);
      root.own = 'preserved';

      assert.strictEqual(utils.getSafeProp(root, 'own'), 'preserved');
      assert.strictEqual(utils.toSafeFlatObject(root), root);

      const template = Object.create(null);
      template.inherited = 'excluded';

      const source = Object.create(template);
      source.own = 'preserved';

      assert.strictEqual(utils.getSafeProp(source, 'own'), 'preserved');
      assert.strictEqual(utils.getSafeProp(source, 'inherited'), undefined);

      const flattened = utils.toSafeFlatObject(source);

      assert.strictEqual(flattened.own, 'preserved');
      assert.strictEqual(Object.prototype.hasOwnProperty.call(flattened, 'inherited'), false);
    });

    it('should materialize immutable null-prototype sources', function () {
      const source = Object.freeze(Object.assign(Object.create(null), { own: 'preserved' }));
      const flattened = utils.toSafeFlatObject(source);

      assert.notStrictEqual(flattened, source);
      assert.strictEqual(Object.getPrototypeOf(flattened), null);
      assert.strictEqual(flattened.own, 'preserved');
      assert.strictEqual(Object.isFrozen(flattened), false);
    });

    it('should materialize and filter unsafe keys from null-prototype sources', function () {
      const source = Object.create(null);
      source.safe = 'preserved';
      Object.defineProperty(source, '__proto__', {
        value: 'excluded',
        enumerable: true,
        configurable: true,
        writable: true
      });
      source.constructor = 'excluded';
      source.prototype = 'excluded';

      const flattened = utils.toSafeFlatObject(source);

      assert.notStrictEqual(flattened, source);
      assert.strictEqual(flattened.safe, 'preserved');
      assert.strictEqual(Object.prototype.hasOwnProperty.call(flattened, '__proto__'), false);
      assert.strictEqual(Object.prototype.hasOwnProperty.call(flattened, 'constructor'), false);
      assert.strictEqual(Object.prototype.hasOwnProperty.call(flattened, 'prototype'), false);
    });

    it('should exclude symbols inherited from terminal null-prototype templates', function () {
      const behavior = Symbol('behavior');
      const template = Object.create(null);
      template[behavior] = () => 'excluded';

      const source = Object.create(template);
      const flattened = utils.toSafeFlatObject(source);

      assert.strictEqual(utils.getSafeProp(source, behavior), undefined);
      assert.strictEqual(Object.prototype.hasOwnProperty.call(flattened, behavior), false);
    });

    it('should flatten without members inherited only from Object.prototype', function () {
      try {
        Object.defineProperty(Object.prototype, 'polluted', {
          value: 'yes',
          configurable: true,
          writable: true
        });

        const source = { own: 'value' };
        const flattened = utils.toSafeFlatObject(source);

        assert.notStrictEqual(flattened, source);
        assert.strictEqual(Object.getPrototypeOf(flattened), null);
        assert.strictEqual(flattened.own, 'value');
        assert.strictEqual('polluted' in flattened, false);
      } finally {
        delete Object.prototype.polluted;
      }
    });

    it('should ignore members inherited from a foreign realm Object.prototype', function () {
      const source = vm.runInNewContext(
        "Object.prototype.polluted = 'yes'; ({ own: 'value' });"
      );

      assert.strictEqual(utils.hasOwnInPrototypeChain(source, 'polluted'), false);
      assert.strictEqual(utils.getSafeProp(source, 'polluted'), undefined);
      assert.strictEqual(utils.getSafeProp(source, 'own'), 'value');

      const flattened = utils.toSafeFlatObject(source);

      assert.strictEqual(flattened.own, 'value');
      assert.strictEqual('polluted' in flattened, false);
    });

    it('should keep class and template members below the shared prototype when flattening', function () {
      class Template {
        get accessor() {
          return 'accessor';
        }

        method() {
          return 'method';
        }
      }

      const instance = new Template();
      instance.own = 'value';

      const flattened = utils.toSafeFlatObject(instance);

      assert.strictEqual(Object.getPrototypeOf(flattened), null);
      assert.strictEqual(flattened.own, 'value');
      assert.strictEqual(flattened.accessor, 'accessor');
      assert.strictEqual(flattened.method(), 'method');
      assert.strictEqual(Object.prototype.hasOwnProperty.call(flattened, 'constructor'), false);
    });

    it('should read own and template-inherited values but not polluted ones', function () {
      const template = { serialize: 'template' };

      try {
        Object.defineProperty(Object.prototype, 'encode', {
          value: 'polluted',
          configurable: true,
          writable: true
        });

        assert.strictEqual(utils.getSafeProp({ encode: 'own' }, 'encode'), 'own');
        assert.strictEqual(utils.getSafeProp(Object.create(template), 'serialize'), 'template');
        assert.strictEqual(utils.getSafeProp({}, 'encode'), undefined);
        assert.strictEqual(utils.getSafeProp(null, 'encode'), undefined);
      } finally {
        delete Object.prototype.encode;
      }
    });
  });
});
