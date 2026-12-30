#!/usr/bin/env bash
# Starts and stops the Steel app replicas on demand (ADR 0107).
#
#   autoscale.sh tick       # one decision; cron runs it every minute
#   autoscale.sh status     # settings, replicas, CPU and the last decisions
#   autoscale.sh force <n>  # keep exactly <n> replicas on, until `auto`
#   autoscale.sh auto       # back to scaling by load
#   autoscale.sh install    # copy to DEPLOY_DIR and add the crontab line
#
# scripts/deploy.sh sources this file for the lock and the replica list, and
# installs it on the host at the end of each deploy. The replicas are the
# containers docker compose already created for steel-app, steel-app-2, ...:
# this script only runs `docker start` and `docker stop` on them, so it never
# picks an image or reads a secret.
#
# CPU is measured in percent of ONE core, averaged since the previous tick
# (cgroup cpu.stat): a replica is one Node process and saturates one core, no
# matter how many the host has.
#
# Settings, read from DEPLOY_DIR/.env (the environment wins):
#   STEEL_REPLICAS_MIN        replicas always on (default 2)
#   STEEL_REPLICAS_MAX        most replicas on at once (default 3)
#   STEEL_SCALE_UP_CPU        average CPU % that asks for one more (default 60)
#   STEEL_SCALE_UP_SECONDS    for how long (default 60)
#   STEEL_SCALE_DOWN_CPU      average CPU % that asks for one less (default 20)
#   STEEL_SCALE_DOWN_SECONDS  for how long (default 900)
#   STEEL_SCALE_MIN_FREE_MB   available RAM needed to start one (default 1536)
#   STEEL_SCALE_DRAIN_SECONDS time a stopping replica gets to finish (default 120)
set -euo pipefail

AUTOSCALE_SOURCE=$(realpath "${BASH_SOURCE[0]}")
DEPLOY_DIR="${DEPLOY_DIR:-/var/www/steel}"
NGINX_DIR="${NGINX_DIR:-/etc/nginx}"
APP_SERVICE_PATTERN='^steel-app(-[0-9]+)?$'
LOCK_FILE=".autoscale.lock"
STATE_FILE=".autoscale-state"
FORCE_FILE=".autoscale-force"
DRAIN_DIR=".draining"
SCALE_LOG="autoscale.log"
SCALE_LOG_MAX_BYTES=1048576
# A longer gap between ticks (deploy, host asleep) says nothing about now.
MAX_SAMPLE_SECONDS=300
# cron starts a tick up to a few seconds early or late.
TICK_SLACK_SECONDS=5
START_TIMEOUT_SECONDS=150

scale_log() { printf '%s [autoscale] %s\n' "$(date '+%F %T')" "$*"; }

read_setting() {
  local name="$1" fallback="$2" value="${!1:-}"
  if [[ -z "$value" && -f .env ]]; then
    value=$(sed -n "s/^${name}=//p" .env | tail -n 1 | tr -d "\"'[:space:]")
  fi
  if [[ -n "$value" && ! "$value" =~ ^[0-9]{1,6}$ ]]; then
    scale_log "ignoring ${name}='${value}': not a whole number" >&2
    value=''
  fi
  printf '%s' "$((10#${value:-$fallback}))"
}

# Without the nginx rules of infra/nginx, installed by root, stopped replicas
# cost some requests a 502 and a replica being stopped drops the ones it got.
nginx_ready() {
  grep -q '^upstream steel_app_without_1 ' "$NGINX_DIR/conf.d/steel-upstream.conf" 2>/dev/null &&
    grep -q '^ *proxy_next_upstream_tries 3;' "$NGINX_DIR/snippets/steel-locations.conf" 2>/dev/null
}

