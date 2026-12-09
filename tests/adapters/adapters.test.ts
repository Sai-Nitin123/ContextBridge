import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { ChatGPTAdapter } from '../../src/adapters/chatgpt/adapter';
import { ClaudeAdapter } from '../../src/adapters/claude/adapter';
import { GeminiAdapter } from '../../src/adapters/gemini/adapter';
import { GenericChatAdapter } from '../../src/adapters/generic/adapter';
import { registry } from '../../src/adapters/index';

describe('ChatGPT Adapter Extraction and Injection', () => {
  const html = `
    <!DOCTYPE html>
    <html>
      <head><title>Build Authentication - ChatGPT</title></head>
      <body>
        <article data-message-author-role="user">
          <div>Please show how to implement JWT authentication in Node.js.</div>
        </article>
        <article data-message-author-role="assistant">
          <div class="markdown">
            <p>Here is an example:</p>
            <pre class="language-typescript"><code>import jwt from 'jsonwebtoken';
export function signToken(user) { return jwt.sign(user, 'secret'); }</code></pre>
          </div>
        </article>
        <textarea id="prompt-textarea"></textarea>
      </body>
    </html>
  `;

  const dom = new JSDOM(html, { url: 'https://chatgpt.com/c/12345-auth' });
  const doc = dom.window.document;
  const adapter = new ChatGPTAdapter();

  it('should detect ChatGPT platform from URL and DOM signatures', () => {
    expect(adapter.detect('https://chatgpt.com/c/12345-auth', doc)).toBe(true);
  });

  it('should extract messages, roles, and preserve code blocks with language', async () => {
    const conv = await adapter.getConversation(doc);
    expect(conv.platform).toBe('chatgpt');
    expect(conv.title).toBe('Build Authentication');
    expect(conv.messages).toHaveLength(2);

    const [userMsg, assistantMsg] = conv.messages;
    expect(userMsg.role).toBe('user');
    expect(userMsg.content[0].text).toContain('Please show how to implement JWT authentication');

    expect(assistantMsg.role).toBe('assistant');
    const codeBlock = assistantMsg.content.find((b) => b.type === 'code');
    expect(codeBlock).toBeDefined();
    expect(codeBlock?.language).toBe('typescript');
    expect(codeBlock?.text).toContain("import jwt from 'jsonwebtoken'");
  });

  it('should extract deeply nested code blocks inside modern UI wrappers', async () => {
    const nestedHtml = `
      <!DOCTYPE html>
      <html><body>
        <article data-message-author-role="assistant">
          <div class="markdown">
            <p>Here is step 1:</p>
            <div class="code-wrapper relative">
              <div class="code-header"><button>Copy code</button></div>
              <pre><code class="language-python">def solve(): return 42</code></pre>
            </div>
            <table>
              <tr><th>Option</th><th>Score</th></tr>
              <tr><td>Fast</td><td>9</td></tr>
            </table>
          </div>
        </article>
      </body></html>
    `;
    const nestedDoc = new JSDOM(nestedHtml, { url: 'https://chatgpt.com/c/nested-test' }).window.document;
    const conv = await adapter.getConversation(nestedDoc);

    expect(conv.messages).toHaveLength(1);
    const msg = conv.messages[0];
    const code = msg.content.find((b) => b.type === 'code');
    expect(code).toBeDefined();
    expect(code?.language).toBe('python');
    expect(code?.text).toBe('def solve(): return 42');

    const tableText = msg.content.find((b) => b.type === 'text' && b.text.includes('| Option | Score |'));
    expect(tableText).toBeDefined();
  });

  it('should extract modern ChatGPT 2025/2026 turn structure and header title', async () => {
    const modernHtml = `
      <!DOCTYPE html>
      <html>
        <head><title>ChatGPT</title></head>
        <body>
          <header>
            <button data-testid="conversation-title">
              <h1>WordPress Backend</h1>
            </button>
          </header>
          <div class="user-turn">
            <div data-message-id="msg-u1">
              <div class="whitespace-pre-wrap">How do I verify free hosting order?</div>
            </div>
          </div>
          <div class="agent-turn">
            <div data-message-id="msg-a1">
              <div class="markdown">
                <p>3. If it shows 0 paid, go back and click Contact support.</p>
                <p>4. Ask them to activate your free hosting order.</p>
              </div>
            </div>
          </div>
          <div id="prompt-textarea" contenteditable="true"><p class="placeholder">Ask ChatGPT</p></div>
        </body>
      </html>
    `;
    const modernDoc = new JSDOM(modernHtml, { url: 'https://chatgpt.com/6af5a3eb-34c4-83e8-b18e-ae333f538968' }).window.document;
    const conv = await adapter.getConversation(modernDoc);

    expect(conv.platform).toBe('chatgpt');
    expect(conv.title).toBe('WordPress Backend');
    expect(conv.id).toBe('6af5a3eb-34c4-83e8-b18e-ae333f538968');
    expect(conv.messages).toHaveLength(2);
    expect(conv.messages[0].role).toBe('user');
    expect(conv.messages[0].content[0].text).toContain('How do I verify free hosting order?');
    expect(conv.messages[1].role).toBe('assistant');
    expect(conv.messages[1].content[0].text).toContain('If it shows 0 paid');
  });

  it('should handle data-turn containers, strip sr-only labels, and preserve multi-markdown + attachment siblings', async () => {
    const turnHtml = `
      <!DOCTYPE html>
      <html>
        <head><title>Architecture Review - ChatGPT</title></head>
        <body>
          <article data-testid="conversation-turn-1" data-turn="user">
            <h5 class="sr-only">You said:</h5>
            <div class="attachment-chip" data-testid="attachment-item">
              <span class="file-name">spec.pdf</span>
            </div>
            <div class="whitespace-pre-wrap">Review this spec please.</div>
          </article>
          <article data-testid="conversation-turn-2" data-turn="assistant">
            <h6 class="sr-only">ChatGPT said:</h6>
            <div data-message-author-role="assistant">
              <div class="markdown"><p>First section analysis.</p></div>
              <div class="markdown"><p>Second section recommendations.</p></div>
            </div>
          </article>
        </body>
      </html>
    `;
    const turnDoc = new JSDOM(turnHtml, { url: 'https://chatgpt.com/c/turn-2026' }).window.document;
    const conv = await adapter.getConversation(turnDoc);

    expect(conv.messages).toHaveLength(2);
    expect(conv.messages[0].role).toBe('user');
    expect(conv.messages[0].rawText).not.toContain('You said:');
    expect(conv.messages[0].content.some((b) => b.type === 'attachment' && b.metadata?.fileName === 'spec.pdf')).toBe(true);
    expect(conv.messages[0].rawText).toContain('Review this spec please.');

    expect(conv.messages[1].role).toBe('assistant');
    expect(conv.messages[1].rawText).not.toContain('ChatGPT said:');
    expect(conv.messages[1].rawText).toContain('First section analysis.');
    expect(conv.messages[1].rawText).toContain('Second section recommendations.');
  });

  it('should extract uploaded file attachments, chips, and previews without tofu glyphs', async () => {
    const attachmentHtml = `
      <!DOCTYPE html>
      <html>
        <head><title>Resume Review - ChatGPT</title></head>
        <body>
          <div data-testid="conversation-turn-1">
            <div data-message-author-role="user">
              <div class="attachment-chip" data-testid="attachment-item">
                <span class="file-icon">▯</span>
                <span class="file-name">Munnangi Sai Nitin ResumeDocument.DOCX</span>
                <span class="file-size">42.5 KB</span>
              </div>
              <p>Please review my attached resume for ATS friendliness.</p>
            </div>
          </div>
        </body>
      </html>
    `;
    const docWithAtt = new JSDOM(attachmentHtml, { url: 'https://chatgpt.com/c/resume-123' }).window.document;
    const conv = await adapter.getConversation(docWithAtt);

    expect(conv.messages).toHaveLength(1);
    const userMsg = conv.messages[0];
    const attBlock = userMsg.content.find((b) => b.type === 'attachment');
    expect(attBlock).toBeDefined();
    expect(attBlock?.metadata?.fileName).toBe('Munnangi Sai Nitin ResumeDocument.DOCX');
    expect(attBlock?.metadata?.fileType).toBe('docx');
    expect(attBlock?.metadata?.fileSize).toBe('42.5 KB');
    expect(attBlock?.text).not.toContain('▯');
  });

  it('should inject prompt into the ChatGPT composer textarea', async () => {
    const injected = await adapter.injectPrompt('Continue with testing strategy', doc);
    expect(injected).toBe(true);
    const textarea = doc.querySelector('#prompt-textarea') as HTMLTextAreaElement;
    expect(textarea.value).toBe('Continue with testing strategy');
  });

  it('should inject prompt into a contenteditable Lexical editor and activate send button', async () => {
    const lexicalHtml = `
      <!DOCTYPE html>
      <html><body>
        <div id="prompt-textarea" contenteditable="true">
          <p>Ask ChatGPT</p>
        </div>
        <button data-testid="send-button" disabled class="disabled">Send</button>
      </body></html>
    `;
    const lexicalDoc = new JSDOM(lexicalHtml, { url: 'https://chatgpt.com/c/lex-test' }).window.document;
    const injected = await adapter.injectPrompt('Here is our previous project context\nLine 2', lexicalDoc);
    expect(injected).toBe(true);

    const composer = lexicalDoc.querySelector('#prompt-textarea');
    expect(composer?.textContent).toContain('Here is our previous project context');

    const sendBtn = lexicalDoc.querySelector('button[data-testid="send-button"]') as HTMLButtonElement;
    expect(sendBtn.disabled).toBe(false);
  });
});

