import json
import logging
import os
import signal
import threading
from datetime import datetime, timezone
from typing import Any, Dict, Optional
from uuid import UUID, uuid4

import redis

from engine.scanner import scan_fixtures


TASK_QUEUE = "scan_tasks"
PROCESSING_QUEUE = "scan_tasks_processing"
RESULT_QUEUE = "scan_findings"
MAX_ATTEMPTS = 3
MAX_KEYWORDS = 100
TASK_DONE_PREFIX = "darkwatch:scan-done:"
TASK_LOCK_PREFIX = "darkwatch:scan-lock:"
TASK_DONE_TTL_SECONDS = 86400
TASK_LOCK_TTL_SECONDS = 300
logger = logging.getLogger("darkwatch.scanner")


class TaskValidationError(ValueError):
    pass


def _validate_uuid(value: Any, field: str) -> str:
    if not isinstance(value, str):
        raise TaskValidationError(f"{field} must be a UUID.")
    try:
        return str(UUID(value))
    except ValueError as error:
        raise TaskValidationError(f"{field} must be a UUID.") from error


def validate_task(payload: Any) -> Dict[str, Any]:
    if not isinstance(payload, dict):
        raise TaskValidationError("Task must be an object.")
    if set(payload) - {"scan_id", "keywords", "attempt"}:
        raise TaskValidationError("Task contains unsupported fields.")
    scan_id = _validate_uuid(payload.get("scan_id"), "scan_id")
    values = payload.get("keywords")
    if not isinstance(values, list) or len(values) > MAX_KEYWORDS:
        raise TaskValidationError("Task keywords must be a list of at most 100 terms.")

    keywords = []
    seen_ids = set()
    seen_values = set()
    for item in values:
        if not isinstance(item, dict):
            raise TaskValidationError("Each task keyword must include an id and value.")
        keyword_id = _validate_uuid(item.get("id"), "keyword id")
        value = item.get("value")
        if not isinstance(value, str) or not value.strip() or len(value.strip()) > 100:
            raise TaskValidationError("Each keyword must contain 1 to 100 characters.")
        if any(ord(character) < 32 or ord(character) == 127 for character in value):
            raise TaskValidationError("Keywords cannot contain control characters.")
        folded_value = value.strip().casefold()
        if keyword_id in seen_ids or folded_value in seen_values:
            continue
        seen_ids.add(keyword_id)
        seen_values.add(folded_value)
        keywords.append({"id": keyword_id, "value": value.strip()})

    attempt = payload.get("attempt", 0)
    if not isinstance(attempt, int) or isinstance(attempt, bool) or attempt < 0:
        raise TaskValidationError("Task attempt must be a non-negative integer.")
    return {"scan_id": scan_id, "keywords": keywords, "attempt": attempt}


def execute_task(payload: Any) -> Dict[str, Any]:
    task = validate_task(payload)
    started_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    keyword_ids = {item["value"].casefold(): item["id"] for item in task["keywords"]}
    matches = scan_fixtures(item["value"] for item in task["keywords"])
    findings = []
    for match in matches:
        finding = dict(match)
        finding["scan_id"] = task["scan_id"]
        finding["keyword_id"] = keyword_ids[match["keyword"].casefold()]
        findings.append(finding)
    completed_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    return {
        "scan_id": task["scan_id"],
        "status": "completed",
        "sources_checked": _fixture_source_count(),
        "matches_found": len(findings),
        "findings": findings,
        "started_at": started_at,
        "completed_at": completed_at,
    }


def _fixture_source_count() -> int:
    from pathlib import Path

    fixtures_dir = Path(__file__).resolve().parents[1] / "fixtures"
    return sum(
        entry.is_file() and entry.suffix.lower() in {".html", ".txt"}
        for entry in fixtures_dir.iterdir()
    )


def _result_failure(scan_id: str, message: str) -> Dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    return {
        "scan_id": scan_id,
        "status": "failed",
        "sources_checked": 0,
        "matches_found": 0,
        "findings": [],
        "error": message,
        "started_at": now,
        "completed_at": now,
    }


def _result_running(scan_id: str, started_at: str) -> Dict[str, Any]:
    return {
        "scan_id": scan_id,
        "status": "running",
        "sources_checked": 0,
        "matches_found": 0,
        "findings": [],
        "started_at": started_at,
        "completed_at": started_at,
    }


def _mark_task_done(redis_client: Any, scan_id: str) -> None:
    redis_client.set(
        f"{TASK_DONE_PREFIX}{scan_id}",
        "1",
        ex=TASK_DONE_TTL_SECONDS,
    )


def _release_task_lock(redis_client: Any, scan_id: str, token: str) -> None:
    script = (
        "if redis.call('get', KEYS[1]) == ARGV[1] then "
        "return redis.call('del', KEYS[1]) else return 0 end"
    )
    redis_client.eval(script, 1, f"{TASK_LOCK_PREFIX}{scan_id}", token)


