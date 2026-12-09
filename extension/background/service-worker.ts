// ContextBridge Background Service Worker (Manifest V3)
console.log('[ContextBridge] Service worker initialized.');

chrome.runtime.onInstalled.addListener(() => {
  console.log('[ContextBridge] Successfully installed.');
});

// Configure side panel behavior if supported
try {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  }
} catch {
  // Ignored if sidePanel not available in this browser
}

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  if (request.type === 'DOWNLOAD_FILE') {
    const { filename, content, mimeType } = request;

    try {
      const encodedContent = encodeURIComponent(content);
      const dataUrl = `data:${mimeType};charset=utf-8,${encodedContent}`;

      chrome.downloads.download(
        {
          url: dataUrl,
          filename: filename || 'contextbridge-bundle.aicx',
          saveAs: true,
        },
        (downloadId) => {
          if (chrome.runtime.lastError) {
            console.error('[ContextBridge] Download error:', chrome.runtime.lastError);
            sendResponse({ success: false, error: chrome.runtime.lastError.message });
          } else {
            sendResponse({ success: true, downloadId });
          }
        }
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      sendResponse({ success: false, error: msg });
    }
    return true;
  }

  if (request.type === 'PING') {
    sendResponse({ status: 'PONG', time: new Date().toISOString() });
    return true;
  }

  // Forward CONVERSATION_UPDATED to all side panel views for instant UI refresh
  if (request.type === 'CONVERSATION_UPDATED') {
    chrome.runtime.sendMessage(request).catch(() => {});
    return true;
  }

  return false;
});