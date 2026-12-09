# Production Compose backups

Use this tool on the deployment host to archive the **actual named volumes attached to the existing production backend container**, plus a PostgreSQL custom-format logical dump. The host needs Python 3.10+, Docker CLI/Compose and local Unix-socket Docker access. It does not need a backend virtual environment, `pg_dump` or `pg_restore` installed on the host. Rebuild the backend image with this source before using the tool: the isolated archive helper must be present in the deployed image.

The standalone production deployment is selected explicitly: `docker-compose.production.yml`, `.env.production`, project `smart-learning-rag-production`. No development Compose file is merged. Run commands from the repository root, or pass absolute `--compose-file`, `--env-file` and `--output` paths. Use the same non-root host account that owns the environment file. The environment file must be a regular owner-only file with no symlink in its path, for example mode `0600`. It is never sourced or copied into an archive. Raw Compose configuration, container environments and subprocess stderr are never printed.

## Inspect without downtime

```bash
python3 backend/scripts/backup_compose.py --check
```

The default is the same read-only check. It reports only the project name, selected storage volume names and currently running application services. It refuses missing containers, a stopped PostgreSQL service, unfamiliar/replicated project services, unexpected storage mount destinations, bind mounts in place of the three data volumes, shared data-volume names, a nonprivate environment file or an external running container with a writable mount of an application data volume. It does not create a directory, start a helper, stop a service or generate a dump. The model/embedding and OCR caches are excluded.

## Make a consistent offline backup

Before starting, stop any research scripts, ad hoc workers, direct database clients that write application data, scheduled imports and host processes that can change the three application volumes. Prevent another operator/deployer from restarting services during the backup window. Container mount inspection cannot fence host processes, direct PostgreSQL clients or an external writer that starts and exits between checks. `--stop-services` acknowledges these external writers are stopped and authorizes planned application downtime.

```bash
python3 backend/scripts/backup_compose.py \
  --stop-services \
  --output backups/production-20261023T090000Z.tar.gz
```

Choose a new output filename for each run. A missing backup directory is created with mode `0700`; an existing backup directory must already be private and owned by the current account. Existing archive files are never replaced. A private advisory lock beside `.env.production` prevents concurrent cooperating backup jobs for the same project. Keep enough disk space for a raw copy of the three selected volumes, two copies of the database dump and the compressed archive. Locks and configured archive limits also require headroom. The temporary raw snapshot and publish directory are removed on normal success and handled failures.

The tool records the running state of `gateway`, `frontend` and `backend`, then stops only the ones that were running. PostgreSQL remains running. After verifying application writers are stopped and the mount/container selection is unchanged, it runs `pg_dump --format=custom --no-owner --no-privileges` inside the existing PostgreSQL container. The existing container's database credentials stay inside that container; no password or database URL is passed in host process arguments. A separate isolated helper using the exact PostgreSQL image parses the dump with `pg_restore --list`; it does not connect to a database.

The exact backend image then runs an isolated archive helper with no network, a read-only root filesystem, no application environment file and read-only mounts of uploads, Chroma and research runtime. The helper needs only the Docker capabilities to read app-owned files and return ownership of the completed archive to the host account. It validates/selects regular source files, excludes transient coordinator locks, copies payloads to private staging, and uses the existing offline recovery archive writer and validator. It never runs the API, migrations, model initialization, experiments or generation. The final private mode `0600` archive is published atomically after complete manifest/hash validation. A second service/mount check precedes restart.

Every originally running application service is restarted in a `finally` block, including after partial stop/dump/helper failures. Services initially stopped remain stopped. Restart uses `docker compose start` on existing containers; it never recreates containers, starts PostgreSQL, runs `down`, removes volumes or resets data. A restart failure is returned as a failed command, all remaining restart attempts are made, and any successfully validated archive is retained. Inspect service health after the command: starting a container is not proof that the application has become healthy. After a process kill, host crash or Docker daemon outage, inspect service state and private temporary directories manually before restarting writers or retrying. A validated archive can remain if interruption happens immediately after atomic publication.

If the operator already stopped all application services and wants them to remain stopped:

