/** Load only Google's official GIS SDK, on demand after backend configuration. */
export interface GoogleIdentityClient {
  initialize: (options: {
    client_id: string;
    nonce: string;
    callback: (response: { credential: string }) => void;
    auto_select: boolean;
    ux_mode: "popup";
  }) => void;
  renderButton: (
    element: HTMLElement,
    options: {
      type: "standard";
      theme: "outline";
      size: "large";
      text: "continue_with";
      locale: "vi";
      width: number;
    },
  ) => void;
  disableAutoSelect: () => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentityClient } };
  }
}

let loading: Promise<GoogleIdentityClient> | undefined;
export function loadGoogleIdentity(): Promise<GoogleIdentityClient> {
  if (window.google?.accounts?.id)
    return Promise.resolve(window.google.accounts.id);
  if (loading) return loading;
  loading = new Promise<GoogleIdentityClient>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    const finish = (error?: Error) => {
      window.clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
      if (!error && window.google?.accounts?.id)
        resolve(window.google.accounts.id);
      else {
        script.remove();
        loading = undefined;
        reject(error ?? new Error("Không tải được đăng nhập Google."));
      }
    };
    const timer = window.setTimeout(
      () => finish(new Error("Kết nối Google quá lâu. Vui lòng thử lại.")),
      10_000,
    );
    script.onload = () => finish();
    script.onerror = () =>
      finish(
        new Error(
          "Không kết nối được Google. Kiểm tra kết nối hoặc dùng email.",
        ),
      );
    document.head.appendChild(script);
  });
  return loading;
}
