import { apiRequest, collection } from "./http";
import type {
  Subject,
  SubjectInput,
  SubjectMembership,
  SubjectPolicyUpdate,
} from "../types/domain";

export const subjectApi = {
  list: (major_id?: string) => collection<Subject>("/subjects", { major_id }),
  listMemberships: (major_id?: string) =>
    collection<SubjectMembership>("/subjects/memberships", { major_id }),
  create: (data: SubjectInput) =>
    apiRequest<Subject>("/subjects", { method: "POST", body: data }),
  update: (id: string, data: SubjectInput) =>
    apiRequest<Subject>(`/subjects/${id}`, { method: "PUT", body: data }),
  delete: (id: string) =>
    apiRequest<void>(`/subjects/${id}`, { method: "DELETE" }),
  enroll: (id: string) =>
    apiRequest<SubjectMembership>(`/subjects/${id}/enroll`, {
      method: "POST",
    }),
  unenroll: (id: string) =>
    apiRequest<SubjectMembership>(`/subjects/${id}/enroll`, {
      method: "DELETE",
    }),
  updatePolicy: (id: string, data: SubjectPolicyUpdate) =>
    apiRequest<SubjectMembership>(`/subjects/${id}/policy`, {
      method: "PUT",
      body: data,
    }),
};