describe('Claude Adapter Extraction and Injection', () => {
  const html = `
    <!DOCTYPE html>
    <html>
      <head><title>Refactoring Strategy - Claude</title></head>
      <body>
        <div data-testid="user-message">Can you refactor this class?</div>
        <div class="font-claude-message">
          <p>Certainly, here is the refactored code:</p>
          <pre><code>class CleanWorker {}</code></pre>
        </div>
        <div class="ProseMirror" contenteditable="true"></div>
      </body>
    </html>
  `;

  const dom = new JSDOM(html, { url: 'https://claude.ai/chat/abc-123' });
  const doc = dom.window.document;
  const adapter = new ClaudeAdapter();

  it('should detect Claude platform from URL and DOM signatures', () => {
    expect(adapter.detect('https://claude.ai/chat/abc-123', doc)).toBe(true);
  });

  it('should extract messages and determine roles correctly', async () => {
    const conv = await adapter.getConversation(doc);
    expect(conv.platform).toBe('claude');
    expect(conv.title).toBe('Refactoring Strategy');
    expect(conv.messages).toHaveLength(2);
    expect(conv.messages[0].role).toBe('user');
    expect(conv.messages[1].role).toBe('assistant');
  });

  it('should inject prompt into the ProseMirror editor', async () => {
    const injected = await adapter.injectPrompt('Resume task', doc);
    expect(injected).toBe(true);
    const editor = doc.querySelector('.ProseMirror') as HTMLElement;
    expect(editor.textContent).toBe('Resume task');
  });

});

