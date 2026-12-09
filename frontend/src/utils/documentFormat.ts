/** Source metadata comes from the server; Word locations identify text segments. */
export function isWordDocument(name: string): boolean {
  return /\.(doc|docx)$/i.test(name);
}

export function documentFormat(name: string): string {
  return /\.docx$/i.test(name) ? "DOCX" : /\.doc$/i.test(name) ? "DOC" : "PDF";
}

export function sourceLocation(name: string, number: number): string {
  return `${isWordDocument(name) ? "Đoạn" : "Trang"} ${number}`;
}
