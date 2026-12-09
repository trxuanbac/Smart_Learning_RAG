"""Durable sidecar RBAC for Subject Enrollment & Lecturer Assignment.

Preserves the contracted 8-table relational schema while providing Information Systems
course-roster access control (`SUBJECT` visibility governance) per `Settings.upload_directory`.
"""

from __future__ import annotations

from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime, timezone
import fcntl
import json
import os
from pathlib import Path
from uuid import UUID

from app.core.config import Settings
from app.core.enums import UserRole
from app.core.exceptions import DomainError, ForbiddenError, NotFoundError
from app.models.subject import Subject
from app.models.user import User
from app.repositories.subject_repository import SubjectRepository
from app.repositories.user_repository import UserRepository
from app.schemas.subject import (
    SubjectMemberSummary,
    SubjectMembershipResponse,
    SubjectPolicyUpdate,
)

_STORE_FILENAME = ".subject_memberships.json"
_LOCK_FILENAME = "subject_memberships.lock"


@dataclass
class SubjectPolicyRecord:
    restricted: bool = False
    allow_self_enroll: bool = True
    lecturer_ids: list[UUID] = field(default_factory=list)
    student_ids: list[UUID] = field(default_factory=list)
    updated_at: str = ""

    def to_json(self) -> dict[str, object]:
        return {
            "restricted": self.restricted,
            "allow_self_enroll": self.allow_self_enroll,
            "lecturer_ids": [str(uid) for uid in self.lecturer_ids],
            "student_ids": [str(uid) for uid in self.student_ids],
            "updated_at": self.updated_at or datetime.now(timezone.utc).isoformat(),
        }

    @classmethod
    def from_json(cls, payload: dict[str, object]) -> SubjectPolicyRecord:
        def _parse_uuids(raw: object) -> list[UUID]:
            if not isinstance(raw, list):
                return []
            seen: set[UUID] = set()
            parsed: list[UUID] = []
            for item in raw:
                try:
                    uid = UUID(str(item))
                except (ValueError, TypeError):
                    continue
                if uid not in seen:
                    seen.add(uid)
                    parsed.append(uid)
            return parsed

        return cls(
            restricted=bool(payload.get("restricted", False)),
            allow_self_enroll=bool(payload.get("allow_self_enroll", True)),
            lecturer_ids=_parse_uuids(payload.get("lecturer_ids")),
            student_ids=_parse_uuids(payload.get("student_ids")),
            updated_at=str(payload.get("updated_at", "")),
        )


def _dedupe_uuids(values: Sequence[UUID]) -> list[UUID]:
    seen: set[UUID] = set()
    ordered: list[UUID] = []
    for item in values:
        if item not in seen:
            seen.add(item)
            ordered.append(item)
    return ordered


