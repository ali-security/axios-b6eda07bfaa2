import isURLSameOrigin from '../../../lib/helpers/isURLSameOrigin';

describe('helpers::isURLSameOrigin with a base element', function () {
  let base;

  afterEach(function () {
    if (base) {
      base.parentNode.removeChild(base);
      base = null;
    }
  });

  it('resolves relative URLs against document.baseURI', function () {
    base = document.createElement('base');
    base.href = 'https://cross-origin.example.com/app/';
    document.head.appendChild(base);

    expect(isURLSameOrigin('api/token')).toEqual(false);
  });

  it('treats relative URLs as same origin without a base element', function () {
    expect(isURLSameOrigin('api/token')).toEqual(true);
  });
});
