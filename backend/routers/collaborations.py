import json

from fastapi import APIRouter, HTTPException

from database import db_cursor
from schemas import CollaborationJoinDecision, CollaborationResourceCreate, CollaborationUpdate

router = APIRouter(prefix="/collaborations", tags=["collaborations"])


def record_activity(cursor, collaboration_id: int, user_id: int, event_type: str, summary: str):
    cursor.execute(
        """INSERT INTO collaboration_activity(collaboration_id,user_id,event_type,summary)
        VALUES (%s,%s,%s,%s)""",
        (collaboration_id, user_id, event_type, summary),
    )


def require_member(cursor, collaboration_id: int, user_id: int):
    cursor.execute(
        """SELECT c.lead_id,EXISTS(SELECT 1 FROM collaboration_members cm
        WHERE cm.collaboration_id=c.id AND cm.user_id=%s)
        FROM collaborations c WHERE c.id=%s""",
        (user_id, collaboration_id),
    )
    collaboration = cursor.fetchone()
    if not collaboration:
        raise HTTPException(404, "Collaboration not found.")
    if collaboration[0] != user_id and not collaboration[1]:
        raise HTTPException(403, "You are not a member of this collaboration.")


@router.get("")
def list_collaborations(user_id: int):
    with db_cursor() as cursor:
        cursor.execute(
            """SELECT c.id,c.status,c.progress,p.id,p.title,p.description,p.deadline,c.created_at,
              u.id,u.name,u.email,u.branch,u.year,u.entry_number,u.bio,u.skills,u.interests,
              u.availability,u.cgpa,u.contributions,u.problems_solved,u.collaborations,u.tasks_completed
              FROM collaborations c JOIN problems p ON p.id=c.problem_id JOIN users u ON u.id=c.lead_id
              WHERE c.lead_id=%s
                 OR EXISTS (SELECT 1 FROM collaboration_members cm WHERE cm.collaboration_id=c.id AND cm.user_id=%s)
              ORDER BY c.created_at DESC""",
            (user_id, user_id),
        )
        rows = cursor.fetchall()
        collaborations = []
        for row in rows:
            cursor.execute(
                """SELECT u.id,u.name,u.email,u.branch,u.year
                FROM collaboration_members cm
                JOIN users u ON u.id=cm.user_id
                WHERE cm.collaboration_id=%s
                ORDER BY cm.joined_at""",
                (row[0],),
            )
            members = []
            for member_id, name, email, branch, year in cursor.fetchall():
                initials = ''.join(part[0] for part in name.split() if part)[:2].upper()
                members.append({
                    "id": member_id,
                    "name": name,
                    "email": email,
                    "branch": branch,
                    "year": year,
                    "initials": initials,
                    "avatarColor": "#4F46E5",
                })
            collaborations.append(
                {"id": row[0], "status": row[1], "progress": row[2],
                 "problem": {"id": row[3], "title": row[4], "description": row[5], "deadline": row[6].isoformat()},
                 "createdAt": row[7].isoformat(),
                 "lead": {"id": row[8], "name": row[9], "email": row[10], "branch": row[11], "year": row[12]},
                 "members": members}
            )
    return collaborations


@router.get("/activity")
def list_user_activity(user_id: int):
    with db_cursor() as cursor:
        cursor.execute(
            """SELECT a.id,a.collaboration_id,a.event_type,a.summary,a.created_at,u.id,u.name,p.title
            FROM collaboration_activity a
            JOIN collaborations c ON c.id=a.collaboration_id
            JOIN problems p ON p.id=c.problem_id
            JOIN users u ON u.id=a.user_id
            WHERE c.lead_id=%s OR EXISTS (
              SELECT 1 FROM collaboration_members cm
              WHERE cm.collaboration_id=c.id AND cm.user_id=%s
            )
            ORDER BY a.created_at DESC LIMIT 10""",
            (user_id, user_id),
        )
        return [
            {"id": row[0], "collaborationId": row[1], "type": row[2],
             "summary": row[3], "createdAt": row[4].isoformat(),
             "user": {"id": row[5], "name": row[6]}, "collaborationTitle": row[7]}
            for row in cursor.fetchall()
        ]


