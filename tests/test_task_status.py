import unittest

from backend.task_status import TaskStore


class TaskStatusTests(unittest.TestCase):
    def test_queued_can_cancel_and_never_start(self):
        store = TaskStore()
        task = store.create("earlier", "graph", {"k": 6})
        self.assertEqual(store.snapshot("earlier")["status"], "queued")
        self.assertTrue(store.cancel("earlier"))
        self.assertFalse(store.start(task))
        self.assertEqual(store.snapshot("earlier")["status"], "cancelled")

    def test_running_reports_real_work_and_terminal_state(self):
        store = TaskStore()
        task = store.create("current", "graph", {"k": 9})
        self.assertTrue(store.start(task))
        self.assertFalse(store.cancel("current"))
        store.set(task, stage="knn", items=(256, 3484), total=2, completed=0)
        running = store.snapshot("current")
        self.assertEqual((running["items"], running["completed"], running["parameters"]), ((256, 3484), 0, {"k":9}))
        store.finish(task, error={"code": "example", "message": "Demo failure"})
        failed = store.snapshot("current")
        self.assertEqual((failed["status"], failed["completed"]), ("failed", 0))
        self.assertGreaterEqual(failed["elapsed_ms"], running["elapsed_ms"])
