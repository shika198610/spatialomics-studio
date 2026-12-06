"""Bounded, in-process status for local analysis and import jobs."""
from contextvars import ContextVar
from dataclasses import dataclass
from threading import Lock
from time import monotonic
import re

TOKEN = re.compile(r"[0-9a-f]{32}")
TERMINAL = {"completed", "failed", "cancelled"}


@dataclass
class Task:
    operation: str
    parameters: dict
    created: float
    status: str = "queued"
    stage: str = "queued"
    detail: str | None = None
    completed: int = 0
    total: int | None = None
    items: tuple[int,int] | None = None
    finished: float | None = None
    error: dict | None = None
    result: dict | None = None


class TaskStore:
    def __init__(self):
        self._lock = Lock()
        self._tasks = {}

    def create(self, key, operation, params):
        now = monotonic()
        with self._lock:
            self._tasks = {k:v for k,v in self._tasks.items() if v.finished is None or now-v.finished < 600}
            if key in self._tasks or sum(task.finished is None for task in self._tasks.values()) >= 24:
                return None
            if len(self._tasks) >= 80:
                oldest = next((k for k,v in self._tasks.items() if v.finished is not None), None)
                if oldest is not None:
                    del self._tasks[oldest]
            task = Task(operation, params, now)
            self._tasks[key] = task
            return task

    def snapshot(self, key):
        with self._lock:
            task = self._tasks.get(key)
            if task is None:
                return None
            return {"operation":task.operation, "parameters":task.parameters, "status":task.status,
                    "stage":task.stage, "detail":task.detail, "completed":task.completed, "total":task.total, "items":task.items,
                    "elapsed_ms":round(1000*((task.finished or monotonic())-task.created)),
                    "error":task.error, "result":task.result}

    def start(self, task):
        with self._lock:
            if task.status != "queued":
                return False
            task.status,task.stage = "running","verifying"
            return True

    def set(self, task, **changes):
        with self._lock:
            for key,value in changes.items():
                setattr(task,key,value)

    def finish(self, task, error=None, result=None):
        with self._lock:
            task.status = "failed" if error else "completed"
            task.error,task.result,task.finished = error,result,monotonic()
            if not error and task.total is not None:
                task.completed = task.total

    def cancel(self, key):
        with self._lock:
            task = self._tasks.get(key)
            if task is None or task.status != "queued":
                return False
            task.status,task.finished = "cancelled",monotonic()
            return True

    def cancelled(self, task):
        with self._lock:
            return task.status == "cancelled"


tasks = TaskStore()
current = ContextVar("studio_task", default=None)


def stage(name, detail=None):
    task = current.get()
    if task:
        tasks.set(task,stage=name,detail=detail,items=None)


def stage_items(completed, total):
    task = current.get()
    if task:
        tasks.set(task,items=(completed,total))


def steps(total):
    task = current.get()
    if task:
        tasks.set(task,total=total,completed=0)


def step_done():
    task = current.get()
    if task:
        tasks.set(task,completed=task.completed+1)