@router.get("/{collaboration_id}/resources")
def list_resources(collaboration_id: int, user_id: int):
    with db_cursor() as cursor:
        require_member(cursor, collaboration_id, user_id)
        cursor.execute(
            """SELECT r.id,r.title,r.url,r.created_at,u.id,u.name
            FROM collaboration_resources r JOIN users u ON u.id=r.user_id
            WHERE r.collaboration_id=%s ORDER BY r.created_at DESC""",
            (collaboration_id,),
        )
        return [
            {"id": row[0], "title": row[1], "url": row[2],
             "createdAt": row[3].isoformat(), "owner": {"id": row[4], "name": row[5]}}
            for row in cursor.fetchall()
        ]


@router.post("/{collaboration_id}/resources")
def create_resource(collaboration_id: int, payload: CollaborationResourceCreate, user_id: int):
    with db_cursor() as cursor:
        require_member(cursor, collaboration_id, user_id)
        cursor.execute(
            """INSERT INTO collaboration_resources(collaboration_id,user_id,title,url)
            VALUES (%s,%s,%s,%s) RETURNING id,title,url,created_at""",
            (collaboration_id, user_id, payload.title, str(payload.url)),
        )
        resource_id, title, url, created_at = cursor.fetchone()
        record_activity(cursor, collaboration_id, user_id, "resource", f"shared {title}")
        cursor.execute("SELECT id,name FROM users WHERE id=%s", (user_id,))
        owner_id, owner_name = cursor.fetchone()
    return {
        "id": resource_id, "title": title, "url": url, "createdAt": created_at.isoformat(),
        "owner": {"id": owner_id, "name": owner_name},
    }


@router.delete("/{collaboration_id}/resources/{resource_id}")
def delete_resource(collaboration_id: int, resource_id: int, user_id: int):
    with db_cursor() as cursor:
        require_member(cursor, collaboration_id, user_id)
        cursor.execute(
            """SELECT r.user_id,r.title,c.lead_id FROM collaboration_resources r
            JOIN collaborations c ON c.id=r.collaboration_id
            WHERE r.id=%s AND r.collaboration_id=%s""",
            (resource_id, collaboration_id),
        )
        resource = cursor.fetchone()
        if not resource:
            raise HTTPException(404, "Resource not found.")
        if user_id not in (resource[0], resource[2]):
            raise HTTPException(403, "Only the resource owner or collaboration lead can remove it.")
        cursor.execute("DELETE FROM collaboration_resources WHERE id=%s", (resource_id,))
        record_activity(cursor, collaboration_id, user_id, "resource", f"removed {resource[1]}")
    return {"message": "Resource removed."}


@router.get("/{collaboration_id}/activity")
def list_activity(collaboration_id: int, user_id: int):
    with db_cursor() as cursor:
        require_member(cursor, collaboration_id, user_id)
        cursor.execute(
            """SELECT a.id,a.event_type,a.summary,a.created_at,u.id,u.name
            FROM collaboration_activity a JOIN users u ON u.id=a.user_id
            WHERE a.collaboration_id=%s ORDER BY a.created_at DESC LIMIT 100""",
            (collaboration_id,),
        )
        return [
            {"id": row[0], "type": row[1], "summary": row[2],
             "createdAt": row[3].isoformat(), "user": {"id": row[4], "name": row[5]}}
            for row in cursor.fetchall()
        ]


@router.patch("/{collaboration_id}")
def update_collaboration(collaboration_id: int, payload: CollaborationUpdate, user_id: int):
    with db_cursor() as cursor:
        cursor.execute(
            "SELECT lead_id,problem_id FROM collaborations WHERE id=%s",
            (collaboration_id,),
        )
        collaboration = cursor.fetchone()
        if not collaboration:
            raise HTTPException(404, "Collaboration not found.")
        lead_id, problem_id = collaboration
        if lead_id != user_id:
            raise HTTPException(403, "Only the collaboration lead can change its status.")
        cursor.execute(
            "UPDATE collaborations SET status=%s WHERE id=%s",
            (payload.status, collaboration_id),
        )
        record_activity(cursor, collaboration_id, user_id, "status", f"changed collaboration status to {payload.status}")
        if payload.status == "completed":
            cursor.execute(
                "UPDATE problems SET status='solved' WHERE id=%s",
                (problem_id,),
            )
        elif payload.status == "active":
            cursor.execute(
                "UPDATE problems SET status='in-progress' WHERE id=%s AND status='solved'",
                (problem_id,),
            )
    return {"message": "Collaboration status updated.", "status": payload.status}


