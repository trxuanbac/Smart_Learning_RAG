import { apiRequest, collection } from "./http";
import type { Major, MajorInput } from "../types/domain";
export const majorApi = {
  list: () => collection<Major>("/majors"),
  create: (data: MajorInput) =>
    apiRequest<Major>("/majors", { method: "POST", body: data }),
  update: (id: string, data: MajorInput) =>
    apiRequest<Major>(`/majors/${id}`, { method: "PUT", body: data }),
  delete: (id: string) =>
    apiRequest<void>(`/majors/${id}`, { method: "DELETE" }),
};
