# Employee Identity Change Approval — Operational Contract

## Purpose
Changes to an employee number or national-ID value are not permitted through the ordinary HR employee-edit endpoint. This workflow records a separate request and requires a system administrator to approve or reject it.

## Request creation
An HR account must have `employees.write` permission and an active organizational scope covering the employee. The request includes:
- The employee number to replace, the national ID to replace, or both.
- A reason of 10–500 characters.
- A verification method: in-person document review or an official HR record.
- An evidence reference (3–120 characters), such as an internal incoming/outgoing record number. Do not enter the national ID itself, an image URL, or confidential document contents.

The new national ID is normalized and converted to HMAC using `NATIONAL_ID_PEPPER`. The raw national ID is not written to this request table or audit record. Only one pending identity-change request is allowed per employee.

## Approval
Only `system_admin` can list pending requests and approve/reject them. Approval requires a reason of 5–500 characters. The Worker compares the employee's current identity values with the snapshot captured at request creation. If another process has changed those values, approval returns HTTP 409 and does not overwrite the newer record. The employee update, request decision, and audit event are issued as a single D1 batch.

## Important verification boundary
The API records the HR operator's declared verification method and evidence reference; it does not independently authenticate a paper document, query a government registry, or validate an Iraqi national-card chip. The system administrator must inspect the referenced official evidence through the institution's approved process before approving. This is a human-controlled approval workflow, not automated identity proofing.

## API
- `POST /api/hr/employees/{employee_id}/identity-change-requests`
- `GET /api/admin/identity-change-requests`
- `POST /api/admin/identity-change-requests/{request_id}/decision`

Decision body uses `decision: approved|rejected` and a required `review_reason`.

## Deployment
Migration `0018_employee_identity_change_requests.sql` must be applied to the isolated Preview database before these endpoints are used. Do not apply it to Production without the release approval and the reconciled Production migration ledger. Ordinary HR edits remain blocked until this workflow is deployed and accepted.
