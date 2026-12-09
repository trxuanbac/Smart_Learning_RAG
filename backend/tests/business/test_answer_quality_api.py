"""Additive quality endpoints keep authentication at the backend boundary."""

from uuid import uuid4


def test_quality_endpoint_requires_authentication_before_revealing_a_run(client):
    response = client.get(f"/api/v1/research/runs/{uuid4()}/quality")
    assert response.status_code == 401
