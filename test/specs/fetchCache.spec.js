describe('fetch cache compatibility', function () {
  const isFetchSupported = typeof fetch === 'function' &&
    typeof Request === 'function' &&
    typeof Response === 'function';

  let nativeFetch;

  beforeEach(function () {
    nativeFetch = window.fetch;
  });

  afterEach(function () {
    window.fetch = nativeFetch;
  });

  [undefined, 'no-store', 'no-cache'].forEach(function (cache) {
    it('preserves ' + (cache || 'the native default') + ' cache behavior', function (done) {
      if (!isFetchSupported) {
        pending('fetch is not supported');
        return;
      }

      let captured;

      window.fetch = function (input) {
        captured = input;
        return Promise.resolve(new Response('ok'));
      };

      axios.get('/cache', {
        adapter: 'fetch',
        fetchOptions: cache === undefined ? undefined : { cache: cache }
      }).then(function (response) {
        expect(response.data).toBe('ok');
        expect(captured.cache).toBe(cache || 'default');
        done();
      }).catch(done.fail);
    });
  });
});
