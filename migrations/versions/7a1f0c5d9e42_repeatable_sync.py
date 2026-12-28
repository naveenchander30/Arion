"""Remembered matches, previews, cancelling and one sync per user

Revision ID: 7a1f0c5d9e42
Revises: c39748fd8864
Create Date: 2026-12-28 14:10:00

"""
from alembic import op
import sqlalchemy as sa


revision = '7a1f0c5d9e42'
down_revision = 'c39748fd8864'
branch_labels = None
depends_on = None

ACTIVE = sa.text("status IN ('pending', 'running')")


def upgrade():
    # Older versions could leave a sync "pending" or "running" for ever. No worker is running
    # during a migration, so close them; the unique index below allows one active sync per user.
    op.execute(
        "UPDATE sync_jobs SET status = 'failed', completed_at = CURRENT_TIMESTAMP, "
        "error_message = 'This sync was interrupted. Start it again.' "
        "WHERE status IN ('pending', 'running')"
    )

    with op.batch_alter_table('credentials') as batch_op:
        batch_op.add_column(sa.Column('account_name', sa.String(length=255), nullable=True))
        batch_op.add_column(sa.Column('needs_reconnect', sa.Boolean(), server_default=sa.false(), nullable=False))

    with op.batch_alter_table('sync_jobs') as batch_op:
        batch_op.add_column(sa.Column('already_there', sa.Integer(), server_default='0', nullable=False))
        batch_op.add_column(sa.Column('dry_run', sa.Boolean(), server_default=sa.false(), nullable=False))
        batch_op.add_column(sa.Column('cancel_requested', sa.Boolean(), server_default=sa.false(), nullable=False))
        batch_op.add_column(sa.Column('heartbeat_at', sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column('preview', sa.JSON(), nullable=True))
        batch_op.add_column(sa.Column('notes', sa.JSON(), nullable=True))
        batch_op.create_index('idx_sync_jobs_user_created', ['user_id', 'created_at'])
    op.create_index('uq_one_active_sync_per_user', 'sync_jobs', ['user_id'], unique=True,
                    postgresql_where=ACTIVE, sqlite_where=ACTIVE)

    with op.batch_alter_table('failed_tracks') as batch_op:
        batch_op.add_column(sa.Column('source_track_id', sa.String(length=255), nullable=True))
        batch_op.add_column(sa.Column('source_playlist_id', sa.String(length=255), nullable=True))
        batch_op.add_column(sa.Column('matcher_version', sa.Integer(), nullable=True))
        batch_op.create_index('ix_failed_tracks_source_track_id', ['source_track_id'])

    op.create_table(
        'track_links',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('user_id', sa.String(length=36), nullable=False),
        sa.Column('source_service', sa.String(length=50), nullable=False),
        sa.Column('source_track_id', sa.String(length=255), nullable=False),
        sa.Column('target_service', sa.String(length=50), nullable=False),
        sa.Column('target_track_id', sa.String(length=255), nullable=True),
        sa.Column('origin', sa.String(length=20), nullable=False),
        sa.Column('matcher_version', sa.Integer(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'source_service', 'source_track_id', 'target_service', name='uq_track_link'),
    )
    op.create_index('idx_track_link_target', 'track_links', ['user_id', 'target_service', 'target_track_id'])
    op.create_table(
        'playlist_links',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('user_id', sa.String(length=36), nullable=False),
        sa.Column('source_service', sa.String(length=50), nullable=False),
        sa.Column('source_playlist_id', sa.String(length=255), nullable=False),
        sa.Column('target_service', sa.String(length=50), nullable=False),
        sa.Column('target_playlist_id', sa.String(length=255), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'source_service', 'source_playlist_id', 'target_service', name='uq_playlist_link'),
    )


def downgrade():
    op.drop_table('playlist_links')
    op.drop_table('track_links')
    with op.batch_alter_table('failed_tracks') as batch_op:
        batch_op.drop_index('ix_failed_tracks_source_track_id')
        batch_op.drop_column('matcher_version')
        batch_op.drop_column('source_playlist_id')
        batch_op.drop_column('source_track_id')
    op.drop_index('uq_one_active_sync_per_user', table_name='sync_jobs')
    with op.batch_alter_table('sync_jobs') as batch_op:
        batch_op.drop_index('idx_sync_jobs_user_created')
        for column in ('notes', 'preview', 'heartbeat_at', 'cancel_requested', 'dry_run', 'already_there'):
            batch_op.drop_column(column)
    with op.batch_alter_table('credentials') as batch_op:
        batch_op.drop_column('needs_reconnect')
        batch_op.drop_column('account_name')