load_settings() {
  min_replicas=$(read_setting STEEL_REPLICAS_MIN 2)
  max_replicas=$(read_setting STEEL_REPLICAS_MAX 3)
  up_cpu=$(read_setting STEEL_SCALE_UP_CPU 60)
  up_seconds=$(read_setting STEEL_SCALE_UP_SECONDS 60)
  down_cpu=$(read_setting STEEL_SCALE_DOWN_CPU 20)
  down_seconds=$(read_setting STEEL_SCALE_DOWN_SECONDS 900)
  min_free_mb=$(read_setting STEEL_SCALE_MIN_FREE_MB 1536)
  drain_seconds=$(read_setting STEEL_SCALE_DRAIN_SECONDS 120)
  settings_note=''
  ((min_replicas >= 1)) || min_replicas=1
  ((max_replicas >= min_replicas)) || max_replicas=$min_replicas
  if ! nginx_ready; then
    min_replicas=$max_replicas
    settings_note="keeping ${max_replicas} on: the nginx rules of ADR 0107 are not installed on this host"
  fi
  forced=''
  if [[ -f "$FORCE_FILE" ]]; then
    forced=$(tr -dc '0-9' <"$FORCE_FILE")
    [[ "$forced" =~ ^[1-9]$ ]] || forced=''
  fi
}

# One line per replica, in order: "<service> <container id> <state> <pid>",
# where state is stopped, starting, healthy or broken.
list_replicas() {
  local id svc status health pid state
  docker ps -a --no-trunc \
    --filter "label=com.docker.compose.project.working_dir=${DEPLOY_DIR}" \
    --filter 'label=com.docker.compose.oneoff=False' \
    --format '{{.Label "com.docker.compose.service"}} {{.ID}}' |
    { grep -E "${APP_SERVICE_PATTERN%\$} " || true; } | sort -V |
    while read -r svc id; do
      read -r status health pid < <(docker inspect -f \
        '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}} {{.State.Pid}}' "$id") || continue
      case "$status:$health" in
        running:healthy | running:none) state=healthy ;;
        running:starting) state=starting ;;
        created:* | exited:* | dead:*) state=stopped ;;
        *) state=broken ;;
      esac
      printf '%s %s %s %s\n' "$svc" "$id" "$state" "$pid"
    done
}

# nginx sends nothing new to replica $1 until `undivert` (infra/nginx).
divert() {
  list_replicas | awk -v svc="$1" '$1 != svc && $3 == "healthy" { found = 1 } END { exit !found }' || return 0
  mkdir -p "$DRAIN_DIR"
  : >"${DRAIN_DIR}/$1"
  # Requests nginx had already picked this replica for.
  sleep 1
}
undivert() { rm -f "${DRAIN_DIR}/$1"; }

replica_state() { list_replicas | awk -v svc="$1" '$1 == svc { print $3 }'; }

now_usec() { printf '%s' "${EPOCHREALTIME//[!0-9]/}"; }

# CPU time used so far by the container of process $1, in microseconds.
cpu_usage_usec() {
  local group
  group=$(sed -n 's/^0:://p' "/proc/$1/cgroup" 2>/dev/null) || return 1
  awk '$1 == "usage_usec" { print $2; found = 1 } END { exit !found }' \
    "/sys/fs/cgroup${group}/cpu.stat" 2>/dev/null
}

available_mb() { awk '$1 == "MemAvailable:" { print int($2 / 1024) }' /proc/meminfo; }

