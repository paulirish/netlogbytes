# netlogbytes

Render Chrome `netlog` trace bytes received and active requests as aligned terminal charts. Zero runtime dependencies; requires Node.js 22+.

## Usage

Capture a Chrome trace with the `netlog` category (`.json` or `.json.gz`), then run:

```sh
node netlogbytes.js ~/path/file.trace.json
```

Or run with no arguments to use the bundled `trace_andent.json.gz` example trace:

```sh
node netlogbytes.js
```

### Options

```text
-w, --width <cols>    Chart width in columns (default: terminal width or 120)
-H, --height <rows>   Chart height in rows (default: 25)
    --no-color        Render plain ASCII charts (also honors NO_COLOR)
-h, --help            Show this help message
```

## Tests

```sh
npm test
```

---------------

These numbers match up with what Chromium's NetLog Viewer indicates.

![image](https://user-images.githubusercontent.com/39191/62235750-76194a00-b382-11e9-8f95-899b20d33418.png)