@router.post("/problems/{problem_id}/join")
def join_collaboration(problem_id: int, user_id: int):
    with db_cursor() as cursor:
        cursor.execute("SELECT 1 FROM users WHERE id=%s", (user_id,))
        if not cursor.fetchone():
            raise HTTPException(404, "User not found.")
        cursor.execute(
            "SELECT posted_by,status,collaborators_needed FROM problems WHERE id=%s FOR UPDATE",
            (problem_id,),
        )
        problem = cursor.fetchone()
        if not problem:
            raise HTTPException(404, "Problem not found.")
        owner_id, status, _member_limit = problem
        if owner_id == user_id:
            raise HTTPException(400, "You cannot join your own problem.")
        if status != "open":
            raise HTTPException(400, "This problem is no longer accepting collaborators.")

        cursor.execute(
            """SELECT id,status,collaboration_id FROM collaboration_join_requests
            WHERE problem_id=%s AND requester_id=%s FOR UPDATE""",
            (problem_id, user_id),
        )
        existing_request = cursor.fetchone()
        if existing_request and existing_request[1] == "pending":
            return {"requestId": existing_request[0], "status": "pending", "message": "Your request is already awaiting review."}
        if existing_request and existing_request[1] == "accepted":
            return {
                "requestId": existing_request[0], "status": "accepted",
                "collaborationId": existing_request[2],
                "message": "Your request has already been accepted.",
            }

        if existing_request:
            request_id = existing_request[0]
            cursor.execute(
                """UPDATE collaboration_join_requests SET status='pending',
                collaboration_id=NULL,updated_at=NOW() WHERE id=%s""",
                (request_id,),
            )
            cursor.execute(
                """UPDATE notifications SET read=TRUE,
                action_data=jsonb_set(action_data,'{status}','"superseded"'::jsonb)
                WHERE action_data->>'requestId'=%s""",
                (str(request_id),),
            )
        else:
            cursor.execute(
                """INSERT INTO collaboration_join_requests(problem_id,requester_id)
                VALUES (%s,%s) RETURNING id""",
                (problem_id, user_id),
            )
            request_id = cursor.fetchone()[0]

        cursor.execute("SELECT name FROM users WHERE id=%s", (user_id,))
        requester_name = cursor.fetchone()[0]
        cursor.execute("SELECT title FROM problems WHERE id=%s", (problem_id,))
        problem_title = cursor.fetchone()[0]
        cursor.execute("UPDATE problems SET requests=requests+1 WHERE id=%s", (problem_id,))
        cursor.execute(
            """INSERT INTO notifications(user_id,type,title,description,action_data)
            VALUES (%s,'collaboration','Collaboration request received',%s,%s)""",
            (
                owner_id,
                f"{requester_name} wants to join \"{problem_title}\".",
                json.dumps({"kind": "join_request", "requestId": request_id, "problemId": problem_id, "status": "pending"}),
            ),
        )
    return {
        "requestId": request_id,
        "status": "pending",
        "message": "Your request was sent to the problem owner.",
    }


@router.get("/problems/{problem_id}/request")
def get_join_request(problem_id: int, user_id: int):
    with db_cursor() as cursor:
        cursor.execute(
            """SELECT
              COALESCE(r.status,CASE WHEN cm.user_id IS NOT NULL THEN 'accepted' END),
              COALESCE(r.collaboration_id,c.id)
            FROM problems p
            LEFT JOIN collaboration_join_requests r
              ON r.problem_id=p.id AND r.requester_id=%s
            LEFT JOIN collaborations c ON c.problem_id=p.id
            LEFT JOIN collaboration_members cm
              ON cm.collaboration_id=c.id AND cm.user_id=%s
            WHERE p.id=%s""",
            (user_id, user_id, problem_id),
        )
        request = cursor.fetchone()
    if not request or not request[0]:
        return {"status": None, "collaborationId": None}
    return {"status": request[0], "collaborationId": request[1]}


