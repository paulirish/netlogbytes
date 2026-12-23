import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { extractNetlogSeries } from '../netlogbytes.js';
import babar from '../lib/babar.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = resolve(__dirname, '..', 'netlogbytes.js');

describe('extractNetlogSeries', () => {
  it('filters netlog events, sorts by timestamp, and computes KB and active requests', () => {
    const events = [
      { cat: 'other', name: 'SOCKET_BYTES_RECEIVED', ts: 1000, args: { params: { byte_count: 9999 } } },
      { cat: 'netlog', name: 'URL_REQUEST', ph: 'e', ts: 3000 },
      { cat: 'netlog', name: 'SOCKET_BYTES_RECEIVED', ts: 2000, args: { params: { byte_count: 2048 } } },
      { cat: 'netlog', name: 'URL_REQUEST', ph: 'b', ts: 1000 },
      { cat: 'netlog', name: 'UDP_BYTES_RECEIVED', ts: 2500, args: { params: { byte_count: 1024 } } },
      { cat: 'netlog', name: 'REQUEST_ALIVE', ph: 'b', ts: 1500 },
      { cat: 'netlog', name: 'REQUEST_ALIVE', ph: 'e', ts: 4000 },
    ];

    const { kbytesPts, requestsPts, endTime } = extractNetlogSeries(events);
    assert.deepEqual(kbytesPts, [
      [1, 2],
      [1.5, 1],
    ]);
    assert.deepEqual(requestsPts, [
      [0, 1],
      [0.5, 2],
      [2, 1],
      [3, 0],
    ]);
    assert.equal(endTime, 3);
  });

  it('skips byte events missing numeric byte_count', () => {
    const events = [
      { cat: 'netlog', name: 'SOCKET_BYTES_RECEIVED', ts: 1000, args: {} },
      { cat: 'netlog', name: 'SOCKET_BYTES_RECEIVED', ts: 2000, args: { params: { byte_count: 1024 } } },
    ];
    const { kbytesPts, requestsPts } = extractNetlogSeries(events);
    assert.deepEqual(kbytesPts, [[1, 1]]);
    assert.deepEqual(requestsPts, []);
  });

  it('throws when no netlog events exist', () => {
    assert.throws(() => extractNetlogSeries([{ cat: 'blink', ts: 1 }]), /no netlog events/);
  });

  it('throws on unexpected request phase', () => {
    assert.throws(
      () => extractNetlogSeries([{ cat: 'netlog', name: 'URL_REQUEST', ph: 'I', ts: 100 }]),
      /unexpected phase/
    );
  });
});

describe('babar', () => {
  it('returns empty string for empty points', () => {
    assert.equal(babar([]), '');
  });

  it('renders ASCII charts with caption and handles narrow widths', () => {
    const out = babar(
      [
        [0, 10],
        [50, 20],
        [100, 5],
      ],
      { width: 40, height: 10, color: 'ascii', caption: 'Test Chart', bucketAgg: 'sum' }
    );
    assert.match(out, /Test Chart/);
    assert.match(out, /X/);
    assert.doesNotMatch(out, /NaN|Infinity/);
  });

  it('handles constant Y values without NaN', () => {
    const out = babar(
      [
        [0, 5],
        [10, 5],
        [20, 5],
      ],
      { width: 50, height: 8, color: 'ascii', caption: 'Flat' }
    );
    assert.match(out, /Flat/);
    assert.doesNotMatch(out, /NaN|Infinity/);
  });
});

describe('CLI', () => {
  it('prints help text with --help', () => {
    const out = execFileSync(process.execPath, [CLI_PATH, '--help'], { encoding: 'utf8' });
    assert.match(out, /Usage: netlogbytes/);
    assert.match(out, /--width/);
  });

  it('renders both charts for the bundled example trace', () => {
    const out = execFileSync(
      process.execPath,
      [CLI_PATH, '--width', '80', '--height', '12', '--no-color'],
      { encoding: 'utf8' }
    );
    assert.match(out, /KBytes Received/);
    assert.match(out, /Requests/);
    assert.doesNotMatch(out, /NaN|Infinity/);
  });
});