# The whole policy, without side effects. Reads "<service> <state> <cpu>" per
# replica on stdin, cpu in tenths of a percent of one core or "-" when it has
# no full sample yet. Takes the settings plus now, elapsed, free_mb, hot_since
# and idle_since from the caller (seconds; 0 = not hot / not idle). Prints
# "<action>|<service>|<hot_since>|<idle_since>|<reason>|<message>".
decide() {
  local svc state cpu first='' first_state='' spare='' broken='' last_healthy=''
  local running=0 healthy=0 starting=0 unmeasured=0 total=0
  while read -r svc state cpu; do
    [[ -n "$svc" ]] || continue
    [[ -n "$first" ]] || { first=$svc; first_state=$state; }
    if [[ "$state" == stopped ]]; then
      spare=${spare:-$svc}
      continue
    fi
    running=$((running + 1))
    case "$state" in
      healthy)
        healthy=$((healthy + 1))
        [[ "$svc" == "$first" ]] || last_healthy=$svc
        if [[ "$cpu" == - ]]; then unmeasured=$((unmeasured + 1)); else total=$((total + cpu)); fi
        ;;
      starting) starting=$((starting + 1)) ;;
      *) [[ "$svc" == "$first" ]] || broken=$svc ;;
    esac
  done

  local hot=$hot_since idle=$idle_since
  hold() { printf 'hold|-|%s|%s|%s|%s\n' "$hot" "$idle" "$1" "$2"; }
  start_one() {
    if [[ -z "$spare" ]]; then
      hold no-spare "$1, but there is no stopped replica to start"
    elif ((free_mb < min_free_mb)); then
      hold low-memory "$1, but only ${free_mb} MB of RAM is available (${min_free_mb} MB needed): not starting ${spare}"
    else
      printf 'start|%s|0|0|start|%s: starting %s\n' "$spare" "$1" "$spare"
    fi
  }
  stop_one() {
    printf 'stop|%s|0|0|stop|%s: stopping %s\n' "$1" "$2" "$1"
  }

  if [[ -z "$first" ]]; then
    hot=0 idle=0
    hold no-replicas 'no app container found; run a deploy'
    return
  fi
  # A crash restarts by itself (restart: unless-stopped), so somebody stopped
  # it: a restore, for example. Starting replicas would undo that.
  if [[ "$first_state" == stopped ]]; then
    hot=0 idle=0
    hold paused "${first} is stopped on purpose; not scaling until it is back"
    return
  fi

  if ((starting > 0)); then
    hot=0 idle=0
    hold starting 'waiting for a replica to become healthy'
    return
  fi
  if [[ -n "$forced" ]]; then
    hot=0 idle=0
    if ((running < forced)); then
      start_one "forced to ${forced}, ${running} on"
    elif ((running > forced)) && [[ -n "${broken:-$last_healthy}" ]]; then
      stop_one "${broken:-$last_healthy}" "forced to ${forced}, ${running} on"
    else
      hold forced "forced to ${forced}"
    fi
    return
  fi

  if ((healthy < min_replicas && running < max_replicas)); then
    hot=0 idle=0
    start_one "${healthy} healthy, minimum ${min_replicas}"
    return
  fi
  if ((healthy == 0 || unmeasured > 0)); then
    hot=0 idle=0
    hold measuring 'waiting for a full CPU sample of every healthy replica'
    return
  fi

  local average=$((total / healthy)) cpu_text
  cpu_text="average CPU $((average / 10))% over ${healthy} healthy"
  if ((average >= up_cpu * 10)); then
    idle=0
    ((hot > 0)) || hot=$((now - elapsed))
    if ((now - hot < up_seconds - TICK_SLACK_SECONDS)); then
      hold busy "$cpu_text"
    elif ((running >= max_replicas)); then
      hold at-maximum "${cpu_text}, already at the maximum of ${max_replicas}"
    else
      start_one "$cpu_text"
    fi
    return
  fi
  hot=0
  if ((average >= down_cpu * 10)); then
    idle=0
    hold steady "$cpu_text"
    return
  fi
  ((idle > 0)) || idle=$((now - elapsed))
  local victim=${broken:-$last_healthy} healthy_after=$healthy
  [[ -n "$broken" ]] || healthy_after=$((healthy - 1))
  if ((running <= min_replicas || healthy_after < min_replicas)) || [[ -z "$victim" ]]; then
    hold steady "$cpu_text"
  elif ((now - idle < down_seconds - TICK_SLACK_SECONDS)); then
    hold idle "$cpu_text"
  elif ((total / healthy_after >= up_cpu * 10)); then
    hold steady "${cpu_text}; one less would be over the scale-up limit"
  else
    stop_one "$victim" "$cpu_text"
  fi
}

