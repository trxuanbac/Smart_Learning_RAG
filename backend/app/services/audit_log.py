"""Append-only audit log for administrative and content changes.

Routes call record() after their service has committed the change, so the log
only ever describes changes that happened. Writing the log never blocks or
undoes the change it describes: a failure is rolled back and logged.
"""

from __future__ import annotations

import logging
from typing import Any
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session
from app.models.audit_event import AuditEvent
from app.models.user import User

logger = logging.getLogger(__name__)

# Actions the admin page can filter on, with their Vietnamese labels kept in
# the frontend. Keep these stable: stored rows refer to them.
AUDIT_ACTIONS = (
    "document.upload",
    "document.update",
    "document.retry",
    "document.delete",
    "user.role",
    "user.status",
    "major.create",
    "major.update",
    "major.delete",
    "subject.create",
    "subject.update",
    "subject.delete",
    "subject.policy",
    "subject.pinned",
    "study_set.create",
    "study_set.update",
    "study_set.delete",
    "class_group.create",
    "class_group.update",
    "class_group.members",
    "class_group.delete",
)


class AuditLog:
    def __init__(self, session: Session) -> None:
        self.session = session

    def record(
        self,
        actor: User,
        action: str,
        target_type: str,
        target_id: object | None,
        summary: str,
        details: dict[str, Any] | None = None,
    ) -> None:
        try:
            self.session.add(
                AuditEvent(
                    actor_id=actor.id,
                    actor_name=actor.full_name[:200],
                    actor_role=str(actor.role.value if hasattr(actor.role, "value") else actor.role),
                    action=action,
                    target_type=target_type,
                    target_id=None if target_id is None else str(target_id)[:64],
                    summary=summary[:500],
                    details=details,
                )
            )
            self.session.commit()
        except Exception:  # pragma: no cover - logging must never break the change
            self.session.rollback()
            logger.exception("Could not write audit event %s", action)

    def _filtered(self, action: str | None, q: str | None):
        query = select(AuditEvent)
        if action:
            # "document" matches every document.* action.
            query = query.where(
                or_(AuditEvent.action == action, AuditEvent.action.startswith(f"{action}."))
            )
        if q:
            pattern = f"%{q.strip()}%"
            query = query.where(
                or_(AuditEvent.summary.ilike(pattern), AuditEvent.actor_name.ilike(pattern))
            )
        return query

    def list(
        self, *, offset: int = 0, limit: int = 50, action: str | None = None, q: str | None = None
    ) -> list[AuditEvent]:
        return list(
            self.session.scalars(
                self._filtered(action, q)
                .order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
                .offset(offset)
                .limit(limit)
            )
        )

    def count(self, *, action: str | None = None, q: str | None = None) -> int:
        return self.session.scalar(
            select(func.count()).select_from(self._filtered(action, q).subquery())
        ) or 0
