#!/bin/sh
# Once a day: custom-format dump of the database plus a tar of the documents, with retention.
set -eu
while true; do
  stamp=$(date -u +%Y-%m-%dT%H-%M-%SZ)
  mkdir -p /backups/"$stamp"
  if pg_dump -h db -U vegafact_owner -d vegafact -Fc -f /backups/"$stamp"/vegafact.dump \
     && tar -C /documents -czf /backups/"$stamp"/documents.tar.gz . ; then
    echo "backup ok $stamp"
  else
    echo "backup FAILED $stamp" >&2
    rm -rf /backups/"$stamp"
  fi
  find /backups -mindepth 1 -maxdepth 1 -type d -mtime +"$BACKUP_KEEP_DAYS" -exec rm -rf {} +
  sleep 86400
done