# Fills `replicas` (from list_replicas), `rows` (input of decide), `samples`
# (next state) and `elapsed` from the live containers and the last state.
measure() {
  local svc id state pid usage at previous_usage previous_at cpu
  replicas=$(list_replicas)
  rows='' samples='' elapsed=0
  while read -r svc id state pid; do
    [[ -n "$svc" ]] || continue
    cpu=-
    if [[ "$state" == healthy ]] && usage=$(cpu_usage_usec "$pid"); then
      at=$(now_usec)
      samples+="sample ${id} ${usage} ${at}"$'\n'
      read -r previous_usage previous_at <<<"$(state_value "sample ${id}")"
      if [[ -n "${previous_at:-}" ]] && ((at > previous_at && usage >= previous_usage &&
        at - previous_at <= MAX_SAMPLE_SECONDS * 1000000)); then
        cpu=$(((usage - previous_usage) * 1000 / (at - previous_at)))
        elapsed=$(((at - previous_at) / 1000000))
      fi
      previous_usage='' previous_at=''
    fi
    rows+="${svc} ${state} ${cpu}"$'\n'
  done <<<"$replicas"
}

state_value() {
  [[ -f "$STATE_FILE" ]] || return 0
  sed -n "s/^$1 //p" "$STATE_FILE" | tail -n 1
}

tick() {
  load_settings
  local now free_mb hot_since idle_since replicas rows samples elapsed
  now=$(date +%s)
  free_mb=$(available_mb)
  hot_since=$(state_value hot_since)
  idle_since=$(state_value idle_since)
  hot_since=${hot_since:-0} idle_since=${idle_since:-0}
  measure

  local action svc hot idle reason message id
  IFS='|' read -r action svc hot idle reason message < <(decide <<<"$rows")
  if [[ "$action" != hold || "$reason" != "$(state_value reason)" ]]; then
    scale_log "${message}"
    [[ -z "$settings_note" ]] || scale_log "$settings_note"
  fi
  printf 'reason %s\nhot_since %s\nidle_since %s\n%s' "$reason" "$hot" "$idle" "$samples" >"${STATE_FILE}.tmp"
  mv "${STATE_FILE}.tmp" "$STATE_FILE"

  id=$(awk -v svc="$svc" '$1 == svc { print $2 }' <<<"$replicas")
  case "$action" in
    start)
      divert "$svc"
      if ! docker start "$id" >/dev/null; then
        scale_log "ERROR: could not start ${svc}"
      elif wait_started "$svc"; then
        scale_log "${svc} is healthy and in the rotation"
      else
        scale_log "ERROR: ${svc} did not become healthy in ${START_TIMEOUT_SECONDS}s"
      fi
      undivert "$svc"
      ;;
    stop)
      # The requests it already has (an AI answer, an export) get the drain
      # time to finish, and open SSE streams reconnect to another replica.
      divert "$svc"
      if docker stop -t "$drain_seconds" "$id" >/dev/null; then
        scale_log "${svc} stopped"
      else
        scale_log "ERROR: could not stop ${svc}"
      fi
      undivert "$svc"
      ;;
  esac
}

wait_started() {
  local deadline=$((SECONDS + START_TIMEOUT_SECONDS)) state
  while ((SECONDS < deadline)); do
    state=$(replica_state "$1")
    [[ "$state" != healthy ]] || return 0
    [[ "$state" == starting ]] || return 1
    sleep 2
  done
  return 1
}

trim_log() {
  local size
  size=$(stat -c %s "$SCALE_LOG" 2>/dev/null || echo 0)
  ((size > SCALE_LOG_MAX_BYTES)) || return 0
  # Same file, not a new one: cron already has it open for appending.
  tail -n 2000 "$SCALE_LOG" >"${SCALE_LOG}.tmp" && cat "${SCALE_LOG}.tmp" >"$SCALE_LOG"
  rm -f "${SCALE_LOG}.tmp"
}

# The deploy and the ticks never overlap: both hold this lock while they work.
# Waits up to $1 seconds for it.
take_lock() {
  exec 9>"$LOCK_FILE"
  flock -w "$1" 9 || return 1
  # Left behind by a run that was killed.
  rm -rf "$DRAIN_DIR"
  trap 'rm -rf "$DRAIN_DIR"' EXIT
}

