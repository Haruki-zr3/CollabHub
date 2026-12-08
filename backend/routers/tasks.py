from fastapi import APIRouter, HTTPException

from database import db_cursor
from models import student_from_row
from routers.collaborations import record_activity
from schemas import TaskCreate, TaskUpdate

router = APIRouter(prefix="/tasks", tags=["tasks"])


def update_collaboration_progress(cursor, collaboration_id: int):
    cursor.execute(
        """UPDATE collaborations SET progress=COALESCE(
          (SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE status='completed') / NULLIF(COUNT(*),0))
           FROM tasks WHERE collaboration_id=%s),0)
          WHERE id=%s""",
        (collaboration_id, collaboration_id),
    )


@router.get("")
def list_tasks(user_id: int):
    with db_cursor() as cursor:
        cursor.execute(
            """SELECT t.id,t.title,t.description,t.priority,t.due_date,t.status,t.collaboration_id,
              u.id,u.name,u.email,u.branch,u.year,u.entry_number,u.bio,u.skills,u.interests,
              u.availability,u.cgpa,u.contributions,u.problems_solved,u.collaborations,u.tasks_completed
              FROM tasks t LEFT JOIN users u ON u.id=t.assignee_id
              WHERE t.assignee_id=%s OR EXISTS
              (SELECT 1 FROM collaborations c
               WHERE c.id=t.collaboration_id AND (c.lead_id=%s OR EXISTS
               (SELECT 1 FROM collaboration_members cm WHERE cm.collaboration_id=c.id AND cm.user_id=%s)))
              ORDER BY t.due_date""",
            (user_id, user_id, user_id),
        )
        rows = cursor.fetchall()
    return [
        {"id": row[0], "title": row[1], "description": row[2], "priority": row[3],
         "dueDate": row[4].isoformat(), "status": row[5], "collaborationId": row[6],
         "assignee": student_from_row(row[7:22]) if row[7] else None}
        for row in rows
    ]


@router.post("")
def create_task(payload: TaskCreate, user_id: int):
    with db_cursor() as cursor:
        cursor.execute(
            """SELECT c.lead_id,
              EXISTS (SELECT 1 FROM collaboration_members cm
                      WHERE cm.collaboration_id=c.id AND cm.user_id=%s)
              FROM collaborations c WHERE c.id=%s""",
            (user_id, payload.collaborationId),
        )
        collaboration = cursor.fetchone()
        if not collaboration:
            raise HTTPException(404, "Collaboration not found.")
        if collaboration[0] != user_id and not collaboration[1]:
            raise HTTPException(403, "You are not a member of this collaboration.")
        if payload.assigneeId is not None:
            cursor.execute(
                """SELECT 1 FROM collaborations c
                WHERE c.id=%s AND (c.lead_id=%s OR EXISTS
                  (SELECT 1 FROM collaboration_members cm
                   WHERE cm.collaboration_id=c.id AND cm.user_id=%s))""",
                (payload.collaborationId, payload.assigneeId, payload.assigneeId),
            )
            if not cursor.fetchone():
                raise HTTPException(400, "The assignee must be a member of this collaboration.")
        cursor.execute(
            """INSERT INTO tasks(collaboration_id,title,description,assignee_id,priority,status,due_date)
            VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING id""",
            (payload.collaborationId, payload.title.strip(), payload.description, payload.assigneeId,
             payload.priority, payload.status, payload.dueDate),
        )
        task_id = cursor.fetchone()[0]
        if payload.assigneeId and payload.assigneeId != user_id:
            cursor.execute(
                """INSERT INTO notifications(user_id,type,title,description)
                VALUES (%s,'task','New task assigned','You have been assigned a new collaboration task.')""",
                (payload.assigneeId,),
            )
        record_activity(cursor, payload.collaborationId, user_id, "task", f"created task: {payload.title.strip()}")
        update_collaboration_progress(cursor, payload.collaborationId)
    return {"id": task_id, "message": "Task created."}


@router.patch("/{task_id}")
def update_task(task_id: int, payload: TaskUpdate, user_id: int):
    with db_cursor() as cursor:
        cursor.execute(
            """SELECT t.title,t.collaboration_id,c.lead_id,
              EXISTS (SELECT 1 FROM collaboration_members cm
                      WHERE cm.collaboration_id=c.id AND cm.user_id=%s)
              FROM tasks t JOIN collaborations c ON c.id=t.collaboration_id WHERE t.id=%s""",
            (user_id, task_id),
        )
        task = cursor.fetchone()
        if not task:
            raise HTTPException(404, "Task not found.")
        title, collaboration_id, lead_id, is_member = task
        if lead_id != user_id and not is_member:
            raise HTTPException(403, "You are not a member of this collaboration.")
        cursor.execute("UPDATE tasks SET status=%s WHERE id=%s", (payload.status, task_id))
        record_activity(cursor, collaboration_id, user_id, "task", f"moved task {title} to {payload.status}")
        update_collaboration_progress(cursor, collaboration_id)
    return {"message": "Task updated."}