describe('Gemini Adapter Extraction and Injection', () => {
  const html = `
    <!DOCTYPE html>
    <html>
      <head><title>Data Pipeline Design - Gemini</title></head>
      <body>
        <user-query>How do I connect BigQuery to Vertex AI?</user-query>
        <model-response>You can use BigQuery ML or Vertex AI SDK...</model-response>
        <div class="ql-editor" contenteditable="true"></div>
      </body>
    </html>
  `;

  const dom = new JSDOM(html, { url: 'https://gemini.google.com/app/123' });
  const doc = dom.window.document;
  const adapter = new GeminiAdapter();

  it('should detect Gemini platform and extract query/response nodes', async () => {
    expect(adapter.detect('https://gemini.google.com/app/123', doc)).toBe(true);
    const conv = await adapter.getConversation(doc);
    expect(conv.platform).toBe('gemini');
    expect(conv.title).toBe('Data Pipeline Design');
    expect(conv.messages).toHaveLength(2);
    expect(conv.messages[0].role).toBe('user');
    expect(conv.messages[1].role).toBe('assistant');
  });
});

describe('Universal Generic AI Chat Adapter', () => {
  const html = `
    <!DOCTYPE html>
    <html>
      <head><title>Local LLM / Custom Copilot Studio</title></head>
      <body>
        <div role="log">
          <div class="chat-message user-bubble">What is ContextBridge?</div>
          <div class="chat-message bot-bubble">ContextBridge is a portable context exchange tool.</div>
        </div>
        <textarea placeholder="Ask anything..."></textarea>
      </body>
    </html>
  `;

  const dom = new JSDOM(html, { url: 'https://custom-ai-portal.internal/chat' });
  const doc = dom.window.document;
  const adapter = new GenericChatAdapter();

  it('should detect any generic AI chat interface', () => {
    expect(adapter.detect('https://custom-ai-portal.internal/chat', doc)).toBe(true);
  });

  it('should extract messages and assign roles heuristically', async () => {
    const conv = await adapter.getConversation(doc);
    expect(conv.platform).toBe('universal-web-ai');
    expect(conv.title).toBe('Local LLM / Custom Copilot Studio');
    expect(conv.messages).toHaveLength(2);
    expect(conv.messages[0].role).toBe('user');
    expect(conv.messages[1].role).toBe('assistant');
  });

  it('should inject continuation prompt into generic composer', async () => {
    const injected = await adapter.injectPrompt('Continue discussion', doc);
    expect(injected).toBe(true);
    const textarea = doc.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea.value).toBe('Continue discussion');
  });
});

