#!/usr/bin/env node
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import babar from './lib/babar.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_TRACE = resolve(__dirname, 'trace_andent.json.gz');

const BYTE_EVENT_NAMES = new Set(['SOCKET_BYTES_RECEIVED', 'UDP_BYTES_RECEIVED']);
const REQUEST_EVENT_NAMES = new Set(['URL_REQUEST', 'REQUEST_ALIVE']);

const USAGE = `Usage: netlogbytes [options] [trace.json | trace.json.gz]

Options:
  -w, --width <cols>    Chart width in columns (default: terminal width or 120)
  -H, --height <rows>   Chart height in rows (default: 25)
      --no-color        Render plain ASCII charts (also honors NO_COLOR)
  -h, --help            Show this help message
`;

export function extractNetlogSeries(traceEvents) {
  if (!Array.isArray(traceEvents)) {
    throw new Error('traceEvents must be an array');
  }

  const netlogEvents = traceEvents
    .filter((evt) => evt.cat === 'netlog')
    .sort((a, b) => a.ts - b.ts);

  if (netlogEvents.length === 0) {
    throw new Error('no netlog events found in trace');
  }

  // Matches Chromium's netlog_viewer timeline_view.js event selection
  const bytesReceivedEvts = netlogEvents.filter((e) => BYTE_EVENT_NAMES.has(e.name));
  const urlRequestsEvts = netlogEvents.filter((e) => REQUEST_EVENT_NAMES.has(e.name));

  const timeBaseline = (urlRequestsEvts[0] ?? netlogEvents[0]).ts;
  const normalizeTime = (ts) => (ts - timeBaseline) / 1000;

  const kbytesPts = bytesReceivedEvts
    .filter((evt) => typeof evt.args?.params?.byte_count === 'number')
    .map((evt) => [normalizeTime(evt.ts), evt.args.params.byte_count / 1024]);

  let requestCount = 0;
  const requestsPts = urlRequestsEvts.map((evt) => {
    if (evt.ph === 'b') requestCount++;
    else if (evt.ph === 'e') requestCount--;
    else throw new Error(`unexpected phase "${evt.ph}" on event ${evt.name}`);

    return [normalizeTime(evt.ts), requestCount];
  });

  let endTime = 0;
  for (const [t] of kbytesPts) {
    if (t > endTime) endTime = t;
  }
  for (const [t] of requestsPts) {
    if (t > endTime) endTime = t;
  }

  return { kbytesPts, requestsPts, endTime };
}

export function loadTraceEvents(filePath) {
  if (!existsSync(filePath)) {
    throw new Error(`file (${filePath}) not found`);
  }

  const buf = readFileSync(filePath);
  const isGzip = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
  const raw = isGzip ? gunzipSync(buf).toString('utf8') : buf.toString('utf8');
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : parsed.traceEvents;
}

function parsePositiveInt(value, flag) {
  const num = Number.parseInt(value, 10);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(`invalid ${flag} value: ${value}`);
  }
  return num;
}

function run() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      width: { type: 'string', short: 'w' },
      height: { type: 'string', short: 'H' },
      'no-color': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  if (values.help) {
    console.log(USAGE);
    return;
  }

  const tracePath = positionals[0] ? resolve(positionals[0]) : DEFAULT_TRACE;
  const traceEvents = loadTraceEvents(tracePath);
  const { kbytesPts, requestsPts, endTime } = extractNetlogSeries(traceEvents);

  const width = values.width
    ? parsePositiveInt(values.width, '--width')
    : process.stdout.columns || 120;
  const height = values.height ? parsePositiveInt(values.height, '--height') : 25;
  const noColorEnv = Boolean(process.env.NO_COLOR);
  const useAscii = values['no-color'] || noColorEnv || !process.stdout.isTTY;

  const chartOpts = {
    width,
    height,
    labelWidth: 8,
    minX: 0,
    maxX: Math.max(100, Math.ceil(endTime / 100) * 100),
  };

  console.log();
  if (kbytesPts.length > 0) {
    console.log(
      babar(kbytesPts, {
        color: useAscii ? 'ascii' : 'green',
        caption: 'KBytes Received',
        bucketAgg: 'sum',
        ...chartOpts,
      })
    );
  }

  if (requestsPts.length > 0) {
    console.log(
      babar(requestsPts, {
        color: useAscii ? 'ascii' : 'cyan',
        caption: 'Requests',
        bucketAgg: 'avg',
        ...chartOpts,
      })
    );
  }
}

function main() {
  try {
    run();
  } catch (err) {
    console.error(`netlogbytes: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main();
}
