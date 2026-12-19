import { act, renderHook, waitFor } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import type { ReactNode } from "react";
import { expect, test } from "vitest";
import {
  readAdminDocumentQuery,
  adminDocumentFilters,
  useAdminDocumentQuery,
} from "./useAdminDocumentQuery";
const admin = "11111111-1111-4111-8111-111111111111";
const owner = "22222222-2222-4222-8222-222222222222";
test("shared default cannot be broadened into private via a forged visibility", () => {
  const { query } = readAdminDocumentQuery(
    new URLSearchParams("visibility=PRIVATE"),
    admin,
  );
  expect(adminDocumentFilters(query)).toEqual({ shared_only: true });
});
test("private malformed uploader becomes directory rather than an unscoped private document request", () => {
  const { query } = readAdminDocumentQuery(
    new URLSearchParams("tab=private&uploader_id=bad&page=-9&page_size=999"),
    admin,
  );
  expect(query.uploader_id).toBe("");
  expect(query.page).toBe(1);
  expect(query.page_size).toBe(20);
  expect(query.visibility).toBe("PRIVATE");
});
test("mine always uses the authenticated ID rather than a forged uploader", () => {
  const { query } = readAdminDocumentQuery(
    new URLSearchParams(`tab=mine&uploader_id=${owner}`),
    admin,
  );
  expect(adminDocumentFilters(query).uploader_id).toBe(admin);
});
test("date range validation rejects impossible and reversed calendar days", () => {
  for (const input of [
    "date_from=2026-02-30",
    "date_from=2026-10-27&date_to=2026-10-01",
  ]) {
    const parsed = readAdminDocumentQuery(new URLSearchParams(input), admin);
    expect(parsed.query.date_from).toBe("");
    expect(parsed.query.date_to).toBe("");
    expect(parsed.warnings.length).toBeGreaterThan(0);
  }
});
test("valid range, uppercase status and file type become server predicates", () => {
  const { query } = readAdminDocumentQuery(
    new URLSearchParams(
      `tab=private&uploader_id=${owner}&processing_status=failed&file_type=docx&date_from=2026-10-01&date_to=2026-10-27&page=3&page_size=50`,
    ),
    admin,
  );
  expect(adminDocumentFilters(query)).toEqual({
    visibility: "PRIVATE",
    uploader_id: owner,
    processing_status: "FAILED",
    file_type: "DOCX",
    date_from: "2026-10-01",
    date_to: "2026-10-27",
  });
  expect(query.page).toBe(3);
  expect(query.page_size).toBe(50);
});
test("clear returns private owner directory while retaining tab, and browser Back restores owner filters", async () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter
      initialEntries={[
        `/admin/documents?tab=private&uploader_id=${owner}&processing_status=FAILED&page=2`,
      ]}
    >
      {children}
    </MemoryRouter>
  );
  const { result } = renderHook(
    () => ({ state: useAdminDocumentQuery(admin), navigate: useNavigate() }),
    { wrapper },
  );
  expect(result.current.state.query.uploader_id).toBe(owner);
  act(() => result.current.state.clearFilters());
  await waitFor(() => expect(result.current.state.query.uploader_id).toBe(""));
  expect(result.current.state.query.tab).toBe("private");
  expect(result.current.state.query.visibility).toBe("PRIVATE");
  act(() => result.current.navigate(-1));
  await waitFor(() =>
    expect(result.current.state.query.uploader_id).toBe(owner),
  );
  expect(result.current.state.query.processing_status).toBe("FAILED");
  expect(result.current.state.query.page).toBe(2);
});
test("changing tab clears incompatible owner filters and pagination", async () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter
      initialEntries={[
        `/admin/documents?tab=private&uploader_id=${owner}&page=2`,
      ]}
    >
      {children}
    </MemoryRouter>
  );
  const { result } = renderHook(() => useAdminDocumentQuery(admin), {
    wrapper,
  });
  act(() => result.current.setQuery({ tab: "shared" }));
  await waitFor(() => expect(result.current.query.tab).toBe("shared"));
  expect(result.current.query.uploader_id).toBe("");
  expect(result.current.query.visibility).toBe("");
  expect(result.current.query.page).toBe(1);
});
test("two filter changes before a render both survive", () => {
  const subjectId = "33333333-3333-4333-8333-333333333333";
  const { result } = renderHook(() => useAdminDocumentQuery(admin), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <MemoryRouter initialEntries={["/admin/documents?tab=shared"]}>
        {children}
      </MemoryRouter>
    ),
  });
  // Picking a subject and then a sharing scope in quick succession: the
  // second change must build on the first, not on the last render's URL.
  act(() => {
    result.current.setQuery({ subject_id: subjectId });
    result.current.setQuery({ visibility: "SUBJECT" });
  });
  expect(result.current.filters).toMatchObject({
    subject_id: subjectId,
    visibility: "SUBJECT",
  });
});
