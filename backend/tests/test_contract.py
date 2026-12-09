"""Verify naming using the application's actual classes, metadata and routes."""

from scripts.audit_project_contract import audit_contract


def test_project_contract_audit_has_no_missing_or_inconsistent_names() -> None:
    findings = audit_contract()
    assert findings
    assert all(status == "CORRECT" for status in findings.values()), findings
