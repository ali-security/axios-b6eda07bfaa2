import assert from 'assert';
import http from 'http';
import {Readable} from 'stream';
import axios from '../../../index.js';

// maxBodyLength must also bound streamed uploads on transports that do not
// enforce options.maxBodyLength themselves (a user-supplied custom transport)
// and on the fetch adapter (live ReadableStream bodies whose size cannot be
// known up front).

const CHUNK = 1024;

const chunkReadable = (count) => {
  let sent = 0;

  return new Readable({
    read() {
      this.push(sent++ < count ? Buffer.alloc(CHUNK, 97) : null);
    }
  });
};

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const close = (server) => new Promise((resolve) => server.close(resolve));
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('adapters::maxBodyLength on streamed uploads', function () {
  describe('http adapter over a custom transport', function () {
    let server;
    let received;

    beforeEach(async function () {
      received = 0;
      server = http.createServer((req, res) => {
        req.on('data', (chunk) => {
          received += chunk.length;
        });
        req.on('end', () => res.end('ok'));
        req.on('error', () => {});
      });

      await listen(server);
    });

    afterEach(async function () {
      await close(server);
    });

    it('should reject a streamed upload larger than maxBodyLength', async function () {
      const url = 'http://127.0.0.1:' + server.address().port + '/';

      // A single oversized chunk (same shape as the maxRedirects: 0 test in
      // http.js): destroying a request mid-way through a multi-chunk upload
      // trips a Node.js 12 http client parser bug that breaks later tests.
      await assert.rejects(
        axios.post(url, Readable.from([Buffer.alloc(2048 * CHUNK, 97)]), {
          transport: http,
          maxBodyLength: CHUNK,
          headers: {'Content-Type': 'application/octet-stream'}
        }),
        (err) => {
          assert.strictEqual(err.code, 'ERR_BAD_REQUEST');
          assert.strictEqual(err.message, 'Request body larger than maxBodyLength limit');
          return true;
        }
      );

      await delay(100);

      assert.ok(received < 2048 * CHUNK, 'the oversized stream must not be fully transmitted, got ' + received);
    });

    it('should allow a streamed upload within maxBodyLength', async function () {
      const url = 'http://127.0.0.1:' + server.address().port + '/';

      const res = await axios.post(url, chunkReadable(16), {
        transport: http,
        maxBodyLength: 64 * CHUNK,
        headers: {'Content-Type': 'application/octet-stream'}
      });

      assert.strictEqual(res.status, 200);
      assert.strictEqual(received, 16 * CHUNK);
    });
  });

  describe('fetch adapter', function () {
    let server;
    let received;

    before(function () {
      if (typeof fetch !== 'function' || typeof ReadableStream !== 'function') {
        this.skip();
      }
    });

    beforeEach(async function () {
      received = 0;
      server = http.createServer((req, res) => {
        req.on('data', (chunk) => {
          received += chunk.length;
        });
        req.on('end', () => res.end('ok'));
        req.on('error', () => {});
      });

      await listen(server);
    });

    afterEach(async function () {
      await close(server);
    });

    const readableStream = (count) => {
      let sent = 0;

      return new ReadableStream({
        pull(controller) {
          if (sent++ < count) {
            controller.enqueue(new Uint8Array(CHUNK).fill(97));
          } else {
            controller.close();
          }
        }
      });
    };

    it('should not transmit a live ReadableStream body larger than maxBodyLength', async function () {
      const url = 'http://127.0.0.1:' + server.address().port + '/';

      await assert.rejects(
        axios.post(url, readableStream(2048), {
          adapter: 'fetch',
          maxBodyLength: CHUNK,
          headers: {'Content-Type': 'application/octet-stream'}
        }),
        (err) => {
          // ERR_BAD_REQUEST when the stream is counted, ERR_NOT_SUPPORT on a runtime
          // whose fetch cannot take stream bodies (fail closed, never an unbounded upload).
          assert.ok(['ERR_BAD_REQUEST', 'ERR_NOT_SUPPORT'].includes(err.code), 'unexpected code ' + err.code);
          return true;
        }
      );

      await delay(100);

      assert.ok(received < 2048 * CHUNK, 'the oversized stream must not be fully transmitted, got ' + received);
    });

    it('should not transmit a Node.js stream body larger than maxBodyLength', async function () {
      const url = 'http://127.0.0.1:' + server.address().port + '/';

      await assert.rejects(
        axios.post(url, chunkReadable(2048), {
          adapter: 'fetch',
          maxBodyLength: CHUNK,
          headers: {'Content-Type': 'application/octet-stream'}
        }),
        (err) => {
          assert.ok(['ERR_BAD_REQUEST', 'ERR_NOT_SUPPORT'].includes(err.code), 'unexpected code ' + err.code);
          return true;
        }
      );

      await delay(100);

      assert.ok(received < 2048 * CHUNK, 'the oversized stream must not be fully transmitted, got ' + received);
    });

    it('should not trust an under-reported Content-Length header for a known-size body', async function () {
      const url = 'http://127.0.0.1:' + server.address().port + '/';

      await assert.rejects(
        axios.post(url, 'A'.repeat(4 * CHUNK), {
          adapter: 'fetch',
          maxBodyLength: CHUNK,
          headers: {'Content-Type': 'text/plain', 'Content-Length': '1'}
        }),
        (err) => {
          assert.strictEqual(err.code, 'ERR_BAD_REQUEST');
          assert.strictEqual(err.message, 'Request body larger than maxBodyLength limit');
          return true;
        }
      );

      assert.strictEqual(received, 0);
    });

    it('should allow a live ReadableStream body within maxBodyLength', async function () {
      const url = 'http://127.0.0.1:' + server.address().port + '/';

      let res;

      try {
        res = await axios.post(url, readableStream(16), {
          adapter: 'fetch',
          maxBodyLength: 64 * CHUNK,
          headers: {'Content-Type': 'application/octet-stream'}
        });
      } catch (err) {
        if (err.code === 'ERR_NOT_SUPPORT') {
          this.skip();
        }
        throw err;
      }

      assert.strictEqual(res.status, 200);
      assert.strictEqual(received, 16 * CHUNK);
    });
  });
});
