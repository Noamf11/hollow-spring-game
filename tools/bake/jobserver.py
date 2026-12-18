"""The small job server that runs on a rented GPU pod (see tools/bake/remote.js).

The pod can only be reached through Runpod's HTTPS proxy (https://<pod>-<port>.proxy.runpod.net),
which closes any request after about 100 s: so everything here is short requests. The server
offers fixed actions only, never a shell:
    GET  /status                         setup and job state, log size
    PUT  /upload?path=P&offset=N[&z=1]   write one chunk of a file (z=1: the body is zlib-packed)
    GET  /hash?path=P                    size and sha256 of an uploaded or produced file
    POST /start   {zone, samples, probeSamples, force, reference}   start the bake
                  (HS_MODE=play: {q, w, h} runs tools/gpu/play.js: the game in a browser on the GPU)
    GET  /log?offset=N                   the log from byte N (setup and bake)
    GET  /results?zone=Z                 the files a bake of zone Z produced (size, sha256)
    GET  /download?path=P&offset=N&length=L[&z=1]   one chunk of a result file
Every request must carry the header X-Token with the per-run token (made by the client, passed
to the pod as an environment variable); anything else gets 403.

Environment: HS_TOKEN (required), HS_PORT (8000), HS_WORK (the folder that plays the repository
root), HS_SETUP (packages to install first: "apt=a,b;pip=c==1,d==2"; empty for none), HS_DEVICE
(the --device given to bake.py: gpu on the pod, cpu in tests), HS_MODE (bake, or play: the game's
published files and tests are uploaded instead, and HS_SETUP may add npm=<package> and installs
Node first with pip, so the game can run in a browser on the pod's GPU).
Only the Python standard library: the pod starts it before anything is installed."""
import glob
import hashlib
import hmac
import json
import os
import re
import subprocess
import sys
import threading
import time
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

TOKEN = os.environ.get('HS_TOKEN', '')
PORT = int(os.environ.get('HS_PORT', '8000'))
WORK = os.path.abspath(os.environ.get('HS_WORK', '/work'))
SETUP = os.environ.get('HS_SETUP', '')
DEVICE = os.environ.get('HS_DEVICE', 'gpu')
LOG = os.path.join(WORK, 'job.log')
MAX_CHUNK = 32 << 20                       # no single request carries more than this
MODE = os.environ.get('HS_MODE', 'bake')
UPLOAD_DIRS = ('tools/bake/',)             # where uploads may go (the bake tools and the export)
RESULT_DIRS = ('assets/lightmaps/', 'tools/bake/cache/', 'shots/bake/')
if MODE == 'play':                         # the game itself: its published files, its tests, the driver
    UPLOAD_DIRS = ('index.html', 'styles.css', 'package.json', 'src/', 'assets/', 'vendor/', 'tools/serve.js',
                   'tools/gpu/', 'tests/e2e/')
    RESULT_DIRS = ('shots/gpu/',)

state = {'setup': 'running' if SETUP else 'done', 'job': 'idle', 'code': None, 'started': time.time(),
         'python': sys.executable}
lock = threading.Lock()
os.makedirs(WORK, exist_ok=True)
open(LOG, 'ab').close()


def log(line):
    with lock, open(LOG, 'ab') as f:
        f.write((line.rstrip('\n') + '\n').encode())


def run_logged(cmd, **kw):
    """Runs a fixed command, its output going to the log; returns the exit code."""
    with open(LOG, 'ab') as f:
        return subprocess.call(cmd, stdout=f, stderr=subprocess.STDOUT, cwd=WORK, **kw)


