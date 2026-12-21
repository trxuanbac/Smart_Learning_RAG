export type Strength = {
  /** 0 (empty) … 4 (strong). */
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  tips: string[];
};

const COMMON = [
  "password",
  "matkhau",
  "123456",
  "qwerty",
  "abc123",
  "111111",
  "iloveyou",
  "admin",
  "welcome",
];

function hasRun(text: string) {
  const lower = text.toLowerCase();
  for (let index = 0; index + 3 < lower.length; index += 1) {
    const codes = [0, 1, 2, 3].map((step) => lower.charCodeAt(index + step));
    const up = codes.every(
      (code, step) => !step || code === codes[step - 1] + 1,
    );
    const down = codes.every(
      (code, step) => !step || code === codes[step - 1] - 1,
    );
    const same = codes.every((code) => code === codes[0]);
    if (up || down || same) return true;
  }
  return false;
}

/**
 * A quick, local estimate to guide the user while typing; the server only
 * enforces 10–128 characters. Nothing leaves the browser.
 */
export function passwordStrength(password: string, email = ""): Strength {
  if (!password) return { score: 0, label: "", tips: [] };
  const tips: string[] = [];
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((rule) =>
    rule.test(password),
  ).length;
  const lower = password.toLowerCase();
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  const guessable =
    COMMON.some((word) => lower.includes(word)) ||
    (local.length >= 3 && lower.includes(local)) ||
    hasRun(password);

  let points = 0;
  if (password.length >= 10) points += 1;
  else tips.push("Dùng ít nhất 10 ký tự.");
  if (password.length >= 14) points += 1;
  else if (password.length >= 10)
    tips.push("Dài từ 14 ký tự trở lên sẽ an toàn hơn.");
  if (kinds >= 3) points += 1;
  else tips.push("Trộn chữ hoa, chữ thường, số hoặc ký hiệu.");
  if (!guessable) points += 1;
  else tips.push("Tránh từ phổ biến, chuỗi liền nhau hoặc phần tên email.");

  // A short password is weak whatever else it has.
  const score = (
    password.length < 10 ? 1 : Math.max(1, points)
  ) as Strength["score"];
  const label = ["", "Yếu", "Trung bình", "Khá", "Mạnh"][score];
  return { score, label, tips: tips.slice(0, 2) };
}
