# Fleet API On-Call Runbook

## Overview

The Fleet API receives telemetry from every deployed Cedar Peak robot and powers the customer dashboard. It runs on Kubernetes in the prod-us-west cluster, namespace fleet-api, backed by a Postgres primary with two read replicas.

## Paging and escalation

The primary on-call engineer is paged through PagerDuty and must acknowledge within 5 minutes. If the page is not acknowledged, it escalates to the secondary on-call after 10 minutes, then to the engineering manager after 20 minutes. Rotations change every Monday at 10:00 Pacific.

## ERR-4521: telemetry ingest backlog

ERR-4521 fires when the telemetry queue holds more than 50,000 unprocessed messages for over 5 minutes. The usual cause is a slow database write path after a deploy.

To mitigate: first check the ingest worker logs with kubectl logs -n fleet-api deploy/ingest-worker. If the workers are healthy but slow, scale them up with kubectl scale -n fleet-api deploy/ingest-worker --replicas=12. If a deploy happened in the last hour, roll it back with the deploy pipeline's rollback button before scaling.

## ERR-3307: dashboard returns 503

ERR-3307 means the API gateway cannot reach any healthy fleet-api pods. Check pod status with kubectl get pods -n fleet-api. The most common cause is a failed readiness probe after a config change. Revert the last change to the fleet-api ConfigMap and restart the deployment.

## After an incident

Every SEV1 or SEV2 incident needs a written postmortem within 5 business days. Postmortems are blameless and are reviewed at the Thursday reliability meeting.
