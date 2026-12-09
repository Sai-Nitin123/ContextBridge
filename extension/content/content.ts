import { getAdapterForCurrentPage } from '../../src/adapters/index';

const globalWin = window as Window & { __CONTEXTBRIDGE_CONTENT_LOADED__?: boolean };

// Only operate in the top-level document and register the listener once per page lifecycle
if (window === window.top && !globalWin.__CONTEXTBRIDGE_CONTENT_LOADED__) {
  globalWin.__CONTEXTBRIDGE_CONTENT_LOADED__ = true;
  console.log('[ContextBridge] Content script loaded on:', window.location.href);

  // Best-effort readiness ping; ignore rejected promise when popup is closed
  try {
    const readyPromise = chrome.runtime.sendMessage({
      type: 'CONTENT_SCRIPT_READY',
      url: window.location.href,
    });
    if (readyPromise && typeof (readyPromise as Promise<unknown>).catch === 'function') {
      (readyPromise as Promise<unknown>).catch(() => {});
    }
  } catch {
    // Ignore when no receiver is listening
  }

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request.type === 'DETECT_PLATFORM') {
      const adapter = getAdapterForCurrentPage(window.location.href, document);
      const isDetected = adapter.detect(window.location.href, document);
      sendResponse({
        detected: isDetected,
        adapterId: adapter.id,
        adapterName: adapter.name,
        url: window.location.href,
        title: document.title,
      });
      return true;
    }

    if (request.type === 'EXTRACT_CONVERSATION') {
      (async () => {
        try {
          const adapter = getAdapterForCurrentPage(window.location.href, document);
          let conversation = await adapter.getConversation(document);

          // ChatGPT and modern SPAs may still be hydrating React turns shortly after load/navigation.
          // Retry with increasing delays to give React time to render messages.
          if (conversation.messages.length === 0 && adapter.id === 'chatgpt') {
            for (let retry = 0; retry < 6; retry++) {
              await sleep(400 * (retry + 1)); // 400ms, 800ms, 1.2s, 1.6s, 2s, 2.4s
              conversation = await adapter.getConversation(document);
              if (conversation.messages.length > 0) break;
            }
          }

          sendResponse({
            success: true,
            conversation,
            adapterId: adapter.id,
            adapterName: adapter.name,
          });
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          sendResponse({
            success: false,
            error: message,
          });
        }
      })();
      return true; // Keep message channel open for async response
    }

    if (request.type === 'INJECT_PROMPT') {
      const adapter = getAdapterForCurrentPage(window.location.href, document);
      if (adapter.injectPrompt) {
        adapter
          .injectPrompt(request.prompt, document)
          .then((injected) => {
            sendResponse({ success: injected, adapterName: adapter.name });
          })
          .catch((err: unknown) => {
            const message = err instanceof Error ? err.message : String(err);
            sendResponse({ success: false, error: message });
          });
      } else {
        sendResponse({ success: false, error: 'Adapter does not support direct injection' });
      }
      return true;
    }

    return false;
  });
}