def setup():
    """Installs what the bake needs (the X/GL libraries the bpy wheel loads even without a screen,
    and bpy itself) into a virtual environment, while the client is still uploading."""
    try:
        parts = dict(p.split('=', 1) for p in SETUP.split(';') if '=' in p)
        apt = [x for x in parts.get('apt', '').split(',') if x]
        pip = [x for x in parts.get('pip', '').split(',') if x]
        npm = [x for x in parts.get('npm', '').split(',') if x]
        t0 = time.time()
        if apt:
            log('[setup] apt-get install ' + ' '.join(apt))
            env = dict(os.environ, DEBIAN_FRONTEND='noninteractive')
            if run_logged(['apt-get', 'update', '-qq'], env=env) or \
               run_logged(['apt-get', 'install', '-y', '-qq', '--no-install-recommends'] + apt, env=env):
                raise RuntimeError('apt-get failed')
        if pip:
            venv = os.path.join(WORK, '.venv')
            log('[setup] pip install ' + ' '.join(pip))
            if run_logged([sys.executable, '-m', 'venv', venv]) or \
               run_logged([os.path.join(venv, 'bin', 'pip'), 'install', '-q', '--no-cache-dir',
                           '--disable-pip-version-check'] + pip):
                raise RuntimeError('pip install failed')
            state['python'] = os.path.join(venv, 'bin', 'python')
            # (Node from PyPI, nodejs-wheel-binaries: node and npm sit inside the package)
            found = sorted(glob.glob(os.path.join(venv, 'lib', 'python*', 'site-packages', 'nodejs_wheel', 'bin', 'node')))
            if found:
                state['node'] = found[0]
        if npm and 'node' not in state:
            raise RuntimeError('npm packages asked for, but no Node was installed (pip=nodejs-wheel-binaries)')
        if npm:
            # the npm packages into WORK/node_modules, where the tests' require() finds them; then
            # the browser Playwright drives, with the system libraries it needs (apt, as root)
            log('[setup] npm install ' + ' '.join(npm))
            env = dict(os.environ, DEBIAN_FRONTEND='noninteractive', PATH=os.path.dirname(state['node']) + ':' + os.environ.get('PATH', ''))
            # (npm's own script, run by that node: the wheel's bin/npm is a copy that cannot find npm)
            npm_cli = os.path.join(os.path.dirname(os.path.dirname(state['node'])), 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')
            if run_logged([state['node'], npm_cli, 'install', '--prefix', WORK, '--no-save', '--no-package-lock', '--no-audit', '--no-fund'] + npm, env=env) or \
               run_logged([state['node'], os.path.join(WORK, 'node_modules', 'playwright', 'cli.js'), 'install', '--with-deps', 'chromium'], env=env):
                raise RuntimeError('npm or the browser install failed')
        if os.path.exists('/usr/bin/nvidia-smi'):
            run_logged(['nvidia-smi', '--query-gpu=name,memory.total,driver_version', '--format=csv,noheader'])
        log(f'[setup] done in {time.time() - t0:.0f} s')
        state['setup'] = 'done'
    except Exception as e:                  # noqa: BLE001 (any failure ends the setup, visibly)
        log(f'[setup] FAILED: {e}')
        state['setup'] = 'failed'


def safe_path(rel, allowed):
    """A path inside WORK under one of the allowed folders, or None."""
    if not rel or rel.startswith('/') or '\\' in rel or '\0' in rel:
        return None
    norm = os.path.normpath(rel)
    # a folder (ending in /) allows what is under it; a file name allows that file only
    if norm.startswith('..') or not any(norm.startswith(d) if d.endswith('/') else norm == d for d in allowed):
        return None
    full = os.path.join(WORK, norm)
    if not os.path.realpath(full).startswith(os.path.realpath(WORK) + os.sep):
        return None
    return full


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def start_play(req):
    """HS_MODE=play: runs the uploaded driver tools/gpu/play.js (frame times, then the story) with
    checked numbers only."""
    q = str(req.get('q', 'medium,ultra'))
    if not re.fullmatch(r'(low|medium|high|ultra)(,(low|medium|high|ultra)){0,3}', q):
        return 400, {'error': 'bad q'}
    args = ['--q', q]
    for key, lo, hi in (('w', 320, 7680), ('h', 240, 4320)):
        v = req.get(key, 1920 if key == 'w' else 1080)
        if not isinstance(v, int) or isinstance(v, bool) or not lo <= v <= hi:
            return 400, {'error': f'bad {key}'}
        args += ['--' + key, str(v)]
    with lock:
        if state['setup'] != 'done':
            return 409, {'error': f"setup is {state['setup']}"}
        if state['job'] == 'running':
            return 409, {'error': 'a job is running'}
        if not os.path.exists(os.path.join(WORK, 'tools', 'gpu', 'play.js')):
            return 409, {'error': 'tools/gpu/play.js has not been uploaded'}
        state['job'], state['code'] = 'running', None
    cmd = [state.get('node', 'node'), os.path.join('tools', 'gpu', 'play.js')] + args
    env = dict(os.environ, PATH=os.path.dirname(state.get('node', '/usr/bin/node')) + ':' + os.environ.get('PATH', ''))
    for k in ('HS_TOKEN', 'HS_SERVER'):
        env.pop(k, None)                    # the browser and the game need neither

    def run():
        t0 = time.time()
        log('[job] ' + ' '.join(cmd[1:]))
        code = run_logged(cmd, env=env)
        log(f'[job] exit {code} after {time.time() - t0:.0f} s')
        state['code'], state['job'] = code, 'done' if code == 0 else 'failed'
    threading.Thread(target=run, daemon=True).start()
    return 200, {'started': args}


def start_job(req):
    if MODE == 'play':
        return start_play(req)
    zone = str(req.get('zone', ''))
    if not re.fullmatch(r'[A-Za-z][A-Za-z0-9_]{0,40}', zone):
        return 400, {'error': 'bad zone'}
    args = ['--zone', zone, '--device', DEVICE]
    for key, flag, lo, hi in (('samples', '--samples', 1, 4096), ('probeSamples', '--probe-samples', 1, 16384)):
        if key in req:
            v = req[key]
            if not isinstance(v, int) or isinstance(v, bool) or not lo <= v <= hi:
                return 400, {'error': f'bad {key}'}
            args += [flag, str(v)]
    args += ['--force'] if req.get('force') is True else []
    args += ['--reference'] if req.get('reference') is True else []
    with lock:
        if state['setup'] != 'done':
            return 409, {'error': f"setup is {state['setup']}"}
        if state['job'] == 'running':
            return 409, {'error': 'a job is running'}
        if not os.path.exists(os.path.join(WORK, 'tools', 'bake', 'bake.py')):
            return 409, {'error': 'tools/bake/bake.py has not been uploaded'}
        state['job'], state['code'] = 'running', None
    cmd = [state['python'], '-I', '-u', os.path.join('tools', 'bake', 'bake.py')] + args

    def run():
        t0 = time.time()
        log('[job] ' + ' '.join(cmd[1:]))
        code = run_logged(cmd, env=dict(os.environ, PYTHONUNBUFFERED='1'))
        log(f'[job] exit {code} after {time.time() - t0:.0f} s')
        state['code'], state['job'] = code, 'done' if code == 0 else 'failed'
    threading.Thread(target=run, daemon=True).start()
    return 200, {'started': args}


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):              # quiet: the client reads our own log instead
        pass

    def reply(self, code, body, ctype='application/json', headers=None):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        if n > MAX_CHUNK + 1024:
            self.close_connection = True    # (its body is not read: the connection cannot be reused)
            raise ValueError('too large')
        return self.rfile.read(n) if n else b''

    def authorised(self):
        # compare_digest: the time taken does not tell how much of a guess was right
        if TOKEN and hmac.compare_digest(self.headers.get('X-Token', ''), TOKEN):
            return True
        n = int(self.headers.get('Content-Length') or 0)
        if 0 < n <= MAX_CHUNK + 1024:
            self.rfile.read(n)              # drain, so the connection stays usable
        self.reply(403, {'error': 'bad token'})
        return False

    def route(self, method):
        if not self.authorised():
            return
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            # the body is always read first: a refused request must not leave it on the connection
            self.data = self.body()
            fn = getattr(self, f'{method}_{u.path.strip("/") or "status"}', None)
            if fn is None:
                return self.reply(404, {'error': 'no such action'})
            fn(q)
        except (ValueError, KeyError, OSError) as e:
            self.reply(400, {'error': type(e).__name__ + ': ' + str(e)[:200]})

    def do_GET(self):
        self.route('get')

    def do_PUT(self):
        self.route('put')

    def do_POST(self):
        self.route('post')

    def get_status(self, q):
        self.reply(200, {'setup': state['setup'], 'job': state['job'], 'code': state['code'],
                         'logSize': os.path.getsize(LOG), 'uptime': round(time.time() - state['started'])})

    def put_upload(self, q):
        path = safe_path(q.get('path', ''), UPLOAD_DIRS)
        if not path:
            return self.reply(400, {'error': 'path not allowed'})
        offset = int(q.get('offset', '0'))
        data = self.data
        if q.get('z') == '1':
            data = zlib.decompress(data)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'r+b' if offset and os.path.exists(path) else 'wb') as f:
            if offset and f.seek(0, 2) != offset:
                return self.reply(409, {'error': 'offset does not follow the data sent so far', 'size': f.tell()})
            f.seek(offset)
            f.write(data)
            f.truncate()
        self.reply(200, {'size': os.path.getsize(path)})

    def get_hash(self, q):
        path = safe_path(q.get('path', ''), UPLOAD_DIRS + RESULT_DIRS)
        if not path or not os.path.isfile(path):
            return self.reply(404, {'error': 'no such file'})
        self.reply(200, {'size': os.path.getsize(path), 'sha256': sha256(path)})

    def post_start(self, q):
        req = json.loads(self.data or b'{}')
        code, out = start_job(req if isinstance(req, dict) else {})
        self.reply(code, out)

    def get_log(self, q):
        offset = max(0, int(q.get('offset', '0')))
        with open(LOG, 'rb') as f:
            f.seek(offset)
            data = f.read(1 << 20)
        self.reply(200, data, 'text/plain; charset=utf-8', {'X-Log-Size': str(os.path.getsize(LOG))})

    def get_results(self, q):
        zone = q.get('zone', '')
        if not re.fullmatch(r'[A-Za-z][A-Za-z0-9_]{0,40}', zone):
            return self.reply(400, {'error': 'bad zone'})
        files = []
        tops = ('shots/gpu',) if MODE == 'play' else (f'assets/lightmaps/{zone}', f'tools/bake/cache/{zone}', 'shots/bake')
        for top in tops:
            for d, _, names in os.walk(os.path.join(WORK, top)):
                for n in sorted(names):
                    full = os.path.join(d, n)
                    rel = os.path.relpath(full, WORK)
                    if n in ('scene.glb', 'scene.json') or (top == 'shots/bake' and not n.startswith(zone)):
                        continue                  # the export was sent by the client, it has it
                    files.append({'path': rel, 'size': os.path.getsize(full), 'sha256': sha256(full)})
        self.reply(200, {'files': files})

    def get_download(self, q):
        path = safe_path(q.get('path', ''), RESULT_DIRS)
        if not path or not os.path.isfile(path):
            return self.reply(404, {'error': 'no such file'})
        offset, length = int(q.get('offset', '0')), min(int(q.get('length', str(8 << 20))), MAX_CHUNK)
        with open(path, 'rb') as f:
            f.seek(offset)
            data = f.read(length)
        if q.get('z') == '1':
            data = zlib.compress(data, 6)
        self.reply(200, data, 'application/octet-stream')


def main():
    if not TOKEN or len(TOKEN) < 16:
        sys.exit('HS_TOKEN (at least 16 characters) is required')
    log(f'[server] listening on port {PORT}, work folder {WORK}')
    if SETUP:
        threading.Thread(target=setup, daemon=True).start()
    ThreadingHTTPServer(('0.0.0.0', PORT), Handler).serve_forever()


if __name__ == '__main__':
    main()
