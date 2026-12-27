# Prepares OpenTelemetry for the Python that $1 (a command) will use, outside of the app's own
# packages. Prints the folder to put on PYTHONPATH; prints nothing and says why if it can't.
say() { echo "traceblood: $*" >&2; }
cmd=$(command -v "$1") || { say "can't find $1"; exit 0; }
case ${cmd##*/} in
    python*) py=$cmd ;;
    *)
        # A script such as uvicorn names its Python on its first line.
        py=$(head -c 512 "$cmd" 2>/dev/null | LC_ALL=C sed -n '1s/^#! *//p')
        case $py in */env\ *) py=${py#* } ;; esac
        py=${py%% *}
        case ${py##*/} in
            python*) ;;
            sh) py=$(dirname "$cmd")/python ;; # a long path makes installers write a shell stub
            *) say "$1 doesn't look like Python, so it runs without tracing"; exit 0 ;;
        esac ;;
esac
tag=$("$py" -c 'import sys, platform
if sys.version_info < (3, 10): sys.exit(1)
print("%d.%d-%s-%s" % (*sys.version_info[:2], platform.system().lower(), platform.machine()))' 2>/dev/null) || { say "$py is not Python 3.10 or newer, so the app runs without tracing"; exit 0; }
home=${TRACEBLOOD_HOME:-$HOME/.traceblood}/python/$tag-3
# Apps often start together: one fetches, the others wait. A lock left by a crash is ignored in the end.
waited=0
mkdir -p "${home%/*}"
until [ -f "$home/ready" ] || mkdir "$home.lock" 2>/dev/null; do
    [ $waited -eq 0 ] && say "waiting for another start to fetch OpenTelemetry"
    [ $waited -ge 300 ] && break
    sleep 1; waited=$((waited + 1))
done
new=$home.new.$$
if [ ! -f "$home/ready" ]; then
    trap 'rm -rf "$new" "$home.lock"' EXIT
    trap 'exit 1' INT TERM
    say "first run with Python ${tag%%-*}: fetching OpenTelemetry into $home"
    mkdir -p "$new/packages" "$new/start" || exit 0
    # One minor version of the AI tracers together: each only works with its own helper package.
    set -- opentelemetry-distro opentelemetry-exporter-otlp-proto-http opentelemetry-instrumentation-google-genai==1.4b0
    for lib in openai anthropic openai-agents langchain; do set -- "$@" "opentelemetry-instrumentation-genai-$lib==1.4b0"; done
    for lib in fastapi starlette flask django aiohttp-client aiohttp-server tornado requests httpx urllib urllib3 grpc sqlalchemy sqlite3 psycopg psycopg2 asyncpg pymysql mysqlclient pymongo redis celery kafka-python pika botocore; do set -- "$@" "opentelemetry-instrumentation-$lib"; done
    if "$py" -m pip --version >/dev/null 2>&1; then "$py" -m pip install -q --disable-pip-version-check --no-warn-conflicts --target "$new/packages" "$@" >&2 || fail=1
    elif command -v uv >/dev/null; then uv pip install -q --python "$py" --target "$new/packages" "$@" >&2 || fail=1
    else say "neither pip nor uv is available for $py"; fail=1; fi
    if [ "${fail:-}" ]; then say "couldn't fetch OpenTelemetry, so the app runs without tracing"; exit 0; fi
    cat > "$new/start/sitecustomize.py" <<'PY'
"""Starts OpenTelemetry in the app's Python. Whatever goes wrong here, the app must still start."""
import os
import sys

_here = os.path.dirname(os.path.abspath(__file__))
sys.path[:] = [p for p in sys.path if os.path.abspath(p or ".") != _here]
_this = sys.modules.pop("sitecustomize", None)
try:  # the one this file stands in front of, if there is one
    import sitecustomize  # noqa: F401
except ImportError:
    pass
if _this is not None:  # Python insists on finding it there afterwards
    sys.modules.setdefault("sitecustomize", _this)
if not os.environ.get("TRACEBLOOD_OFF"):
    # Last, so the app's own versions of shared packages win.
    sys.path.append(os.path.join(os.path.dirname(_here), "packages"))
    try:
        import logging

        logging.getLogger("opentelemetry.exporter").setLevel(logging.CRITICAL)
        from opentelemetry.instrumentation.auto_instrumentation import initialize

        initialize()
    except Exception as e:  # noqa: BLE001
        print(f"traceblood: this app runs without tracing: {type(e).__name__}: {e}", file=sys.stderr)
PY
    touch "$new/ready"
    rm -rf "$home"; mv "$new" "$home"
fi
[ -f "$home/ready" ] && printf '%s' "$home/start"
