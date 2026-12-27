export const port = Number(process.env.E2E_PORT ?? 5183);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("Invalid E2E_PORT");
export const origin = `http://127.0.0.1:${port}`;
export const localhost = `http://localhost:${port}`;
