type PaddleTest = {
  Environment: { set(mode: "sandbox"): void };
  Initialize(options: { token: string }): void;
  Checkout: { open(options: { transactionId: string }): void };
};
let loading: Promise<PaddleTest> | undefined;
let initializedToken: string | undefined;

function loadPaddle(): Promise<PaddleTest> {
  const host = window as Window & { Paddle?: PaddleTest };
  if (host.Paddle) return Promise.resolve(host.Paddle);
  if (!loading) {
    loading = new Promise<PaddleTest>((resolve, reject) => {
      const sdk = document.createElement("script");
      sdk.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
      sdk.async = true;
      sdk.onload = () => host.Paddle ? resolve(host.Paddle) : reject(new Error("missing_paddle"));
      sdk.onerror = () => reject(new Error("paddle_load_failed"));
      document.head.append(sdk);
    }).catch((error: unknown) => { loading = undefined; throw error; });
  }
  return loading;
}

export async function openPaddleSandboxCheckout(token: string, transactionId: string): Promise<void> {
  if (!token.startsWith("test_") || !/^txn_[a-z0-9]{26}$/.test(transactionId)) {
    throw new Error("invalid_sandbox_checkout");
  }
  const paddle = await loadPaddle();
  if (!initializedToken) {
    paddle.Environment.set("sandbox");
    paddle.Initialize({ token });
    initializedToken = token;
  }
  if (initializedToken !== token) throw new Error("token_changed_reload");
  paddle.Checkout.open({ transactionId });
}
