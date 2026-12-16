import assert from 'assert';
import axios from '../../../index.js';
import AxiosError from '../../../lib/core/AxiosError.js';

function nestedParams(depth) {
  const params = {};
  let value = params;
  for (let i = 0; i < depth; i++) {
    value.next = {};
    value = value.next;
  }
  value.leaf = 'value';
  return params;
}

describe('request input consistency', function () {
  ['request', 'get', 'post', 'postForm'].forEach(function (method) {
    it('rejects deep params through the ' + method + ' promise', function () {
      let request;
      const config = {
        params: nestedParams(3000),
        adapter: function () { throw new Error('adapter should not run'); }
      };
      assert.doesNotThrow(function () {
        request = method === 'request' ? axios.request(config) :
          method === 'get' ? axios.get('/resource', config) :
            axios[method]('/resource', {}, config);
      });
      assert.strictEqual(typeof request.then, 'function');
      return assert.rejects(request, function (error) {
        return error.code === 'ERR_BAD_OPTION_VALUE' && !(error instanceof RangeError);
      });
    });
  });

  it('retains supported nested params without mutating the caller', function () {
    const params = nestedParams(25);
    return axios.get('/resource', {
      params: params,
      adapter: function (config) {
        assert.notStrictEqual(config.params, params);
        assert.strictEqual(JSON.stringify(config.params), JSON.stringify(params));
        return Promise.resolve({data: 'ok', status: 200, headers: {}, config: config});
      }
    });
  });

  it('rejects circular params with a bounded error', function () {
    const params = {};
    params.next = params;
    return assert.rejects(axios.get('/resource', {params: params}), function (error) {
      return error.code === 'ERR_BAD_OPTION_VALUE';
    });
  });

  it('accepts params at the depth limit and rejects one level deeper', function () {
    const adapter = function (config) {
      return Promise.resolve({data: 'ok', status: 200, headers: {}, config: config});
    };
    assert.doesNotThrow(function () {
      axios.getUri({url: '/resource', params: nestedParams(100)});
    });
    return axios.get('/resource', {params: nestedParams(100), adapter: adapter}).then(function (response) {
      assert.strictEqual(response.data, 'ok');
      return assert.rejects(axios.get('/resource', {params: nestedParams(101), adapter: adapter}), function (error) {
        return error instanceof AxiosError && error.code === 'ERR_BAD_OPTION_VALUE';
      });
    });
  });

  it('rejects params deep enough to exhaust the merge recursion', function () {
    const params = nestedParams(100000);
    const isDepthError = function (error) {
      return error instanceof AxiosError && error.code === 'ERR_BAD_OPTION_VALUE' && !(error instanceof RangeError);
    };
    assert.throws(function () { axios.getUri({url: '/resource', params: params}); }, isDepthError);
    assert.throws(function () { axios.create({params: params}); }, isDepthError);
    return assert.rejects(axios.get('/resource', {
      params: params,
      adapter: function () { throw new Error('adapter should not run'); }
    }), isDepthError);
  });

  it('rejects deep params configured as instance defaults', function () {
    const instance = axios.create({
      adapter: function () { throw new Error('adapter should not run'); }
    });
    instance.defaults.params = nestedParams(150);
    return assert.rejects(instance.get('/resource'), function (error) {
      return error.code === 'ERR_BAD_OPTION_VALUE' && !(error instanceof RangeError);
    });
  });
});
