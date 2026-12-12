# Deploying the backend

This directory is the NX Business Hub. Deployment steps, nginx routing and rollback are in
[`docs/admin/DEPLOY_HUB.md`](../docs/admin/DEPLOY_HUB.md).

The legacy NX Partners API that used to be deployed from here at `api.nx.sa` was retired in M8
(owner decision, 2026-12-12). Its Coolify resource and database can be removed; migration
`009_retire_legacy_partners.sql` drops the legacy tables from any database that still has them.
