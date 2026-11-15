import { getAdapterForCurrentPage } from '../../src/adapters/index';

console.log('[ContextBridge] Content script loaded on:', window.location.href);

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
    const adapter = getAdapterForCurrentPage(window.location.href, document);
    adapter
      .getConversation(document)
      .then((conversation) => {
        sendResponse({
          success: true,
          conversation,
          adapterId: adapter.id,
          adapterName: adapter.name,
        });
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        sendResponse({
          success: false,
          error: message,
        });
      });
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
