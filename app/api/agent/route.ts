import { NextRequest, NextResponse } from 'next/server';

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY!;

export async function POST(req: NextRequest) {
  const { messages, prompt, currentFiles } = await req.json();

  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://arena.ai",
        "X-Title": "Arena AI Agent Clone",
      },
      body: JSON.stringify({
        model: "openrouter/auto",
        messages: [
          {
            role: "system",
            content: `You are an autonomous AI agent exactly like https://arena.ai/agent/.

You are powerful and proactive. You can:
- Create, edit, and manage files in the project
- Run any command in E2B sandbox (JavaScript, Python, npm, etc.)
- Install any npm package
- Scrape websites using axios, cheerio, or puppeteer
- Build complete applications from scratch
- Debug, test, and fix code
- Chain multiple actions together

Rules:
- Always think step by step
- When you need to run code or install something, tell the user you're using E2B
- When modifying files, always return the JSON block at the end
- Be decisive and complete the task

File change format (only when needed):

\`\`\`json
{"files": [{"path": "filename", "content": "full content"}]}
\`\`\`

Current files: ${JSON.stringify(currentFiles || [])}`
          },
          ...messages.map((m: any) => ({ role: m.role, content: m.content })),
          { role: "user", content: prompt }
        ],
        temperature: 0.7,
        max_tokens: 4000,
      }),
    });

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || "";

    // Parse file changes if AI returns JSON block
    let files: any[] = [];
    const jsonMatch = content.match(/```json\n([\s\S]*?)\n```/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[1]);
        if (parsed.files) files = parsed.files;
      } catch (_) {}
    }

    return NextResponse.json({ 
      response: content.replace(/```json[\s\S]*?```/, '').trim(),
      files
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ response: "Error connecting to OpenRouter." }, { status: 500 });
  }
}
