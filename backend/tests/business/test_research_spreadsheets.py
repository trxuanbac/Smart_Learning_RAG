"""XLSX HTTP checks use isolated SQL, filesystem state and real synthetic PDFs."""

import pytest

from tests.business import test_research_api as api_tests

documents = api_tests.documents
settings = api_tests.settings


@pytest.mark.parametrize("role,status", [(None, 401), ("student", 403), ("lecturer", 403)])
def test_xlsx_export_requires_admin(client, headers, role, status):
    response = client.get(
        api_tests.PREFIX + "/datasets/00000000-0000-4000-8000-000000000001/questions.xlsx",
        headers=headers[role] if role else {},
    )
    assert response.status_code == status


def test_xlsx_export_and_reimport_preserve_questions_sources_and_revision(
    client,
    headers,
    documents,
):
    document = documents()
    dataset = api_tests.create_dataset(client, headers, document)
    row = api_tests.question(document, notes="Tiếng Việt, English; dòng 1\ndòng 2.")
    dataset = api_tests.save_questions(client, headers, dataset, [row])
    url = f"{api_tests.PREFIX}/datasets/{dataset['id']}/questions.xlsx"
    response = client.get(url, headers=headers["admin"])
    assert response.status_code == 200
    assert response.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    assert response.content.startswith(b"PK")
    imported = client.post(
        f"{api_tests.PREFIX}/datasets/{dataset['id']}/questions/import",
        headers=headers["admin"],
        data={"expected_revision": str(dataset["revision"])},
        files={"file": ("questions.xlsx", response.content, response.headers["content-type"])},
    )
    assert imported.status_code == 200, imported.text
    current = imported.json()
    assert current["questions"] == dataset["questions"]
    assert current["revision"] == dataset["revision"] + 1
    assert current["validation"]["valid"] is True
    assert document.file_name == row["expected_document_name"]


def test_invalid_xlsx_does_not_change_existing_dataset(client, headers, documents):
    document = documents()
    dataset = api_tests.create_dataset(client, headers, document)
    dataset = api_tests.save_questions(client, headers, dataset, [api_tests.question(document)])
    imported = client.post(
        f"{api_tests.PREFIX}/datasets/{dataset['id']}/questions/import",
        headers=headers["admin"],
        data={"expected_revision": str(dataset["revision"])},
        files={"file": ("questions.xlsx", b"not an XLSX", "application/octet-stream")},
    )
    assert imported.status_code == 400
    current = client.get(
        f"{api_tests.PREFIX}/datasets/{dataset['id']}",
        headers=headers["admin"],
    ).json()
    assert current == dataset


def test_xlsx_reimport_cannot_overwrite_a_newer_dataset_revision(client, headers, documents):
    document = documents()
    dataset = api_tests.create_dataset(client, headers, document)
    dataset = api_tests.save_questions(client, headers, dataset, [api_tests.question(document)])
    content = client.get(
        f"{api_tests.PREFIX}/datasets/{dataset['id']}/questions.xlsx",
        headers=headers["admin"],
    ).content
    current = api_tests.save_questions(
        client,
        headers,
        dataset,
        [
            api_tests.question(document, notes="Newer human revision"),
        ],
    )
    imported = client.post(
        f"{api_tests.PREFIX}/datasets/{dataset['id']}/questions/import",
        headers=headers["admin"],
        data={"expected_revision": str(dataset["revision"])},
        files={"file": ("questions.xlsx", content)},
    )
    assert imported.status_code == 409
    actual = client.get(
        f"{api_tests.PREFIX}/datasets/{dataset['id']}",
        headers=headers["admin"],
    ).json()
    assert actual == current