class SubjectMembershipService:
    """Manage subject enrollment and lecturer assignment without altering SQL tables."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    @property
    def _store_path(self) -> Path:
        return self._settings.upload_directory.resolve() / _STORE_FILENAME

    @contextmanager
    def _exclusive_lock(self) -> Iterator[None]:
        lock_dir = self._settings.upload_directory.resolve() / ".processing-locks"
        lock_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        fd = os.open(lock_dir / _LOCK_FILENAME, os.O_CREAT | os.O_RDWR, 0o600)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            yield
        finally:
            fcntl.flock(fd, fcntl.LOCK_UN)
            os.close(fd)

    def _read_all_unlocked(self) -> dict[UUID, SubjectPolicyRecord]:
        path = self._store_path
        if not path.is_file():
            return {}
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return {}
        subjects_raw = raw.get("subjects", {}) if isinstance(raw, dict) else {}
        if not isinstance(subjects_raw, dict):
            return {}
        policies: dict[UUID, SubjectPolicyRecord] = {}
        for key, val in subjects_raw.items():
            if not isinstance(val, dict):
                continue
            try:
                sid = UUID(str(key))
            except (ValueError, TypeError):
                continue
            policies[sid] = SubjectPolicyRecord.from_json(val)
        return policies

    def _write_all_unlocked(self, policies: dict[UUID, SubjectPolicyRecord]) -> None:
        directory = self._settings.upload_directory.resolve()
        directory.mkdir(parents=True, exist_ok=True)
        payload = {
            "version": 1,
            "subjects": {
                str(sid): record.to_json()
                for sid, record in sorted(policies.items(), key=lambda pair: str(pair[0]))
                if record.restricted
                or not record.allow_self_enroll
                or record.lecturer_ids
                or record.student_ids
            },
        }
        tmp_path = directory / f"{_STORE_FILENAME}.tmp.{os.getpid()}"
        tmp_path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        os.replace(tmp_path, self._store_path)

    def get_policy(self, subject_id: UUID) -> SubjectPolicyRecord:
        return self._read_all_unlocked().get(subject_id, SubjectPolicyRecord())

    @staticmethod
    def _can_access_record(record: SubjectPolicyRecord, user: User) -> bool:
        if user.role == UserRole.ADMIN or not record.restricted:
            return True
        if user.role == UserRole.LECTURER:
            return user.id in record.lecturer_ids
        if user.role == UserRole.STUDENT:
            return user.id in record.student_ids
        return False

    @staticmethod
    def _can_upload_record(record: SubjectPolicyRecord, user: User) -> bool:
        if user.role == UserRole.ADMIN:
            return True
        if user.role != UserRole.LECTURER:
            return False
        if not record.restricted:
            return True
        return user.id in record.lecturer_ids

    def can_access_subject_content(self, subject_id: UUID | None, user: User) -> bool:
        if subject_id is None or user.role == UserRole.ADMIN:
            return True
        return self._can_access_record(self.get_policy(subject_id), user)

    def can_upload_subject_document(self, subject_id: UUID, user: User) -> bool:
        return self._can_upload_record(self.get_policy(subject_id), user)

    def blocked_subject_ids_for_user(self, user: User) -> set[UUID]:
        if user.role == UserRole.ADMIN:
            return set()
        policies = self._read_all_unlocked()
        return {
            sid
            for sid, record in policies.items()
            if record.restricted and not self._can_access_record(record, user)
        }

    def _build_response(
        self,
        subject_id: UUID,
        record: SubjectPolicyRecord,
        viewer: User,
        lecturers_by_id: dict[UUID, User],
    ) -> SubjectMembershipResponse:
        is_assigned_lecturer = viewer.id in record.lecturer_ids
        if viewer.role == UserRole.ADMIN:
            enrolled = True
        elif viewer.role == UserRole.LECTURER:
            enrolled = is_assigned_lecturer
        else:
            enrolled = viewer.id in record.student_ids

        can_view_roster = viewer.role == UserRole.ADMIN or is_assigned_lecturer
        lecturer_summaries = [
            SubjectMemberSummary.model_validate(lecturers_by_id[lid])
            for lid in record.lecturer_ids
            if lid in lecturers_by_id
        ]
        return SubjectMembershipResponse(
            subject_id=subject_id,
            restricted=record.restricted,
            allow_self_enroll=record.allow_self_enroll,
            enrolled=enrolled,
            is_assigned_lecturer=is_assigned_lecturer,
            can_access_content=self._can_access_record(record, viewer),
            can_upload_subject_docs=self._can_upload_record(record, viewer),
            lecturer_count=len(lecturer_summaries),
            student_count=len(record.student_ids),
            lecturers=lecturer_summaries,
            student_ids=list(record.student_ids) if can_view_roster else [],
        )

    def list_responses(
        self,
        viewer: User,
        subjects: Sequence[Subject],
        users_repo: UserRepository,
    ) -> list[SubjectMembershipResponse]:
        policies = self._read_all_unlocked()
        all_lecturer_ids = {
            lid
            for subject in subjects
            for lid in policies.get(subject.id, SubjectPolicyRecord()).lecturer_ids
        }
        lecturers_by_id = {
            account.id: account
            for account in users_repo.get_many(all_lecturer_ids)
            if account.role == UserRole.LECTURER
        }
        return [
            self._build_response(
                subject.id,
                policies.get(subject.id, SubjectPolicyRecord()),
                viewer,
                lecturers_by_id,
            )
            for subject in subjects
        ]

    def enroll_self(
        self,
        subject_id: UUID,
        user: User,
        subjects_repo: SubjectRepository,
        users_repo: UserRepository,
    ) -> SubjectMembershipResponse:
        if user.role != UserRole.STUDENT:
            raise ForbiddenError("Chỉ tài khoản sinh viên mới thực hiện đăng ký học phần.")
        if subjects_repo.get(subject_id) is None:
            raise NotFoundError("Subject not found")
        with self._exclusive_lock():
            policies = self._read_all_unlocked()
            record = policies.get(subject_id, SubjectPolicyRecord())
            if record.restricted and not record.allow_self_enroll and user.id not in record.student_ids:
                raise ForbiddenError(
                    "Lớp học phần này đã khóa tự đăng ký. Vui lòng liên hệ giảng viên hoặc quản trị viên."
                )
            if user.id not in record.student_ids:
                record.student_ids.append(user.id)
                record.updated_at = datetime.now(timezone.utc).isoformat()
                policies[subject_id] = record
                self._write_all_unlocked(policies)
        lecturers_by_id = {
            acc.id: acc
            for acc in users_repo.get_many(record.lecturer_ids)
            if acc.role == UserRole.LECTURER
        }
        return self._build_response(subject_id, record, user, lecturers_by_id)

    def unenroll_self(
        self,
        subject_id: UUID,
        user: User,
        subjects_repo: SubjectRepository,
        users_repo: UserRepository,
    ) -> SubjectMembershipResponse:
        if user.role != UserRole.STUDENT:
            raise ForbiddenError("Chỉ tài khoản sinh viên mới hủy đăng ký học phần.")
        if subjects_repo.get(subject_id) is None:
            raise NotFoundError("Subject not found")
        with self._exclusive_lock():
            policies = self._read_all_unlocked()
            record = policies.get(subject_id, SubjectPolicyRecord())
            if user.id in record.student_ids:
                record.student_ids = [sid for sid in record.student_ids if sid != user.id]
                record.updated_at = datetime.now(timezone.utc).isoformat()
                policies[subject_id] = record
                self._write_all_unlocked(policies)
        lecturers_by_id = {
            acc.id: acc
            for acc in users_repo.get_many(record.lecturer_ids)
            if acc.role == UserRole.LECTURER
        }
        return self._build_response(subject_id, record, user, lecturers_by_id)

    def update_policy(
        self,
        subject_id: UUID,
        data: SubjectPolicyUpdate,
        actor: User,
        subjects_repo: SubjectRepository,
        users_repo: UserRepository,
    ) -> SubjectMembershipResponse:
        if subjects_repo.get(subject_id) is None:
            raise NotFoundError("Subject not found")
        with self._exclusive_lock():
            policies = self._read_all_unlocked()
            record = policies.get(subject_id, SubjectPolicyRecord())
            is_admin = actor.role == UserRole.ADMIN
            is_assigned_lecturer = (
                actor.role == UserRole.LECTURER and actor.id in record.lecturer_ids
            )
            if not (is_admin or is_assigned_lecturer):
                raise ForbiddenError("Chỉ quản trị viên hoặc giảng viên phụ trách mới được cấu hình lớp học phần.")
            if not is_admin and (data.restricted is not None or data.lecturer_ids is not None):
                raise ForbiddenError("Chỉ quản trị viên mới được phân công giảng viên hoặc đổi chế độ kiểm soát môn.")

            if data.lecturer_ids is not None:
                deduped_lecturers = _dedupe_uuids(data.lecturer_ids)
                found_lecturers = {
                    acc.id: acc for acc in users_repo.get_many(deduped_lecturers)
                }
                if len(found_lecturers) != len(deduped_lecturers) or any(
                    acc.role != UserRole.LECTURER for acc in found_lecturers.values()
                ):
                    raise DomainError("Danh sách giảng viên phân công chỉ được chứa tài khoản vai trò LECTURER hợp lệ.")
                record.lecturer_ids = deduped_lecturers

            if data.student_ids is not None:
                deduped_students = _dedupe_uuids(data.student_ids)
                found_students = {
                    acc.id: acc for acc in users_repo.get_many(deduped_students)
                }
                if len(found_students) != len(deduped_students) or any(
                    acc.role != UserRole.STUDENT for acc in found_students.values()
                ):
                    raise DomainError("Danh sách sinh viên lớp học phần chỉ được chứa tài khoản vai trò STUDENT hợp lệ.")
                record.student_ids = deduped_students

            if data.restricted is not None:
                record.restricted = data.restricted
            if data.allow_self_enroll is not None:
                record.allow_self_enroll = data.allow_self_enroll

            record.updated_at = datetime.now(timezone.utc).isoformat()
            policies[subject_id] = record
            self._write_all_unlocked(policies)

        lecturers_by_id = {
            acc.id: acc
            for acc in users_repo.get_many(record.lecturer_ids)
            if acc.role == UserRole.LECTURER
        }
        return self._build_response(subject_id, record, actor, lecturers_by_id)

    def remove_subject(self, subject_id: UUID) -> None:
        if not self._store_path.is_file():
            return
        with self._exclusive_lock():
            policies = self._read_all_unlocked()
            if subject_id in policies:
                del policies[subject_id]
                self._write_all_unlocked(policies)