```bash
python3 backend/scripts/backup_compose.py \
  --services-stopped \
  --output backups/production-maintenance.tar.gz
```

This mode refuses a running gateway/frontend/backend. Both execution modes require PostgreSQL to be running. Neither accepts an unknown Compose service or an external container that writes one of the selected application volumes. Remote Docker contexts are refused because private bind mounts must refer to the host running this CLI; connect to the deployment host first and execute there.

## Archive inventory and recovery

The format is the same as [BACKUP_RESTORE](BACKUP_RESTORE.md): `manifest.json`, `database.dump`, and allowed regular files under `uploads/`, `chroma/` and `research_runtime/`. The manifest has a size/SHA-256 record for every payload and reports operator-confirmed offline consistency. It contains no service environment, `.env.production`, database-volume physical files, TLS keys, logs or model caches. Source volume names are inspection output only; they are not guessed from the project prefix. Business data, PDFs and database records are private; store/copy archives using private access and an operator-managed encrypted destination. This tool does not upload, rotate, delete or encrypt backups.

The existing `restore_data.py` validates this format and restores into a dedicated **empty isolated** PostgreSQL `*_restore`/`*_test` database and an empty storage target. Follow its documented private connection file and offline writer requirements. That restore command currently requires the backend Python environment plus compatible host PostgreSQL tools; this Compose backup utility does not provide a containerized restore or perform cutover. Do not feed a recovery archive to a live database or volume. Keep a separate record of the deployment code revision, PostgreSQL/image versions and environment secrets; the archive intentionally cannot reconstruct service secrets or cached models.

An archive validator and `pg_restore --list` establish format/hash and dump-table-of-contents integrity. They do not prove SQL restoration, application compatibility, document-path remapping, Chroma collection counts or successful disaster recovery. Rehearse restoration into fresh isolated targets, compare business row/document/chunk counts and file hashes before opening Chroma, then verify an isolated application with local fixtures and no provider calls. Read-only Compose checks and the test suite alone do not constitute a production backup or a successful restoration.

## Local verification record

The automated Compose backup tests substitute only the Docker command boundary. They use real private filesystem staging, recovery-format archives and full archive validation. They cover default check mode, exact mounted-volume selection, inventory and excluded caches, secret-safe Docker arguments/environment, external-writer refusal, pre-stopped services, dump/archive/partial-stop failures, restoration of only originally running services, restart failure, existing-output races, remote context rejection and symlink rejection.

```bash
backend/.venv/bin/python -m pytest backend/tests/operations/test_compose_backup.py -q
backend/.venv/bin/ruff check backend/app/operations/compose_backup.py backend/scripts/backup_compose.py backend/tests/operations/test_compose_backup.py
python3 -S backend/scripts/backup_compose.py --help
```

On 2026-10-23, an actual isolated Docker rehearsal passed using a uniquely named synthetic project with no published ports or provider credentials. The backend ran the current Alembic head, all eight business tables were present, and a synthetic major row plus three storage payloads were created. The backup stopped/resumed the three fixture writer services, captured a real PostgreSQL custom dump and four archive payloads, and the dump restored successfully into a separate disposable database with all eight business tables and the expected fixture row. The PDF payload hash matched. The test removed only its own temporary containers/networks/volumes.

Reproduce with local backend validation image and `postgres:18-alpine`:

```bash
docker build -t smart-learning-rag-production-check-backend backend
RUN_DOCKER_OPERATION_TESTS=1 backend/.venv/bin/python -m pytest backend/tests/operations/test_compose_backup_docker.py -q -s
```

This proves the tested Compose orchestration and dump restoration with synthetic data. It does not establish public production recovery or revalidate the actual 115-chunk corpus. The separately recorded local recovery rehearsal in `BACKUP_RESTORE.md` covers that earlier corpus. No real application services were stopped for this rehearsal.

An optional daily maintenance example is provided at `deploy/backup.cron.example`; no cron job is installed automatically. Adjust its absolute path, create the private output directory, accept the planned downtime, configure log/archive retention, and copy completed archives to storage outside the server. Do not enable a schedule until a manual backup and restore rehearsal has passed on the intended deployment.