def _publish_failure(redis_client: Any, raw_message: str, attempt: int) -> None:
    try:
        payload = json.loads(raw_message)
        task = validate_task(payload)
    except (json.JSONDecodeError, TaskValidationError):
        logger.error("Discarding invalid scan task.")
        return

    next_attempt = max(task["attempt"], attempt) + 1
    if next_attempt < MAX_ATTEMPTS:
        payload["attempt"] = next_attempt
        redis_client.lpush(TASK_QUEUE, json.dumps(payload))
        logger.warning(
            "Retrying scan task %s (attempt %s).",
            task["scan_id"],
            next_attempt + 1,
        )
        return

    redis_client.lpush(
        RESULT_QUEUE,
        json.dumps(_result_failure(task["scan_id"], "Local scan processing failed after retries.")),
    )
    _mark_task_done(redis_client, task["scan_id"])
    logger.error("Scan task %s exhausted its retry limit.", task["scan_id"])


def _publish_invalid_task(redis_client: Any, raw_message: str) -> None:
    try:
        payload = json.loads(raw_message)
        scan_id = _validate_uuid(payload.get("scan_id"), "scan_id")
    except (json.JSONDecodeError, AttributeError, TaskValidationError):
        logger.error("Discarding invalid scan task without a usable scan ID.")
        return
    redis_client.lpush(
        RESULT_QUEUE,
        json.dumps(_result_failure(scan_id, "Scan task validation failed.")),
    )
    _mark_task_done(redis_client, scan_id)
    logger.error("Published a failed result for an invalid scan task.")


def recover_in_flight(redis_client: Any) -> None:
    while True:
        raw_message = redis_client.rpop(PROCESSING_QUEUE)
        if raw_message is None:
            return
        redis_client.lpush(TASK_QUEUE, raw_message)


def process_task_message(
    redis_client: Any,
    raw_message: str,
    stop_event: Optional[threading.Event] = None,
) -> None:
    try:
        payload = json.loads(raw_message)
        task = validate_task(payload)
    except (json.JSONDecodeError, TaskValidationError) as error:
        logger.error("Discarding invalid scan task: %s", error)
        _publish_invalid_task(redis_client, raw_message)
        return

    scan_id = task["scan_id"]
    done_key = f"{TASK_DONE_PREFIX}{scan_id}"
    if redis_client.get(done_key):
        logger.info("Skipping already completed scan task %s.", scan_id)
        return

    lock_key = f"{TASK_LOCK_PREFIX}{scan_id}"
    lock_token = str(uuid4())
    if not redis_client.set(
        lock_key,
        lock_token,
        nx=True,
        ex=TASK_LOCK_TTL_SECONDS,
    ):
        logger.info("Deferring duplicate in-progress scan task %s.", scan_id)
        redis_client.lpush(TASK_QUEUE, raw_message)
        if stop_event is not None:
            stop_event.wait(1)
        return

    attempt = task["attempt"]
    try:
        started_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        redis_client.lpush(
            RESULT_QUEUE,
            json.dumps(_result_running(scan_id, started_at)),
        )
        result = execute_task(task)
        redis_client.lpush(RESULT_QUEUE, json.dumps(result))
        _mark_task_done(redis_client, scan_id)
        logger.info("Completed local scan %s.", scan_id)
    except Exception:
        logger.exception("Local scan task %s failed.", scan_id)
        _publish_failure(redis_client, raw_message, attempt)
    finally:
        _release_task_lock(redis_client, scan_id, lock_token)


def run_worker(
    redis_client: Optional[Any] = None,
    stop_event: Optional[threading.Event] = None,
) -> None:
    if redis_client is None:
        redis_url = os.environ.get("REDIS_URL")
        if not redis_url:
            raise RuntimeError("REDIS_URL must be configured for the scanner worker.")
        redis_client = redis.Redis.from_url(
            redis_url,
            decode_responses=True,
            socket_connect_timeout=5,
            socket_timeout=10,
            health_check_interval=30,
        )
    if stop_event is None:
        stop_event = threading.Event()

    redis_client.ping()
    recover_in_flight(redis_client)
    logger.info("Scanner worker ready; consuming local-only scan tasks.")

    while not stop_event.is_set():
        try:
            raw_message = redis_client.brpoplpush(
                TASK_QUEUE, PROCESSING_QUEUE, timeout=5
            )
        except redis.exceptions.RedisError:
            logger.exception("Redis task queue read failed.")
            stop_event.wait(1)
            continue
        if raw_message is None:
            continue
        try:
            process_task_message(redis_client, raw_message, stop_event)
        finally:
            redis_client.lrem(PROCESSING_QUEUE, 1, raw_message)


def main() -> None:
    logging.basicConfig(
        level=os.environ.get("LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    stop_event = threading.Event()

    def request_shutdown(signum: int, frame: Any) -> None:
        logger.info("Shutdown requested.")
        stop_event.set()

    signal.signal(signal.SIGINT, request_shutdown)
    signal.signal(signal.SIGTERM, request_shutdown)
    run_worker(stop_event=stop_event)


if __name__ == "__main__":
    main()
