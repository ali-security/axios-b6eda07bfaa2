import assert from 'assert';
import estimateDataURLDecodedBytes from '../../../lib/helpers/estimateDataURLDecodedBytes.js';

describe('estimateDataURLDecodedBytes', () => {
  it('should return 0 for non-data URLs', () => {
    assert.strictEqual(estimateDataURLDecodedBytes('http://example.com'), 0);
  });

  it('should calculate length for simple non-base64 data URL', () => {
    const url = 'data:,Hello';
    assert.strictEqual(estimateDataURLDecodedBytes(url), Buffer.byteLength('Hello', 'utf8'));
  });

  it('should calculate decoded length for base64 data URL', () => {
    const str = 'Hello';
    const b64 = Buffer.from(str, 'utf8').toString('base64');
    const url = `data:text/plain;base64,${b64}`;
    assert.strictEqual(estimateDataURLDecodedBytes(url), str.length);
  });

  it('should handle base64 with = padding', () => {
    const url = 'data:text/plain;base64,TQ=='; // "M"
    assert.strictEqual(estimateDataURLDecodedBytes(url), 1);
  });

  it('should handle base64 with %3D padding', () => {
    const url = 'data:text/plain;base64,TQ%3D%3D'; // "M"
    assert.strictEqual(estimateDataURLDecodedBytes(url), 1);
  });

  it('should count UTF-8 bytes of a non-base64 body when Buffer is unavailable', () => {
    const body = 'X'.repeat(64) + 'é€😀\ud800';
    const url = 'data:text/plain,' + body;
    const expected = Buffer.byteLength(body, 'utf8');
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Buffer');

    let actual;

    Object.defineProperty(globalThis, 'Buffer', {value: undefined, configurable: true, writable: true});

    try {
      actual = estimateDataURLDecodedBytes(url);
    } finally {
      Object.defineProperty(globalThis, 'Buffer', descriptor);
    }

    assert.strictEqual(actual, expected);
    assert.ok(actual > body.length);
  });
});
