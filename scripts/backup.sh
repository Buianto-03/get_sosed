#!/usr/bin/env bash
# Backup of the production database (pg_dump) and uploaded images (tar).
# Usage: scripts/backup.sh   (run from cron, see docs/production-deploy.md)
#
# Environment:
#   GET_SOSED_PRODUCTION_DIR  compose directory (default /home/ubuntu/get-sosed-production)
#   COMPOSE_ENV_FILE          env file for compose (default production.env)
#   BACKUP_DIR                destination (default $GET_SOSED_PRODUCTION_DIR/backups)
#   BACKUP_RETENTION_DAYS     delete backups older than N days (default 14)
#   UPLOADS_VOLUME            docker volume with images (default: auto-detected
#                             from the server service's /app/public/images mount)
set -Eeuo pipefail
umask 077

production_dir="${GET_SOSED_PRODUCTION_DIR:-/home/ubuntu/get-sosed-production}"
env_file="${COMPOSE_ENV_FILE:-production.env}"
backup_dir="${BACKUP_DIR:-$production_dir/backups}"
retention_days="${BACKUP_RETENTION_DAYS:-14}"

if [[ ! "$retention_days" =~ ^[0-9]+$ ]] || [[ "$retention_days" -lt 1 ]]; then
  echo 'BACKUP_RETENTION_DAYS должен быть положительным целым числом.' >&2
  exit 1
fi

cd "$production_dir"
mkdir -p "$backup_dir"
compose=(docker compose --env-file "$env_file" --file compose.production.yaml)
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
db_tmp="$backup_dir/.db-$timestamp.dump.part"
img_tmp="$backup_dir/.images-$timestamp.tar.gz.part"
trap 'rm -f -- "$db_tmp" "$img_tmp"' EXIT

echo 'Копия базы данных.'
"${compose[@]}" exec -T db sh -c \
  'exec pg_dump --format=custom --username "$POSTGRES_USER" --dbname "$POSTGRES_DB"' \
  > "$db_tmp"
if [[ ! -s "$db_tmp" ]]; then
  echo 'pg_dump вернул пустой файл.' >&2
  exit 1
fi

echo 'Копия загруженных изображений.'
uploads_volume="${UPLOADS_VOLUME:-}"
if [[ -z "$uploads_volume" ]]; then
  server_id="$("${compose[@]}" ps --quiet server)"
  if [[ -z "$server_id" ]]; then
    echo 'Контейнер server не найден, задайте UPLOADS_VOLUME.' >&2
    exit 1
  fi
  uploads_volume="$(docker inspect --format \
    '{{range .Mounts}}{{if eq .Destination "/app/public/images"}}{{.Name}}{{end}}{{end}}' \
    "$server_id")"
fi
if [[ -z "$uploads_volume" ]]; then
  echo 'Не удалось определить том с изображениями.' >&2
  exit 1
fi
docker run --rm --volume "$uploads_volume":/data:ro alpine:3 \
  tar -czf - -C /data . > "$img_tmp"

mv -- "$db_tmp" "$backup_dir/db-$timestamp.dump"
mv -- "$img_tmp" "$backup_dir/images-$timestamp.tar.gz"
echo "Готово: $backup_dir/db-$timestamp.dump, $backup_dir/images-$timestamp.tar.gz"

# Note: 'db-*.dump' also matches db-pre-deploy-*.dump, which expire too.
find "$backup_dir" -maxdepth 1 -type f \
  \( -name 'db-*.dump' -o -name 'images-*.tar.gz' \) \
  -mtime "+$retention_days" -print -delete
