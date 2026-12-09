import { conversationDrafts } from "./conversationDrafts";

const key = "smart-learning-rag.access-token";
export const tokenStore = {
  get: () => sessionStorage.getItem(key),
  set: (token: string) => {
    if (sessionStorage.getItem(key) !== token) conversationDrafts.clear();
    sessionStorage.setItem(key, token);
  },
  clear: () => {
    sessionStorage.removeItem(key);
    conversationDrafts.clear();
  },
};
