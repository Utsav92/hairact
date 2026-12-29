import json
import shutil
import sqlite3
import time
import uuid

from . import config


def _db():
    config.DATA.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(config.DATA / "hairact.db")
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, created REAL)")
    db.execute("CREATE TABLE IF NOT EXISTS results(id TEXT PRIMARY KEY, project_id TEXT REFERENCES projects(id) "
               "ON DELETE CASCADE, created REAL, kind TEXT, title TEXT, spec TEXT, metrics TEXT, favorite INTEGER)")
    return db


def new_project() -> str:
    pid = uuid.uuid4().hex
    (config.PROJECTS / pid).mkdir(parents=True)
    with _db() as db:
        db.execute("INSERT INTO projects VALUES(?,?)", (pid, time.time()))
    return pid


def project_dir(pid: str):
    if not (len(pid) == 32 and all(c in "0123456789abcdef" for c in pid)):
        raise KeyError(pid)
    d = config.PROJECTS / pid
    if not d.is_dir():
        raise KeyError(pid)
    return d


def add_result(pid, rid, kind, title, spec, metrics):
    with _db() as db:
        db.execute("INSERT INTO results VALUES(?,?,?,?,?,?,?,0)",
                   (rid, pid, time.time(), kind, title, json.dumps(spec), json.dumps(metrics)))


def results(pid: str | None = None):
    q, args = "SELECT * FROM results", ()
    if pid:
        q, args = q + " WHERE project_id=?", (pid,)
    with _db() as db:
        rows = db.execute(q + " ORDER BY created DESC", args).fetchall()
    return [{**dict(r), "spec": json.loads(r["spec"]), "metrics": json.loads(r["metrics"]),
             "url": f"/files/{r['project_id']}/{r['id']}.{'mp4' if r['kind'] == 'video' else 'png'}"} for r in rows]


def projects():
    with _db() as db:
        return [dict(r) for r in db.execute("SELECT * FROM projects ORDER BY created DESC")]


def set_favorite(rid: str, value: bool):
    with _db() as db:
        db.execute("UPDATE results SET favorite=? WHERE id=?", (int(value), rid))


def delete_project(pid: str):
    shutil.rmtree(project_dir(pid))
    with _db() as db:
        db.execute("DELETE FROM projects WHERE id=?", (pid,))


def delete_all():
    shutil.rmtree(config.PROJECTS, ignore_errors=True)
    with _db() as db:
        db.execute("DELETE FROM projects")
        db.execute("DELETE FROM results")