describe('Adapter Registry Resolution', () => {
  it('should resolve the correct adapter dynamically', () => {
    const chatGptDom = new JSDOM('', { url: 'https://chatgpt.com/' }).window.document;
    const claudeDom = new JSDOM('', { url: 'https://claude.ai/' }).window.document;
    const geminiDom = new JSDOM('', { url: 'https://gemini.google.com/' }).window.document;
    const unknownDom = new JSDOM('<div role="log"></div>', { url: 'https://random-chatbot.com/' }).window.document;

    expect(registry.findAdapter('https://chatgpt.com/', chatGptDom).id).toBe('chatgpt');
    expect(registry.findAdapter('https://claude.ai/', claudeDom).id).toBe('claude');
    expect(registry.findAdapter('https://gemini.google.com/', geminiDom).id).toBe('gemini');
    expect(registry.findAdapter('https://chat.deepseek.com/', new JSDOM('', { url: 'https://chat.deepseek.com/' }).window.document).id).toBe('deepseek');
    expect(registry.findAdapter('https://www.perplexity.ai/', new JSDOM('', { url: 'https://www.perplexity.ai/' }).window.document).id).toBe('perplexity');
    expect(registry.findAdapter('https://copilot.microsoft.com/', new JSDOM('', { url: 'https://copilot.microsoft.com/' }).window.document).id).toBe('copilot');
    expect(registry.findAdapter('https://grok.com/', new JSDOM('', { url: 'https://grok.com/' }).window.document).id).toBe('grok');
    expect(registry.findAdapter('https://chat.mistral.ai/', new JSDOM('', { url: 'https://chat.mistral.ai/' }).window.document).id).toBe('mistral');
    expect(registry.findAdapter('http://localhost:8080/', new JSDOM('<div id="chat-textarea"></div>', { url: 'http://localhost:8080/' }).window.document).id).toBe('openwebui');
    expect(registry.findAdapter('https://random-chatbot.com/', unknownDom).id).toBe('generic');
  });
});

describe('DeepSeek Adapter Extraction and Injection', () => {
  const html = `
    <!DOCTYPE html>
    <html>
      <head><title>DeepSeek Coding Session</title></head>
      <body>
        <div class="chat-message user-bubble">Optimize this SQL query for indexing.</div>
        <div class="chat-message ds-markdown assistant">
          <p>Here is the indexed query:</p>
          <pre><code class="language-sql">CREATE INDEX idx_user_id ON users(user_id);</code></pre>
        </div>
        <textarea id="chat-input" placeholder="Message DeepSeek..."></textarea>
      </body>
    </html>
  `;
  const dom = new JSDOM(html, { url: 'https://chat.deepseek.com/' });
  const doc = dom.window.document;
  const adapter = registry.findAdapter('https://chat.deepseek.com/', doc);

  it('should detect DeepSeek from URL', () => {
    expect(adapter.id).toBe('deepseek');
    expect(adapter.name).toBe('DeepSeek');
  });

  it('should extract messages and code block from DeepSeek', async () => {
    const conv = await adapter.getConversation(doc);
    expect(conv.platform).toBe('deepseek');
    expect(conv.messages).toHaveLength(2);
    expect(conv.messages[0].role).toBe('user');
    expect(conv.messages[1].role).toBe('assistant');
    const code = conv.messages[1].content.find((b) => b.type === 'code');
    expect(code?.text).toContain('CREATE INDEX idx_user_id');
  });

  it('should inject prompt into #chat-input', async () => {
    const injected = await adapter.injectPrompt!('Add composite index', doc);
    expect(injected).toBe(true);
    const textarea = doc.querySelector('#chat-input') as HTMLTextAreaElement;
    expect(textarea.value).toBe('Add composite index');
  });
});

describe('Perplexity Adapter Extraction and Injection', () => {
  const html = `
    <!DOCTYPE html>
    <html>
      <head><title>Perplexity Research</title></head>
      <body>
        <div data-testid="thread-query">What is the capital of France?</div>
        <div data-testid="thread-answer" class="prose">The capital of France is Paris.</div>
        <textarea placeholder="Ask follow-up..."></textarea>
      </body>
    </html>
  `;
  const dom = new JSDOM(html, { url: 'https://www.perplexity.ai/search/123' });
  const doc = dom.window.document;
  const adapter = registry.findAdapter('https://www.perplexity.ai/search/123', doc);

  it('should detect Perplexity', () => {
    expect(adapter.id).toBe('perplexity');
  });

  it('should extract messages from Perplexity', async () => {
    const conv = await adapter.getConversation(doc);
    expect(conv.platform).toBe('perplexity');
    expect(conv.messages).toHaveLength(2);
    expect(conv.messages[0].role).toBe('user');
    expect(conv.messages[1].role).toBe('assistant');
  });
});
