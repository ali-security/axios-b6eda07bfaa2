import assert from 'assert';
import buildFullPath from '../../../lib/core/buildFullPath.js';

describe('core::buildFullPath (trailing slashes)', function () {
  it('removes repeated trailing slashes from baseURL when combining URLs', function () {
    assert.strictEqual(buildFullPath('https://api.github.com///', '/users'), 'https://api.github.com/users');
  });
});

describe('core::buildFullPath (slash-only base URL)', function () {
  it('keeps the request on the current origin with a slash-only baseURL when allowAbsoluteUrls is false', function () {
    const origin = 'https://origin.example/app/page';

    [
      '\\\\other.example/users',
      '/\\other.example/users',
      '\t/other.example/users',
      '//other.example/users'
    ].forEach((url) => {
      const fullPath = buildFullPath('/', url, false);

      assert.strictEqual(new URL(fullPath, origin).host, 'origin.example');
    });
  });
});