# How many replicas a deploy leaves on: what the load asked for before it.
wanted_replicas() {
  load_settings
  local running
  running=$(list_replicas | awk '$3 != "stopped"' | wc -l)
  if [[ -n "$forced" ]]; then
    printf '%s' "$forced"
  elif ((running < min_replicas)); then
    printf '%s' "$min_replicas"
  elif ((running > max_replicas)); then
    printf '%s' "$max_replicas"
  else
    printf '%s' "$running"
  fi
}

status() {
  load_settings
  local replicas rows samples elapsed svc state cpu
  measure
  if [[ -n "$forced" ]]; then
    printf 'mode      forced to %s (undo with: autoscale.sh auto)\n' "$forced"
  else
    printf 'mode      automatic\n'
  fi
  printf 'replicas  minimum %s, maximum %s\n' "$min_replicas" "$max_replicas"
  printf 'start at  %s%% of one core for %ss, with %s MB of RAM available (now %s MB)\n' \
    "$up_cpu" "$up_seconds" "$min_free_mb" "$(available_mb)"
  printf 'stop at   %s%% for %ss\n' "$down_cpu" "$down_seconds"
  [[ -z "$settings_note" ]] || printf 'note      %s\n' "$settings_note"
  while read -r svc state cpu; do
    [[ -n "$svc" ]] || continue
    if [[ "$cpu" == - ]]; then cpu=''; else cpu="CPU $((cpu / 10))%"; fi
    printf '  %-14s %-9s %s\n' "$svc" "$state" "$cpu"
  done <<<"$rows"
  [[ ! -s "$SCALE_LOG" ]] || { printf 'last decisions:\n'; tail -n 10 "$SCALE_LOG"; }
}

force() {
  [[ "${1:-}" =~ ^[1-9]$ ]] || { echo 'usage: autoscale.sh force <n>' >&2; exit 64; }
  printf '%s\n' "$1" >"$FORCE_FILE"
  echo "forced to $1; one replica changes per minute"
  nginx_ready ||
    echo 'WARNING: without the nginx rules of ADR 0107, stopped replicas cost some requests a 502' >&2
}

install_autoscale() {
  local target="${DEPLOY_DIR}/autoscale.sh" marker line current
  if [[ "$AUTOSCALE_SOURCE" != "$(realpath -m "$target")" ]]; then
    # A rename: a tick may be reading the old file right now.
    install -m 755 "$AUTOSCALE_SOURCE" "${target}.new" || return 1
    mv "${target}.new" "$target" || return 1
  fi
  command -v crontab >/dev/null || { scale_log 'crontab not found: the replicas will not scale'; return 1; }
  marker="# steel-autoscale ${DEPLOY_DIR}"
  line="* * * * * DEPLOY_DIR=${DEPLOY_DIR} ${target} tick >>${DEPLOY_DIR}/${SCALE_LOG} 2>&1 ${marker}"
  if ! current=$(LC_ALL=C crontab -l 2>&1); then
    [[ "$current" == *'no crontab for'* ]] || { scale_log "could not read the crontab: ${current}"; return 1; }
    current=''
  fi
  if grep -qxF "$line" <<<"$current"; then return 0; fi
  { grep -vF "$marker" <<<"$current" || true; printf '%s\n' "$line"; } | sed '/^$/d' | crontab -
  scale_log "crontab line installed for ${DEPLOY_DIR}"
}

autoscale_main() {
  cd "$DEPLOY_DIR" || { scale_log "DEPLOY_DIR '${DEPLOY_DIR}' does not exist"; exit 1; }
  case "${1:-}" in
    tick)
      take_lock 0 || exit 0
      set -E
      trap 'scale_log "ERROR: tick failed at line ${LINENO}" >&2' ERR
      trim_log
      tick
      ;;
    status) status ;;
    force) force "${2:-}" ;;
    auto) rm -f "$FORCE_FILE"; echo 'scaling by load again' ;;
    install) install_autoscale ;;
    *) sed -n '2,8p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 64 ;;
  esac
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then autoscale_main "$@"; fi
