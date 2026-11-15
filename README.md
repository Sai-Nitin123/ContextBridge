# ContextBridge 🌉

### Universal, Local-First AI Context Engine — Bundle & Resume Any AI Chat Anywhere.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue?logo=typescript)](https://www.typescriptlang.org/)
[![Chrome Extension](https://img.shields.io/badge/Manifest-V3-success?logo=googlechrome)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![Tests](https://img.shields.io/badge/Tests-53%20Passing-brightgreen?logo=vitest)](https://vitest.dev/)
[![Privacy: Zero Cloud](https://img.shields.io/badge/Privacy-100%25%20Local--First-9cf)](https://github.com/)

**ContextBridge** is a modern browser extension that extracts the complete working context (messages, code blocks, decisions, and resource references) from any AI conversation and transfers it seamlessly into another chatbot, account, or mobile device in **one click** — with **zero cloud tracking** and no manual copy-pasting.

---

## ⚡ Why ContextBridge?

Working with modern AI models often leads to session dead-ends:
* **Hitting token/context limits** midway through debugging or development.
* **Model rate limits** (e.g., GPT-4o or Claude 3.5 Sonnet quota exhausted).
* **Switching models** (e.g., moving from Claude's code planning to ChatGPT's execution or DeepSeek's reasoning).
* **Switching devices** (moving from a desktop browser to a smartphone on the go).

**ContextBridge bridges this gap.** Instead of re-explaining your project, pasting endless transcripts, or risking prompt injection, ContextBridge packages your working session into a clean, structured context artifact and injects it directly into your target chat's composer.

---

## ✨ Key Features

* **🌐 Universal AI Agent Support**: Dedicated native adapters for **ChatGPT**, **Claude**, **Google Gemini**, **DeepSeek**, **Perplexity**, **Microsoft Copilot**, **xAI Grok**, **Mistral Le Chat**, **Open WebUI / Ollama**, plus a universal heuristic adapter for any custom or embedded AI web chat.
* **🧠 Complete Context Preservation**: Preserves 100% of conversation history, code syntax blocks, multi-turn decisions, requirements, and uploaded file/resource metadata.
* **⚡ 1-Click Composer Injection**: Emulates native editing events (`DataTransfer` paste and atomic paragraph inputs) to seamlessly update virtualized editors like **Meta's Lexical** (ChatGPT) and **ProseMirror** (Claude) without React state desynchronization. The native Send button is instantly activated.
* **📱 Instant Mobile QR Transfer**: Built-in, zero-dependency **ISO/IEC 18004 Reed-Solomon QR encoder** that works completely offline. Scan with an iPhone or Android camera to immediately open ChatGPT Mobile with your context pre-loaded.
* **📦 Portable `.aicx` Bundles**: Download self-contained context files (`.aicx`) to save snapshots of your project conversations, share with teammates, or drag-and-drop into any browser tab to resume.
* **🔒 100% Local-First & Zero Telemetry**: Operates strictly within your browser. Sensitive credentials, OpenAI/Anthropic API keys, and JWT tokens are automatically detected and redacted locally before export.

---

## 🚀 Supported Platforms

| AI Platform | Supported Versions / UIs | Auto-Detection | 1-Click Injection |
| :--- | :--- | :---: | :---: |
| **OpenAI ChatGPT** | GPT-4o, o1, Canvas, Free & Plus (`chatgpt.com`) | ✅ | ✅ (Lexical Sync) |
| **Anthropic Claude** | Claude 3.5 Sonnet, Artifacts, Projects (`claude.ai`) | ✅ | ✅ (ProseMirror Sync) |
| **Google Gemini** | Gemini 1.5 Pro / Flash, Advanced (`gemini.google.com`) | ✅ | ✅ (Quill/RichText) |
| **DeepSeek** | DeepSeek V3 / R1 (`chat.deepseek.com`) | ✅ | ✅ |
| **Perplexity AI** | Threads, Pro Search (`perplexity.ai`) | ✅ | ✅ |
| **Microsoft Copilot** | Web Copilot & Bing Chat (`copilot.microsoft.com`) | ✅ | ✅ |
| **xAI Grok** | Grok 2 / 3 (`grok.com`) | ✅ | ✅ |
| **Mistral AI** | Le Chat (`chat.mistral.ai`) | ✅ | ✅ |
| **Local AI / Ollama** | OpenWebUI, LibreChat, Localhost Web UIs | ✅ | ✅ |
| **Custom / Other Web AI** | Any chatbot with textarea / contenteditable | ✅ (Heuristic) | ✅ |

---

## 📥 Installation

ContextBridge is distributed as an unpacked Manifest V3 browser extension and works on **Google Chrome**, **Brave**, **Microsoft Edge**, **Arc**, and any Chromium-based browser.

### Option 1: Quick Install (From Pre-built Release)

1. Clone or download this repository:
   ```bash
   git clone https://github.com/your-username/contextbridge.git
   cd contextbridge
   ```
2. Open your browser and navigate to the Extensions page:
   * Chrome / Brave: `chrome://extensions/`
   * Edge: `edge://extensions/`
3. Enable **Developer mode** (toggle in the top-right corner).
4. Click **Load unpacked** and select the `dist/` folder inside the `contextbridge` directory.
5. The **ContextBridge** icon will appear in your browser extension toolbar! (Pin it for quick access).

### Option 2: Build from Source

```bash
# 1. Install dependencies
npm install

# 2. Run test suite (53 tests)
npm test

# 3. Build the production extension
npm run build

# 4. (Optional) Generate a Web Store zip package
npm run package
```
The compiled extension will be ready in the `dist/` directory.

---

## 📖 How to Use ContextBridge

### Scenario 1: Transferring Context Between Two AI Chatbots (e.g., Claude → ChatGPT)

```text
[Claude Tab: Long Debugging Session] 
       ↓ (Click 'Bundle Complete Context')
[ContextBridge Memory Pill Stored]
       ↓ (Open ChatGPT Tab)
[Click 'Transfer to This Chat']
       ↓
[ChatGPT Composer Injected & Send Button Ready!]
```

1. **Bundle Context**:
   * Open your ongoing conversation in Claude (or any AI chat).
   * Click the **ContextBridge** icon in the toolbar.
   * Verify the detected message count, then click **Bundle Complete Context**.
   * A notification confirms the bundle is created and ready in your clipboard.
2. **Transfer**:
   * Open a new tab with your target AI (e.g., ChatGPT).
   * Click ContextBridge and click **Transfer to This Chat**.
   * ContextBridge injects the continuation prompt into the composer, synchronizes the internal editor state, and activates the Send button. Press **Enter** or click Send to continue!

---

### Scenario 2: Desktop to Smartphone Transfer (Mobile QR)

1. Open ContextBridge on your computer.
2. Click **Mobile QR** in the Quick Actions toolbar.
3. Select your preferred mode:
   * **📱 Open in Mobile AI**: Point your phone camera at the QR code. Tap the detected `chatgpt.com` link to immediately open ChatGPT on your phone with the context filled in.
   * **📄 Text Context**: Encodes a compact, high-density summary for any notes app or mobile LLM client.
4. *(Optional)* Click **Share Sheet** to send context via native OS AirDrop, Nearby Share, or WhatsApp.

---

### Scenario 3: Saving and Restoring `.aicx` Bundles

1. Click **Save** in the quick toolbar to download your context as a standalone `.aicx` file.
2. To resume a project on any computer or browser, open ContextBridge and drag-and-drop the `.aicx` file onto the bottom dropzone. The entire conversation state is instantly restored!

---

## 🛡️ Security & Anti-Prompt-Injection Safeguards

ContextBridge bundles are engineered to be safe when fed into new LLMs:
1. **Context Sandboxing**: All historical turns and data are enclosed within strict `<historical_context>` XML fences with explicit instructions directing the receiving LLM to treat it as reference data only.
2. **Local Secret Redaction**: Automatically scans for common API keys (`sk-...`, `ghp_...`, AWS secrets, JWTs) and redacts them into `[REDACTED_API_KEY]` before context leaves the source tab.
3. **Zero Network Telemetry**: The extension contains no analytics, no third-party tracking, and no external servers. Everything runs 100% locally in your browser.

---

## 🛠️ Project Structure

```text
contextbridge/
├── extension/               # Browser Extension Frontend & Manifest
│   ├── manifest.json        # Manifest V3 configuration & permissions
│   ├── popup/               # Responsive Glassmorphic UI (HTML, CSS, TS)
│   ├── content/             # Dynamic content scripts for DOM extraction
│   └── background/          # Service worker for cross-tab state & downloads
├── src/                     # Core Engine Architecture
│   ├── adapters/            # 10 platform adapters (ChatGPT, Claude, Gemini, etc.)
│   ├── core/                # BundleBuilder, ContextEngine, ContinuationEngine
│   ├── formats/             # Serialization (.aicx, Markdown, JSON)
│   ├── security/            # Secret detector & prompt injection safeguards
│   └── utils/               # Offline ISO/IEC 18004 Reed-Solomon QR generator
├── tests/                   # 53 Vitest unit tests
├── scripts/                 # Build & packaging scripts
├── dist/                    # Compiled extension ready for browser loading
└── package.json
```

---

## 🧪 Testing

ContextBridge includes a comprehensive unit test suite covering DOM extraction, Lexical/React injection, Reed-Solomon QR generation, and bundle parsing:

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch
```

---

## 🤝 Contributing

Contributions are welcome! To add an adapter for a new AI interface:
1. Fork this repository.
2. Create an adapter in `src/adapters/<new-platform>/adapter.ts` extending `BaseAdapter`.
3. Register the new adapter in `src/adapters/index.ts`.
4. Add unit tests in `tests/adapters/adapters.test.ts`.
5. Submit a Pull Request.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
