import unittest
import json
import threading
from uuid import uuid4

from workers.redis_worker import (
    PROCESSING_QUEUE,
    RESULT_QUEUE,
    TASK_QUEUE,
    TaskValidationError,
    _publish_failure,
    _publish_invalid_task,
    execute_task,
    run_worker,
    validate_task,
)


class FakeRedis:
    def __init__(self):
        self.messages = []
        self.lists = {}
        self.values = {}
        self.stop_event = None

    def rpush(self, queue, message):
        self.lists.setdefault(queue, []).append(message)
        self.messages.append((queue, json.loads(message)))

    def lpush(self, queue, message):
        self.lists.setdefault(queue, []).insert(0, message)
        self.messages.append((queue, json.loads(message)))

    def rpop(self, queue):
        values = self.lists.setdefault(queue, [])
        return values.pop() if values else None

    def brpoplpush(self, source, destination, timeout):
        message = self.rpop(source)
        if message is None:
            return None
        self.lpush(destination, message)
        if self.stop_event is not None:
            self.stop_event.set()
        return message

    def lrem(self, queue, count, message):
        values = self.lists.setdefault(queue, [])
        if message in values:
            values.remove(message)
            return 1
        return 0

    def get(self, key):
        return self.values.get(key)

    def set(self, key, value, nx=False, ex=None):
        if nx and key in self.values:
            return False
        self.values[key] = value
        return True

    def eval(self, script, number_of_keys, key, token):
        if self.values.get(key) == token:
            del self.values[key]
            return 1
        return 0

    def ping(self):
        return True


class RedisWorkerTests(unittest.TestCase):
    def test_task_validation_rejects_paths_and_non_uuid_ids(self):
        with self.assertRaises(TaskValidationError):
            validate_task(
                {
                    "scan_id": str(uuid4()),
                    "keywords": [{"id": "not-an-id", "value": "Acme"}],
                }
            )

        with self.assertRaises(TaskValidationError):
            validate_task(
                {
                    "scan_id": str(uuid4()),
                    "keywords": [{"id": str(uuid4()), "value": "../fixtures"}],
                    "fixture_path": "C:/outside",
                }
            )

    def test_execution_returns_sanitized_findings_with_scan_and_keyword_ids(self):
        scan_id = str(uuid4())
        keyword_id = str(uuid4())
        result = execute_task(
            {
                "scan_id": scan_id,
                "keywords": [{"id": keyword_id, "value": "Acme Corporation"}],
            }
        )

        self.assertEqual(result["status"], "completed")
        self.assertEqual(result["sources_checked"], 5)
        self.assertGreater(result["matches_found"], 0)
        self.assertTrue(all(finding["scan_id"] == scan_id for finding in result["findings"]))
        self.assertTrue(
            all(finding["keyword_id"] == keyword_id for finding in result["findings"])
        )
        self.assertTrue(all("<" not in finding["snippet"] for finding in result["findings"]))

    def test_deduplicates_task_keywords_by_id(self):
        keyword_id = str(uuid4())
        task = validate_task(
            {
                "scan_id": str(uuid4()),
                "keywords": [
                    {"id": keyword_id, "value": "Acme Corporation"},
                    {"id": keyword_id, "value": "Acme Corporation"},
                ],
            }
        )

        self.assertEqual(len(task["keywords"]), 1)

    def test_worker_retries_up_to_limit_then_publishes_failed_result(self):
        scan_id = str(uuid4())
        payload = {
            "scan_id": scan_id,
            "keywords": [],
            "attempt": 0,
        }
        redis_client = FakeRedis()

        _publish_failure(redis_client, json.dumps(payload), 0)
        self.assertEqual(redis_client.messages[0][0], TASK_QUEUE)
        self.assertEqual(redis_client.messages[0][1]["attempt"], 1)

        exhausted = dict(payload, attempt=2)
        _publish_failure(redis_client, json.dumps(exhausted), 2)
        self.assertEqual(redis_client.messages[1][0], RESULT_QUEUE)
        self.assertEqual(redis_client.messages[1][1]["status"], "failed")
        self.assertEqual(redis_client.messages[1][1]["scan_id"], scan_id)

    def test_invalid_task_with_valid_scan_id_publishes_failed_status(self):
        scan_id = str(uuid4())
        redis_client = FakeRedis()
        _publish_invalid_task(
            redis_client,
            json.dumps({"scan_id": scan_id, "keywords": "invalid"}),
        )

        self.assertEqual(redis_client.messages[0][0], RESULT_QUEUE)
        self.assertEqual(redis_client.messages[0][1]["status"], "failed")
        self.assertEqual(redis_client.messages[0][1]["scan_id"], scan_id)

    def test_worker_consumes_task_and_delivers_running_and_findings_messages(self):
        scan_id = str(uuid4())
        keyword_id = str(uuid4())
        task = json.dumps(
            {
                "scan_id": scan_id,
                "keywords": [{"id": keyword_id, "value": "Acme Corporation"}],
            }
        )
        redis_client = FakeRedis()
        redis_client.lpush(TASK_QUEUE, task)
        stop_event = threading.Event()
        redis_client.stop_event = stop_event

        run_worker(redis_client, stop_event)

        self.assertEqual(redis_client.lists[TASK_QUEUE], [])
        self.assertEqual(redis_client.lists[PROCESSING_QUEUE], [])
        messages = [
            json.loads(message)
            for message in reversed(redis_client.lists[RESULT_QUEUE])
        ]
        self.assertEqual([message["status"] for message in messages], ["running", "completed"])
        completed = messages[1]
        self.assertEqual(completed["scan_id"], scan_id)
        self.assertGreater(completed["sources_checked"], 0)
        self.assertTrue(
            all(finding["keyword_id"] == keyword_id for finding in completed["findings"])
        )

        result_count = len(redis_client.lists[RESULT_QUEUE])
        redis_client.lpush(TASK_QUEUE, task)
        stop_event.clear()
        run_worker(redis_client, stop_event)
        self.assertEqual(len(redis_client.lists[RESULT_QUEUE]), result_count)


if __name__ == "__main__":
    unittest.main()
