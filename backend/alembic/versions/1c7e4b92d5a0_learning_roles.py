"""Add role features: study sets and attempts, citation notebook, pinned
questions and the audit log. Purely additive: no existing table changes.

Revision ID: 1c7e4b92d5a0
Revises: d3f71a2c9b60
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '1c7e4b92d5a0'
down_revision: Union[str, None] = 'd3f71a2c9b60'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('audit_events',
    sa.Column('actor_id', sa.Uuid(), nullable=True),
    sa.Column('actor_name', sa.String(length=200), nullable=False),
    sa.Column('actor_role', sa.String(length=16), nullable=False),
    sa.Column('action', sa.String(length=64), nullable=False),
    sa.Column('target_type', sa.String(length=32), nullable=False),
    sa.Column('target_id', sa.String(length=64), nullable=True),
    sa.Column('summary', sa.String(length=500), nullable=False),
    sa.Column('details', sa.JSON(), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['actor_id'], ['users.id'], name=op.f('fk_audit_events_actor_id_users'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_audit_events'))
    )
    op.create_index(op.f('ix_audit_events_action'), 'audit_events', ['action'], unique=False)
    op.create_index(op.f('ix_audit_events_actor_id'), 'audit_events', ['actor_id'], unique=False)
    op.create_index('ix_audit_events_created_at', 'audit_events', ['created_at'], unique=False)
    op.create_table('pinned_questions',
    sa.Column('subject_id', sa.Uuid(), nullable=False),
    sa.Column('created_by', sa.Uuid(), nullable=True),
    sa.Column('text', sa.String(length=300), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['created_by'], ['users.id'], name=op.f('fk_pinned_questions_created_by_users'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['subject_id'], ['subjects.id'], name=op.f('fk_pinned_questions_subject_id_subjects'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_pinned_questions'))
    )
    op.create_index(op.f('ix_pinned_questions_subject_id'), 'pinned_questions', ['subject_id'], unique=False)
    op.create_table('study_sets',
    sa.Column('subject_id', sa.Uuid(), nullable=False),
    sa.Column('created_by', sa.Uuid(), nullable=True),
    sa.Column('title', sa.String(length=200), nullable=False),
    sa.Column('description', sa.String(length=1000), nullable=True),
    sa.Column('items', sa.JSON(), nullable=False),
    sa.Column('published', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['created_by'], ['users.id'], name=op.f('fk_study_sets_created_by_users'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['subject_id'], ['subjects.id'], name=op.f('fk_study_sets_subject_id_subjects'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_study_sets'))
    )
    op.create_index(op.f('ix_study_sets_created_by'), 'study_sets', ['created_by'], unique=False)
    op.create_index(op.f('ix_study_sets_subject_id'), 'study_sets', ['subject_id'], unique=False)
    op.create_table('study_attempts',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('study_set_id', sa.Uuid(), nullable=True),
    sa.Column('conversation_id', sa.Uuid(), nullable=True),
    sa.Column('subject_id', sa.Uuid(), nullable=True),
    sa.Column('mode', sa.String(length=16), nullable=False),
    sa.Column('title', sa.String(length=200), nullable=False),
    sa.Column('correct_count', sa.Integer(), nullable=False),
    sa.Column('total_count', sa.Integer(), nullable=False),
    sa.Column('review_items', sa.JSON(), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('correct_count >= 0 AND correct_count <= total_count', name=op.f('ck_study_attempts_valid_score')),
    sa.CheckConstraint('total_count > 0', name=op.f('ck_study_attempts_positive_total')),
    sa.ForeignKeyConstraint(['conversation_id'], ['conversations.id'], name=op.f('fk_study_attempts_conversation_id_conversations'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['study_set_id'], ['study_sets.id'], name=op.f('fk_study_attempts_study_set_id_study_sets'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['subject_id'], ['subjects.id'], name=op.f('fk_study_attempts_subject_id_subjects'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_study_attempts_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_study_attempts'))
    )
    op.create_index(op.f('ix_study_attempts_conversation_id'), 'study_attempts', ['conversation_id'], unique=False)
    op.create_index(op.f('ix_study_attempts_study_set_id'), 'study_attempts', ['study_set_id'], unique=False)
    op.create_index(op.f('ix_study_attempts_subject_id'), 'study_attempts', ['subject_id'], unique=False)
    op.create_index(op.f('ix_study_attempts_user_id'), 'study_attempts', ['user_id'], unique=False)
    op.create_table('saved_citations',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('message_id', sa.Uuid(), nullable=False),
    sa.Column('message_source_id', sa.Uuid(), nullable=False),
    sa.Column('conversation_id', sa.Uuid(), nullable=False),
    sa.Column('document_id', sa.Uuid(), nullable=False),
    sa.Column('document_name', sa.String(length=255), nullable=False),
    sa.Column('page_number', sa.Integer(), nullable=False),
    sa.Column('chunk_id', sa.String(length=255), nullable=True),
    sa.Column('question', sa.Text(), nullable=False),
    sa.Column('excerpt', sa.Text(), nullable=False),
    sa.Column('note', sa.Text(), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('page_number >= 1', name=op.f('ck_saved_citations_positive_page')),
    sa.ForeignKeyConstraint(['conversation_id'], ['conversations.id'], name=op.f('fk_saved_citations_conversation_id_conversations'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['document_id'], ['documents.id'], name=op.f('fk_saved_citations_document_id_documents'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['message_id'], ['messages.id'], name=op.f('fk_saved_citations_message_id_messages'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['message_source_id'], ['message_sources.id'], name=op.f('fk_saved_citations_message_source_id_message_sources'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_saved_citations_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_saved_citations')),
    sa.UniqueConstraint('user_id', 'message_source_id', name='one_save_per_source')
    )
    op.create_index(op.f('ix_saved_citations_conversation_id'), 'saved_citations', ['conversation_id'], unique=False)
    op.create_index(op.f('ix_saved_citations_document_id'), 'saved_citations', ['document_id'], unique=False)
    op.create_index(op.f('ix_saved_citations_message_id'), 'saved_citations', ['message_id'], unique=False)
    op.create_index(op.f('ix_saved_citations_message_source_id'), 'saved_citations', ['message_source_id'], unique=False)
    op.create_index(op.f('ix_saved_citations_user_id'), 'saved_citations', ['user_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_saved_citations_user_id'), table_name='saved_citations')
    op.drop_index(op.f('ix_saved_citations_message_source_id'), table_name='saved_citations')
    op.drop_index(op.f('ix_saved_citations_message_id'), table_name='saved_citations')
    op.drop_index(op.f('ix_saved_citations_document_id'), table_name='saved_citations')
    op.drop_index(op.f('ix_saved_citations_conversation_id'), table_name='saved_citations')
    op.drop_table('saved_citations')
    op.drop_index(op.f('ix_study_attempts_user_id'), table_name='study_attempts')
    op.drop_index(op.f('ix_study_attempts_subject_id'), table_name='study_attempts')
    op.drop_index(op.f('ix_study_attempts_study_set_id'), table_name='study_attempts')
    op.drop_index(op.f('ix_study_attempts_conversation_id'), table_name='study_attempts')
    op.drop_table('study_attempts')
    op.drop_index(op.f('ix_study_sets_subject_id'), table_name='study_sets')
    op.drop_index(op.f('ix_study_sets_created_by'), table_name='study_sets')
    op.drop_table('study_sets')
    op.drop_index(op.f('ix_pinned_questions_subject_id'), table_name='pinned_questions')
    op.drop_table('pinned_questions')
    op.drop_index('ix_audit_events_created_at', table_name='audit_events')
    op.drop_index(op.f('ix_audit_events_actor_id'), table_name='audit_events')
    op.drop_index(op.f('ix_audit_events_action'), table_name='audit_events')
    op.drop_table('audit_events')
