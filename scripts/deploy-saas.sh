#!/usr/bin/env bash
set -euo pipefail

revision=${1:?Expected a Git commit SHA}
[[ "$revision" =~ ^[0-9a-f]{40}$ ]]
site=/var/www/spare-saas
host=spare-saas.arnartech.in
archive="$site/incoming/$revision.tar.gz"
test -L "$site/current"
test -r "$site/.env"
test -d "$site/storage"
test -s "$archive"

exec 9>"$site/deploy.lock"
flock -x 9
previous=$(readlink -f "$site/current")
case "$previous" in
    "$site"/releases/*) ;;
    *) echo "Unexpected active release path." >&2; exit 1 ;;
esac

release=$(mktemp -d "$site/releases/$revision-XXXXXXXX")
stage=$(mktemp -d "$site/.deploy-XXXXXXXX")
trap 'rm -f -- "$archive" "$stage/current"; rmdir "$stage"' EXIT

tar --extract --gzip --file "$archive" --directory "$release" --no-same-owner --no-same-permissions
chmod 755 "$release"
ln -s "$site/.env" "$release/.env"
ln -s "$site/storage" "$release/storage"
printf '%s\n' "$revision" > "$release/REVISION"

cd "$release"
find app config routes resources database/migrations -type f -name '*.php' -print0 |
    xargs -0 -n1 php -l >/dev/null
php -l public/index.php >/dev/null
runuser -u www-data -- php -r 'require "app/bootstrap.php"; if (db()->query("SELECT DATABASE()")->fetchColumn() !== "spare_saas") exit(1);'

# Migration credentials are scoped to the SaaS database via the local root socket.
install -d -m 700 "$site/applied-migrations" "$site/database-backups"
pending=()
while IFS= read -r migration; do
    [[ "$migration" =~ ^[a-z][a-z0-9-]*\.php$ ]]
    test -f "database/migrations/$migration"
    if [[ ! -e "$site/applied-migrations/$migration" ]]; then
        pending+=("$migration")
    fi
done < database/saas-migrations.txt

if (("${#pending[@]}")); then
    backup=$(mktemp "$site/database-backups/before-$revision-XXXXXXXX")
    mysqldump --single-transaction --quick --no-tablespaces --triggers spare_saas | gzip > "$backup"
    gzip -t "$backup"
    mv "$backup" "$backup.sql.gz"
    for migration in "${pending[@]}"; do
        DB_DSN='mysql:unix_socket=/var/run/mysqld/mysqld.sock;dbname=spare_saas;charset=utf8mb4' \
            DB_USERNAME=root DB_PASSWORD='' php "database/migrations/$migration"
        touch "$site/applied-migrations/$migration"
    done
fi

activate() {
    ln -s "$1" "$stage/current"
    mv -Tf "$stage/current" "$site/current"
}

activate "$release"
if ! curl --silent --show-error --fail --max-time 10 --resolve "$host:443:127.0.0.1" \
    "https://$host/index.php?route=%2Flogin" | grep -F 'login-card' >/dev/null; then
    activate "$previous"
    echo "SaaS login health check failed. Restored the previous release." >&2
    exit 1
fi

echo "Deployed SaaS commit $revision to https://$host/"