@router.patch("/join-requests/{request_id}/decision")
def decide_join_request(request_id: int, payload: CollaborationJoinDecision, user_id: int):
    with db_cursor() as cursor:
        cursor.execute(
            "SELECT problem_id FROM collaboration_join_requests WHERE id=%s",
            (request_id,),
        )
        request_ref = cursor.fetchone()
        if not request_ref:
            raise HTTPException(404, "Join request not found.")
        problem_id = request_ref[0]
        cursor.execute(
            "SELECT posted_by,title,collaborators_needed FROM problems WHERE id=%s FOR UPDATE",
            (problem_id,),
        )
        problem = cursor.fetchone()
        if not problem:
            raise HTTPException(404, "Problem not found.")
        owner_id, problem_title, member_limit = problem
        if owner_id != user_id:
            raise HTTPException(403, "Only the problem owner can decide this request.")
        cursor.execute(
            "SELECT requester_id,status FROM collaboration_join_requests WHERE id=%s FOR UPDATE",
            (request_id,),
        )
        request = cursor.fetchone()
        if not request:
            raise HTTPException(404, "Join request not found.")
        requester_id, current_status = request
        if current_status != "pending":
            raise HTTPException(409, "This join request has already been decided.")

        collaboration_id = None
        if payload.status == "accepted":
            cursor.execute(
                """SELECT COUNT(*) FROM collaboration_members cm
                JOIN collaborations c ON c.id=cm.collaboration_id
                WHERE c.problem_id=%s AND cm.user_id<>c.lead_id""",
                (problem_id,),
            )
            if cursor.fetchone()[0] >= member_limit:
                raise HTTPException(409, "The collaboration has reached its member limit.")
            cursor.execute(
                """INSERT INTO collaborations(problem_id,lead_id) VALUES (%s,%s)
                ON CONFLICT(problem_id,lead_id) DO UPDATE SET status='active'
                RETURNING id""",
                (problem_id, owner_id),
            )
            collaboration_id = cursor.fetchone()[0]
            cursor.execute(
                """INSERT INTO collaboration_members(collaboration_id,user_id,role)
                VALUES (%s,%s,'lead'),(%s,%s,'member') ON CONFLICT DO NOTHING""",
                (collaboration_id, owner_id, collaboration_id, requester_id),
            )
            cursor.execute(
                """UPDATE problems SET status='in-progress'
                WHERE id=%s AND status='open'
                  AND (SELECT COUNT(*) FROM collaboration_members cm
                       JOIN collaborations c ON c.id=cm.collaboration_id
                       WHERE c.problem_id=problems.id AND cm.user_id<>c.lead_id)
                      >= collaborators_needed""",
                (problem_id,),
            )
            record_activity(cursor, collaboration_id, owner_id, "member", "accepted a collaboration request")
        cursor.execute(
            """UPDATE collaboration_join_requests SET status=%s,collaboration_id=%s,
            updated_at=NOW() WHERE id=%s""",
            (payload.status, collaboration_id, request_id),
        )
        cursor.execute(
            """UPDATE notifications SET read=TRUE,
            action_data=jsonb_set(action_data,'{status}',%s::jsonb)
            WHERE action_data->>'requestId'=%s""",
            (json.dumps(payload.status), str(request_id)),
        )
        decision_text = "accepted" if payload.status == "accepted" else "declined"
        cursor.execute(
            """INSERT INTO notifications(user_id,type,title,description,action_data)
            VALUES (%s,'collaboration',%s,%s,%s)""",
            (
                requester_id,
                f"Join request {decision_text}",
                f"The owner {decision_text} your request to join \"{problem_title}\".",
                json.dumps({
                    "kind": "join_request_result", "problemId": problem_id,
                    "status": payload.status, "collaborationId": collaboration_id,
                }),
            ),
        )
    return {"status": payload.status, "collaborationId": collaboration_id}
