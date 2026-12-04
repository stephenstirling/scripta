/**
 * The program hosting this page, when it is Scripta's own Windows window (a WebView2 control); undefined in
 * a browser. Messages to and from it are plain JSON objects.
 */
export interface WebViewHost {
  postMessage(message: unknown): void;
  addEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
  removeEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
}

export function webViewHost(): WebViewHost | undefined {
  return (window as Window & { chrome?: { webview?: WebViewHost } }).chrome?.webview;
}
